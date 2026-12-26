# Unitree G1 DevKit

Learn to build and test a robot application in six stages with Python, using an in-memory adapter and local UDP simulations.

[简体中文](README.zh-CN.md)

## Who this is for

Start here if you know basic Python and want to trace a request from a sensor reading to a simulated result. Instructors can use the [14 tutorials](docs/tutorials/README.md) as lab assignments. The course material is in Chinese. The quick start works without a robot or vendor SDK.

## Six-stage learning path

The [course catalog](configs/course.json) groups the tutorials by skill. Follow the numbered [tutorials](docs/learning-path.md) in order for a guided first pass.

| Stage | Chinese guide | Tutorials | What to practise |
| --- | --- | --- | --- |
| 1. Device access | [设备接入](docs/framework/01-access.md) | 00, 01, 02, 06 | Check the environment and exchange UDP messages on loopback. |
| 2. Perception | [感知](docs/framework/02-perception.md) | 08, 09 | Inspect WAV data and optionally transcribe a file with Vosk. |
| 3. Decision | [决策](docs/framework/03-decision.md) | 04, 10 | Match an allowed command and explain a rejection. |
| 4. Execution | [执行](docs/framework/04-execution.md) | 05, 11 | Validate action data and design a coordinated task. |
| 5. Feedback | [反馈](docs/framework/05-feedback.md) | 03, 07, 12 | Read synthetic state and identify which simulated devices replied. |
| 6. Deployment and maintenance | [部署维护](docs/framework/06-operations.md) | 13 | Record prerequisites, test evidence and a rollback plan. |

## Quick start

Use Python 3.10 or later and Git. From the repository root, run these commands with the Python standard library. Allow local IPv4 loopback for the UDP demo and tests.

```sh
python tools/check_environment.py --profile pc
python g1.py contract-demo
python g1.py run-task examples/task-plan.json
python g1.py demo
python tools/verify_learning.py
```

- `contract-demo` shows a successful request, an idempotent replay and an unsupported operation.
- `run-task` runs `status` and `echo` in memory. Look for `"passed": true` and `"motion_executed": false`. Change the first operation to `unknown` in a copy of the [plan](examples/task-plan.json) to see `rejected` followed by `skipped`.
- `demo` starts two local UDP simulators. Only `g1-b` should reply to the targeted echo. The final status shows both in `idle`.
- `verify_learning.py` checks documentation, scripts, examples and tests. Expect `OK` and an empty `errors` list.

The example device settings are intentionally incomplete. Running `python g1.py preflight` separately should exit with code 1. Read the [safety guide](docs/safety.md), [configuration](docs/configuration.md) and [preflight notes](docs/preflight.md) before exploring the optional read-only DDS path. Static checks cannot verify physical motion or stopping behaviour.

## Project structure

| Path | Purpose |
| --- | --- |
| [g1.py](g1.py) and [g1devkit/](g1devkit/) | CLI, adapter contracts, plan runner, loopback simulator and validation |
| [configs/](configs/) | Course catalog, device configuration and command examples |
| [adapters/reference/](adapters/reference/) | Static service examples for source inspection |
| [examples/](examples/) | Standalone labs and a sample task plan |
| [docs/](docs/README.md) | Stage guides, tutorials, design topics and project templates |
| [tests/](tests/) and [tools/](tools/) | Unit and integration tests, course checks and publication checks |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Keep examples offline or on loopback by default. Use the [lesson template](docs/lesson-template.md) for course changes. Describe the behaviour, failure cases and checks in your pull request. Keep device identifiers, credentials and recordings out of commits.

```sh
python tools/verify_learning.py
python tools/check_upload_credentials.py
python tools/check_publication.py
```

## License

[Apache License 2.0](LICENSE). This independent teaching project has no official affiliation with Unitree. The vendor SDK, firmware and speech models are separate. See [third-party notices](third-party-notices/README.md).
