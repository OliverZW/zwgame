# 配置表关联总纲

覆盖现有 **18 个配置工作簿、54 张工作表**。主图回答配置从哪里来、由谁读取。字段索引给出具体来源、作用域、单位及校验口径。现有配置源表用于重构设计，游戏侧接入状态以各需求册的「功能核对」为准。

## 配置关系总图

从基础字典、场景初始化、朝会与任务、日结与世界变化到结算阅读。**关系箭头均从读取方指向数据来源。** 实线表示字段引用，虚线表示取数计算、初始化或规则依赖。橙色节点标记待确认的归属，紫色节点表示扩展，绿色节点表示 3D 表现绑定。

```mermaid
flowchart RL
    subgraph Base["基础字典"]
        B["Country · City · Character"]
        R["Logistics · ResourceType"]
    end
    subgraph Init["场景初始化"]
        S["Scenario · 参局国家 / 城市 / 道路"]
        N["Personnel · 人员与意愿"]
        I["CityEconomy / Military · 开局地方库 / 中央库 / 城防"]
        V["3D 表现 · Scene / Model / Spline / Camera"]
    end
    subgraph Auth["朝会与任务"]
        T["GameClock · 全局时钟与机会"]
        C["Court · 提交 / 席位 / 表态"]
        Q["TaskFlow · 获批任务 / 日结相位"]
    end
    subgraph World["日结与世界变化"]
        X["Logistics · 出库 / 在途 / 入库"]
        E["CityEconomy / Governance · 城市日结"]
        W["Military · 行军 / 军粮 / 战斗"]
        D["Diplomacy · 战和 / 交易"]
        A["Rival · 对手决策"]
        H["Intelligence · 情报与报告"]
    end
    subgraph Outcome["对局结果"]
        K["Conquest · 归属 / 灭亡 / 胜负"]
    end
    subgraph Extra["扩展"]
        P["Skill / Items · 技能与物品"]
    end
    G["待确认<br/>City 与 ScenarioCity 的归属及都城字段"]

    S --> B
    N --> B
    N --> S
    N --> C
    I --> S
    V --> S
    V --> B
    C -.-> T
    C -.-> N
    C -.-> E
    C -.-> H
    Q -.-> C
    Q -.-> T
    X -.-> Q
    X -.-> S
    X -.-> R
    E -.-> I
    E -.-> R
    W -.-> I
    W -.-> S
    W -.-> N
    W -.-> X
    W -.-> D
    D --> R
    D -.-> X
    H -.-> W
    A -.-> W
    A -.-> H
    A -.-> D
    K -.-> W
    K -.-> D
    K -.-> S
    K -.-> X
    P -.-> N
    P -.-> C
    G -.-> S
    G -.-> B

    classDef pending fill:#fff2d8,stroke:#ad6900,color:#382800,stroke-dasharray:4 3
    classDef ext fill:#f1e9fb,stroke:#704c93,color:#332342
    classDef view fill:#e1f3ea,stroke:#32705e,color:#153b31
    class G pending
    class P ext
    class V view
```

图中 `Personnel → Court` 的实线代表开局编制引用席位 ID，`Court ⇢ Personnel` 的虚线代表朝会读取任职者与偏好。两条线描述不同层面的依赖。区分这两类关系后，可先装载静态定义和索引，再校验组合关系，最后初始化对局对象。

## 字段关系索引

表名对应 [excfg 源表目录](../../../excfg/config/) 内的工作簿和工作表。**索引**指表头声明的 `MakeIndex`。**组合键**指业务上应唯一或应成对查询的字段。列出的外键、组合键、取值范围和完备性属于业务校验口径。excfg 的类型、Mask 与单字段唯一性校验规则见 [配置表规则](../../rule/config.md)。

### 基础字典与场景（12 张）

