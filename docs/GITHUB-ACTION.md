# 用 GitHub Action 在 CI 里跑 dsh-ab

仓库根目录的 `action.yml` 是一个 **composite action**：它直接运行本仓库源码 `node src/cli.js run`，不需要 `npm install`，也不需要全局安装 `dsh-ab`。每次运行会把对比卡写进 PR 的 Job Summary，并给出 HTML / Markdown 文件路径，方便再上传 artifact 或贴到 PR 评论。

## 最小示例

```yaml
name: skill-ab
on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  ab:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: your-org/dsh-ab@v0.4.0
        id: ab
        with:
          config: ab.yaml          # 相对仓库根目录的路径
          format: both             # html | markdown | both
          out: reports/ab-report.html
        env:
          DEEPSEEK_API_KEY: ${{ secrets.DEEPSEEK_API_KEY }}   # dsh adapter 调用模型所需
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: dsh-ab-report
          path: |
            ${{ steps.ab.outputs.html }}
            ${{ steps.ab.outputs.report }}
```

> `dsh-ab` 要求 Node.js ≥ 22。GitHub 托管 runner 默认的 `node` 版本可能低于 22，所以示例里先跑 `actions/setup-node`。没有 Node 22 时 action 会直接报清晰错误退出。

## 输入

| 输入 | 默认值 | 说明 |
|---|---|---|
| `config` | `ab.yaml` | `ab.yaml` 的路径（相对仓库根目录 / `GITHUB_WORKSPACE`） |
| `format` | `both` | `html`、`markdown` 或 `both` |
| `out` | 空 | 报告输出路径。留空时输出到配置文件旁边：`ab-report.html` / `ab-report.md` |
| `run-summary` | `true` | 是否把 Markdown 对比卡追加到 Job Summary |

## 输出

| 输出 | 说明 |
|---|---|
| `report` | Markdown 对比卡路径（`format: html` 时为空） |
| `html` | 单文件 HTML 对比卡路径（`format: markdown` 时为空） |

## 把对比卡贴到 PR 评论（可选）

Job Summary 已经会自动显示对比卡。若还想在 PR 里发一条评论，可在 action 之后加一步（需要 `pull-requests: write` 权限）：

```yaml
      - name: Comment on PR
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v7
        env:
          REPORT: ${{ steps.ab.outputs.report }}
        with:
          script: |
            const fs = require('node:fs');
            const body = fs.readFileSync(process.env.REPORT, 'utf8');
            await github.rest.issues.createComment({
              owner: context.repo.owner,
              repo: context.repo.repo,
              issue_number: context.issue.number,
              body,
            });
```

## 说明

- **多 variant**：`ab.yaml` 里写 2 个及以上 variant 时，Markdown 对比卡与 HTML 报告会自动扩展为每个 variant 一列，并显示各自的 adapter / model；`--format both` 同时输出 `.html` 与 `.md`。
- **先零成本验证**：`npx dsh-ab init` 生成的模板是 `command` adapter 的零成本示例，不配置任何密钥也能把它放进 CI 跑通整条链路（`dsh-ab run ab.yaml` 即出卡，不需要外部 CLI）。
- **不改你的工作区**：每个 task × variant × trial 都在临时目录的 fixture 副本里跑，报告文件才会写到 `out` / 配置目录。
- **不会因为 candidate 输而让 CI 失败**：`dsh-ab run` 的退出码只表示「配置/运行本身是否出错」。想按结果卡门禁，可在下一步读 `--format markdown` 的输出文件或自行扩展。
- **密钥**：API key 用仓库 Secrets 传入，不要写进 `ab.yaml`。来自 fork 的 PR 拿不到 Secrets，所以建议在 `push` / `workflow_dispatch` 上跑，或只在受信任分支上跑。
- **成本**：每次 CI 运行都会真实调用模型；先用 `trials: 1`、1–2 个任务控制花费。
- **跨平台对比**：在 runner 上装好 `codex` / `claude` / `cursor-agent` 并配置好各自的凭证后，把 variant 的 `platform` 设成对应值即可；本仓库的单元测试用 `tests/fake-cli/agent.js` 验证适配器参数与输出解析。
