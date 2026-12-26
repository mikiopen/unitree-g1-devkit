"""Offline boundary checks for the public teaching contracts."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from g1devkit.adapter import ReferenceAdapter, TaskRequest, TaskState
from g1devkit.protocol import MAX_PACKET, decode, decode_reply, packet
from g1devkit.task import MAX_PLAN_BYTES, MAX_STEPS, PLAN_SCHEMA, run_task
from g1devkit.voice import run as run_voice


class AdapterBoundaries(unittest.TestCase):
    def test_deadline_is_inclusive_but_late_first_submission_is_rejected(self):
        adapter = ReferenceAdapter()
        for now, state in [(105, TaskState.SUCCEEDED), (106, TaskState.REJECTED)]:
            with self.subTest(now=now):
                request = TaskRequest.create(adapter.device_id, "status", now_ms=100, timeout_ms=5)
                event = adapter.submit(request, now_ms=now)
                self.assertEqual(event.state, state)
                self.assertEqual(event.occurred_at_ms, now)
                self.assertFalse(event.motion_executed)

    def test_replaying_a_rejection_preserves_its_reason_and_timestamp(self):
        adapter = ReferenceAdapter()
        request = TaskRequest.create(adapter.device_id, "echo", now_ms=100)
        rejected = adapter.submit(request, now_ms=101)
        self.assertEqual(rejected.state, TaskState.REJECTED)
        self.assertIn("echo.text", rejected.error)
        self.assertIs(adapter.submit(request, now_ms=2000), rejected)

    def test_echo_character_limit_is_independent_of_utf8_size(self):
        adapter = ReferenceAdapter()
        for n, state in [(256, TaskState.SUCCEEDED), (257, TaskState.REJECTED)]:
            with self.subTest(length=n):
                text = "测" * n
                request = TaskRequest.create(adapter.device_id, "echo", {"text": text}, now_ms=1)
                event = adapter.submit(request, now_ms=2)
                self.assertEqual(event.state, state)
                if state == TaskState.SUCCEEDED:
                    self.assertEqual(event.result["text"], text)

    def test_json_budget_counts_utf8_bytes_including_object_syntax(self):
        # The eight ASCII bytes of {"x":""} leave room for 1022 four-byte characters.
        text = "🌱" * 1022
        request = TaskRequest.create("g1", "status", {"x": text}, now_ms=0)
        self.assertEqual(request.parameters["x"], text)
        with self.assertRaisesRegex(ValueError, "4096"):
            TaskRequest.create("g1", "status", {"x": text + "a"}, now_ms=0)


class ProtocolBoundaries(unittest.TestCase):
    def test_exact_packet_budget_and_one_byte_over(self):
        data = packet("all", "status")
        raw = json.dumps(data).encode().ljust(MAX_PACKET, b" ")
        self.assertEqual(decode(raw), data)
        with self.assertRaisesRegex(ValueError, "exceeds"):
            decode(raw + b" ")

    def test_duplicate_field_in_otherwise_valid_request(self):
        raw = json.dumps(packet("all", "status")).encode()
        with self.assertRaisesRegex(ValueError, "Duplicate JSON field"):
            decode(raw[:-1] + b', "target": "all"}')

    def test_echo_and_stop_have_command_specific_reply_rules(self):
        for command, invalid, valid in [
            ("echo", {"text": "other"}, {"text": "hello"}),
            ("stop_demo", {"mode": "mock"}, {"mode": "idle"}),
        ]:
            with self.subTest(command=command):
                sent = packet("g1", command, "hello" if command == "echo" else "")
                reply = dict(protocol=sent["protocol"], request_id=sent["request_id"],
                             robot_id="g1", command=command, source="synthetic",
                             motion_executed=False, battery_percent=0, mode="mock")
                good = {**reply, **valid}
                self.assertEqual(decode_reply(json.dumps(good).encode(), sent), good)
                with self.assertRaises(ValueError):
                    decode_reply(json.dumps({**reply, **invalid}).encode(), sent)


class PlanBoundaries(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "plan.json"

    def plan(self, count):
        return json.dumps({"schema": PLAN_SCHEMA, "steps": [{"operation": "status"}] * count})

    def test_exact_plan_limits_including_utf8_bom(self):
        raw = self.plan(MAX_STEPS).encode("utf-8-sig")
        self.path.write_bytes(raw.ljust(MAX_PLAN_BYTES, b" "))
        with patch("g1devkit.adapter.time.time", return_value=1):
            report = run_task(self.path)
        self.assertTrue(report["passed"])
        self.assertFalse(report["network_accessed"])
        self.assertFalse(report["motion_executed"])
        self.assertEqual(len(report["steps"]), MAX_STEPS)
        ids = {step["event"]["request_id"] for step in report["steps"]}
        self.assertEqual(len(ids), MAX_STEPS)

    def test_bad_step_counts_never_submit(self):
        for count in (0, MAX_STEPS + 1):
            with self.subTest(count=count), patch("g1devkit.task.ReferenceAdapter.submit") as submit:
                self.path.write_text(self.plan(count), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "steps"):
                    run_task(self.path)
                submit.assert_not_called()

    def test_duplicate_nested_parameter_is_not_silently_overwritten(self):
        self.path.write_text(
            '{"schema":"' + PLAN_SCHEMA + '","steps":[{"operation":"echo",'
            '"parameters":{"text":"one","text":"two"}}]}', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Duplicate plan field: text"):
            run_task(self.path)


class VoiceBoundaries(unittest.TestCase):
    @patch("g1devkit.voice.Simulator")
    @patch("g1devkit.voice.subprocess.run")
    def test_combined_phrases_do_not_start_a_simulator(self, transcribe, simulator):
        transcribe.return_value.returncode = 0
        transcribe.return_value.stdout = '{"text":"查询 状态"}\n{"text":"停止 演示"}\n'
        report = run_voice("sample.wav", "model")
        self.assertFalse(report["accepted"])
        self.assertIsNone(report["command"])
        self.assertEqual(report["responses"], [])
        simulator.assert_not_called()

    @patch("g1devkit.voice.Simulator")
    @patch("g1devkit.voice.subprocess.run")
    def test_transcription_failure_stops_before_routing(self, transcribe, simulator):
        transcribe.return_value.returncode = 2
        with self.assertRaisesRegex(ValueError, "ASR failed"):
            run_voice("sample.wav", "model")
        simulator.assert_not_called()
