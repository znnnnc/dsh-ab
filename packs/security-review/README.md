# security-review — 按团队规范做安全审查任务包

- 场景：`src/handlers.js` 里有四类常见漏洞（SQL 注入、硬编码密码、路径穿越、命令注入，其中命令注入出现两次），要求 Agent 按审查规范输出 `security-report.md`（`VERDICT` + 每行 `S1..S4: VIOLATION line <行号>` 或 `OK`）。
- 差异点：**规范本身是一份 `skills/security-review/SKILL.md`**，只注入 candidate 的工作区。baseline 拿不到规则编号、每种规则只报首个命中行以及逐行输出格式，所以同一句 prompt、同一个模型下，这正是「加一条安全审查 Skill 有没有用」的对照。
- 检查：`file_exists` + 6 条 `regex`（`VERDICT`、S1–S4 的违规行号）+ `not_contains`（`": OK"`，四类漏洞都命中，不得误报为 OK），共 8 条。
- 起始状态必然不通过（没有 `security-report.md`）；`solution/shop-api/security-report.md` 是参考答案。
- 注意：`handlers.js` 是故意写坏的练习代码，不要复制到真实项目里。
