# fix-bug — 代码修复任务包

- 场景：一个小 JS 文件带 off-by-one bug，Agent 需要读测试、改代码、跑通。
- 检查：`node test.js` 退出码 0，外加闭区间四组边界用例。
- 起始状态必然不通过；`solution/sum-range/math.js` 是参考解。
- 把它变成你的实验：改 `variants[1]`（candidate）即可——换 `profile` 比模型，或加 `files`/`env` 注入 Skill、提示词和配置。
