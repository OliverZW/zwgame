## 说明

`zwgame` 使用 Cocos Creator 3.8.8 和 TypeScript。

## 目录职责

1. `assets/` 存放游戏代码与资源。内部结构见 [assets 架构](architecture.md)。
2. `excfg/` 存放游戏配置工具及配置源表。工程配置统一在此维护。
3. `settings/` 存放编辑器项目设置。
4. `profiles/` 存放编辑器配置。
5. `library/`、`temp/` 存放编辑器生成数据，不作为源码维护。
6. `.agents/rule/` 存放按任务加载的工程与协作规则。
7. `.agents/dev/` 存放 AI 工作缓存与中间文件。使用约定见 [AGENTS.md](../../AGENTS.md)。
8. `.agents/gdd/docs/` 存放游戏背景、世界观和玩家身份资料。
9. `.agents/gdd/design/` 存放游戏界面设计图。
10. `.agents/gdd/mechanics/` 存放核心玩法、对局规则与各系统机制资料。
11. `.agents/gdd/planning/` 存放 Excel 策划工作簿，记录功能需求与完成度。

## 协作目录约定

1. 协作目录只允许使用 `.agents/`，禁止另建 `.agent/`。
2. 目录职责集中在本文件说明，规则导航见 [AGENTS.md](../../AGENTS.md)。禁止在 `.agents/` 及其子目录新建 README。
3. `.agents/rule/` 仅维护规则，不记录具体功能进度。架构规则仅描述 `assets/` 内部目录、模块职责和依赖关系。
4. 工程内的 Markdown 文档遵守[Markdown 排版规则](markdown.md)。
