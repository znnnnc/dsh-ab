# 内置任务包

每个包 = `ab.yaml`（任务 + 检查 + baseline/candidate 骨架）+ `fixtures/`（起始工作区）+ `solution/`（参考解）。原始 fixture 必然不能通过全部检查；把 `solution/<任务>/` 覆盖到 fixture 上后应全部通过（`tests/packs.test.js` 对每个包都验证这一点）。

| 包 | 场景 | 检查 |
|---|---|---|
| `fix-bug` | 修一个 off-by-one 的 JS bug，让 `node test.js` 通过 | `exit_code` × 2（测试 + 边界用例） |
| `json-extract` | 从中文订单文本抽字段写成 JSON | `file_exists` + 7 个 `json_field` |
| `skill-fix` | 把没写完的 `SKILL.md` 补全成可用 Skill | `contains` + `regex` × 4 + `not_contains` |
| `code-review` | 按一份团队审查 Skill 逐条审查 `pricing.js` 并输出 `review.md`；规范只注入 candidate | `file_exists` + `regex` × 7 + `not_contains` |

```bash
node src/cli.js packs
node src/cli.js init --pack fix-bug my-ab
node src/cli.js validate my-ab/ab.yaml
node src/cli.js run my-ab/ab.yaml
```

生成的 `ab.yaml` 默认走 `dsh` + `headless`；把 `variants[1]` 换成你要测的模型、profile、`files`/`env`，或给每个 variant 加 `platform`（跨平台比），见仓库根 README。