| 文件 · 工作表 | 来源或字段所有权 | 读取方与改动影响 | 作用域与键 | 单位与校验 |
| --- | --- | --- | --- | --- |
| Country.xlsx · `Country` | `id, name, description` 定义国家身份和展示 | 场景参局国、城市字典、人物编制和中央库初始化 | 全局，索引 `id` | 校验国家引用及名称非空 |
| City.xlsx · `City` | `id, name, description, modelPath` 定义城市身份与模型。`countryId → Country.id`，另有 `isCapital` | 城市展示、场景选城和 3D 模型选择。归属及都城字段见待确认项 | 全局，索引 `id`，`modelPath` 仅客户端 | 校验国家外键及模型绑定。核对与场景重复字段 |
| Character.xlsx · `Character` | `id, name, gender, birthYear, description` 定义人物资料 | `ScenarioRoster.characterId` 取姓名与资料。现任和历史记录按人物 ID 区分同名 | 全局，索引 `id` | `birthYear` 为资料中的年份。首版开局日号由时钟定义 |
| Scenario.xlsx · `ScenarioSelection@type` | `defaultScenarioId → Scenario.id` | 新局入口选取默认场景 | 全局单配 | 校验默认 ID 存在且有可用的开局数据 |
| Scenario.xlsx · `Scenario` | `id, name, peacefulStart` 定义剧本。`countryIds[] → Country.id` | 选国、加载参局国家、初始战和、对手识别 | 全局剧本索引 `id`。数组成员去重 | 两国样例校验各国均有场景城，拦截重复或越界国家 |
| Scenario.xlsx · `ScenarioCity` | `scenarioId → Scenario.id`、`cityId → City.id`、`countryId → Country.id`，`isCapital` 为场景初始都城标记 | 开局归属与首镜头，地方库、城防和人物出生点联查 | 行索引 `id`。组合键 `(scenarioId, cityId)` | 校验国家属于参局名单。首版每国恰好一座都城 |
| Scenario.xlsx · `ScenarioRoad` | `scenarioId` 作用域内 `fromCityId, toCityId` 关联两条场景城市记录。`days, bidirectional` 定义耗时和方向 | 军事、运输、出使、赴任、返朝及复员的逻辑路线与抵达日 | 行索引 `id`。路段端点按同场景组合键查找 | 游戏日，耗时正整数，端点不得相同。复查同向重边及连通性 |
| Scenario.xlsx · `ScenarioWorldView` | `scenarioId → Scenario.id`，`cameraPresetId → WorldCameraPreset.id`。`sceneAssetKey, terrainAnchorKey, cameraAnchorKey, cityAnchorRootKey, roadAnchorRootKey` 为资源或节点绑定键 | 客户端加载 3D 场景及相应根节点 | 仅客户端，索引 `scenarioId` | 资源键逐项与场景制作闭环校验。样例键属于制作约定 |
| Scenario.xlsx · `ScenarioCityView` | `(scenarioId, cityId) → ScenarioCity`，`anchorKey` 为该场景城市实例锚点。模型读 `City.modelPath` | 城市拾取、模型定位、城牌投影 | 仅客户端，索引 `id`，场景与城市组合唯一 | 检查每个启用城均有锚点，同场景锚点不重名 |
| Scenario.xlsx · `ScenarioRoadView` | `roadId → ScenarioRoad.id`，`splineKey` 定位世界路径曲线 | 军团与运输贴地动画。双向折返可沿曲线逆序 | 仅客户端，索引 `roadId` | 曲线两端应落在对应城锚点。替换曲线时抵达日应保持一致 |
| Scenario.xlsx · `WorldCameraPreset` | `id, startPitchDeg, minPitchDeg, maxPitchDeg, startDistance, minDistance, maxDistance, labelLiftPx` 定义镜头和城牌偏移 | 3D 相机、城牌投影与可读性 | 仅客户端，索引 `id` | 俯角单位为度，距离为世界单位，城牌偏移为 px。初始值落在合法范围 |
| Scenario.xlsx · `WorldUnitView` | `id, unitKind, modelAssetKey, markerAssetKey, labelOffsetPx, pickRadiusWorld` 定义世界单位样式 | 军团与运输对象的模型、旗标和拾取 | 仅客户端，索引 `id`。`unitKind` 为实现注册键，首版样例为 `Army`、`Shipment` | 垂直偏移为 px，半径为世界单位。校验样式键、资源存在与正半径 |

### 时钟、朝会、人事与任务（14 张）

