# dsh-ab 社区发布素材

> 发布前请确认：
> 1. GitHub Pages 已部署成功，下面这些链接能打开：项目主页 `https://znnnnc.github.io/dsh-ab/`、示例报告 `https://znnnnc.github.io/dsh-ab/demo/report.html`。（首次需要在仓库 Settings → Pages → Build and deployment 选择 **GitHub Actions**；`pages.yml` 才会生效。）
> 2. npm 上 `npx dsh-ab --version` 输出 `0.3.0` 或更高。
> 3. 所有数据来自 `examples/real-ab/` 的一次真实运行（`trials: 1`，同一模型）：no-spec 0/1，18.1 s，tokens 199/158（cache 9472），约 ¥0.0014；with-spec 1/1，25.2 s，tokens 240/94（cache 12288），约 ¥0.0009。这是 **1 道题、每边 1 次** 的结果，只说明这道题上的差距，不要包装成普遍结论。
> 4. 帖子里统一口径：**不写「首个 / 最强 / 革命性」**；支持 2 个及以上 variant；检查项只适合能自动判对错的题；codex / claude / cursor 适配器尚未在真实 CLI 上实跑（只用假 CLI 验证过参数与输出解析）；DSH 插件未在本机真实安装验证。

链接速查：

- 仓库：<https://github.com/znnnnc/dsh-ab>
- npm：<https://www.npmjs.com/package/dsh-ab>
- 项目主页（在线）：<https://znnnnc.github.io/dsh-ab/>
- 示例对比卡（在线）：<https://znnnnc.github.io/dsh-ab/demo/report.html>
- 对比卡截图：<https://raw.githubusercontent.com/znnnnc/dsh-ab/master/docs/demo/hero.png>（若仓库默认分支不是 master，请改成实际分支名）

---

## V2EX · 分享创造

**备选标题**（均 ≤ 50 字，任选一个）：

1. 改了 Skill 到底有没有用？我给 Agent 做了个本地 A/B 对比工具
2. dsh-ab：给 Agent 的 Skill 和提示词做 A/B 对比的本地 CLI
3. 别凭感觉调提示词：用 dsh-ab 给 Agent 跑一次对照实验

**正文**（约 850 字）：

改 Skill、调提示词、换模型配置时，最难回答的是：到底变好了没有？聊两次感觉好像好了，其实说明不了什么；用 LLM 当裁判又贵、不可复现。

所以我写了个本地小工具 `dsh-ab`：同一道能自动判对错的题，让 agent 在原配置和改后配置下各跑一遍（各用独立临时文件夹），自动跑测试改卷，输出一张对比卡：通过率、耗时、token、成本估算，和一句结论（candidate 赢 / baseline 赢 / 持平）。

仓库里的示例是真跑出来的：一道 CSV 解析题，只给模糊需求 0/1 通过；多一份写清边界规则的 HINTS.md（相当于一条 Skill）后 1/1 通过。测试文件放在工作区外、agent 跑完才注入，没法偷看。另一道按团队规范审查代码的题也是 0/1 → 1/1。注意这是每边 1 次、1 道题的结果，不代表普遍结论。

特点：

- Node ≥ 22，零第三方依赖，`npx dsh-ab` 直接跑，不上传数据；
- 支持 2 个以上 variant、多轮任务、`doctor` 环境体检、GitHub Action，以及可贴进 PR 评论的 Markdown 表；
- 6 个内置任务包：fix-bug、json-extract、skill-fix、code-review、unit-tests、security-review；
- MIT，84 个单测全过；还能作为 DSH 插件安装，在 DSH 里直接触发。

说实话：只适合能自动判对错的题，写文章还得人看；codex / claude / cursor 适配器只按公开文档写、用假 CLI 验证过，没在真实 CLI 上实跑；`trials: 1` 时一次结果可能只是偶然，报告里会标出来。

仓库：https://github.com/znnnnc/dsh-ab
主页：https://znnnnc.github.io/dsh-ab/
示例报告：https://znnnnc.github.io/dsh-ab/demo/report.html

你平时怎么判断一条 Skill 值不值得留？欢迎拿它跑一次自己的对比，在回复里贴 `ab.yaml` 或对比卡；顺手点个 star 更是感谢。

---

## Reddit · r/LocalLLaMA

**Title**: I built a tiny local CLI to A/B test agent skills and prompts: same task, baseline vs candidate, deterministic checks, one comparison card

**Body**:

Like many of you, I keep tweaking `CLAUDE.md` / skills / prompts and then wondering: did that actually help? Two chats and a gut feeling is not evidence, and LLM-as-a-judge is expensive and not reproducible.

`dsh-ab` turns it into a local experiment: give it a task (prompt + a workspace snapshot + deterministic checks), and it runs the task under two configs — baseline and candidate — each in a fresh temp workspace copy. It scores pass/fail with the checks, aggregates pass rate, average time, token in/out (with a best-effort fallback to DSH session logs) and an optional cost estimate, and prints a table plus a single-file HTML card. Verdict is just: candidate wins / baseline wins / tie.

Real example from the repo (`examples/real-ab/`, one run, `trials: 1`, same model): a CSV-parser task with deliberately ambiguous edge cases. With only a vague prompt: 0/1 pass. With an extra `HINTS.md` spec in the candidate workspace (≈ one skill): 1/1 pass. The test file lives outside the workspace and is injected only after the agent exits. Card: https://znnnnc.github.io/dsh-ab/demo/report.html

What's in 0.3.0:

- zero third-party deps, Node ≥ 22, runs locally, nothing uploaded, MIT;
- adapters: DSH (tested end-to-end), Codex, Claude Code, Cursor (built from their public docs and verified only against fake CLIs — real binaries not installed on my machine), plus a generic `command` adapter;
- multi-turn tasks, repeated trials with a mean±sd / z *heuristic* hint (explicitly not a formal significance test);
- 6 built-in task packs (fix-bug, json-extract, skill-fix, code-review, unit-tests, security-review), GitHub Action, Markdown table output for PR comments;
- 68 unit tests pass.

Honest caveats: that CSV result is one task, one run per side — it shows the gap on *that* task, not a general claim. Only two variants are supported. Checks are deterministic, so it suits file-output tasks; open-ended writing still needs a human.

Repo: https://github.com/znnnnc/dsh-ab · npm: `npx dsh-ab init my-ab` · Landing page: https://znnnnc.github.io/dsh-ab/

I'd love feedback on the task format and what packs would be useful — and if you run an A/B of your own, share the card.

---

## Hacker News · Show HN

**Title**: Show HN: dsh-ab – A/B test an agent's skills or prompts from the CLI

**Text**:

I kept editing skills and system prompts for my coding agent and had no good way to tell whether the edits helped. So I wrote dsh-ab: it runs the same task under a baseline and a candidate config, each in a fresh temp workspace, judges pass/fail with deterministic checks (file exists, contains, JSON field, regex, exit code), and emits a terminal table plus a single-file HTML card with pass rate, time, tokens and an optional cost estimate. Verdict is only candidate / baseline / tie.

Real run in the repo (one task, `trials: 1`, same model): CSV parser with ambiguous edge cases — vague prompt 0/1, prompt plus a `HINTS.md` spec 1/1. Test file is kept outside the workspace and injected after the agent exits.

Node ≥ 22, zero dependencies, `npx dsh-ab init my-ab`. MIT. Works with DSH; Codex/Claude Code/Cursor adapters were written from docs and checked against fake CLIs only. Multi-turn tasks and 6 task packs included. It only supports two variants, and with `trials: 1` one task can flip the verdict — the report says so.

Code: https://github.com/znnnnc/dsh-ab — example card: https://znnnnc.github.io/dsh-ab/demo/report.html — feedback welcome, especially on task config design.

---

## 知乎 / 掘金（长文，两边可共用，按平台微调标题）

**标题**：AI Agent 的 Skill 改了到底有没有用？我写了个本地 A/B 工具来验证

**正文**：

给 coding agent 加 Skill、改提示词、换模型参数，是现在很多人都在做的事。但「改了以后是不是真的变好了」这个问题，通常只能靠感觉回答：多聊两句，好像顺畅了一点，也可能只是运气。

LLM 当裁判有两个问题：贵，而且不可复现。于是我换了个思路：**只测能自动判对错的题**，把「改配置」变成可重复的小实验。

### 它怎么工作

一句话：同一道题，两套配置，各跑一遍，自动改卷，出对比卡。

- 任务 = 提示词 + 工作区快照（fixture）+ 一组确定性检查（文件是否存在、包含文本、JSON 字段、正则、退出码）；
- 每个任务 × 配置 × 重复次数，都在全新的临时工作区副本里独立运行，互不污染；
- 可以对比一套配置（原版 vs 加了 Skill 的版本），也可以对比两个模型或两个工具（Codex / Claude Code / Cursor / DSH / 任意命令）；
- 跑完输出终端对比表、单文件 HTML 对比卡（无脚本、无外链，可离线打开和截图），以及能直接贴进 PR 评论的 Markdown 表格。

