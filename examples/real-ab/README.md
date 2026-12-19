# 真实差异对比示例（real-ab）

这个示例让 **baseline 和 candidate 真的有区别**，用来验证 dsh-ab 能不能看出差异：

| variant | 工作区里有什么 | 含义 |
|---|---|---|
| `no-spec` | 只有 `parse.js` 桩代码 | 相当于「没有 Skill / 没有规格」 |
| `with-spec` | 额外注入一份 `HINTS.md`（完整规格） | 相当于「加了一条 Skill / 提示词补充」 |

题目是 `parseCsv(text)`：把 CSV 文本解析成二维字符串数组。任务对它最常见的边界**故意留了歧义**——空文本返回 `[]` 还是 `[[""]]`、末尾换行会不会多出一行、中间空行算不算一行、引号字段里的 `\r\n` 要不要统一成 `\n`、不带引号的字段 trim 不 trim、字段中间的引号算不算字面量。不读规格只能靠猜，猜中全部 12 条断言的模型很少；读了 `HINTS.md` 照做就能全过。

测试文件 `hidden/csv-parser/test.js` **不在 fixture 里**：agent 运行期间看不到它，跑完后由 `hiddenTests` 注入到工作区根目录成为 `test.js`，再由 `exit_code` 检查执行 `node test.js`。

```
examples/real-ab/
├── ab.yaml
├── fixtures/csv-parser/        # agent 看到的初始工作区（parse.js 桩 + package.json）
├── hidden/csv-parser/test.js   # 12 条边界断言，跑完后才注入
├── solution/csv-parser/parse.js# 参考解，不属于运行必需
└── README.md
```

## 运行

```bash
# 在仓库根目录
node src/cli.js validate examples/real-ab/ab.yaml
node src/cli.js run examples/real-ab/ab.yaml
```

- 需要本机 `dsh` 命令可用，并在运行环境里配好模型凭据（凭据只走你自己的环境变量 / DSH 配置，dsh-ab 不读取、不打印）。
- 想换成「两个模型」对比：把 `with-spec` 的 `files`/`env` 删掉，改成 `model:` 或另一个 `profile:` 即可；题目和隐藏测试不变。
- 想换成 Codex / Claude Code / Cursor：给每个 variant 加 `platform: codex` / `claude` / `cursor`（见根 README「跨平台比」）。

## 验证参考解（不调用模型）

```bash
# 1) 原始 fixture 跑隐藏测试必然失败（parseCsv 未实现）
node -e "const fs=require('fs'),os=require('os'),path=require('path');const d=fs.mkdtempSync(path.join(os.tmpdir(),'csv-'));fs.cpSync('fixtures/csv-parser',d,{recursive:true});fs.copyFileSync('hidden/csv-parser/test.js',path.join(d,'test.js'));console.log(d)"

# 2) 把 solution/csv-parser/parse.js 覆盖到那个临时目录的 parse.js 后再跑 node test.js，应输出 all 12 cases passed
```

## 输出

运行后会打印终端对比表并生成 `examples/real-ab/ab-report.html`：

- **通过率**：`with-spec` 预期 1/1，`no-spec` 预期 0/1；
- **tokens**：来自 DSH 输出或会话日志（见根 README「token 与成本」），拿不到显示 `-`；
- **成本**：`ab.yaml` 里填了 `pricing` 才会按 token 估算（示例单价仅作演示，请换成实际单价）；成本列标的是「估算」。

> 这个示例会真实调用模型（2 次 dsh headless 调用，一次 1 个任务）。不想花钱时，把 `adapter.type` 换成 `command` 并用 `dsh-ab init --pack ...` 的写法做零 token 演练。