| 文件 · 工作表 | 来源或字段所有权 | 读取方与改动影响 | 作用域与键 | 单位与校验 |
| --- | --- | --- | --- | --- |
| GameClock.xlsx · `GameClock@type` | `secondsPerDayAt1x, allowedSpeeds, startingSpeed, initialProposalCount, proposalCapacity, proposalIntervalDays, proposalSubmitCost, initialDayNumber` | 全系统进度、顶栏、朝会扣费、存档 | 全局单配。暂停原因、计时进度及余额在本局保存 | 现实秒、倍率、游戏日和机会次数。初始倍率在允许列表内，初始机会及单案扣费受上限约束 |
| Court.xlsx · `Court@type` | `rulerVotes, ministerVotes, minimumFilledSeats, normalYesVotes, unmatchedSeatVote` 定表决口径。`requiredReserveTroops, requiredCivilianFoodDays, reservePolicyDays` 定政策门槛 | 正常及补缺计票、出征留守与口粮表态、治理和贸易预留 | 全局单配 | 票、席、人、游戏日。校验门槛与席位数及票数匹配。财政策略不充当提交限制 |
| Court.xlsx · `CourtSeat` | `id, role, label` 定义核心席位及展示 | 编制、朝会名单、投票规则、核心任用能力匹配 | 全局，索引 `id`。业务上 `role` 唯一 | 校验核心席覆盖及角色键一致性 |
| Court.xlsx · `CourtProposal` | `id, key, label, firstMatch, vacancyException` 定义议题目录及适用阶段 | 议题入口、投票规则和论辩选项的筛选 | 全局，索引 `id`。业务上 `key` 唯一 | 启用议题应有合法处理流程。补缺仍校验具体目标是否空席 |
| Court.xlsx · `CourtSeatVoteRule` | `proposalId → CourtProposal.id`，`seatId → CourtSeat.id`。`factKey, voteOnPass, voteOnFail, reasonOnPass, reasonOnFail` 给出事实分支 | 资格通过后计算大臣态度和公开理由 | 行索引 `id`，组合键 `(proposalId, seatId)` | 事实键查朝会册「表决事实」，票型为 Yes、No 或 Abstain。失败理由与成立理由分别检查 |
| Court.xlsx · `CourtPreferenceRule` | `proposalId → CourtProposal.id`，`preferenceKey` 与人物编制配对。其余 `factKey, voteOnPass, voteOnFail, reasonOnPass, reasonOnFail` 为事实分支 | 席位基础弃权时评估个人偏好 | 行索引 `id`。组合键 `(preferenceKey, proposalId)` | `None` 表示无偏好，无需建规则。偏好与议题没有匹配时保留基础弃权 |
| Court.xlsx · `CourtDebateOption` | `proposalId → CourtProposal.id`，`actionKey, label` 指向已注册的草案修改与展示 | 朝会论辩重写草案，再校验资格和重算倾向 | 行索引 `id`。动作键按议题的有效选项校验 | 动作完成后验证实际校验结果。重复同一事实不叠加 |
| Court.xlsx · `CourtAppointmentAbility` | `targetKey` 对应 `CityGovernor` 或 `CourtSeat.role`，`abilityKey` 指向 `ScenarioRoster` 四维之一。`minValue` 为参考线 | 人事提案的政治态度评估 | 行索引 `id`。业务上 `targetKey` 唯一 | 能力分。校验职位及属性键。达到门槛不代表候选必接受 |
| Personnel.xlsx · `ScenarioRoster` | `characterId → Character.id`，`scenarioId → Scenario.id`，`countryId → Country.id`，场景内 `startCityId → ScenarioCity.cityId`。`role, seatId, command, valor, strategy, governance, commandCap, valorCap, strategyCap, governanceCap, preference, preferenceKey` 定初始编制、四维与偏好 | 姓名与席位、主将统帅、外务和接管、候选人及技能扩展 | 行索引 `id`。场景人物组合唯一，核心席 `(scenarioId, countryId, seatId)` 唯一 | 大臣 `seatId → CourtSeat.id`，其他角色为 0。初始能力不高于相应上限。偏好参见上表 |
| Personnel.xlsx · `CandidateAcceptance` | `(scenarioId, characterId)` 关联场景候选，`acceptCityGovernor, acceptCoreSeat` 定样例意愿 | 朝会获批后的实际任用与交接 | 行索引 `id`，场景候选组合唯一 | 布尔值。校验确实是该场景 Candidate。按目标职位分支验证意愿 |
| Personnel.xlsx · `Personnel@type` | `exactAttributesVisible, requiresConsent, removeIncumbentFirst` | 人物卡信息、候选同意及换任时点 | 全局单配。当前任职单独存于本局 | 布尔值。验证换任未生效前名单不变，新人拒绝后按规则保留空缺 |
| TaskFlow.xlsx · `TaskFlow@type` | `deductOnStart, maxConcurrentTravelPerPerson, startProgressAtNextDay, saveOutsideCourt` | 获批后启动、差遣占用、进度与存档限制 | 全局单配。队列和快照属于本局 | 差遣数量与布尔开关。校验初始化、关会恢复、启动复核与恢复存档 |
| TaskFlow.xlsx · `DayPhase` | `id, key, label` 定相位及顺序 | 世界日结与同日冲突消解 | 全局索引 `id`。相位键唯一 | 依 ID 确认 Agreement、Arrival、Campaign、CityLedger 的顺序 |
| TaskFlow.xlsx · `TaskResultKind` | `id, key, label` 定状态字典 | 任务列表、消息、存档中的状态对照 | 全局索引 `id`，业务上 `key` 唯一 | 每种可见状态关联同一实际任务记录。校验注册状态键和文案 |

