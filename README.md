# dsh-ab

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

```bash
# 1) 生成示例配置 ab.yaml 和两个小任务
node src/cli.js init my-ab

# 2) 先校验配置（不调用模型，打印将启动多少次调用）
node src/cli.js validate my-ab/ab.yaml

# 3) 运行（会真实调用模型，先保持 trials: 1）
node src/cli.js run my-ab/ab.yaml
```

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

### 平台适配器

- `type: dsh`（默认）：对每个 variant 启动 `dsh --profile <profile> "<prompt>"`。profile 优先级：`variant.profile` → 顶层 `adapter.profile` → `headless`。
  - 找不到 `dsh` 命令时，可用环境变量 `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` 指定「用该 node 运行 `<DSH_INSTALL_DIR>/lib/bin.js`」；或用 `DSH_AB_DSH_CMD` 直接指定可执行文件路径。
  - token 仅在 headless 输出里能解析到 `usage` 字段时统计。
- `type: command`：平台无关的逃生口。每个 variant 给一条 `command`，作为 shell 命令在临时工作区里执行；prompt 以 `DSH_AB_PROMPT` 环境变量传入（也会替换命令里的 `{prompt}` 占位符），另有 `DSH_AB_TRIAL`、`DSH_AB_VARIANT`、`DSH_AB_WORKSPACE`。任何能改文件的 CLI Agent 都可以这样接进来（退出码非 0 不直接判失败，最终以检查结果为准）。

核心层（YAML 解析、任务/检查、评分与对比、报告）与平台无关，DSH 只是目前的默认 adapter。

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
node --test tests/yaml.test.js tests/checks.test.js tests/compare.test.js tests/report.test.js tests/runner.test.js
```

覆盖：YAML 子集解析、六类检查器与越界防护、聚合/对比结论、终端与 HTML 报告（含转义）、runner 的临时工作区隔离/清理/变体注入/超时与异常路径。测试不调用真实模型。

## 已知局限

- 这是 0.1 版最小可用实现：**只支持两个 variant**（baseline、candidate），不做显著性检验；小样本下通过率差 1 个任务就可能翻转结论。
- 检查项是确定性的，适合文件产出类任务；开放式问答质量仍需人工或 LLM 评审。
- `dsh` adapter 目前只验证到「命令拼装正确」；真实 headless 运行取决于本机 `dsh` 安装、profile 与模型凭据是否就绪。
- token 统计是尽力而为：解析不到就显示 `—`，不会因缺指标而失败。
- 每次调用都是串行执行，任务多时会比较慢；没有并发控制与断点续跑。
- 工作区副本由 fixture 整目录复制而来，fixture 里有大文件会拖慢启动。

## 许可证

MIT
