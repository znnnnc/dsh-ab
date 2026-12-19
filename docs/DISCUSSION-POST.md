# Discussion post — dsh-ab 0.2.0

> 给驯鹿发的 Discussion 回复/更新帖用的中英文案。发布前把 `{{...}}` 占位替换成真实数据，再删掉本行和下面的占位说明。
>
> 占位清单（来自 `examples/real-ab/` 的一次真实运行，`trials: 1`）：
> `DeepSeek Harness headless 默认模型` 模型名（如 deepseek-chat / 你实际用的模型）、`0/1`/`1/1` 通过数（形如 `0/1`、`1/1`）、`18136`/`25191` 平均耗时 ms、`199/158 (cache 9472)`/`240/94 (cache 12288)` token 输入/输出、`RESULT: candidate wins (+100 pts)` 终端结论行（如 `RESULT: candidate wins (+100 pts)`）、`examples/real-ab/ab-report.html` 报告文件相对路径、`` 对比卡截图上传后的 URL、`尚未发布到 npm，请先从仓库用 node src/cli.js 运行；发布后改为 npx dsh-ab` npm 状态（如 `已发布，npx dsh-ab 即可用` 或 `即将发布`）。

## 中文

**dsh-ab：改了 Agent 的 Skill / 提示词 / 配置，到底变好了没有？跑一遍 A/B，看一张卡。**

做 Agent 时最常见的争论是「我加了这个 Skill / 改了这段提示词，是不是更好了」。凭感觉看两次对话说明不了问题；LLM 当裁判又贵、不可复现。`dsh-ab` 把它变成可重复的本地实验：

- 同一个任务（提示词 + 工作区快照 + 确定性检查），在 baseline / candidate 两套配置下各跑一遍；
- 每个 task × variant × trial 都在全新临时工作区里起独立进程，互不污染；
- 输出终端对比表 + 单文件 HTML 对比卡：通过率、平均耗时、token 输入/输出、成本估算（可选单价）；结论只有三种：candidate 更好 / baseline 更好 / 持平。

### 真实对比示例（0.2.0 新增）

`examples/real-ab/` 是一次可复现的真实对比：同一个模型（`DeepSeek Harness headless 默认模型`）、一道边界有歧义的 CSV 解析题，**测试文件放在工作区之外，agent 跑完后才注入再检查**，所以 baseline 没法提前读测试；candidate 的工作区里多一份 `HINTS.md` 规格（相当于加了一条 Skill）。

这次运行结果（`trials: 1`）：

| variant | pass | avg ms | tokens in/out |
|---|---|---|---|
| no-spec（baseline） | 0/1 | 18136 | 199/158 (cache 9472) |
| with-spec（candidate） | 1/1 | 25191 | 240/94 (cache 12288) |

`RESULT: candidate wins (+100 pts)`

对比卡截图：``（本地报告：`examples/real-ab/ab-report.html`，单文件无外链，双击即可打开）。

### 0.2.0 新增了什么

- **平台适配器**：`dsh`（实测）、`codex`、`claude`、`cursor`、`command`；每个 variant 可单独指定 `platform` / `model` / `args`，同一套任务可以跨平台比。
- **四个内置任务包**：`fix-bug`、`json-extract`、`skill-fix`、`code-review`（按一份团队审查 Skill 逐条审代码，规范只注入 candidate），各带 fixture、参考解和测试。
- **隐藏测试**：`hiddenTests` / `postRunFiles`，测试在 agent 结束后才注入工作区。
- **token 与成本统计**：从 headless 输出解析 usage，取不到时回退到 DSH 会话日志；可选 `pricing` 按每 1M token 估算成本（取不到显示 `-`，不会失败）。
- 其他：英文 README、`CHANGELOG.md`、`publish.cmd` / `scripts/publish.mjs`（无 npm CLI 也能打包发布）。

### 怎么跑

npm 状态：尚未发布到 npm，请先从仓库用 node src/cli.js 运行；发布后改为 npx dsh-ab。

```bash
npx dsh-ab init my-ab            # 生成示例配置和两个小任务
npx dsh-ab validate my-ab/ab.yaml  # 校验配置，不调用模型
npx dsh-ab run my-ab/ab.yaml       # 运行（会真实调用模型，先保持 trials: 1）
```

用内置任务包：`npx dsh-ab init --pack code-review my-review-ab`。从仓库直接跑：`node src/cli.js run examples/real-ab/ab.yaml`。

### 局限（先说清）