相关来源：[开局与地图](../../excel/01%20开局与地图.xlsx)、[朝会与表决](../../excel/03%20朝会提案与表决.xlsx)、[授权与日结](../../excel/04%20授权、日结与存档.xlsx)、[人物与人事](../../excel/08%20人物、人事与履职.xlsx)。

### 城市、治理与物流（9 张）

| 文件 · 工作表 | 来源或字段所有权 | 读取方与改动影响 | 作用域与键 | 单位与校验 |
| --- | --- | --- | --- | --- |
| CityEconomy.xlsx · `CityEconomy@type` | `residentsPerGrain, baseGrainPerDay, upgradedGrainPerDay, farmCostGold, farmDays, farmLimitPerCity, dailyLocalExpense, arrearsPolicy` 定义基础收支。 `startingTaxBandId → CityTaxBand.id` | 城市日结、农田改良、朝会居民口粮及资源预留 | 全局单配。本地库存及欠账单独存于本局 | 人每份粮、粮或金每天、金币、日结数。除数为正，税档引用有效，欠账按配置策略清偿 |
| CityEconomy.xlsx · `CityTaxBand` | `id, name, goldPerDay, supportDelta` 定义税档的税金与民心变化 | 治理选项、城市税收、民心与朝会治理收益预判 | 全局，索引 `id`，运行时税档由本局城市引用 | 金每天、民心点每天。校验起始税档存在，变更仅生效后计入 |
| CityEconomy.xlsx · `CityEconomyStart` | `(scenarioId, cityId) → ScenarioCity`，`residents, gold, grain` 给地方开局人口和库存 | 新局初始化地方库、居民口粮和征召人口来源 | 行索引 `id`，场景与城市组合唯一 | 人、金、粮。数值非负，场景启用城市需有初始数据 |
| CityEconomy.xlsx · `CentralReserveStart` | `scenarioId → Scenario.id`，`countryId → Country.id`，`gold, grain` 给中央库初始库存 | 新局中央储备、正式与临时驻地的库区区分 | 行索引 `id`，`(scenarioId, countryId)` 唯一 | 金、粮。国家必须参局。中央库与都城地方库分别记账 |
| Governance.xlsx · `Governance@type` | `initialSupport, initialOrder, shortageSupportLoss, unpaidOrderLoss, normalOrderRecovery, orderRecoveryCap, captureLoss, warningThreshold, warnedOutputPercent, supportMin, supportMax, orderMin, orderMax` | 城市状态、税粮预警、夺城接管与扩展叛乱 | 全局单配。本局分别记录民心及治安 | 点及整数百分比。上下界包住初始值及恢复上限。两项同时触发预警时只套一次折减 |
| Governance.xlsx · `CivilUnrestStage` | `id, key, label, enabled` 定义分阶段预警与扩展状态 | 城市风险展示和后续叛乱流程 | 全局，索引 `id`，业务状态键唯一 | 阶段开关。校验首版启用范围，叛乱阈值和阶段耗时待确认 |
| Logistics.xlsx · `ResourceType` | `id, key, name, civilianRation, militaryRation` 定义资源身份与用途 | 贸易双方资源 ID，调拨、救济、仓库与军粮分类 | 全局，索引 `id`，业务资源键唯一 | 数量按类型记，金与粮不混算。仅符合用途的资源可承担相应口粮 |
| Logistics.xlsx · `ShipmentState` | `id, key, label, holdsCargo` 定义运输状态和货物归属属性 | 在途显示、出库扣减、到达及返程入账 | 全局，索引 `id`，业务状态键唯一 | 同一批次仅在一个位置记货，状态变化时验证货物守恒 |
| Logistics.xlsx · `Logistics@type` | `fixedRoutes, validateOnArrival, blockedRoutePolicy` 定义运输规则。路线取 `ScenarioRoad` | 调拨、救济、军粮补给、双边贸易和返程 | 全局单配。出发点、目标、路线与货物状态属于本局批次 | 校验到达时实际控制权与协议，通行失效按已注册策略处置。同一批次仅可入库一次 |

相关来源：[城市财政](../../excel/05%20城市财政与生产.xlsx)、[城市治理](../../excel/06%20民心、治安与接管.xlsx)、[调拨与运输](../../excel/07%20调拨、补给与运输.xlsx)。

### 军事、外交、情报与对手（11 张）

