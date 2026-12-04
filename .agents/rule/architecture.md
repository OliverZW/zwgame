## 说明

本文件说明 `assets/` 内的目录、模块职责和资源标识。

## 目录与模块

1. `assets/resources/` 是 Cocos 可通过资源路径加载的资源目录。

- `assets/resources/config/` 存放配置资源。

2. `assets/third/` 存放第三方运行时代码。

- `assets/third/config-sdk.ts` 是配置运行时 SDK，提供配置结构类型、加载及数据处理能力，无平台模块导入。

3. 资源及目录旁的 `.meta` 文件保存 Cocos 资源标识和导入信息。
