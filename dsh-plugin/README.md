# dsh-ab-plugin — 在 DSH 里直接触发 dsh-ab

一个 Host-only 的 DSH 插件：给 DSH 注册一个名为 `dsh-ab` 的运行时 Skill（模型和用户都可调用），
教 agent 用 `dsh-ab doctor / init / validate / run` 做 Skill、提示词、预设、模型的本地 A/B 对比。
不调用模型、不联网、不修改任何 DSH 配置。

## 安装

已发布到 npm（包名 `dsh-ab-plugin`），安装方式任选：

```bash
dsh plugin add dsh-ab-plugin
```

或者在 DSH 的 Plugins 页面 / `plugin_manager` 里安装 `dsh-ab-plugin`；也可以直接装本地目录：

1. 在 DSH 里打开 Plugins 页面 → 添加插件 → 填这个目录的绝对路径
   （例如 `<仓库>/dsh-plugin`）；
2. 或者让 agent 调 `plugin_manager`：`action: "install_bundle"`，`target` 为 `dsh-plugin` 目录的绝对路径。

装好后在对话里输入 `/dsh-ab`，或直接说「用 dsh-ab 对比一下加了这条 Skill 有没有用」，agent 会加载该 Skill。
卸载：Plugins 页面禁用或移除 `DSH A/B`。

> npm 包名：`dsh-ab-plugin`（源码在本仓库 `dsh-plugin/`）。

## 它做了什么

- `index.js` 导出 `apply(ctx)`，在 `ctx.skills.register(...)` 注册 Skill `dsh-ab`（`userInvocable` + `modelInvocable`）；
- Skill 内容在 `skill.md`；命令用仓库里的 `src/cli.js`（自动探测 `<仓库>/src/cli.js`），
  探测不到时退回 `npx dsh-ab`；可用环境变量 `DSH_AB_CLI` 指定 CLI 路径；
- `cordis.patch.yml` 以 `id: dsh-ab` 插到当前 profile；`locale/` 提供插件列表里的中英文名称和说明。

## 验证到什么程度

- 单测（`tests/plugin.test.js`）覆盖：manifest / patch / locale / icon 文件齐全且可解析、
  `apply()` 能用假 `ctx.skills` 注册出 Skill、CLI 路径探测与 `npx dsh-ab` 回退、Skill 内容含全部子命令。
- **没有**在本机真实安装进 DSH profile（不修改当前 DSH 配置），所以插件列表里的显示效果和
  `/dsh-ab` 在真实会话里的调用未端到端验证；装的时候如果 loader 报错，先看 `cordis.patch.yml` 的
  `name: dsh-ab-plugin` 是否能被解析（本地目录安装时用包名）。
