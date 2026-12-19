# unit-tests — 按规范写单元测试任务包

- 场景：`src/slugify.js` 里有一个现成的 `slugify(text)`，`TESTING.md` 规定测试文件位置、运行器（`node:test` + `node:assert/strict`）、最少用例数（≥5）和必须覆盖的行为。任务是根据规范写出 `test/slugify.test.js` 并跑通。
- 检查：`file_exists` + 2 条 `contains` + 2 条 `regex` + `not_contains`（无 TODO）+ `exit_code`（`node --test test/slugify.test.js` 退出码 0）+ 一条 `contains` 防止改动 `src/slugify.js`，共 8 条。
- 起始状态必然不通过（没有测试文件）；`solution/slugify/test/slugify.test.js` 是参考答案（6 个用例，全部通过）。
- 适合用来测「给 Agent 一份测试规范能否提高测试质量」：candidate 换成你的 Skill/规则文件即可。
