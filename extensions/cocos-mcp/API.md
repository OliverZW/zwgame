## 说明

Cocos MCP 1.1.0 的 19 个工具的速查与操作约定。完整参数、类型、条件必填项和嵌套结构以当前运行实例的 `tools/list` 为准；本文不重复保存 Schema。示例中的占位符需替换，示例不代表验收通过，功能状态见 [TEST.md](TEST.md)。

## 按需查询

1. 先按[工具索引](#工具索引)选择工具，再读取对应的操作说明；已有工具定义时，无需重复查询完整契约。
2. 开发时只查对应的 Schema 源码；运行实例的契约可通过 `editor_status({"topic":"contract"})` 查询，结果较大时须完整读取分页。
3. 文档与运行契约不一致时，先核对 `extensionVersion`、`installedVersion`、`schemaVersion`、`schemaHash`、`reloadRequired`；重编译后可能需要重载扩展并重新连接客户端。

## 通用约定

1. 使用 UUID 或工具明确支持的资源 URL 定位；写入附最近读取的 `expectedRevision`，版本冲突不执行写入。稳定性是内容采样结果，不是编辑器锁。
2. 支持分页的读取使用 `cursor/limit/fields/maxBytes`，以各工具 Schema 为准。默认响应预算 8192 字节，范围 1024..65536。大结果返回 `resultHandle`，通过 `editor_status` 读取，并跟随 `cursor` 至结束。
3. 写入回执包含 `operationId`、`revision`、`context` 和稳定性观察。`savedAsset/savedAssets/savedType` 指实际保存目标，`sourceAsset` 指来源；删除分别使用 `deletedAssets/deletedFiles`。
4. 失败返回 MCP `isError` 与 `error.code/message/details`。超时后用 `edit_history({"action":"status","operationId":"<操作ID>"})` 查询，禁止盲目重复提交未知结果的写入。
5. 资产失败补偿与场景 undo 分开；仅在回执确认时认为已回滚。还原失败返回 `rollbackError`。
6. 预制体源批量编辑使用实时节点树检测变化；no-op不声称保存。sourceVerified仅表示已核对源文件内容哈希改变，不替代保存重开验收；未落盘返回PREFAB_SAVE_NOT_PERSISTED。
7. 原生请求超时返回 `EDITOR_REQUEST_TIMEOUT`，结果可能未知；此时 `editor_status` 可报告 `EDITOR_RECOVERY_REQUIRED` 和原生消息，暂停新操作直到原请求结束或重载恢复，不自动重发写入。预览未就绪时，`run_scene.status` 返回阶段或错误，不把初始化中当作玩法成功。

## 工具索引

以下各项列出工具用途和主要输入。各 action 的条件必填规则以运行契约为准。

1. **`editor_status`**
   1. **用途 / action** `topic`: status / components / ui / diagnostics / contract
   2. **主要输入** 组件检索用 `search`；大结果用 `resultHandle`
2. **`find_nodes`**
   1. **用途 / action** 按 UUID、名称、路径或组件查找节点
   2. **主要输入** `uuid/name/path/component`，可限制 `root`
3. **`get_hierarchy`**
   1. **用途 / action** 层级分页及增量读取
   2. **主要输入** `root`、`depth`、`sinceRevision`
4. **`inspect_properties`**
   1. **用途 / action** 节点或组件 Inspector 属性及类型
   2. **主要输入** 必填 `uuid`；可选 `paths/includeSchema`
5. **`edit_nodes`**
   1. **用途 / action** create / delete / duplicate / rename / active / parent / reorder / layer / select / focus
   2. **主要输入** 单项 action 或 `edits`；创建可用 `tree/file`
6. **`edit_components`**
   1. **用途 / action** 添加、删除、重置组件
   2. **主要输入** 必填 `edits`
7. **`set_properties`**
   1. **用途 / action** 设置或重置序列化属性
   2. **主要输入** 必填 `edits`；先查询实际属性类型
8. **`manage_scene`**
   1. **用途 / action** create / open / save / save_as / close / configure / delete
   2. **主要输入** `asset/url`、`mode`、`dirtyPolicy`、`edits`、`force`
9. **`manage_prefab`**
   1. **用途 / action** create / open / edit / save / copy / delete / instantiate / unpack
   2. **主要输入** `asset/url/node/parent/tree/file/operations`；`restoreTarget` 默认 true
10. **`edit_prefab_overrides`**
    1. **用途 / action** query / apply / revert / apply_removed_component / revert_removed_component
    2. **主要输入** 必填 `action/node`；移除组件覆盖使用 `fileId`
11. **`query_assets`**
    1. **用途 / action** `mode`: search / info / meta / users / dependencies
    2. **主要输入** `asset/pattern/type`
12. **`edit_asset_properties`**
    1. **用途 / action** get / set / refresh；`kind`: importer / material
    2. **主要输入** 必填 `action/asset`；`paths/includeSchema/edits`
13. **`capture_prefab`**
    1. **用途 / action** capture（默认）/ list / delete
    2. **主要输入** `asset`、`mode`、尺寸、相机、透明背景；删除用 `file`
14. **`run_scene`**
    1. **用途 / action** start / refresh / status / stop / logs / inspect / assert / capture / input
    2. **主要输入** `asset/mode`；观察用 `node/component/path`，断言用 `checks`
15. **`apply_edits`**
    1. **用途 / action** 节点、组件、属性批量事务
    2. **主要输入** `operations` 或 `file`
16. **`edit_history`**
    1. **用途 / action** undo / redo / status
    2. **主要输入** 必填 `action`；查询操作用 `operationId`
17. **`manage_assets`**
    1. **用途 / action** create / read / write / copy / delete；`kind`: text / json / script / material
    2. **主要输入** `asset/url/content`；材质创建用 `effect/technique`
18. **`manage_animation`**
    1. **用途 / action** create / get / edit / copy / delete / bind / unbind
    2. **主要输入** `asset/url/clip/changes`；编辑必填 `expectedClipRevision`，绑定用 `node/component`
19. **`manage_terrain`**
    1. **用途 / action** create / get / edit / copy / delete / bind
    2. **主要输入** `.terrain`资源；编辑必填`expectedTerrainRevision/changes`；[Schema](src/features/terrain/schema.ts)

### 地形首版接口

仅支持 Creator 3.8.8 原生 V8 和默认空地形文件；历史版本拒绝写入，不自动转换。修改资源前须关闭所有正在编辑且引用该资产的场景/预制体，避免覆盖原生笔刷缓存。资产修改不进入场景 undo；共享资产的所有引用会受影响。光照图大小配置不包含烘焙。

栅格有效值遵循引擎的Math.floor(value*100)/100，例如0.29实际为0.28。create/edit成功回执的config、get返回的config/size及笔刷计算均采用有效值；get的sourceTileSize保留文件原值，后续保存不会重复取整。verified的verificationScope为imported-config-and-buffer-sizes，表示已独立读取导入配置和缓冲长度，不代表渲染或完整数据内容已验收。

活动地形编辑拒绝码为TERRAIN_ACTIVE_IN_SCENE，详情含asset/nodes。Creator 3.8.8禁止将含地形的节点转换为预制体，manage_prefab.create预检返回UNSUPPORTED_TERRAIN_PREFAB，不能通过此接口绕过原生限制。

```json
{"action":"create","url":"db://assets/Ground.terrain","config":{"tileSize":8,"blockCount":[1,1],"weightMapSize":128,"lightMapSize":128}}
```

先 get 取得 terrainRevision；edit 同时携带 expectedTerrainRevision 和项目 expectedRevision。changes 顺序应用，全部有效后才写入。

```json
{"action":"edit","asset":"<地形UUID>","expectedTerrainRevision":"<get返回值>","expectedRevision":"<项目revision>","changes":[{"op":"sculpt","mode":"raise","x":128,"y":128,"radius":48,"strength":4,"falloff":1}]}
```

1. configure：设置四项管理参数；缩小会丢弃边界外数据，重叠顶点按索引保留，权重按块最近邻重采样。
2. heights：region + 行优先 values，精确设置高度，也用于高度数据导入；get part=heights 用于导出。高度单位米，精度1/128，范围[-256,255.9921875]。
3. sculpt：raise/lower/flatten/smooth；flatten必填height。raise/lower的strength为米，flatten/smooth为混合比例（建议0..1）。
4. layer/remove_layer：设置或删除全局纹理层；layer需slot、detailMap、normalMap（可空）、tileSize、roughness、metallic。纹理必须为Texture2D UUID。
5. block_layers：x/y为块索引，layers固定四槽，空槽=-1；重排同步重映射权重，删除槽的权重转移到首个保留层。
6. paint：slot必须已分配给所有笔刷涉及块，strength为0..1；每个像素四通道字节权重之和为255。
7. 笔刷x/y表示地形局部X/Z米坐标，radius为米；heights与weights的region则是各自网格的整数索引。每次区域读取、设置或笔刷包围区域至多65536点，资源上限32MiB。
8. get part=summary/heights/weights/layers/blocks；数据查询使用limit/cursor/maxBytes分页。bind向已有node添加cc.Terrain并绑定资源；已有组件改绑使用set_properties。

本接口尚未在Creator内验收；原生重载、贴图依赖、渲染及碰撞刷新效果需要后续实测。

### 参数源码

1. **状态与契约** [editor](src/editor/schema.ts)
2. **节点、组件、属性、批量、历史** [nodes](src/features/nodes/schema.ts)
3. **场景** [scenes](src/features/scenes/schema.ts)
4. **预制体及覆盖** [prefabs](src/features/prefabs/schema.ts)
5. **资源与材质** [assets](src/features/assets/schema.ts)
6. **截图与运行预览** [preview](src/features/preview/schema.ts)
7. **动画与绑定** [animations](src/features/animations/schema.ts)

## 操作行为与示例

1. apply_edits仅支持edit_nodes/edit_components/set_properties，按顺序执行，$id引用同次创建对象；字面量$前缀使用$$。失败尝试回滚场景和历史，写入自动保存。
2. manage_prefab.edit默认恢复原目标；restoreTarget=false显式留在源编辑上下文。返回mcp-ref为资产范围引用，liveUuid仅供诊断。转换和引用修复组成单个撤销单元，资源文件不会因场景undo自动删除。
3. select/focus不保存内容；topic=ui提供实际选择和相机参数，不宣称目标已在视口可见。
4. importer只修改已有userData路径，syncNodeName为只读派生字段；导入后回读失配明确失败并尝试补偿。refresh支持UUID与项目URL，尚未登记的新文件使用URL。
5. capture_prefab默认action=capture，2D取景支持手动camera优先；list/delete只操作本扩展生成的截图。
6. run_scene默认mode=browser为扩展拥有的隔离窗口；editor支持start/refresh/stop；external不支持关闭用户浏览器和运行时观察。assert只验证checks中的条件，不把启动成功当作玩法正确。
7. 删除被引用场景必须显式设置 force；当前活动编辑目标不能删除。

### 材质读取与修改

继续使用 edit_asset_properties，kind=material。get 返回 effect、technique、当前 technique 各 pass 的属性和宏。includeSchema=true 时包括类型、只读、枚举、范围与数组信息。

~~~json
{"action":"get","asset":"<材质UUID>","kind":"material","includeSchema":true}
~~~

属性稳定路径使用 JSON Pointer：/passes/<pass索引>/props/<参数名> 或 /passes/<pass索引>/defines/<宏名>。名称中的 ~ 编码为 ~0，/ 编码为 ~1。pass 索引属于当前 technique。保留旧 data.<technique>.passes.<pass>.props|defines.<index> 路径。

~~~json
{"action":"set","asset":"<材质UUID>","kind":"material","expectedRevision":"<当前revision>","edits":[{"path":"/passes/0/props/mainColor","value":{"r":255,"g":128,"b":64,"a":255}},{"path":"/passes/0/defines/USE_TEXTURE","value":true},{"path":"/passes/0/props/mainTexture","value":{"uuid":"<Texture2D UUID>"}}]}
~~~

参数名、颜色/向量表示及宏类型必须采用当前查询结果，不能假定所有 effect 都有示例参数。effect 使用注册名称；technique 使用有效索引。切换 effect/technique 后采用新描述校验后续编辑，先前被覆盖的设置不继续作为最终断言。

贴图使用合法资源 UUID，允许清空的字段可传 null。资源类型、枚举、范围及只读约束在写入前检查。保存后重新导入并回读，成功返回 verified、effectiveChanges 和实际保存目标；失败返回 MATERIAL_VALUE_REJECTED 等错误及 rolledBack/rollbackError。

创建材质继续使用 manage_assets.create：

~~~json
{"action":"create","kind":"material","url":"db://assets/Example.mtl","effect":"builtin-unlit","technique":0}
~~~

组件绑定先通过 inspect_properties 查询实际组件 UUID、材质字段和槽位，再使用 set_properties。不假定所有渲染组件使用同一个字段名。数组可以整体设置，资源引用使用 {"uuid":"..."}；已知资产类型会校验匹配。场景与预制体源使用相同属性接口，源编辑保持原有 mcp-ref 规则。

### 动画资源操作

manage_animation.action：

1. **create**
   1. **必填项** url
   2. **行为** 创建新的 .anim；可附 clip 和 changes
2. **get**
   1. **必填项** asset
   2. **行为** 读取摘要、轨道、关键帧或事件
3. **edit**
   1. **必填项** asset、expectedClipRevision、changes
   2. **行为** 顺序编辑，整体提交
4. **copy**
   1. **必填项** asset、url
   2. **行为** 复制为新 .anim
5. **delete**
   1. **必填项** asset
   2. **行为** 引用/活动目标检查后删除；force 必须显式
6. **bind / unbind**
   1. **必填项** asset，node 或 component
   2. **行为** 绑定/解除 cc.Animation 剪辑

只接受独立 .anim；导入模型内的 @ 子资源不接受写入。URL 不允许覆盖既有资源。asset 是 UUID 或项目资源 URL。

动画时间统一使用秒。clip 可设置 name、duration、sample、speed、wrapMode。duration>=0，sample>0，speed>0。wrapMode 为 Default、Normal、Reverse、Loop、LoopReverse、PingPong、PingPongReverse。

~~~json
{"action":"create","url":"db://assets/Move.anim","clip":{"duration":1,"sample":60,"speed":1,"wrapMode":"Loop"},"changes":[{"op":"add_track","track":{"kind":"vector","componentsCount":3,"path":[{"kind":"property","value":"position"}],"channels":[{"index":0,"keys":[{"time":0,"value":0},{"time":1,"value":100}]}]}}]}
~~~

### 读取、定位与版本

get 的 part 默认 summary，返回 clip、trackCount、eventCount、clipRevision 和项目 revision。

1. part=tracks：轨道索引、类型、结构化目标路径、支持状态、通道和关键帧数量。
2. part=keys：关键帧及所属 track/channel；可按 track、channel 筛选。
3. part=events：事件索引、秒数、函数名与参数。
4. 结果采用 cursor/limit/maxBytes/resultHandle，按通用分页读取完整。

每次 edit 都要求最近 get 返回的 expectedClipRevision，防止轨道或关键帧索引已经变动。与项目级 expectedRevision 可同时使用。单次 changes 内索引指向前面操作执行后的当前结构。

~~~json
{"action":"edit","asset":"<AnimationClip UUID>","expectedClipRevision":"<get返回的clipRevision>","expectedRevision":"<当前项目revision>","changes":[{"op":"upsert_key","index":0,"channel":0,"key":{"time":0.5,"value":40,"interpolation":"cubic","leftTangent":0,"rightTangent":0}}]}
~~~

### 轨道、关键帧与事件

1. **configure** clip
2. **add_track** track
3. **set_track** index、track，完整替换指定轨道
4. **remove_track** index
5. **upsert_key** index、channel、key
6. **remove_key** index、channel、keyIndex
7. **add_event** event
8. **set_event** index、event
9. **remove_event** index

轨道 kind 支持 real、vector（2/3/4维）、quat、color、size、object。通道索引分别对应标量、向量分量、RGBA、宽高或单个对象曲线。初建轨道的 channels 可省略。

path 是有序段数组：hierarchy 的 value 为相对节点路径，component 为注册组件类型，property 为属性名，element 为非负数组下标。路径相对 cc.Animation 所在节点；编辑剪辑时不要求当前场景存在对应目标，实际绑定路径的有效性在后续运行验收中检查。自定义路径解析器与代理轨道不提供修改，原有未改轨道保留。

数值通道支持 constant、linear、cubic；可设置左右切线、权重及 tangentWeightMode（0..3）。四元数支持 constant/slerp，value={x,y,z,w} 必须归一化。对象曲线只支持 constant；值可为基本离散值、null 或 {"uuid":"...","type":"cc.SpriteFrame"} 等资产引用，type 为可选预期类型。SpriteFrame 目标会校验贴图帧类型。切线仅适用于数值通道。

upsert_key 替换同时间点（时间比较容差1e-6秒）；初建通道的重复时间、重复通道拒绝。写入通过assignSorted保证顺序，保留未改键值和切线；旧乱序曲线在写入时排序，重复键不能区分时拒绝，get不重排索引。所有关键帧和事件必须落在 [0,duration]，缩短时长不自动删内容。可在同一 changes 中显式删除越界内容，再提交最终合法结果。

事件格式为 {"time":0.5,"func":"onStep","params":["left"]}。Creator 3.8.8 原生事件参数为字符串数组。编辑只保存事件，不调用事件函数；同一时间可以有多个事件。输出事件按时间排序。

### Animation 组件绑定

~~~json
{"action":"bind","asset":"<AnimationClip UUID>","node":"<节点UUID>","bindingMode":"append","defaultClip":true,"playOnLoad":true,"expectedRevision":"<当前revision>"}
~~~

默认 append 并去重；bindingMode=replace 才替换 clips。node 没有 cc.Animation 时，创建组件和绑定放在同一场景批量事务内。component 可直接指定现有 cc.Animation 组件 UUID；同时指定 node 时必须属于同一节点。

defaultClip=true 设置默认剪辑，省略或 false 不主动改变已有默认剪辑。替换列表或解除绑定导致原默认剪辑被移除时，清空 defaultClip。playOnLoad 仅在显式传入时修改。

绑定保存后回读 clips、defaultClip 和显式修改的 playOnLoad；失败时尝试恢复场景与历史。资产内容编辑使用失败补偿，成功编辑不提供原生场景 undo 保证。源预制体可以先显式打开再绑定，或使用该源对应的 mcp-ref 节点引用。

### 主要错误

INVALID_ARGUMENT、TYPE_MISMATCH、READ_ONLY_ASSET、ASSET_IN_USE、ASSET_REVISION_CONFLICT、CLIP_REVISION_CONFLICT、OUT_OF_RANGE、DUPLICATE_CHANNEL、DUPLICATE_KEYFRAME、INVALID_INTERPOLATION、INVALID_QUATERNION、UNSUPPORTED_ANIMATION_ASSET、UNSUPPORTED_ANIMATION_TRACK、UNSUPPORTED_ANIMATION_CURVE、UNSUPPORTED_ANIMATION_PATH、LEGACY_ANIMATION_READ_ONLY、MATERIAL_VALUE_REJECTED、ANIMATION_VALUE_REJECTED、ANIMATION_BINDING_REJECTED。

## 保存与视口回执

节点批次以编辑前后场景内容比较决定是否保存。内容不变时返回 `modified:0, contentChanged:false, noOp:true, saved:false, persisted:false`，`savedAssets` 为空。`saved` 表示本次请求实际保存，不代表目标过去是否已经保存。

UI 聚焦返回 `focusStatus:command-submitted`、`focusVerified:false` 以及 `viewport` 实际快照；它只确认命令已提交，不承诺目标构图通过。`editor_status(topic=ui)` 的验证范围是视口快照，不能当作聚焦断言。

删除组件覆盖的顶层 `removedComponents` 汇总当前查询子树内同一实例的删除项，每项提供 `node` 与 `fileId`（兼容 `fileID`）；将该二元组传给单项应用/还原。嵌套 `prefab.instance` 保留 Creator 原始结构，不作为规范化操作列表。

状态同时返回运行/安装构建指纹，同版本重编译也会标记 `reloadRequired`，须重载扩展再回归。
