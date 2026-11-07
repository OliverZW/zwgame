# assets 架构

```text
assets/
├── resources/
│   └── config/
└── third/
    └── config-sdk.ts
```

- `resources/`：Cocos 可通过资源路径加载的资源目录。
- `resources/config/`：配置资源目录。
- `third/`：第三方运行时代码目录。
- `third/config-sdk.ts`：配置运行时 SDK，提供配置结构类型、加载及数据处理能力，无平台模块导入。
- 资源及目录旁的 `.meta` 文件保存 Cocos 资源标识和导入信息。
