# dsh-ab

[English](README.en.md) | 中文

**改了 Agent 的 Skill / 预设 / 配置，到底变好了没有？跑一遍 A/B，看一张卡。**

`dsh-ab` 是一个本地 CLI：同一组任务，在两套配置（baseline / candidate）下各跑一遍，用确定性检查判通过率，输出终端对比表 + 单文件 HTML 对比卡。零第三方依赖，不用 LLM 当裁判，不上传数据。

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
npx dsh-ab run my-ab/ab.yaml
```

在仓库里直接运行（无需 install）：

```bash
# 1) 生成示例配置 ab.yaml 和两个小任务
node src/cli.js init my-ab

# 2) 先校验配置（不调用模型，打印将启动多少次调用）
node src/cli.js validate my-ab/ab.yaml

# 3) 运行（会真实调用模型，先保持 trials: 1）
node src/cli.js run my-ab/ab.yaml
```

> 在 npm 包发布之前（或想用仓库最新代码时），请用 `node src/cli.js ...` 的写法。版本变更见 [CHANGELOG.md](CHANGELOG.md)。

想要一个「baseline 与 candidate 真的有差别」的可复用示例，见 [`examples/real-ab/`](examples/real-ab/README.md)：同一模型、一道边界有歧义的 CSV 解析题，candidate 的工作区里多一份 `HINTS.md` 规格（相当于加了一条 Skill），测试藏在 `hidden/` 里、跑完才注入工作区；预期 candidate 通过率更高。

运行结束后终端打印对比表并写出 `ab-report.html`（单文件、无外链、无脚本，可直接双击打开或截图分享）。

`init` 生成的两个任务：改一个 JSON 字段（`json-version`）、文本替换 `TODO → DONE`（`todo-to-done`）。示例里的 candidate 与 baseline 目前是同一套 headless 配置，只多了一个标记文件与环境变量——它是可运行的结构示例，不是「candidate 一定更好」的演示。

## 配置说明（ab.yaml）

```yaml
adapter:
  type: dsh          # dsh | command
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

| type | 默认命令（argv） | 模型参数 | 命令覆盖环境变量 |
|---|---|---|---|
| `codex` | `codex exec --full-auto --skip-git-repo-check --json "<prompt>"` | `-m <model>` | `DSH_AB_CODEX_CMD` |
| `claude` | `claude -p "<prompt>" --permission-mode acceptEdits --output-format json` | `--model <model>` | `DSH_AB_CLAUDE_CMD` |
| `cursor` | `cursor-agent -p "<prompt>" --force --output-format json` | `--model <model>` | `DSH_AB_CURSOR_CMD` |

- prompt 始终是单个 argv 元素，不经过 shell 拼接（POSIX 直接 spawn；Windows 下经 `cmd` 并逐个加引号）。
- 每个 variant 可单独覆盖：`model`（或顶层 `adapter.model`）→ 自动追加对应模型参数；`command`（可执行文件路径）；`args`（完整替换默认参数数组，支持 `{prompt}`、`{cwd}`、`{model}` 占位符，不含 `{prompt}` 时 prompt 追加在末尾）。
- 工具不在 PATH、或想换成自己的封装脚本时，用上表的环境变量或 `command` 指定绝对路径。
- `--full-auto` / `acceptEdits` / `--force` 让 Agent 在**临时工作区副本**里无需交互即可改文件；这些副本每次运行后即删除。
- 这三个 adapter 的命令与参数按各 CLI 的公开文档编写，**尚未在装有对应 CLI 的机器上实跑**（本仓库开发环境没有它们）；参数有出入时用 `args` 覆盖即可，不需要改代码。

- `type: dsh`（默认）：对每个 variant 启动 `dsh --profile <profile> "<prompt>"`。profile 优先级：`variant.profile` → 顶层 `adapter.profile` → `headless`。
  - 找不到 `dsh` 命令时，可用环境变量 `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` 指定「用该 node 运行 `<DSH_INSTALL_DIR>/lib/bin.js`」；或用 `DSH_AB_DSH_CMD` 直接指定可执行文件路径。
  - token 先从 headless 输出（stdout/stderr）解析 `usage`，解析不到时回退到 DSH 会话日志（见下文「token 与成本」）。