| 文件 · 工作表 | 来源或字段所有权 | 读取方与改动影响 | 作用域与键 | 单位与校验 |
| --- | --- | --- | --- | --- |
| Military.xlsx · `Military@type` | `preparationDays, regularRecruitPerGold, foodDaysToAttack, supplyWaitMaxDays, garrisonBonus, commanderPowerDivisor, casualtyDivisor, defaultMorale, roundMoraleLoss, higherLossPenalty, retreatMoraleBelow, soldiersPerGrain, noFoodMoraleLoss, restMoraleRecovery, restMoraleCap, attackPowerRatioPercent, arrivalBattleDelayDays, levyLossPolicy` | 征召、编组、军粮、开战、退出、休整、朝会作战建议和对手备粮 | 全局单配。兵力、统帅、军粮与士气读取本局军团或场景状态 | 游戏日、人数、金、士气点、整数百分比。除数须正，日数及损失为非负，双边伤亡用同一轮初始状态 |
| Military.xlsx · `CityGarrisonStart` | `(scenarioId, cityId) → ScenarioCity`，`regulars, levyCapacity, defenseCommand` 定义开局守备及无有效守将时的代理统帅值 | 常备军和临召初始化、守城战力、来源城动员预算 | 行索引 `id`，场景与城市组合唯一 | 人和统帅点。兵额非负，守备行覆盖场景启用城市 |
| Military.xlsx · `CampaignExample` | `fromCityId, targetCityId → City.id`，`commanderId → Character.id`，`regulars, levy, grain` 提供出征样例输入 | 回归验证，复算战事和军粮 | 样例行索引 `id`。表内无 `scenarioId` | 人和粮。走读时应显式代入首版场景及其编制 |
| Military.xlsx · `MilitaryFixture@type` | `capitalDefenseCommand, firstBattleDefenseCommand` 为回归样例的守方统帅对照值 | 验算首战和次战。实际战斗读取有效守将或 `CityGarrisonStart.defenseCommand` | 全局单配，样例验证口径 | 统帅点。样例与实际守备输入一致时，两次回归均应可复算 |
| Diplomacy.xlsx · `Diplomacy@type` | `truceDays, restorePreTruceWar, returnIfReceiverFalls, continueIfSenderFalls, talkDaysAfterArrival, agreementActiveDelayDays, warActiveDelayDays, unavailableTradeSidePolicy` 定义条约与善后 | 开战许可、停战日期、贸易调拨、亡国在途分支 | 全局单配。条约生效与到期记录在本局 | 游戏日、布尔与策略键。谈判、签订和生效分别核对日期。同日协议优先于交战 |
| Diplomacy.xlsx · `TradeExample` | `giveResourceId, receiveResourceId → ResourceType.id`，`giveAmount, receiveAmount` 为双方各自约定量 | 一次性交换模板、双方独立发运及实收 | 模板索引 `id`。两个方向各自产生运输批次 | 资源数量，原则上为正。用具体实际仓库验证支付与入库 |
| Diplomacy.xlsx · `AgreementKind` | `id, key, label, firstMatch` 定义对外条款目录 | 朝会外交表单、条约记录、对手答复及扩展交易 | 全局，索引 `id`，协议键唯一 | 按 `firstMatch` 校验启用范围，扩展条款的业务实现另行验收 |
| Intelligence.xlsx · `Intelligence@type` | `worldPositionsVisible, sharedNationalIntel, enemyUnitBucketSize, specialReconFirstMatch` 管理位置、情报共享和估计精度 | 3D 世界标记、朝会事实与对手判断 | 全局单配。估算区间以本局情报快照为准 | 档宽为人数且须正。镜头与视野裁剪不改变共享信息 |
| Intelligence.xlsx · `IntelKind` | `id, key, label, snapshot` 定义情报类别与快照属性 | 当前事实、历史报告展示与核查入口 | 全局，索引 `id`，类别键唯一 | 布尔与类别键。旧报告保留当时记录的日期和人数区间 |
| Rival.xlsx · `RivalRule@type` | `checkIntervalDays, minimumAvailableTroops, initialAttackTroops, minimumFollowupTroops, targetGarrisonBelow, compareGarrisonEstimateMidpoint, tieBreakSameTripByCityId, tradeReserveDays, acceptTruceWhenThreatened, acceptTruceWhenUnableToFight, minimumGarrisonAfterLaunch, extraCampaignFoodDays` 定义对手策略 | 周期检查、出征与续攻、贸易和停战判断。供给继续读军事、库存和逻辑路线 | 全局单配。对手启用国家来自本局场景 | 游戏日、人数及开关。检查出兵后留守、本国可见情报与同一运输规则 |
| Rival.xlsx · `RivalActionKind` | `id, key, label` 定义策略动作与展示 | 生成行动记录及可公开的对手动向 | 全局，索引 `id`，业务动作键唯一 | 动作必须能对应明确的任务或答复类型 |

