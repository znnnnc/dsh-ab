# Skill 对比示例（skill-ab）

一道干净的「加一条 Skill 有没有用」对照实验，用真实 DSH adapter 跑：

| variant | 工作区里有什么 | 含义 |
|---|---|---|
| `baseline` | 只有 `format.js` 桩代码 | 没有 Skill |
| `candidate` | 额外有 `.dsh/skills/ab-skill/SKILL.md` | 加了一条项目级 Skill（DSH 会自动发现 `.dsh/skills/`） |

题目：实现 `formatBytes(n)`，把字节数格式化成可读字符串。需求故意不写死单位制和小数规则（1000 还是 1024、`KB` 还是 `KiB`、保留几位小数），只有读到 `ab-skill` 才能稳定猜中全部约定。隐藏测试共 13 条断言（10 条格式化 + 3 条 `RangeError`），放在 `hidden/format-bytes/test.js`，**agent 跑完后才注入**工作区成为 `test.js`。

```
examples/skill-ab/
├── ab.yaml
├── fixtures/format-bytes/            # format.js 桩 + package.json
├── hidden/format-bytes/test.js       # 13 条断言，跑完后才注入
├── solution/format-bytes/format.js   # 参考解
├── skills/ab-skill/SKILL.md          # Skill 的可读副本（ab.yaml 里内联同一份内容）
├── fake-dsh/                         # 假 dsh CLI（lib/bin.js），零成本自测用
└── README.md                         # 运行时会自动生成 .dsh-ab/profiles/headless/
```

## 运行（真实 DSH，开箱即用）

不需要先登录 DSH 账号，不需要 `~/.dsh` 里已有 profile，也不需要手动建 profile：没有显式设置 `DSH_HOME` 时，`run` / `doctor` 会自动在示例目录生成 `.dsh-ab/profiles/headless/`（`provider: deepseek-official`、`model: deepseek-flash`，key 只从 `DEEPSEEK_API_KEY` 读取），并自动寻找本机 `dsh` CLI（`DSH_AB_DSH_CMD` → `DSH_NODE_EXECUTABLE` + `DSH_INSTALL_DIR` → PATH → Windows 桌面版）。显式设置 `DSH_HOME` 时尊重你的 home（可复用已登录态）。

**不要**用隔离/自定义 `DSH_HOME` + `deepseek-account`（会 `ACCOUNT_SIGN_IN_REQUIRED` 或卡住）；详见根 README 的「用真实 DSH 跑（重要）」。

```bash
node src/cli.js validate examples/skill-ab/ab.yaml
export DEEPSEEK_API_KEY=sk-...        # PowerShell: $env:DEEPSEEK_API_KEY = "sk-..."
node src/cli.js doctor examples/skill-ab/ab.yaml
node src/cli.js run examples/skill-ab/ab.yaml
```

- `validate`：只校验配置和隐藏测试文件，不调用模型。
- `doctor`：不调用模型；告诉你三件事——DSH CLI 找到没、profile 是哪来的（自带 / 用户 `DSH_HOME` / 默认）、key 有没有。
- `run`：真实调用 2 次 `dsh --profile headless`（每次 1 个任务），会花 token；跑完生成 `ab-report.html` / `ab-report.md`。预检不通过（缺 key、找不到 CLI、隔离 home + `deepseek-account`）时会在发起任何调用前直接退出并给出能照着做的修复建议。
- 预期结果：`baseline 0/1`，`candidate 1/1`，`RESULT: candidate wins (+100 pts)`（单次试验，样本不足提示属正常）。
- 需要真实 key 时由你本机环境提供，dsh-ab 本身不读取、不打印凭据。

## 没 key 时零成本自测（假 dsh）

假 dsh 会读取工作区有没有 `.dsh/skills/ab-skill/SKILL.md`：有就写参考解，没有就写一个 1000 进制的朴素实现，所以差异完全来自 Skill 文件本身。不用设 `DSH_HOME`：会自动生成 `.dsh-ab`（provider `deepseek-official`），配一个假 `DEEPSEEK_API_KEY` 就能通过预检。

PowerShell（仓库根目录）：

```powershell
$env:DSH_NODE_EXECUTABLE = (Get-Command node).Source
$env:DSH_INSTALL_DIR = "$PWD/examples/skill-ab/fake-dsh"
$env:DEEPSEEK_API_KEY = "sk-fake"
node src/cli.js run examples/skill-ab/ab.yaml
```

macOS / Linux：

```bash
DSH_NODE_EXECUTABLE="$(command -v node)" \
DSH_INSTALL_DIR="$PWD/examples/skill-ab/fake-dsh" \
DEEPSEEK_API_KEY="sk-fake" \
node src/cli.js run examples/skill-ab/ab.yaml
```

预期输出 `baseline 0/1 (0%)`、`candidate 1/1 (100%)`、`RESULT: candidate wins (+100 pts)`。`tests/skill-ab.test.js` 也自动跑这一套。

## 验证参考解与隐藏测试（不调用模型）

- 桩代码直接跑 `node test.js`：失败（`not implemented`）。
- 把 `solution/format-bytes/format.js` 覆盖到 fixture 副本、放入 `hidden/format-bytes/test.js` 当 `test.js` 后跑 `node test.js`：输出 `all 13 cases passed`。
- 这两种情况都由 `tests/skill-ab.test.js` 覆盖。
