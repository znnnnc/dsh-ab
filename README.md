# dsh-ab

[![npm](https://img.shields.io/npm/v/dsh-ab)](https://www.npmjs.com/package/dsh-ab)
[![CI](https://github.com/znnnnc/dsh-ab/actions/workflows/ci.yml/badge.svg)](https://github.com/znnnnc/dsh-ab/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**中文** | [English](README.en.md) · [在线示例报告](https://znnnnc.github.io/dsh-ab/demo/report.html) · [项目主页](https://znnnnc.github.io/dsh-ab/)

**改了 Agent 的 Skill / 预设 / 配置，到底变好了没有？跑一遍 A/B，看一张卡。**

`dsh-ab` 是一个本地 CLI：同一组任务，在两套配置（baseline / candidate）下各跑一遍，用确定性检查判通过率，输出终端对比表 + 单文件 HTML 对比卡 + 可直接贴进 PR 的 Markdown 表格。支持 DSH、Codex、Claude Code、Cursor 与任意命令行 Agent；零第三方依赖，不用 LLM 当裁判，不上传数据。

![dsh-ab 真实对比卡：no-spec 0/1 通过，with-spec 1/1 通过，candidate 更好 +100 pts](docs/demo/hero.png)

## 一分钟看懂

你给 AI 编程助手加了一条 Skill 或改了一段提示词，它到底变聪明了没有？凭感觉聊两句不算数。`dsh-ab` 帮你做一次对比实验：准备一道能自动判对错的小考题（比如写一个处理 CSV 的函数），让 AI 分别在「原来的配置」和「改后的配置」下各做一遍，自动跑测试改卷，再算耗时、token 和花费，最后给你一张对比卡和一句结论：改后更好 / 原来更好 / 打平。

一次真实结果：同一道 CSVParser 题，只给一句模糊要求时 12 个用例错 1 个（0/1 通过）；多给一份写清边界规则的说明（相当于一条 Skill）后全对（1/1 通过）。[点开这次运行的完整对比卡 →](https://znnnnc.github.io/dsh-ab/demo/report.html)

它不是什么：不是聊天机器人，也不是模型排行榜；只适合能自动判对错的题（写函数、修 bug、按规则审代码），写文章这类仍需人看。

**30 秒看到效果**（不调模型、不花钱，零成本演示）：

```bash
git clone https://github.com/znnnnc/dsh-ab && cd dsh-ab
node src/cli.js run examples/command-demo/ab.yaml   # 生成 ab-report.html + ab-report.md
```

**用真实模型跑你自己的 A/B**（Node.js ≥ 22）：

```bash
npx dsh-ab init my-ab              # 生成 ab.yaml 和 2 个小任务（零成本 command 示例）
npx dsh-ab validate my-ab/ab.yaml  # 校验配置，不调用模型
npx dsh-ab run my-ab/ab.yaml       # 直接跑通零成本示例；换成真实模型见下方「快速开始」
npx dsh-ab doctor my-ab/ab.yaml    # 检查本机 Node 与可用的 Agent CLI，不调用模型
npx dsh-ab packs                   # 查看 6 个内置任务包（fix-bug、code-review、security-review 等）
```

## 它解决什么

优化 Agent 时最常见的争论是「我改了这个提示词/技能，是不是更好了」。凭感觉看两次对话说明不了问题。`dsh-ab` 把这件事变成可重复的实验：

- 每个 task = 一个提示词 + 一个工作区快照（fixture）+ 一组确定性检查（文件存在、包含文本、JSON 字段、正则、退出码）
- 每个 variant = 一套配置差异的声明（DSH profile，或环境变量 / 文件注入，或任意命令）
- 每个 task × variant × trial 都在**全新的临时工作区副本**里启动一个独立进程，互不污染
- 结果聚合成通过率、平均耗时、token 用量（有则统计，无则留空），并给出结论：candidate 更好 / baseline 更好 / 持平（及逐任务变好、变差、持平）

只回答两件事：**改了这一行，成功率高了吗？贵了多少？**

## 要求

- Node.js ≥ 22
- 零第三方依赖（自带的 YAML 子集解析器，无 npm install 步骤）

## 快速开始

从 npm 使用（0.2.0 起，发布后无需 clone）：

```bash
npx dsh-ab init my-ab
npx dsh-ab validate my-ab/ab.yaml
npx dsh-ab run my-ab/ab.yaml       # 零成本示例：不调用模型，立刻出对比卡
npx dsh-ab doctor my-ab/ab.yaml    # 检查本机 Node ≥ 22 与可用的 Agent CLI
```

在仓库里直接运行（无需 install）：

```bash
# 1) 生成示例配置 ab.yaml 和两个小任务（command adapter，零成本）
node src/cli.js init my-ab

# 2) 先校验配置（不调用模型，打印将启动多少次调用）
node src/cli.js validate my-ab/ab.yaml

# 3) 运行零成本示例：不调用模型，立刻出对比表 + ab-report.html + ab-report.md
node src/cli.js run my-ab/ab.yaml

# 4) 体检本机环境（Node 版本、dsh / codex / claude / cursor-agent 是否在 PATH，不调用模型）
node src/cli.js doctor my-ab/ab.yaml
```

> 在 npm 包发布之前（或想用仓库最新代码时），请用 `node src/cli.js ...` 的写法。版本变更见 [CHANGELOG.md](CHANGELOG.md)。

**换成真实模型**：`init` 生成的 `ab.yaml` 默认是 `adapter.type: command`，candidate 用 `node write.js` 真的把两道题做对，跑完就能看到 `candidate 2/2 vs baseline 0/2` 的对比卡。要测真实 Agent，把 `adapter.type` 改成 `dsh` / `codex` / `claude` / `cursor`（或给每个 variant 写 `platform`），把 `trials` 先保持 1，再 `validate` → `doctor` → `run`。`doctor` 只做本地检查：显式传入的配置文件不存在、YAML 非法、Node < 22 都会以非 0 退出；`command` 类型不需要任何外部 CLI。

想要一个「baseline 与 candidate 真的有差别」的真实模型示例，见 [`examples/real-ab/`](examples/real-ab/README.md)：同一模型、一道边界有歧义的 CSV 解析题，candidate 的工作区里多一份 `HINTS.md` 规格（相当于加了一条 Skill），测试藏在 `hidden/` 里、跑完才注入工作区；预期 candidate 通过率更高。

第二个真实例子是 `packs/code-review/`：让 Agent 按团队审查 Skill 逐条审查一段有 6 类问题的代码。没有 Skill 时 **0/1 通过**（25.2 秒，251/167 token），有 Skill 时 **1/1 通过**（9.8 秒，158/35 token），`candidate wins (+100 pts)`——多一条 Skill 不仅全对，还更快更省。对比卡截图：

![code-review 对比卡](docs/demo/code-review.png)

在线报告：[docs/demo/code-review-report.html](https://znnnnc.github.io/dsh-ab/demo/code-review-report.html)

运行结束后终端打印对比表并写出 `ab-report.html`（单文件、无外链、无脚本，可直接双击打开或截图分享），`--format both` 时还会写出可直接贴 PR 的 `ab-report.md`。

`init` 生成的两个任务：改一个 JSON 字段（`json-version`）、文本替换 `TODO → DONE`（`todo-to-done`）。baseline 是一条 `echo` 占位命令（0/2 通过），candidate 是 `node write.js`（2/2 通过），所以不调模型也能看到完整的对比卡——它演示的是数据流与报告，不是真实模型能力。

### 用真实 DSH 跑（重要）

`adapter.type: dsh` 会用 `--profile <profile>` 启动本机的 `dsh`。**不要**在隔离/自定义 `DSH_HOME` 里使用 `deepseek-account` provider：这个 home 里没有登录态，`dsh` 会报 `ACCOUNT_SIGN_IN_REQUIRED` 或一直等到超时（真实踩过：一次跑了 9 分多钟、烧了 ¥0.58 才失败）。对的两条路：

1. **自带 home + API key（默认，开箱即用）**：不用设置 `DSH_HOME`。`run` / `doctor` 会在 `ab.yaml` 同目录生成 `.dsh-ab/profiles/headless/`（`cordis.patch.yml` 用 `provider: deepseek-official`、`model: deepseek-flash`，key 只从 `DEEPSEEK_API_KEY` 读取；`package.json` 声明 `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-headless`），已有文件不覆盖。你只要设置 `DEEPSEEK_API_KEY` 就能跑，不依赖 `~/.dsh` 里已有 profile 或登录态。
2. **复用真实已登录的 DSH home**：显式设置 `DSH_HOME` 指向真实的 `~/.dsh`，`dsh` 会用你已经登录的账号态（此时不会生成 `.dsh-ab`）。

`dsh` 从哪来：按 `DSH_AB_DSH_CMD` → `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` → PATH 上的 `dsh` → Windows 桌面版（自动探测 `%LOCALAPPDATA%\Programs\DeepSeek Harness\...`）的顺序查找；都没有时给出一行可照做的安装/配置提示，不抛堆栈。`doctor` 会直接告诉你三件事：DSH CLI 找到没、profile 是哪来的（自带 / 用户 DSH_HOME / 默认）、key 有没有。

`dsh-ab` 会在启动前预检（`doctor` 也会显示）：

- profile 的有效 provider 是 `deepseek-account`，但当前是隔离/自定义 `DSH_HOME`（或没有登录凭据）→ 立即报错并给出上面两条修复建议，不启动子进程；
- provider 是 `deepseek-official`，但既没有 `DEEPSEEK_API_KEY` 也没有已保存的凭据（`MISSING_CREDENTIAL`）→ 同样立即报错；
- provider 无法识别（例如用别的厂商）→ 不拦截，按原样运行。

预检失败时 `run` 以非 0 退出、`doctor` 也以非 0 退出；确认要跳过可设 `DSH_AB_SKIP_PREFLIGHT=1`。子进程超时会杀掉整棵进程树，不再让孤儿进程继续占着。

一个只对比「加不加 Skill」的干净示例见 [`examples/skill-ab/`](examples/skill-ab/README.md)：baseline 没有 Skill，candidate 多一份 DSH 项目级 Skill `.dsh/skills/ab-skill/SKILL.md`，题目按约定实现 `formatBytes(n)`，13 条隐藏断言跑完才注入。

**第一次用（clone 后）**：

```bash
node src/cli.js validate examples/skill-ab/ab.yaml   # 不花钱
export DEEPSEEK_API_KEY=sk-...                       # PowerShell: $env:DEEPSEEK_API_KEY = "sk-..."
node src/cli.js doctor examples/skill-ab/ab.yaml     # 告诉你 CLI / profile / key 三件事
node src/cli.js run examples/skill-ab/ab.yaml        # 真实调用 2 次，会花 token
```

不需要先登录 DSH 账号，不需要 `~/.dsh` 里有 profile，也不需要手动建 profile。

没 key 时可用假 dsh 零成本自测（详见示例 README）：把 `DSH_NODE_EXECUTABLE` 指向 node、`DSH_INSTALL_DIR` 指向 `examples/skill-ab/fake-dsh`、`DEEPSEEK_API_KEY=sk-fake` 再 `run`（不用设 `DSH_HOME`，会自动用 `.dsh-ab`），结果是 `baseline 0/1`、`candidate 1/1`。

### 在 DSH 里使用（插件）

[`dsh-plugin/`](dsh-plugin/README.md) 是一个 Host-only 的 DSH 插件（`dsh-ab-plugin`）：注册名为 `dsh-ab` 的 Skill，装好后在 DSH 里输入 `/dsh-ab`，或直接说「用 dsh-ab 对比一下加了这条 Skill 有没有用」，agent 就会按 Skill 走 `doctor` → `init` → `validate` → `run`。

- 安装：DSH → Plugins → 添加插件 → 填 `dsh-plugin` 目录的绝对路径（或让 agent 用 `plugin_manager` 的 `install_bundle`，`target` 为该目录）。插件未发布到 npm。
- 插件只注册 Skill，不改其它配置、不联网；CLI 优先用本仓库的 `src/cli.js`，可用环境变量 `DSH_AB_CLI` 覆盖，找不到时退回 `npx dsh-ab`。
- 验证状态：manifest、`cordis.patch.yml`、locale 与 Skill 注册有单测覆盖；**没有**在本机真实安装进 DSH profile，插件列表显示与 `/dsh-ab` 调用未端到端验证。

## 配置说明（ab.yaml）

```yaml
adapter:
  type: dsh          # dsh | codex | claude | cursor | command
  profile: headless
trials: 1
timeoutMs: 180000
tasks:
  - id: json-version
    prompt: "在 input.json 中把 version 字段从 1.0.0 改成 2.0.0，并把结果写到 out/result.json（保持 JSON 格式，其他字段不变）。"
    fixture: fixtures/json-task        # 相对 ab.yaml 所在的目录
    checks:
      - type: file_exists
        path: out/result.json
      - type: json_field
        path: out/result.json
        field: version
        equals: "2.0.0"
variants:
  - id: baseline
    profile: headless
  - id: candidate
    profile: headless
    env: { DSH_AB_VARIANT: candidate }
    files:
      - path: .dsh-ab/variant.md
        content: "candidate variant marker"
```

### 支持的检查

| type | 字段 | 通过条件 |
|---|---|---|
| `file_exists` / `file_absent` | `path` | 工作区内该文件存在 / 不存在 |
| `contains` / `not_contains` | `path`, `text` | 文件内容包含 / 不包含给定文本 |
| `regex` | `path`, `pattern`, `flags?` | 正则匹配文件内容 |
| `json_field` | `path`, `field`, `equals` | 解析 JSON 后按点路径取值（如 `meta.tags`）并与 `equals` 深度相等 |
| `exit_code` | `command`, `equals?`（默认 0）, `timeoutMs?` | 在工作区副本内执行命令并比较退出码 |

路径一律限制在本次运行的临时工作区副本内，`../` 越界会直接判为不通过。

### 事后注入隐藏测试（hiddenTests / postRunFiles）

agent 能直接读工作区里的测试文件——测试放在 fixture 里，等于把答案给了它。把测试文件放到 fixture 之外，在 task 上声明，runner 会**在 agent 跑完之后、执行 checks 之前**才复制进本次临时工作区：

```yaml
tasks:
  - id: csv-parser
    prompt: "实现 parse.js 里的 parseCsv(text)……"
    fixture: fixtures/csv-parser
    hiddenTests:
      - hidden/csv-parser/test.js   # 只放进工作区根目录，叫 test.js
    checks:
      - type: exit_code
        command: "node test.js"
        equals: 0
```

| 字段 | 路径来源 | 放进工作区的位置 |
|---|---|---|
| `hiddenTests` | 相对 `ab.yaml` 所在目录，字符串或字符串数组 | 工作区根目录，保留文件名（`hidden/x/test.js` → `test.js`） |
| `postRunFiles` | 同上，字符串时保持相对路径；或 `{ from, to }` 显式指定 | 字符串：工作区内同相对路径；`to`：指定位置 |

- 两种写法都支持单个字符串或数组；`dsh-ab validate` 会检查文件是否存在、目标是否越出工作区。
- fixture 里不要放测试文件；prompt 里只写需求，不暴露断言。
- 文件缺失或复制失败不会让命令崩溃：该次运行判为不通过，并给出 `post_run_files` 检查详情。
- 隐藏测试只是「agent 运行时看不到」，不是安全边界：用户和 agent 在同一台机器上，别把密钥、评测集当成秘密放进去。

### 平台适配器

`adapter.type` 可选 `dsh`（默认）、`codex`、`claude`、`cursor`、`command`。前三个是内置的 CLI Agent 适配器，默认调用各工具的非交互模式：

| type | 默认命令（argv） | 模型参数 | 多轮续聊 | 命令覆盖环境变量 |
|---|---|---|---|---|
| `codex` | `codex exec --full-auto --skip-git-repo-check --json "<prompt>"` | `-m <model>` | 第 2 轮起 `codex exec resume --last --full-auto --skip-git-repo-check --json [-m <model>] "<prompt>"` | `DSH_AB_CODEX_CMD` |
| `claude` | `claude -p "<prompt>" --permission-mode acceptEdits --output-format json` | `--model <model>` | 第 2 轮起追加 `--continue`，复用同一工作区里的上一个会话 | `DSH_AB_CLAUDE_CMD` |
| `cursor` | `cursor-agent -p "<prompt>" --force --output-format json` | `--model <model>` | 不支持（多轮任务会直接报错，不会悄悄开新会话） | `DSH_AB_CURSOR_CMD` |

- prompt 始终是单个 argv 元素，不经过 shell 拼接（POSIX 直接 spawn；Windows 下经 `cmd` 并逐个加引号）。
- 每个 variant 可单独覆盖：`model`（或顶层 `adapter.model`）→ 自动追加对应模型参数；`command`（可执行文件路径）；`args`（完整替换默认参数数组，支持 `{prompt}`、`{cwd}`、`{model}` 占位符，不含 `{prompt}` 时 prompt 追加在末尾）。自定义 `args` 同样参与多轮续聊：`claude` 追加 `--continue`，`codex` 在 `exec` 后插入 `resume --last`。
- 工具不在 PATH、或想换成自己的封装脚本时，用上表的环境变量或 `command` 指定绝对路径。
- `--full-auto` / `acceptEdits` / `--force` 让 Agent 在**临时工作区副本**里无需交互即可改文件；这些副本每次运行后即删除。
- **输出解析**：`codex` 读 JSONL 事件（`item.completed` 的 `agent_message` 文本 + `turn.completed.usage`，`turn.failed` 视为失败事件）；`claude` 读整段 JSON（`result` / `is_error` + `usage`）；`cursor` 读整段 JSON（`result` + `usage.inputTokens/outputTokens`，兼容 `input_tokens/output_tokens`）。无论输出能否解析，**是否通过只由 checks 决定**；进程非零退出或 `is_error: true` / `turn.failed` 会记录退出码并把 stderr/错误信息带进报告。
- **验证方式**：本仓库的开发机没有安装这三个 CLI，所以适配器的参数拼装、续聊、引号/特殊字符转义、JSON 输出与 usage 解析、失败判定，全部由 `tests/fake-cli/agent.js`（按各 CLI 公开文档格式输出/报错的假 CLI）在 `tests/cli-agents.test.js` 里端到端验证，共 8 个用例。**尚未在真实 codex / claude / cursor-agent 上实跑**；若你的 CLI 版本参数有出入，用 `args` 覆盖即可，不需要改代码。

- `type: dsh`（默认）：对每个 variant 启动 `dsh --profile <profile> "<prompt>"`。profile 优先级：`variant.profile` → 顶层 `adapter.profile` → `headless`。
  - 找不到 `dsh` 命令时，可用环境变量 `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` 指定「用该 node 运行 `<DSH_INSTALL_DIR>/lib/bin.js`」；或用 `DSH_AB_DSH_CMD` 直接指定可执行文件路径。
  - token 先从 headless 输出（stdout/stderr）解析 `usage`，解析不到时回退到 DSH 会话日志（见下文「token 与成本」）。
- `type: command`：平台无关的逃生口。每个 variant 给一条 `command`，作为 shell 命令在临时工作区里执行；prompt 以 `DSH_AB_PROMPT` 环境变量传入（也会替换命令里的 `{prompt}` 占位符），另有 `DSH_AB_TRIAL`、`DSH_AB_VARIANT`、`DSH_AB_WORKSPACE`、`DSH_AB_TURN`（当前轮次，从 0 开始）、`DSH_AB_TURNS`（总轮数）。任何能改文件的 CLI Agent 都可以这样接进来（退出码非 0 不直接判失败，最终以检查结果为准）。

核心层（YAML 解析、任务/检查、评分与对比、报告）与平台无关，DSH 只是默认 adapter。

终端表、Markdown 表与 HTML 卡片都会显示每个 variant 的 **adapter**（`platform` / `adapter.type`，未设置按 `dsh`）和 **model**（`variant.model` → `adapter.model` → `adapter.modelName`，都没有则显示 `-`）；跨平台对比时一眼能看出哪一列是哪个工具、哪个模型。

### 多 variant 对比（≥3 套配置）

`variants` 至少 2 个；写 3 个或更多时，`baseline` 固定是第一个，其余都是 challenger，报告里每个 variant 占一列：

```yaml
variants:
  - id: baseline
    platform: dsh
    model: deepseek-chat
  - id: with-skill
    platform: dsh
    model: deepseek-chat
    files: [{ path: .dsh-ab/skill.md, content: "先读规范再动手" }]
  - id: codex-gpt
    platform: codex
    model: gpt-5-codex
```

- 结论沿用与 baseline 的对比：`RESULT: <id> wins (+N pts)`、`RESULT: baseline wins` 或 `RESULT: tie`；3 个及以上时胜者是相对 baseline 通过率提升最多的 challenger，`加号` 后的 pts 始终是「最佳 challenger − baseline」的差值（取整）。
- 统计提示与 `trials > 1` 的 mean±sd / z 值也按「最佳 challenger vs baseline」计算（启发式，见「重复试验与统计提示」）。
- 终端表、Markdown 表、HTML 卡片都自动扩展列数；2 个 variant 时的旧格式保持不变。混合平台（同一个 `ab.yaml` 里 `dsh` + `codex` + `claude`）同样支持，见下方「示例：跨平台比」。

### 多轮对话（conversation）

有些能力只有在多轮里才看得出来：先给需求、再补充约束、再让它修。task 上不写 `prompt`，改写成 `conversation`，每一轮依次发给**同一个工作区、同一个会话**，任何一轮非零退出就停下：

```yaml
tasks:
  - id: notes-iterate
    conversation:
      - prompt: "读 notes.txt，把里面的 TODO 全部改成 DONE，结果写回 notes.txt。"
      - prompt: "再把每一行前面加上 [v2] 标记，不要动其他内容。"
      - prompt: "检查一下格式，把空行去掉。"
    fixture: fixtures/notes
    checks:
      - type: contains
        path: notes.txt
        text: "[v2] DONE"
```

- 每一项可以是字符串，或 `{ prompt: "..." }`；列表不能为空，每项 prompt 不能为空（`validate` 阶段就会报错）。
- 同一个 task 里 `prompt` 和 `conversation` 不能同时写。
- 各 adapter 的会话保持方式：`dsh` 首轮加 `--json` 并从输出里取 `sessionId`，后续轮传 `--session-id <id>`；`claude` 后续轮追加 `--continue`；`codex` 后续轮改为 `exec resume --last`；`cursor` 明确报错 `cursor adapter does not support multi-turn conversations`。
- 第 2 轮起 `dsh` 如果拿不到上一轮的 session id，会返回明确错误，不会悄悄新开会话。
- token 用量按轮累加；耗时是所有轮之和；报告里的 `turns` 是实际发出的轮数。
- 每一轮只把该轮自己的 prompt 作为输入发送；上下文由 Agent 的会话本身维持，所以任务设计上可以像真实对话一样逐步追加要求。

### 重复试验与统计提示（trials）

`trials` 表示每个 task、每一边重复跑几次（默认 1）。`trials > 1` 时，报告除通过率外还会给出一段**统计提示**（终端、HTML、Markdown 里都有）：

```
> 统计提示：trials=3，逐题差值均值 = 0.67，标准差 = 0.58，z = 2.00 → 差异较可能不是偶然（|z| ≥ 1.96 的启发式，不等同于严格显著性检验）
```

- 计算：每题先算 candidate − baseline 的通过率差（取值 −1..1），再对题求均值 `meanDelta`、样本标准差 `sd`、`z = meanDelta / (sd / √题数)`。
- 判定阈值是启发式的：`trials < 2` 或题目数 < 2 时提示「样本不足」；`|z| ≥ 1.96` 提示「差异较可能不是偶然」；否则提示「差异不显著，结论可能来自偶然」。
- 不替代正式统计检验：题数很少时 z 很不稳定，只是提醒你别把 1 次结果当结论。想让结论更稳，至少 `trials: 3` + 2–3 道题。
- `trials = 1` 时仍会打印一行提醒：样本不足，无法判断差异是否稳定。

## 输出格式与 CI

`run` 支持 `--format html | markdown | both` 和 `--out <path>`：

```bash
node src/cli.js run ab.yaml                              # 默认：ab-report.html（+ 终端表）
node src/cli.js run ab.yaml --format markdown --out ab-report.md
node src/cli.js run ab.yaml --format both --out reports/ab.html   # 写 ab.html + ab.md
```

`markdown` 输出是一段可直接贴进 PR 评论 / Job Summary 的 GFM 表格（标题、variant 表、task 表、结论、统计提示），表格单元格里的 `|` 和换行会转义。

**GitHub Action**：仓库根目录提供了 composite action（`action.yml`），直接运行仓库源码 `node src/cli.js run`，不需要 `npm install`，可把对比卡写进 Job Summary 并输出报告路径。用法、输入输出、PR 评论示例见 [`docs/GITHUB-ACTION.md`](docs/GITHUB-ACTION.md)；`.github/workflows/ci.yml` 是一个可参考的示例（`node --test` + 全配置 `validate` + 零 API 的 command demo 并上传报告）。

## 示例：比两个模型

同一个任务、同一个平台，只换模型或 profile。下面用 `claude` adapter 比两个模型（prompt 里的 `{prompt}` 由任务自动填入，不用手写）：

```yaml
adapter:
  type: claude
trials: 3
tasks:
  - id: json-version
    prompt: "在 input.json 中把 version 字段从 1.0.0 改成 2.0.0，并把结果写到 out/result.json（保持 JSON 格式，其他字段不变）。"
    fixture: fixtures/json-task
    checks:
      - type: file_exists
        path: out/result.json
      - type: json_field
        path: out/result.json
        field: version
        equals: "2.0.0"
variants:
  - id: baseline
    model: claude-sonnet-4-5
  - id: candidate
    model: claude-opus-4-1
```

`baseline` 跑 `claude -p "<prompt>" --permission-mode acceptEdits --output-format json --model claude-sonnet-4-5`，`candidate` 只把 `--model` 换成另一个；任务、检查、报告全部共用。报告的通过率差、耗时、token 就是「同一个任务下两个模型谁更稳、更贵」的答案。`trials: 3` 表示每个任务每边跑 3 次，减少偶然性，报告会附带 mean±sd 与 z 值的统计提示（启发式，见上文「重复试验与统计提示」）。

## 示例：跨平台比

两个 variant 可以跑在完全不同的工具上。例如 A 边用 DSH（某套 Skill），B 边用 Codex，甚至两边模型都不同：

```yaml
# 两边用同一个任务包；每个 variant 指定自己的平台/模型/参数
adapter:
  type: command           # 顶层类型仅作占位，variant 的 platform 字段优先
tasks:
  - id: sum-range-fix
    prompt: "修复 math.js 中的 bug：sumRange(a, b) 应返回闭区间 [a, b] 内所有整数之和；当前 `node test.js` 未通过。只修改 math.js，使 `node test.js` 和闭区间边界用例都通过。"
    fixture: fixtures/sum-range
    checks:
      - type: exit_code
        command: "node test.js"
        equals: 0
variants:
  - id: baseline
    platform: dsh
    profile: headless
  - id: candidate
    platform: codex
    model: gpt-5-codex
```

每个 variant 都可以写 `platform`（`dsh` | `codex` | `claude` | `cursor` | `command`），此时顶层 `adapter` 只提供各平台的公共默认值（`model`、`args`、`command` 等）。上例 baseline 走 `dsh --profile headless`，candidate 走 `codex exec --full-auto --skip-git-repo-check --json -m gpt-5-codex`，两边跑同一套检查，报告直接给出通过率差。

> `platform` 的 `command` / `args` 同样适用：`variant.command` 指定可执行文件，`variant.args` 覆盖该平台的参数数组。

## 内置任务包（packs/）

不用自己从零写任务：六个开箱即用的任务包，各含 `ab.yaml` 模板、fixture 和参考解 `solution/`。

| 包 | 场景 | 检查 |
|---|---|---|
| `fix-bug` | 修一个 off-by-one 的 JS bug，让测试通过 | `exit_code` 跑 `node test.js` + 闭区间边界用例 |
| `json-extract` | 从中文订单文本抽字段成 JSON（中文、数值类型、条目计数） | `file_exists` + 7 个 `json_field` |
| `skill-fix` | 把没写完的 `SKILL.md` 补全成可用 Skill | frontmatter、三个必需小节、编号步骤、无 TODO |
| `code-review` | 按团队审查 Skill 逐条审查 `pricing.js` 输出 `review.md`；规范只注入 candidate | `file_exists` + 7 个 `regex` + `not_contains` |
| `unit-tests` | 按 `TESTING.md` 规范给 `slugify()` 写单元测试并跑通 `node --test` | `file_exists` + `contains`×3 + `regex`×2 + `not_contains` + `exit_code` |
| `security-review` | 按安全审查 Skill 审查含四类漏洞的 `handlers.js` 输出 `security-report.md`；规范只注入 candidate | `file_exists` + 6 个 `regex` + `not_contains` |

```bash
node src/cli.js packs                          # 列出内置任务包
node src/cli.js init --pack fix-bug my-ab      # 生成 ab.yaml + fixtures/ + solution/
node src/cli.js validate my-ab/ab.yaml         # 校验（不调用模型）
node src/cli.js run my-ab/ab.yaml              # 运行（需先配好 adapter 与凭据）
```

每个包生成的 `ab.yaml` 默认是 `dsh` + `headless` 的 baseline / candidate 骨架；把 `variants[1]` 换成你要测的模型、profile、`files`/`env`（注入 Skill、提示词、配置）或 `platform` 即可。`solution/` 是参考解：原始 fixture 必然不能通过全部检查，把 `solution/<任务>/` 覆盖到 fixture 上后应全部通过——这也是各包单测验证的内容。包里 `README.md` 有更详细的说明（`init` 不会复制它，避免覆盖你的目录）。

## token 与成本

每个调用结束后按以下顺序取用量，取到即用，取不到就显示 `-`（不会因缺指标失败）：

1. **headless 输出**（stdout + stderr）：在文本里查找 `usage` 对象（兼容 JSON 整段输出、JSONL 逐行事件、嵌在日志里的 `{...}` 片段）。认得这些字段风格：
   - 输入：`input_tokens` / `prompt_tokens` / `inputTokens` / `promptTokens`
   - 输出：`output_tokens` / `completion_tokens` / `outputTokens` / `completionTokens`（只有 `total_tokens` 时用 total − input 推输出）
   - 缓存命中：`cache_read_input_tokens` / `cache_read_tokens` / `prompt_cache_hit_tokens` / `cached_tokens` / `prompt_tokens_details.cached_tokens` 等
   - 缓存未命中/写入：`cache_creation_input_tokens` / `prompt_cache_miss_tokens` 等
   - 多轮事件会累加；`input` 保持厂商原始口径（是否包含缓存命中取决于厂商，不重算）。
2. **DSH 会话日志**（仅 `adapter.type: dsh`）：调用前记下时间戳，调用后扫描会话目录中修改时间晚于该时刻的 `*.jsonl` / `*.ndjson` / `*.json` / `*.log`（≤ 8 MiB，最多 6 层、40 个文件），取最新一个含 `usage` 的文件。目录按以下优先级确定：
   - `adapter.sessionDirs`（或 variant 的同名字段）显式指定；
   - 环境变量 `DSH_AB_SESSIONS_DIR`（多个用系统路径分隔符分隔）；
   - 都没给时自动探测：`DSH_HOME`、`~/.dsh`、`~/.deepseek-harness`、`~/.config/dsh`、`%APPDATA%/dsh`、`%LOCALAPPDATA%/dsh`、`$XDG_DATA_HOME/dsh`（存在则扫）。

**成本估算**（可选）：在 `ab.yaml` 顶层写 `pricing`，按每 100 万 token 单价计算，报告里标为「估算」：

```yaml
pricing:
  input: 2        # 每 1M 输入 token 的价格
  output: 8       # 每 1M 输出 token 的价格
  cacheHit: 0.5   # 每 1M 缓存命中 token 的价格；不写则按 input 价
  currency: CNY   # 仅用于显示
```

```yaml
# 也可以只给单个 dsh 调用指定会话目录
adapter:
  type: dsh
  profile: headless
  sessionDirs:
    - C:\Users\you\.dsh\sessions
```

**局限（请先读）**：
- 字段名按 OpenAI / DeepSeek / Anthropic 等常见 usage 命名做通用解析，**尚未在真实 DSH 会话日志上逐字段核对**；如果你的版本字段名不同，把一份脱敏后的 `usage` 片段提 issue 即可补上。
- 会话回退是「按时间取最新含 usage 的文件」，同一会话如果多个事件重复写入同一份累计 usage，可能重复计数；能拿到 stdout usage 时优先用 stdout。
- 成本只是按你填的单价估算，不含缓存/批处理折扣等厂商规则；`input` 口径以厂商为准。
- 只有 `dsh` adapter 有会话日志回退；`codex` / `claude` / `cursor` 从各自的 JSON 输出里提取，提取不到就显示 `-`。

## 输出

终端表：

```
A/B result: baseline (baseline) vs candidate (candidate)

variant        pass             avg ms     tokens in/out  adapter        model
baseline       1/2 (50%)        1000       150/30         dsh            deepseek-chat
candidate      2/2 (100%)       1000       180/37         codex          gpt-5-codex
（有 pricing 时还有 cost 列）

task                 baseline     candidate    change
t1                   0/1          1/1          improved
t2                   1/1          1/1          same

RESULT: candidate wins (+50 pts)
统计提示：trials=1（每道题仅跑 1 次） → 样本不足，无法判断差异是否稳定；建议 trials ≥ 3 且多道题。
```

同时写出 `ab-report.html`：一张深色对比卡，包含两套配置的通过率、通过率变化（pts）、逐任务结果表、平均耗时与 token 对比、结论与统计提示。所有动态文本都做 HTML 转义，不加载任何外部资源。`--format markdown` / `both` 还会写出 `ab-report.md`（GFM 表格，可直接贴 PR 评论）。

## 测试

```bash
npm test
# 等价于（15 个文件，103 个用例）：
node --test tests/yaml.test.js tests/checks.test.js tests/compare.test.js tests/report.test.js tests/runner.test.js tests/adapters.test.js tests/cli-agents.test.js tests/v03.test.js tests/v04.test.js tests/packs.test.js tests/usage.test.js tests/plugin.test.js tests/preflight.test.js tests/skill-ab.test.js tests/out-of-box.test.js
```

覆盖：YAML 子集解析（含块标量保留空行与 `---`）、检查器与越界防护、聚合/对比结论与统计提示（trials=1 样本不足、一致提升显著、混合不显著、z 边界）、**多 variant 聚合/对比/报告（3 列文本、Markdown、HTML，平局与 baseline 仍最好）**、终端/HTML/Markdown 报告（含转义与 adapter/model 列）、runner 的临时工作区隔离/清理/变体注入/事后隐藏测试注入/超时与异常路径/**多轮 conversation**、五个 adapter 的命令拼装、**伪造 codex/claude/cursor CLI 的端到端验证**（参数、续聊、引号转义、JSON 输出与 usage 解析、失败判定）、**伪造 dsh 的多轮 `--session-id` 续聊**、**`doctor` 环境体检与 PATH 探测（含 Windows PATHEXT）**、**DSH provider 预检（隔离 home + deepseek-account、缺 API key 快速失败、超时杀进程树）**、**`examples/skill-ab` 的校验/假 dsh 零成本对比/参考解与隐藏测试**、**开箱即用（空 HOME 下自动生成 `.dsh-ab` profile、找不到 DSH CLI 的友好报错、缺 key 快速失败）**、**零成本 `init` 模板可直接 run**、内置任务包（fixture 必失败 / 参考解必通过 / 模板 validate 通过）、usage 提取与会话回退/成本估算。测试不调用真实模型。

## 已知局限

- 这是 0.4 版：支持 2 个及以上 variant（baseline + 1 个或多个 challenger），但报告结论始终是「最佳 challenger vs baseline」，不做事后两两显著性检验；`trials > 1` 的统计提示是启发式（逐题配对的 mean±sd 与 z 值），不是严格的显著性检验。
- `init` 模板默认是 `command` adapter 的零成本演示；直接 `run` 不调用任何模型，要真实调用 Agent 需自行把 `adapter.type` 改成 `dsh` / `codex` / `claude` / `cursor` 并确认对应 CLI 可用（`dsh-ab doctor` 可检查）。
- 检查项是确定性的，适合文件产出类任务；开放式问答质量仍需人工或 LLM 评审。
- `codex` / `claude` / `cursor` 适配器**尚未在真实 CLI 上实跑**，只用按公开文档格式编写的假 CLI 做了端到端验证；你的 CLI 版本参数不同时用 `args` 覆盖即可。
- 多轮会话：`cursor` 不支持；`dsh` 依赖首轮 `--json` 输出里的 `sessionId`，拿不到会明确报错；`claude --continue` / `codex exec resume --last` 依赖各 CLI 在自己的工作区里保存会话。
- token 统计是尽力而为：解析不到就显示 `-`，不会因缺指标而失败；DSH 会话日志的字段名与会话目录布局可能随 DSH 版本变化，见「token 与成本」的局限说明。
- 每次调用都是串行执行（多轮也是逐轮串行），任务多时会比较慢；没有并发控制与断点续跑。
- 工作区副本由 fixture 整目录复制而来，fixture 里有大文件会拖慢启动。

## 许可证

MIT