相关来源：[军事与战斗](../../excel/09%20军事出征与战斗.xlsx)、[外交与贸易](../../excel/10%20外交、停战与贸易.xlsx)、[情报](../../excel/11%20地图情报、战报与侦察.xlsx)、[对手策略](../../excel/15%20对手国家策略.xlsx)。

### 对局结果、技能与装备（8 张）

| 文件 · 工作表 | 来源或字段所有权 | 读取方与改动影响 | 作用域与键 | 单位与校验 |
| --- | --- | --- | --- | --- |
| Conquest.xlsx · `ConquestRule@type` | `fallAtZeroCities, victoryNeedsAllCities, victoryNeedsNoOtherCountries, temporaryCourtAllowed, preferOriginForDemobilization, tieBreakDemobilizationByCityId, capitalCaptureLootPercent, noDemobilizationDestinationPolicy` | 城市控制权变化、临时驻地、亡国清算、复员与胜负 | 全局单配。所有城市以本局场景列表为范围 | 布尔、整数百分比和策略键。缴获比例在 0 至 100，清算验证已在途批次不会再被划入留库 |
| Conquest.xlsx · `MatchResultKind` | `id, key, label` 定义胜负类型 | 结算页、存档冻结及结果日志 | 全局，索引 `id`，业务结果键唯一 | 覆盖玩家胜利与失败两种结算出口 |
| Skill.xlsx · `SkillRule@type` | `enabledInFirstMatch, passiveAndTriggeredOnly, requiresEquip, hasSkillLevels, sameSourceRefresh, stackSeparateSources` | 技能开放、触发与人物效果栈 | 全局单配，首版关闭技能结算 | 布尔。扩展用同源刷新与异源叠加场景做验收 |
| Skill.xlsx · `SkillDefinition` | `modeId → SkillMode.id`，`name, conditionKey, effectKey, durationDays, value` 定义技能 | 扩展技能来源、触发及属性计算。当前只有表头 | 全局，索引 `id`。条件和效果键需注册 | 持续时间按游戏日，数值单位由效果语义确定。正式录入前校验键与效果搭配 |
| Skill.xlsx · `SkillMode` | `id, key, label` 定义常驻或触发模式 | 技能定义和人物技能页 | 全局，索引 `id`，模式键唯一 | 核对模式及与之匹配的条件、持续时间 |
| Items.xlsx · `ItemRule@type` | `enabledInFirstMatch, lootEquipmentNationOwned, allocationKeepsOwnership, giftNeedsCourt` | 扩展装备、配发、赏赐与国家公物规则 | 全局单配，首版关闭。所有权和持有者存于本局实例 | 布尔。核对配发只转移持有使用权，赏赐按执行时点转移所有权 |
| Items.xlsx · `ItemKind` | `id, key, label, equipmentSlot` 定义部位分类和消耗类型 | 物品定义、穿戴及分类展示 | 全局，索引 `id`，类型键唯一 | 布尔与分类键。校验穿戴物品属于有效部位 |
| Items.xlsx · `ItemDefinition` | `kindId → ItemKind.id`，`name, effectKey, value, durationDays` 定义物品及效果 | 扩展物品实例和人物属性变化。当前只有表头 | 全局，索引 `id`。实例与定义分开登记 | 游戏日与效果对应单位。校验效果键及适用槽位，实例扣减有独立记录 |

相关来源：[争霸与结算](../../excel/14%20争霸、国家存亡与结算.xlsx)、[技能](../../excel/12%20技能与限时效果.xlsx)、[装备与道具](../../excel/13%20装备、道具与归属.xlsx)。

## 三条玩法链走读

### 1. 两国四城开局与 3D 地图

