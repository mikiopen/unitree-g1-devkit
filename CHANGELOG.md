# Changelog

This draft follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The proposed first release, **v0.1.0**, covers the history from `77d67f9` through `57bc6c3`. A release date has yet to be set.

## [Unreleased]

### v0.1.0 release notes (draft)

### Added

- Six stage guides, 14 tutorials, design topics and standalone labs for the Unitree G1 learning path. The initial CLI includes configuration checks, static action inspection, a synthetic state reader and a two-device UDP loopback demo (`77d67f9`).
- Device capability, observation, task request and event models. The in-memory reference adapter supports `status` and `echo`, replays cached results for repeated requests and rejects unsupported operations. Try `contract-demo` (`88428da`).
- A sequential `run-task` command with an [example plan](examples/task-plan.json). It validates the plan structure before submitting steps, skips remaining steps on rejection and supports a new JSON report under `.local/reports/` (`5b9d0d0`).

### Changed

- Changed the action inspection schema to `g1devkit/stage-sequence/v1` and renamed `legacy_conversions` to `width_conversions`. The teaching workflow now includes a host-side C protocol check (`88428da`).

### Removed

- Removed the legacy wire format inspector from `g1devkit.protocol` (`88428da`).

### Fixed

- Preserved Chinese text when piping `run-task` output through shells with different encodings by escaping non-ASCII characters in stdout JSON (`57bc6c3`).

### Known limitations

- The in-memory adapter and UDP demo simulate responses. The optional DDS reader requires a compatible Linux environment, device configuration and a separately installed SDK. The supplied baseline deliberately blocks preflight. A passing static check cannot validate motion.
- Plans are limited to 64 KiB and 1–16 steps. Cancellation, parallel execution and recovery remain [design exercises](docs/topics/tasks.md).
- The optional speech example needs Vosk, a local model and a compatible WAV file. The standard checks do not run model inference.

[Unreleased]: https://github.com/mikiopen/unitree-g1-devkit/commits/57bc6c3767812db463fd4c7e67d6a64f98155628
