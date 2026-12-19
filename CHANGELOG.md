# Changelog

All notable changes to `dsh-ab` are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.5.0] - 2026-12-19

### Added

- **Out-of-the-box `examples/skill-ab`**: when `DSH_HOME` is not explicitly set, dsh-ab now generates a self-contained headless profile under `.dsh-ab/` (provider `deepseek-official`, model `deepseek-flash`, key read only from `DEEPSEEK_API_KEY`), so cloning the repo, setting the key and running `validate` / `doctor` / `run` is enough — no prior DSH login or local profile required. An explicit `DSH_HOME` is respected and never overwritten.
- **`src/dsh-cli.js`**: DSH CLI lookup order `DSH_AB_DSH_CMD` → `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` → `dsh` on `PATH` → auto-detected Windows desktop install, with a one-line setup hint when nothing is found (no stack trace).
- **`doctor`** now reports whether the DSH CLI was found, where the profile comes from (self-generated `.dsh-ab` or user `DSH_HOME`) and whether the key is set.

### Changed

- **Faster failure before spending**: the dsh adapter and `doctor` preflight the target profile (isolated `deepseek-account` home or missing key fail immediately with `ACCOUNT_SIGN_IN_REQUIRED` / `MISSING_CREDENTIAL` and two fix paths) and timeouts kill the whole process tree.
- README / README.en / `examples/skill-ab/README.md` updated to the clone → set key → three commands flow; `.gitignore` ignores `.dsh-ab/`.
- DSH plugin registers its skill with `source: 'runtime'`.

### Fixed

- YAML block scalars (`|`) keep blank lines, `---` markers and `#` characters literally, so inline skill frontmatter is no longer eaten.
- New tests: `tests/out-of-box.test.js`, `tests/preflight.test.js`, `tests/skill-ab.test.js` (15 files, 103 tests).

## [0.4.0] - 2026-12-19

### Added

- **Multi-variant comparison**: `variants` now accepts 2 or more entries (`[baseline, candidate, ...extra]`). The baseline is always the first; every other variant is a challenger, and the verdict picks the challenger with the largest pass-rate gain over the baseline (`RESULT: <id> wins (+N pts)` / `baseline wins` / `tie`; the pts value is always best challenger − baseline). Terminal, Markdown and HTML reports grow one column per variant; the 2-variant output format is unchanged.
- **Adapter & model in reports**: variant tables in the terminal, Markdown and HTML report now show each variant's adapter (`platform` / `adapter.type`, default `dsh`) and model (`variant.model` → `adapter.model` → `adapter.modelName`, `-` when absent), so cross-platform mixed runs are readable at a glance.
- **`dsh-ab doctor [ab.yaml]`**: local environment check with no model calls. Reports the Node version (≥ 22 required), whether `dsh` / `codex` / `claude` / `cursor-agent` are available (PATH scan incl. Windows `PATHEXT`, plus the `DSH_AB_*_CMD` / `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` overrides), and validates the config if one is given or `./ab.yaml` exists. Exits non-zero when Node is too old or a config is missing / invalid.
- **Zero-cost `init` template**: `dsh-ab init` now generates a `command`-adapter demo — baseline is an `echo` placeholder (0/2), candidate is `node write.js` (2/2) — so `init` → `validate` → `run` produces a full comparison card without calling any model or external CLI. `init` also skips stale `ab-report.html` / `ab-report.md` files and documents how to switch `adapter.type` to a real agent.
- `tests/v04.test.js` (10 tests) covering 3-variant compare/report, `variantMeta`, `doctor`, `PATH`/`PATHEXT` detection and the zero-cost `init` flow.

### Changed

- `compare()` accepts 2+ variant summaries (baseline first); `normalizeConfig` requires at least 2 distinct variant ids.
- README / README.en: zero-cost quick start, `doctor` docs, multi-variant and adapter/model sections, updated tests (11 files, 78 tests) and limitations; language switch made prominent at the top of both files; `docs/index.html` gains an English summary section and updated quick start.
- `docs/GITHUB-ACTION.md` uses `@v0.4.0` and documents multi-variant cards and the zero-cost template.

## [0.3.0] - 2026-12-19

### Added

- **Multi-turn tasks**: a task can declare `conversation: [ {prompt}, ... ]` instead of `prompt`; turns are sent in order to the same workspace and the same agent session (dsh `--session-id`, claude `--continue`, codex `exec resume --last`), stop at the first failed turn, and sum duration / token usage across turns. `cursor` fails clearly on multi-turn tasks. `validate` rejects empty conversations and tasks that set both `prompt` and `conversation`.
- **Repeated trials & statistics hint**: with `trials > 1`, terminal / HTML / Markdown reports print per-task paired mean±sd and a z-based hint ("sample too small" / "unlikely to be pure noise" / "not significant"), explicitly labeled heuristic rather than a formal significance test; `trials = 1` still prints a sample-size reminder.
- **Markdown output**: `run --format html|markdown|both` and `--out <path>`; markdown output is a GFM block (tables, verdict, statistics hint) ready to paste into a PR comment or job summary.
- **GitHub Action**: composite `action.yml` at repo root running the repo's source with `node src/cli.js run` (no install step), writing Markdown to the job summary and exposing `report-path` / `markdown-path` outputs; example workflow `.github/workflows/ci.yml`; usage doc `docs/GITHUB-ACTION.md`.
- **Two new task packs**: `unit-tests` (write unit tests for `slugify()` per `TESTING.md`, `node --test` must pass) and `security-review` (review `handlers.js` for four vulnerability classes against an injected security-review Skill, write `security-report.md`).
- **Fake-CLI end-to-end tests** for `codex` / `claude` / `cursor` (documented headless flags, JSON / JSONL output and usage parsing, `--continue` / `resume --last` continuation, quoting, failure handling) plus fake `dsh` multi-turn `--session-id` continuation — the real CLIs were not installed on the dev machine.
- `tests/v03.test.js` (multi-turn, statistics hint, markdown report) and `tests/cli-agents.test.js`.

### Changed

- DSH adapter adds `--json` on the first turn of a multi-turn task to capture `sessionId`.
- README / README.en: adapter table with multi-turn continuation and env-var overrides, multi-turn & trials docs, output formats / CI section, six packs, updated test list and limitations.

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