1. 新局从 `ScenarioSelection.defaultScenarioId = 1` 找到 `Scenario.id = 1`。当前 `countryIds` 为 `1|2`，开局双方和平。根据 `ScenarioCity` 加载四城。国家 1 的都城和边城为城市 1、2，国家 2 的都城和边城为城市 3、4。
2. 地方库、城防和人物出生城都在所选场景内匹配城市。每城样例居民 1000、地方金 60、地方粮 90。中央库按场景和国家分别取金 40、粮 40。当前 `City` 与 `ScenarioCity` 的四条样例记录归属和都城标记都一致。开局采用场景记录，重复字段的长期归属见下方待确认项。
3. 逻辑路线由 `ScenarioRoad` 定义。城市 **1 → 2 → 4 → 3** 的双向路段依次耗时 **1、2、1 个游戏日**。地形、城市模型和贴地曲线属于 3D 世界。客户端从 `ScenarioWorldView` 绑定场景和相机，经 `ScenarioCityView` 找城锚点，经 `ScenarioRoadView.roadId` 找表现曲线。
4. 核对影响时分别试改：路段 `days` 从 2 改为 3，横跨边城这段的预计抵达应随之推迟。若只更换 `splineKey` 对应的曲线或相机预设，透视、投影及插值画面会变化，行程期限与当天结算仍按原逻辑路段计算。

