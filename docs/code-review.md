# Code review for the v0.1.0 draft

Scope is the public tree at `57bc6c3`. Line numbers refer to that revision. These are review findings and proposed follow-ups. The accompanying tests cover supported behaviour. No hardware or external service was involved.

## High

1. **Preflight can report a stale port as a match.** [g1devkit/preflight.py, lines 12–19](../g1devkit/preflight.py#L12-L19) keeps the old literal when a later assignment cannot be evaluated. [Lines 62–68](../g1devkit/preflight.py#L62-L68) then report a pass. With an otherwise matching fixture, appending `UDP_RECV_PORT = int("3000")` to a copy of the subscriber left the reported port at 2006 and `offline_checks_passed` true. Invalidate ambiguous constants and mark the check blocked. Test a second assignment that is dynamic as well as a single literal. This affects static review evidence only.

## Medium

2. **Replay equality conflates JSON types.** [g1devkit/adapter.py, lines 243–248](../g1devkit/adapter.py#L243-L248) uses Python equality on dataclasses. Reusing an ID with the same timestamps and changing a parameter from `1` to `true` returns the cached event. Compare a canonical JSON representation that preserves type distinctions. Keep key ordering irrelevant.
3. **Request creation silently replaces invalid values.** [g1devkit/adapter.py, lines 149–155](../g1devkit/adapter.py#L149-L155) treats an explicit empty ID like an omitted ID and converts `False` and `[]` into an empty parameter object. Default only when the argument is `None`. This affects Python callers. The file runner checks the parameter type separately at [g1devkit/task.py, lines 44–48](../g1devkit/task.py#L44-L48).
4. **A capability can change after validation.** [g1devkit/adapter.py, lines 72–88](../g1devkit/adapter.py#L72-L88) accepts a list of operations even though the contract says tuple. Clearing the caller's list changes `to_dict()` to report no operations. Require a tuple or defensively copy an allowed sequence before validating. Reject bare strings.
5. **A GUI request blocks the Tk event loop.** [g1devkit/gui.py, lines 16–22](../g1devkit/gui.py#L16-L22) waits synchronously for both peers. [g1devkit/runtime.py, lines 41–42, 55 and 81–95](../g1devkit/runtime.py#L81-L95) filters out the other device on a targeted request, so the callback waits for the timeout even after a valid answer. For this fixed demo, send targeted requests only to the selected endpoint and move waiting off the UI thread.

## Low

6. **The schema version accepts the wrong types.** [g1devkit/config.py, lines 11–15](../g1devkit/config.py#L11-L15) accepts `true` and `1.0` because both compare equal to `1` in Python. Require an integer type as well as the supported value.
7. **Empty WAV files produce a traceback.** [examples/08-audio-demo/audio_file.py, lines 10–15 and 42–46](../examples/08-audio-demo/audio_file.py#L42-L46) handles `wave.Error` and `OSError`. On Python 3.12 an empty file raised `EOFError`. Catch it alongside the existing errors and test the CLI diagnostic.
8. **Lesson authoring instructions disagree.** [CONTRIBUTING.md, lines 11–21](../CONTRIBUTING.md#L11-L21) lists seven items, including a separate next step. [tools/check_course.py, lines 54–66 and 146–172](../tools/check_course.py#L146-L172) requires six exact headings with navigation inside verification. Point authors directly to the [template](lesson-template.md) and use the same six names.
9. **Publication documentation attributes the IP check to the wrong script.** [docs/validation.md, line 11](validation.md#L11) assigns public IP detection to `check_publication.py`. [tools/check_publication.py, lines 28–40](../tools/check_publication.py#L28-L40) checks paths, artifact names and email. The global IPv4 check lives in [tools/check_upload_credentials.py, lines 55–61](../tools/check_upload_credentials.py#L55-L61). Update the description and continue running both checks.

## Scope of the claims

The Chinese README describes cancellation as a learning outcome. The [task topic](topics/tasks.md) identifies it as an extension. [g1devkit/task.py, lines 55–79](../g1devkit/task.py#L55-L79) implements sequential submission and skipping. The English README and draft notes distinguish the two. No API deprecation is established by the checked-in code or tests.