### 一个真实数据

仓库里有个可复现的例子：一道 CSV 解析题，故意把常见边界条件写得含糊（空文本、末尾换行、中间空行、引号里的 CRLF 等）。测试文件不在工作区里，agent 跑完才注入，所以 baseline 没法提前看到测试。

同一模型，只跑一次（`trials: 1`）：

| 配置 | 通过 | 平均耗时 | tokens 输入/输出 | 估算成本 |
| --- | --- | --- | --- | --- |
| no-spec（只给模糊需求） | 0/1 | 18.1 s | 199 / 158（cache 9472） | 0.0014 CNY |
| with-spec（多一份 HINTS.md 规格） | 1/1 | 25.2 s | 240 / 94（cache 12288） | 0.0009 CNY |

结论：candidate 更好（+100 pts）。

必须说清楚：这是一道题、每边只跑了一次的结果，它只能说明「这道题上多给规格确实从错 1 条变成全对」，不能外推成普遍规律。所以报告里每次都会带统计提示：`trials=1` 时样本不足，建议 `trials ≥ 3` 且多道题；`trials > 1` 时会给出逐题配对的 mean±sd 与 z 值提示，但它只是启发式提醒，不是严格的显著性检验。

### 0.3 版有什么

- 零第三方依赖，Node.js ≥ 22，`npx dsh-ab init my-ab` 就能开始；
- 6 个任务包：fix-bug、json-extract、skill-fix、code-review、unit-tests、security-review；
- 多轮对话任务：同一会话里依次发多段要求，更接近真实使用；
- 隐藏测试：`hiddenTests` 在 agent 结束后才注入工作区；
- token 与成本：先解析 headless 输出，取不到再回退到 DSH 会话日志；取不到就显示 `-`，不会让运行失败；
- GitHub Action 与 `--format markdown`，可以在 CI 里跑并生成 PR 评论表格；
- MIT 协议，仓库带 68 个单元测试，GitHub Actions 自动跑。

### 局限（先说清）

- 只比较两个方案（baseline / candidate）；
- 只适合能自动判对错的题；开放式写作、主观问答仍需要人评；
- 目前只有 DSH 适配器在本机真实跑通；Codex / Claude Code / Cursor 适配器按公开文档编写，用假 CLI 验证过参数拼装与 JSON 输出解析，尚未在真实 CLI 上实跑，参数有出入可用 `args` 覆盖；
- 隐藏测试只是「跑的时候看不到」，不是安全边界（用户和 agent 在同一台机器上）；
- `trials=1` 时一道题就能翻转结论，请把它当线索而不是定论。

### 链接

- 仓库：https://github.com/znnnnc/dsh-ab
- 在线示例对比卡：https://znnnnc.github.io/dsh-ab/demo/report.html
- 项目主页：https://znnnnc.github.io/dsh-ab/
- 安装：`npx dsh-ab init my-ab`（npm 包 `dsh-ab@0.3.0`）

如果你也在改 Skill 或提示词，欢迎跑一次自己的 A/B，把 `ab.yaml` 或对比卡发在评论区；用得上的话点个 star，issue 和 PR 都很欢迎。

---

## 微博 / 朋友圈（≤140 字）

改 Skill、调提示词到底有没有用？我写了个本地 A/B 小工具 dsh-ab：同题两套配置各跑一遍，自动判对错出对比卡。真实测试：模糊需求 0/1，多给规格 1/1。零依赖，npx dsh-ab init 可用。https://github.com/znnnnc/dsh-ab

（正文 108 字，含链接整条 140 字，刚好在 140 以内；发微博时链接会按平台规则另算，朋友圈可直接用。）

---

## 发布节奏建议

1. 先确认 Pages 已上线，再发 V2EX 和知乎/掘金（链接能打开最重要）。
2. 隔几个小时发 Reddit 与 HN；HN 的 Show HN 请直接发标题 + 文本，不要同时贴大段推广。
3. 有人回复时优先问「你的场景/配置长什么样」，有 bug 就记 issue；不要在回复里反复刷 star。
4. 如果有人在 issue 里贴了自己的 ab.yaml，可以挑一个加进 `examples/` 或做成任务包。
