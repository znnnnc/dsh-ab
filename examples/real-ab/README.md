# 真实差异对比示例（real-ab）

这个示例让 **baseline 和 candidate 真的有区别**，用来验证 dsh-ab 能不能看出差异：

| variant | 工作区里有什么 | 含义 |
|---|---|---|
| `no-spec` | 只有 `parse.js` 桩 + `test.js` | 相当于「没有 Skill / 没有规格」 |
| `with-spec` | 额外注入一份 `HINTS.md`（完整规格） | 相当于「加了一条 Skill / 提示词补充」 |

同一个模型、同一个任务，唯一变量是工作区里有没有那份规格文件。任务 `parseQuery` 有 7 个断言，覆盖 `+` 与 `%XX` 解码、重复键变数组、无值键、空查询串等边界——不读规格基本靠猜，读了规格照做就能过，所以结果大概率是 `no-spec` 丢分、`with-spec` 满分。

## 运行

```bash
# 在仓库根目录
node src/cli.js validate examples/real-ab/ab.yaml
node src/cli.js run examples/real-ab/ab.yaml
```

- 需要本机 `dsh` 命令可用，并在运行环境里配好模型凭据（凭据只走你自己的环境变量 / DSH 配置，dsh-ab 不读取、不打印）。
- 想换成「两个模型」对比：把 `with-spec` 的 `files`/`env` 删掉，改成 `model:` 或另一个 `profile:` 即可。
- 想换成 Codex / Claude Code / Cursor：给每个 variant 加 `platform: codex` / `claude` / `cursor`（见根 README「跨平台比」）。

## 输出

运行后会打印终端对比表并生成 `examples/real-ab/ab-report.html`：

- **通过率**：`with-spec` 应明显高于 `no-spec`；
- **tokens**：来自 DSH 输出或会话日志（见根 README「token 与成本」），拿不到显示 `-`；
- **成本**：`ab.yaml` 里填了 `pricing` 才会按 token 估算（示例单价仅作演示，请换成实际单价）；成本列标的是「估算」。

> 这个示例会真实调用模型（2 次 dsh headless 调用，一次 1 个任务）。不想花钱时，把 `adapter.type` 换成 `command` 并用 `dsh-ab init --pack ...` 的写法做零 token 演练。
