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
├── fake-dsh-home/                    # 假 DSH home，profile 的 provider 是 deepseek-official
└── README.md
```

## 运行（真实 DSH，3 条命令）

先看根 README 的「用真实 DSH 跑（重要）」：**不要**用隔离/自定义 `DSH_HOME` + `deepseek-account`（会 `ACCOUNT_SIGN_IN_REQUIRED` 或卡住），要么用真实已登录的 `~/.dsh`，要么把 profile 的 provider 改成 `deepseek-official` 并设置 `DEEPSEEK_API_KEY`。

```bash
node src/cli.js validate examples/skill-ab/ab.yaml
node src/cli.js doctor examples/skill-ab/ab.yaml
node src/cli.js run examples/skill-ab/ab.yaml
```

- `validate`：只校验配置和隐藏测试文件，不调用模型。
- `doctor`：不调用模型；除了 Node 和 CLI，还会显示 DSH 预检结果（provider 与是否隔离 home）。
- `run`：真实调用 2 次 `dsh --profile headless`（每次 1 个任务），跑完生成 `ab-report.html` / `ab-report.md`。预检不通过时 `run` 会在发起任何调用前直接退出。
- 预期结果：`baseline 0/1`，`candidate 1/1`，`RESULT: candidate wins (+100 pts)`（单次试验，样本不足提示属正常）。
- 需要真实 key 时由你本机环境提供，dsh-ab 本身不读取、不打印凭据。

## 没 key 时零成本自测（假 dsh）

假 dsh 会读取工作区有没有 `.dsh/skills/ab-skill/SKILL.md`：有就写参考解，没有就写一个 1000 进制的朴素实现，所以差异完全来自 Skill 文件本身。`fake-dsh-home` 的 profile provider 是 `deepseek-official`，配一个假 `DEEPSEEK_API_KEY` 就能通过预检。

PowerShell（仓库根目录）：

```powershell
$env:DSH_NODE_EXECUTABLE = (Get-Command node).Source
$env:DSH_INSTALL_DIR = "$PWD/examples/skill-ab/fake-dsh"
$env:DSH_HOME = "$PWD/examples/skill-ab/fake-dsh-home"
$env:DEEPSEEK_API_KEY = "sk-fake"
node src/cli.js run examples/skill-ab/ab.yaml
```

macOS / Linux：

```bash
DSH_NODE_EXECUTABLE="$(command -v node)" \
DSH_INSTALL_DIR="$PWD/examples/skill-ab/fake-dsh" \
DSH_HOME="$PWD/examples/skill-ab/fake-dsh-home" \
DEEPSEEK_API_KEY="sk-fake" \
node src/cli.js run examples/skill-ab/ab.yaml
```

预期输出 `baseline 0/1 (0%)`、`candidate 1/1 (100%)`、`RESULT: candidate wins (+100 pts)`。`tests/skill-ab.test.js` 也自动跑这一套。

## 验证参考解与隐藏测试（不调用模型）

- 桩代码直接跑 `node test.js`：失败（`not implemented`）。
- 把 `solution/format-bytes/format.js` 覆盖到 fixture 副本、放入 `hidden/format-bytes/test.js` 当 `test.js` 后跑 `node test.js`：输出 `all 13 cases passed`。
- 这两种情况都由 `tests/skill-ab.test.js` 覆盖。
