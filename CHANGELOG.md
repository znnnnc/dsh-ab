# Changelog

All notable changes to `dsh-ab` are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-19

### Added

- **Platform adapters**: `codex`, `claude`, `cursor` alongside `dsh` and `command`. Every variant may set its own `platform`, `model`, `command` and `args`, so a single A/B can compare two different tools or models on the same tasks.
- **Built-in task packs** (`packs/`): `fix-bug`, `json-extract`, `skill-fix`, and `code-review` — each ships an `ab.yaml`, a fixture, a reference `solution/` and tests that prove the raw fixture fails while the reference solution passes.
- **Token & cost statistics**: usage is parsed from headless output (stdout/stderr) first and falls back to DSH session logs for `adapter.type: dsh`; optional `pricing` block estimates cost per 1M tokens (input / output / cache hit). Missing metrics show `-` and never fail a run.
- **Post-run hidden tests** (`hiddenTests` / `postRunFiles`): test files kept outside the fixture are copied into the temporary workspace only after the agent finishes and before checks run, so the baseline cannot read them during its run.
- **Real comparison example** `examples/real-ab/`: same model, one CSV-parser task with ambiguous edge cases; the candidate workspace additionally contains a `HINTS.md` spec (equivalent to one Skill) and the hidden tests are injected post-run.
- **English README** (`README.en.md`).
- **Publish tooling**: `scripts/publish.mjs` (dependency-free pack + npm registry PUT, `--dry-run` supported) and `publish.cmd` (double-click helper that prompts for an npm access token without saving it).
- `docs/DISCUSSION-POST.md`: bilingual discussion post announcing the project, with placeholders for the real comparison numbers.
- Tests for usage extraction and session fallback, adapter command assembly, post-run hidden-test injection, and all built-in packs.

### Changed

- `dsh-ab validate` now also checks that `hiddenTests` / `postRunFiles` source files exist and that their destinations stay inside the workspace, and prints the `postRunFiles` count per task.
- README quick start uses the published `npx dsh-ab ...` commands; `CHANGELOG.md` is included in the npm package.
- DSH adapter verified end-to-end with real headless runs (pass rate, duration, token usage via session-log fallback).

## [0.1.0] - 2026-12-19

### Added

- Initial release: local A/B comparison CLI for agent skills, presets and configs.
- `init` / `validate` / `run` / `packs` commands; single-file zero-dependency YAML subset parser.
- Deterministic checks: `file_exists`, `file_absent`, `contains`, `not_contains`, `regex`, `json_field`, `exit_code`, all confined to a fresh temporary workspace copy.
- Variants: `dsh` (headless) and `command` adapters; per-variant `files` and `env` injection; `trials` and `timeoutMs`.
- Terminal comparison table and a single-file, no-script HTML comparison card (`ab-report.html`) with pass rate, per-task change, duration, token usage and verdict.
- Minimal task template and tests; MIT license.