- npm 包：尚未发布到 npm，请先从仓库用 node src/cli.js 运行；发布后改为 npx dsh-ab；没发布前请从仓库用 `node src/cli.js`。
- 只有 `dsh` adapter 在本机真实跑通过；`codex` / `claude` / `cursor` 的命令与参数按公开文档编写，**尚未在对应 CLI 上实测**，有出入时用 `args` 覆盖即可。
- 只支持两个 variant（baseline / candidate），不做显著性检验；`trials: 1` 时一个任务的差异就可能翻转结论。
- 检查项是确定性的，适合文件产出类任务；开放式回答质量仍需人工评审。
- 隐藏测试只是「跑的过程中看不到」，不是安全边界：用户和 agent 在同一台机器上。
- token 解析与 DSH 会话日志字段名可能随版本变化，取不到时显示 `-`。

### 邀请试用

如果你也在改 Skill / 提示词 / 模型配置，欢迎拿它跑一次自己的 A/B：issue 里贴出你的 `ab.yaml` 或对比卡都可以。用得上的话点个 star，问题、任务包、适配器 PR 都欢迎。

---

## English

**dsh-ab: you changed an agent's Skill / prompt / config — did it actually get better? Run an A/B and look at one card.**

The most common argument while tuning an agent is "I added this Skill / changed this prompt — is it better now?". Two conversations and a gut feeling don't answer it; LLM-as-a-judge is costly and not reproducible. `dsh-ab` turns it into a repeatable local experiment:

- the same task (prompt + workspace snapshot + deterministic checks) runs under two configs, baseline and candidate;
- every task × variant × trial runs in a fresh temporary workspace copy in its own process, with no cross-contamination;
- the output is a terminal comparison table plus a single-file HTML comparison card: pass rate, average duration, token in/out, optional cost estimate, and one of three verdicts: candidate wins / baseline wins / tie.

### Real comparison example (new in 0.2.0)

`examples/real-ab/` is a reproducible real comparison: the same model (`DeepSeek Harness headless 默认模型`), one CSV-parser task whose edge cases are deliberately ambiguous, and **the test file lives outside the workspace and is injected only after the agent finishes**. The baseline therefore cannot read the tests during its run; the candidate workspace additionally contains a `HINTS.md` spec (equivalent to adding one Skill).

Result of this run (`trials: 1`):

| variant | pass | avg ms | tokens in/out |
|---|---|---|---|
| no-spec (baseline) | 0/1 | 18136 | 199/158 (cache 9472) |
| with-spec (candidate) | 1/1 | 25191 | 240/94 (cache 12288) |

`RESULT: candidate wins (+100 pts)`

Comparison card: `` (local report: `examples/real-ab/ab-report.html`, single file, no external links, open it directly).

### What's new in 0.2.0

- **Platform adapters**: `dsh` (tested end-to-end), `codex`, `claude`, `cursor`, `command`; each variant can set its own `platform` / `model` / `args`, so one task set can compare across tools.
- **Four built-in task packs**: `fix-bug`, `json-extract`, `skill-fix`, `code-review` (review code against a team review Skill; the spec is injected into the candidate only), each with a fixture, reference solution and tests.
- **Hidden tests**: `hiddenTests` / `postRunFiles` copy test files into the workspace only after the agent finishes.
- **Token & cost stats**: usage parsed from headless output, falling back to DSH session logs; an optional `pricing` block estimates cost per 1M tokens (missing metrics show `-` and never fail the run).
- Also: English README, `CHANGELOG.md`, and `publish.cmd` / `scripts/publish.mjs` (pack and publish without the npm CLI).

### How to run

npm status: 尚未发布到 npm，请先从仓库用 node src/cli.js 运行；发布后改为 npx dsh-ab.

```bash
npx dsh-ab init my-ab              # generate a sample config and two small tasks
npx dsh-ab validate my-ab/ab.yaml  # validate the config; no model calls
npx dsh-ab run my-ab/ab.yaml       # run (calls real models; keep trials: 1 at first)
```

With a built-in pack: `npx dsh-ab init --pack code-review my-review-ab`. From the repo: `node src/cli.js run examples/real-ab/ab.yaml`.

### Limitations (read first)

- npm package: 尚未发布到 npm，请先从仓库用 node src/cli.js 运行；发布后改为 npx dsh-ab; until then run `node src/cli.js` from the repo.
- Only the `dsh` adapter has been run end-to-end on a real machine; the `codex` / `claude` / `cursor` commands and flags are written from public docs and **have not been tested against those CLIs** — override with `args` if a flag differs.
- Only two variants (baseline / candidate) and no significance testing; with `trials: 1` a single task can flip the verdict.
- Checks are deterministic and suit file-output tasks; open-ended answer quality still needs human review.
- Hidden tests only mean "the agent cannot see them during the run" — not a security boundary (the user and the agent share the machine).
- Token parsing and DSH session-log field names may change between versions; missing metrics show `-`.

### Try it

If you also tune Skills, prompts or model configs, run one A/B of your own and share the `ab.yaml` or comparison card in the comments. A star helps if it is useful; issues, task packs and adapter PRs are all welcome.
