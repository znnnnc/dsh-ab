# dsh-ab — 本地 A/B 对比 Agent 的 Skill / 提示词 / 预设

用 `{{CLI}}` 运行。需要验证「改一条 Skill、换一段提示词、换模型或预设到底有没有用」时使用：
同一道能自动判对错的题，分别在 baseline 和 candidate（可多个）配置下各跑一遍，自动改卷，出对比卡。

## 先体检（不花钱、不调模型）

```
{{CLI}} doctor [ab.yaml]
```

检查 Node ≥ 22、PATH 上的 dsh / codex / claude / cursor-agent、配置是否合法。

## 走一遍完整流程

```
{{CLI}} packs                        # 列出内置任务包
{{CLI}} init my-ab --pack code-review  # 生成任务目录（ab.yaml + fixtures + solution）
{{CLI}} validate my-ab/ab.yaml        # 只校验配置
{{CLI}} run my-ab/ab.yaml --format both --out my-ab/ab-report.html
```

`init my-ab` 不带 `--pack` 时生成零成本 `command` 适配器示例，`run` 不调用模型就能出卡。

## 写一份 ab.yaml

核心结构（完整字段见仓库 `template/ab.yaml` 与 README）：

```yaml
variants:
  - id: baseline
    adapter: { type: command, command: echo, args: ["placeholder"] }
  - id: candidate
    adapter:
      type: dsh            # dsh | codex | claude | cursor | command
      profile: headless
      model: deepseek-chat # 可选
tasks:
  - id: t1
    prompt: 写一个 CSV 解析器到 csv.js，导出 parseCsv
    fixture: fixtures/t1   # agent 工作区的原始文件
    hiddenTests: [hidden/test.js]  # agent 跑完后再注入工作区
    checks:
      - type: exit_code
        command: node test.js
      - type: file_exists
        path: csv.js
trials: 1
```

要点：
- baseline 固定是第一个 variant；2 个及以上都支持，结论取相对 baseline 提升最多的 challenger。
- 测试放 `hiddenTests`（相对 task 目录或 fixture 目录），runner 在 agent 跑完后才复制进工作区，agent 看不到了解题用的断言。
- checks 支持 file_exists / contains / not_contains / regex / json_field / exit_code 等；只适合能自动判对错的题，写文章类仍需人看。
- 多轮任务用 `conversation: [{ prompt: ... }, ...]`，不要同时写 `prompt`。不同 variant 可各自用不同 `adapter.type`（跨平台对比）。
- `trials: 1` 时结论只代表这一次；多跑几次（trials > 1）报告会给 mean±sd 与启发式提示，不是正式显著性检验。

## 读结果

`run` 会打印终端表并写出单文件 HTML 对比卡（`--format markdown` 输出可贴 PR 评论的 GFM 表，`both` 两个都写）。
结论只有：`candidate wins` / `baseline wins` / `tie`，带 `+N pts` 差值。

## 注意

- 用真实 `dsh` / `codex` / `claude` / `cursor` 适配器会花 token，运行前先和用户确认。
- `doctor`、`validate`、`init` 以及 `command` 适配器示例不调用模型。
- `run` 默认分析当前目录的 `ab.yaml`；在项目目录里运行。
- 换题目或换模型后，旧结果不可直接比较。
