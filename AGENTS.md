## 说明

本文件说明 `zwgame` 工程的 AI 协作约定，涵盖协作目录、按任务查阅规则和交付要求。

## 协作目录约定

1. `.agents/dev/` 用于存放 AI 工作缓存和中间文件，例如分析草稿、临时脚本和校验产物。整个目录由 `.gitignore` 忽略，文件仅保存在本地。

## 任务执行

1. 按任务条件读取全部适用规则。
2. 修改前查阅相关代码和资料，理解现有实现。
3. 用户明确要求优先于规则文件。

## 规则导航

1. 定位工程资料、判断目录职责或调整目录结构时，阅读[工程目录](.agents/rule/project.md)。
2. 修改工作区文件、运行会写入项目的命令、导入素材或编辑 Cocos 资源前，阅读[操作边界](.agents/rule/operations.md)。
3. 启动 Cocos、执行测试或运行验证命令前，阅读[测试与验证规则](.agents/rule/testing.md)。
4. 涉及 `assets/` 内代码、资源或模块关系时，阅读 [assets 架构](.agents/rule/architecture.md)。
5. 新增、修改、重构或审查代码时，阅读[代码规则](.agents/rule/code.md)。
6. 新建、修改、审查 Excel 配置表或执行 excfg 导出时，阅读 [excfg 配置表与导出](.agents/rule/excfg.md)。
7. 涉及游戏背景、世界观、玩法或角色，查阅或维护 `.agents/gdd/` 资料，或核对功能完成度时，阅读 [GDD 资料维护规则](.agents/rule/gdd.md)及相应 GDD 资料。
8. 制作、修改或审查游戏美术图（包括界面设计图、场景底图和人物立绘）前，必须先阅读并遵循[美术图制作规范](.agents/rule/art.md)。
9. 涉及 Git 操作或准备交付结果时，阅读 [Git 规则](.agents/rule/git.md)。
10. 新建、修改或审查任何 `.md` 文件时，阅读[Markdown 排版规则](.agents/rule/markdown.md)。

## 交付

1. 完成后说明改动、验证结果及本地提交情况。
2. 提交与推送按 Git 规则取得明确授权。