- `type: command`：平台无关的逃生口。每个 variant 给一条 `command`，作为 shell 命令在临时工作区里执行；prompt 以 `DSH_AB_PROMPT` 环境变量传入（也会替换命令里的 `{prompt}` 占位符），另有 `DSH_AB_TRIAL`、`DSH_AB_VARIANT`、`DSH_AB_WORKSPACE`。任何能改文件的 CLI Agent 都可以这样接进来（退出码非 0 不直接判失败，最终以检查结果为准）。

核心层（YAML 解析、任务/检查、评分与对比、报告）与平台无关，DSH 只是默认 adapter。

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

`baseline` 跑 `claude -p "<prompt>" --permission-mode acceptEdits --output-format json --model claude-sonnet-4-5`，`candidate` 只把 `--model` 换成另一个；任务、检查、报告全部共用。报告的通过率差、耗时、token 就是「同一个任务下两个模型谁更稳、更贵」的答案。`trials: 3` 表示每个任务每边跑 3 次，减少偶然性（仍然不做显著性检验）。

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

不用自己从零写任务：四个开箱即用的任务包，各含 `ab.yaml` 模板、fixture 和参考解 `solution/`。

| 包 | 场景 | 检查 |
|---|---|---|
| `fix-bug` | 修一个 off-by-one 的 JS bug，让测试通过 | `exit_code` 跑 `node test.js` + 闭区间边界用例 |
| `json-extract` | 从中文订单文本抽字段成 JSON（中文、数值类型、条目计数） | `file_exists` + 7 个 `json_field` |
| `skill-fix` | 把没写完的 `SKILL.md` 补全成可用 Skill | frontmatter、三个必需小节、编号步骤、无 TODO |
| `code-review` | 按团队审查 Skill 逐条审查 `pricing.js` 输出 `review.md`；规范只注入 candidate | `file_exists` + 7 个 `regex` + `not_contains` |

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

variant        pass             avg ms     tokens in/out  
baseline       1/2 (50%)        1000       150/30         
candidate      2/2 (100%)       1000       180/37         

task                 baseline     candidate    change
t1                   0/1          1/1          improved
t2                   1/1          1/1          same

RESULT: candidate wins (+50 pts)
```

同时写出 `ab-report.html`：一张深色对比卡，包含两套配置的通过率、通过率变化（pts）、逐任务结果表、平均耗时与 token 对比、结论。所有动态文本都做 HTML 转义，不加载任何外部资源。

## 测试

```bash
npm test
# 等价于：
node --test tests/yaml.test.js tests/checks.test.js tests/compare.test.js tests/report.test.js tests/runner.test.js tests/adapters.test.js tests/packs.test.js tests/usage.test.js
```

覆盖：YAML 子集解析、检查器与越界防护、聚合/对比结论、终端与 HTML 报告（含转义）、runner 的临时工作区隔离/清理/变体注入/事后隐藏测试注入/超时与异常路径、五个 adapter 的命令拼装、内置任务包（fixture 必失败 / 参考解必通过 / 模板 validate 通过）、usage 提取与会话回退/成本估算。测试不调用真实模型。

## 已知局限

- 这是 0.2 版：**只支持两个 variant**（baseline、candidate），不做显著性检验；小样本下通过率差 1 个任务就可能翻转结论。
- 检查项是确定性的，适合文件产出类任务；开放式问答质量仍需人工或 LLM 评审。
- `dsh` adapter 目前只验证到「命令拼装正确」；真实 headless 运行取决于本机 `dsh` 安装、profile 与模型凭据是否就绪。
- token 统计是尽力而为：解析不到就显示 `-`，不会因缺指标而失败；DSH 会话日志的字段名与会话目录布局可能随 DSH 版本变化，见「token 与成本」的局限说明。
- 每次调用都是串行执行，任务多时会比较慢；没有并发控制与断点续跑。
- 工作区副本由 fixture 整目录复制而来，fixture 里有大文件会拖慢启动。

## 许可证

MIT
