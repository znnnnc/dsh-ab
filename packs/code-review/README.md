# code-review — 按团队规范审查代码任务包

- 场景：`src/pricing.js` 里有六类常见问题，要求 Agent 按团队审查规范逐条判定并输出 `review.md`（`VERDICT` + 每行 `R1: VIOLATION line <行号>` 或 `OK`）。
- 差异点：**规范本身是一份 `skills/team-review/SKILL.md`**，只注入 candidate 的工作区。baseline 拿不到规则编号与含义、也不知道行号怎么对应，所以同一句 prompt、同一个模型下，这正是「加一条 Skill 有没有用」的对照。
- 检查：`file_exists` + 7 条 `regex`（`VERDICT`、R1–R5 的违规行号、R6 为 `OK`）+ `not_contains`（不得把 R6 误判为违规），共 9 条。
- 起始状态必然不通过（没有 `review.md`）；`solution/shop-checkout/review.md` 是参考答案。
- 想比「两个 Skill 谁写的规范更能被遵守」，把 candidate 的 `files` 换成你的 Skill 即可；也可以把这个包当作评测你团队审查 Skill 的固定题库。
