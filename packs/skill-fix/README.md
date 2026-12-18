# skill-fix — 改 Skill 任务包

- 场景：一份没写完的 `SKILL.md`（description 是 TODO、缺小节），让 Agent 按约束补全成可用的 Skill。
- 检查：frontmatter 的 name、三个必需二级标题、至少一个编号步骤、不再含 TODO。
- 起始状态必然不通过；`solution/weekly-report/skills/weekly-report/SKILL.md` 是参考答案。
- 这个包最容易直接拿去比「两个模型谁更会写 Skill」，或「两种描述规范谁更能被遵守」。