对应来源：[首版开局](../../doc/first-match.md#开局条件与地图)、[开局与地图需求](../../excel/01%20开局与地图.xlsx)。

### 2. 朝会提案、实名席位与人事

| 阶段 | 数据来源和判断 | 写入本局的数据 |
| --- | --- | --- |
| 实名名单 | `CourtSeat.id` 定义席位，开局由 `ScenarioRoster` 建立场景、国家、席位和人物对应关系。打开朝会后基于当前任职关联 `Character.name`。 | 在任、参会与回避状态。正式投票时另存人物、席位、当时展示名与票型的快照 |
| 提交资格 | 读取当前案的目标、权限、实际库存等；`GameClock.proposalSubmitCost` 定成功受理后的消耗 | 资格失败保留草稿和机会，停止倾向与正式表决。政治反对的合法草案仍可受理 |
| 大臣表态 | 用 `CourtSeatVoteRule` 取议题和席位的事实分支，基础弃权才看已注册人物偏好。留守和居民口粮分别取朝会门槛 | 计票及公开理由。成功受理只扣一次机会，获批才排入执行队列 |
| 人事履职 | 通过表决的任用在获批任务启动后，用 `CandidateAcceptance` 查询该场景、该人物和目标类型的意愿 | 拒绝按换任规则保留空缺。到任交接后更新当前任职，历史表决继续使用当时快照 |

出征样例中的来源边城有 **90 粮、1000 名居民**。按 `CityEconomy.residentsPerGrain = 100`，每天需 `ceil(1000 / 100) = 10` 粮。财政席根据 `Court.requiredCivilianFoodDays = 3` 检查 **30 粮**预留。两案均假设目标、授权和动员资格合法，且留守达到 `Court.requiredReserveTroops = 20`。

| 携行粮 | 正式提交 | 预计余粮 | 财政席 | 普通案结果 |
| --- | --- | --- | --- | --- |
| 40 | 来源库可支付 | 50 ≥ 30 | 赞成 | 君主 2＋军事席 1＋财政席 1＝4，达到门槛 |
| 70 | 来源库仍可支付 | 20 ＜ 30 | 反对 | 君主 2＋军事席 1＝3，未达门槛 |

这条链考察居民口粮与政治态度。`Military.foodDaysToAttack` 衡量军团实际开战所需的随军粮天数。`Court.reservePolicyDays` 用于治理、调拨、外交和作战建议等其他预留事实。这三项分别维护，计算时引用正确的资源账户与需求方。

对应来源：[首版大臣判断](../../doc/first-match.md#大臣判断与人才)、[核心玩法计票](../../doc/gameplay.md#表决方式)、[朝会册「表决事实」](../../excel/03%20朝会提案与表决.xlsx)、[人才任用](../../doc/personnel.md#招揽与任用)。

### 3. 库存、军团口粮与对局结果

**下面这张图采用时间箭头，表示先后顺序。** 每个日结开始时依照 `DayPhase` 处理。若任一相位发生城市控制权变化，在该变化后立即检查亡国并处理胜负。未结束的对局才继续后续相位。

```mermaid
flowchart LR
    A["1 协议与城市交接<br/>Agreement"] --> B["2 人员物资抵达<br/>Arrival"]
    B --> C["3 军粮与战斗<br/>Campaign"]
    C --> D["4 城市日结及报告<br/>CityLedger"]
    A -.-> E["发生控制权变化时立即处理亡国及胜负"]
    C -.-> E
    E --> F{"本局结束"}
    F -->|"是"| G["冻结结算时点、批次与任务"]
    F -->|"否"| H["继续未完成的相位"]
```

**停战、补给和预定交战同日**的走读：

1. 协议进入生效日，先将双方关系变为有效停战。既有伤亡与现有控制权仍保留。
2. 到货读取同一运输批次及当前有效授权、归属与通行规则。合规时先从在途账移除，再计入接收方。需要等待或返程时继续维护原批次，货物暂不计入目的库。
3. 军团扣当天口粮，再根据当前战争状态判断能否交战。双方在有效停战期间当天不互攻。城市随后进行基础产出、居民口粮和地方维持费日结，治理状态及报告随结算结果更新。
4. 若另有有效移交或实际夺城，新归属写入本局的控制权记录。若某国失去最后一城，同一时点检查军团、人员、在途与协议善后及胜负。`ScenarioCity` 开局记录继续用于新局初始化。

来源仓余额、目的仓余额、在途批次、当前军团粮、当前城权和已发生的协议都属于**本局状态**。模板数量、路段耗时及条件门槛保留在配置中。复核时要求发运仅扣一次来源库，返程或到货仅入一次相应的库，同一批次在任何时点只有一个货物记账位置。

对应来源：[对局运行规则](../../doc/simulation.md#同一时点的结算顺序)、[首版同日算例](../../doc/first-match.md#对局样例与数值检查)、[争霸与国家存亡](../../doc/conquest.md)。

## 待确认的配置归属

| 涉及字段 | 当前证据与歧义 | 影响 | 需确认的数据所有者 |
| --- | --- | --- | --- |
| `City.countryId / isCapital` 与 `ScenarioCity.countryId / isCapital` | 首版四城的两份值一致，场景允许定义开局归属。多场景下基础字典里的对应字段应退役还是继续作为世界默认值，尚无定案 | 场景切换、选国、开局镜头、都城转移和查城 | 场景初始化负责剧本归属。城市字典是否保留独立的默认值，由场景和城市数据共同决定 |
| `ResourceType` 与 `CityEconomyStart.gold / grain`、`CentralReserveStart.gold / grain`、`CampaignExample.grain` | 首版金粮用独立字段，同时有资源字典。扩展到更多资源时，哪些初始化表应改为按资源 ID 逐行记录尚待确认 | 开局库存、贸易、日结、军粮和存档结构 | 资源目录归物流字典。各账户的初始数据由经济、军事和场景共同确定 |
| `CampaignExample.fromCityId / targetCityId / commanderId` | 样例表没有场景键。当前可用首版剧本明确验证。新增剧本后，城市和人物的全局 ID 无法单独表达试算所用的守备和开局配置 | 军事回归、场景配表和自动验收 | 军事确定样例输入。场景明确击中哪套编制和初始属性 |
| `CourtSeatVoteRule.factKey`、`CourtPreferenceRule.factKey`、`CourtDebateOption.actionKey`、`CourtAppointmentAbility.abilityKey` | 字段存在，朝会册已有事实口径。键的可用值由业务注册逻辑识别。源表的字符串类型不能独立约束拼写、适用议题或所需输入 | 计票、候选能力判断、公开理由及草案重算 | 朝会负责事实和论辩动作契约。人物负责能力字段。重构时明确业务校验落点 |
| `ScenarioWorldView` 资源键、`ScenarioCityView.anchorKey`、`ScenarioRoadView.splineKey`、`WorldUnitView` 资源键 | 样例已给绑定约定，正式场景节点及资源仍需制作和交叉核验 | 3D 场景加载、拾取、贴地移动、城牌与军旗显示 | 场景美术提供资源和锚点，客户端维护绑定。逻辑路线仍归 `ScenarioRoad` |
| `SkillDefinition.conditionKey / effectKey / value` 与 `ItemDefinition.effectKey / value` | 类型字段已存在，两张定义表当前无行。两个系统是否共用效果注册范围、单位和叠加策略尚未落实成数据契约 | 技能触发、装备、人物属性和持续效果 | 人物属性和效果系统需统一确定语义，技能与道具各负责自己的定义和来源 |

后续新增配置时，先用总图确认其读取方和已有数据来源，再在字段索引登记作用域、引用键、单位和验证方式。对于同一值被多个系统读取的情况，先确认它们是否衡量同一个对象、在同一个阶段生效，再决定复用。业务外键和组合键的校验需由配表检查或重构代码覆盖。

## 核对口径

- 数量按当前 `excfg/config` 中 18 本源表统计，54 张工作表在索引中各出现一次。源表和需求册共同作为设计证据。
- 主图的成员表聚合关系与字段索引一一可追溯。时间图使用 `DayPhase` 顺序，样例走读使用首版配置以及需求册已经写明的结算规则。
- 3D 资源、正式扩展数据和系统接入需要另行验收。总纲中的关系用于配置设计与重构对照。
