# 架构深度评审（2026-12-02）

| 项 | 值 |
| --- | --- |
| 评审对象 | 当前 checkout 的 SoForge Harness（Cordis 插件化内核 + 宿主/客户端核心分层 + 智能体与技能域） |
| 基线 | 1086 家具智能体交付后；`package.json` 版本 0.1.0 |
| 评审方法 | 读代码为主、文档为辅；文档与代码冲突时以代码为准并登记为发现；能复算的结论一律跑脚本 |
| 结论 | 骨架成立、边界可复算；主要风险集中在「运行态生命周期」与「声明与实现不一致」两类，不是分层错误 |
| 未覆盖 | 真实 LLM + ComfyUI 端到端、`build`、全量 `test`、桌面冒烟、两视口实点、MCP 外部客户端联调 |
| 配套文档 | 智能体与技能的职责定义见 [DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md) |

## 1. 结论摘要

1. **形态判断**：这是**单进程插件化模块化单体**——Cordis 服务容器 + 编译期插件表 + 协议双投影（IPC/MCP）。
   它不是微内核，也不是微服务。对「一套执行体、多形态客户端即插即用」的目标，这个形态是对的；
   代价是故障域单点（一个插件把进程拖垮就全挂）与「服务可选」带来的 `PENDING` / `degraded` 状态复杂度。
2. **边界可复算**：5 条分层判据与 MCP 契约快照都能被脚本复算（本次均 EXIT 0），
   这比文档里的承诺可靠；但文档中的**手写数字已经开始漂移**——本次订正了 handler 数（63→66）
   与 workspace 数（10→16），仍余需求台账的重复条目（R-09）。
3. **最强的不变量**是「智能体执行面拿不到宿主句柄」——由封闭 `AgentGateway` 类型 + 单测断言共同保证；
   **最弱的是「工具白名单」与「能力串」**——只有声明字段，全仓没有任何强制点（R-03）。
   这类「声明大于实现」比缺功能更危险：它会让后续读者以为权限已经收住了。
4. **最大功能缺口是运行态只活在内存**：`interrupted` 状态在协议里存在、续跑逻辑也接受它，
   但**没有任何写入点**；进程重启后库里的在途快照既不能取消也不能续跑（R-01）。
   因此「断点续跑」实际语义是「同进程内从失败步骤续跑」，与文档措辞不一致。
5. **结构债集中在两处**：内容词表与执行器同包（`harness-agent` 2229 行，其中 1092 行是四套预设骨架，R-04），
   以及技能定义分散在运行时、领域、协议、宿主四个位置（R-08）。两者都会让「再加一个智能体 / 再加一个技能」的边际成本上升。

## 2. 评审方法与证据

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 分层判据 1–5 | `node scripts/check-package-boundaries.mjs` | EXIT 0：`packages/*` 无 electron、无深路径；`core` 自包含；`host` 不引用客户端层 |
| MCP 契约快照 | `node scripts/contract-snapshot.mjs --check` | EXIT 0：4 个工具一致，sha256 `4bff648958c6…` |
| 类型检查 | `npm run typecheck` | EXIT 0（16 个工作区声明 typecheck，desktop 含 web/node 双配置） |
| 智能体单测 | `npm test -w @spaceforge/harness-agent` | 30 例通过（含技能作用域、重试、超时、确认门、队列、续跑） |

只跑了上述四项。**未跑** `npm run build`、全量 `npm test`、`smoke:desktop`，因此本评审不对
「桌面能否启动」「插件是否全 ACTIVE」做断言，只对静态结构与已执行门禁做断言。

阅读范围（按依赖方向自上而下）：`apps/desktop/src`（renderer/preload/shared 抽样）→ `core/`（types/domain 抽样）
→ `host/src/main`（`index.ts`、`harness-plugins.ts`、`harness-bundles.ts`、`harness-agent-host.ts`、
`bindings/ipc/*`、`workspace-db.ts` 增量）→ `packages/harness-{core,protocol,domain,runtime,agent,agent-*}`
→ `scripts/`、`gates/`、`config/`、`docs/`、`.agents/skills/`。

## 3. 架构现状

### 3.1 分层与依赖方向

依赖单向，形态层 → core → 协议栈；宿主与形态层只经协议交互：

```
形态层    apps/desktop（Electron UI + 产品装配）        未来 web/cli/mobile 只自带 UI 与适配装配
客户端核心 core/         domain · ports · application · api(BFF) · workspace(协议数据层) · types
宿主层    host/src/main  装配根(index) · 内核装配(kernel-host/plugins/bundles) · bindings/ipc/*(66 handler) · 系统能力
协议栈    packages/harness-{core,protocol,domain,llm,runtime,agent,agent-*} + react-ui
```

关键事实（本次核对）：

| 项 | 实测 | 文档旧值 |
| --- | --- | --- |
| 编译期插件 id | 30（`HARNESS_PLUGIN_IDS`） | 30 |
| 已实现插件 | 25（缺 `tool-llm-text`、`skill-provider-extension`、`policy-*` 三件） | 25 |
| 桌面 profile | 24（desktop-core 9 + comfy 3 + llm 1 + agents 9 + transport 2） | 24 |
| dev profile | 25（+`dev-hmr`） | 25 |
| IPC handler | 66 处 `handle(IPC.*)` 注册 | 63 |
| 内置智能体 | 8（character/scene/monster/weapon/vehicle/ecommerce/food/furniture） | 8 |
| 预设骨架 | 4（visual/commerce/menu/furniture） | 4 |
| 内置技能 | 3（`t2i`/`edit`/`archive`）+ 自定义 `custom-*` | 3 |

### 3.2 装配链与运行对象图

`Profile → Bundle（编译期常量）→ Patch（按插件 id 覆盖配置）→ kernelHost.start()`。
插件表不做目录扫描、不加载第三方代码——这是安全与可预测性的来源，应继续守住。

运行期对象关系（按调用方向）：

```
transport-ipc ──┐                     ┌── llm-gateway → ctx.llm（委派路由，models 优先，config 兜底）
                ├─→ ctx.harness ───────┤
transport-mcp ──┘   (HarnessRuntime)   ├── comfy-gateway → ctx.comfy（ComfyUI HTTP）
                        │              └── engine-comfyui → ctx.engine（子进程/外接端点）
                        ↓
                   skill-registry(ctx.skills) ← skill-provider-builtin / -custom（来源端口）
                        ↑
agent-runtime(ctx.agents) → AgentExecutor → AgentGateway → 上述 harness/llm + store(只写) + audit
                        ↑
         8 个 agent-* 插件 → AgentRegistry（预设来源，卸载即撤销）
```

两条独立边界值得强调：

- **技能层限额与智能体层限额互不知情**：`MAX_CONCURRENT_RUNS = 2`（技能层）、
  「每账号 1 个执行 + 3 个排队」（智能体层）。智能体一次运行内串行调用技能，所以正常情况下不冲突；
  但桌面工作台直连技能与智能体并行时会撞上技能层限额，而该错误被当作可重试（R-02）。
- **`agents.*` 不进 MCP**：`packages/harness-runtime/src/mcp.ts` 只注册四工具，`agents` 无任何投影。
  这条边界目前是靠「没人去加」而不是靠判据守住的（快照只能发现已注册工具的变化）。

## 4. 不变量：谁保证、怎么复算

| # | 不变量 | 保证者 | 复算方式 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | `packages/*` 不引用 electron、无深路径 | 目录约定 + 判据脚本 | 边界检查 | 强制 |
| 2 | `core/` 自包含（不引 host/apps/@desktop） | 判据脚本 | 边界检查 | 强制 |
| 3 | `host/src` 不引 core/apps/渲染层 | 判据脚本 | 边界检查 | 强制 |
| 4 | 协议是唯一事实源，IPC/MCP 只是投影 | 结构 + 契约快照 | 快照 sha256 | 强制（仅 MCP 面） |
| 5 | MCP 只暴露四工具、`skillId` 冻结 | 快照基线 | 快照 diff | 强制 |
| 6 | 智能体技能步骤 ∈ `skillScope` | 执行器步骤边界 | 单测 + 预设断言 | 强制 |
| 7 | 智能体执行面拿不到 `llm/comfy/store/secrets` | `AgentStepContext` 类型 + 网关闭包 | 类型检查 + 单测键集合 | 强制 |
| 8 | 插件卸载后注册回基线、依赖级联卸载 | Cordis `ctx.effect` + `inject` | 单测 + 冒烟（本次未跑） | 强制 |
| 9 | 取消贯穿 IPC → runtime → agent | 每请求 AbortSignal | 单测（部分路径） | 部分 |
| 10 | 工具白名单生效 | 无 | 无 | **仅声明** |
| 11 | `capabilities` 可用于授权 | 无 | 无 | **仅展示**（文档已声明，代码无强制） |
| 12 | 运行可跨重启续跑 | 无 | 无 | **未实现** |
| 13 | 配额 / 出口 / 审批 | `policy-*` 三插件 | 未实现 | **悬空** |
| 14 | 归档步骤把运行落库 | 执行器 `persist` 分支 | 只返回 `archivedAt` | **名不符**（R-06） |

判断：1–8 是真正被守住的，9 部分，10–14 是「文档或字段承诺了、实现没接上」。
架构评审最该做的不是夸 1–8，而是把 10–14 逐条定性——它们决定了下一个需求是「加功能」还是「还债」。

## 5. 关键设计决策评审

### D1 单进程插件化单体 + 协议双投影

- **收益**：装配可预测（编译期常量）、卸载可复算（`ctx.effect`）、客户端可替换（协议单源）、
  本机能力（Ollama/ComfyUI）不必为每个客户端重做一遍。
- **代价**：故障域单点；插件间依赖只能靠 `inject` 字符串表达，编译器看不见——一个插件改名或
  漏了 `inject`，只会在运行时表现为 `PENDING`。
- **判断**：正确。当前规模（25 实现插件、单团队）用微服务只会把「服务定位」换成「网络定位」，
  没有收益。要保留的退出通道是「远程宿主」——但那是新需求，不是现在的重构。

### D2 智能体控制流静态化（计划固定，LLM 只产内容）

- **收益**：步骤、技能、数量可审计可重放；LLM 无法临时换技能或加步骤，越权面最小；
  失败语义可枚举（`skipped`/`optional`/`partial`）。
- **代价**：表达力上限低。四个骨架已经被迫长出 `when`、`promptFrom`、`ratioFrom`、
  `confirmTextFrom`、`ratioOptions` 五种「受控动态」，本质是在用字符串路径拼一门半 DSL，
  而路径解析（`resolvePath`）没有 schema、没有加载期校验——写错路径只会在运行时得到空串。
- **判断**：决策正确，但**扩展方式需要收口**。两个选项：
  - A 继续加 `*From` 字段：改造成本低，但每加一个就多一处隐式契约，最终没人能静态读懂一个预设。
  - B 把取值表达式收敛为显式 `ValueRef`（`input.x` / `step(k).field` / 常量）并在装配期校验路径存在：
    要改 preset schema 与四套骨架，收益是「写错即启动失败」而不是「跑到第 4 步才发现提示词为空」。
  - **建议**：本批不动（避免与 1086 收尾冲突），下一批做 B；在那之前先给 `resolvePath` 加一次
    「骨架自检」单测，把四套骨架的引用路径全部走一遍。

### D3 一个智能体一个包、五步骨架共用

- **收益**：插件 id 与包一一对应，启停/卸载粒度正确；显示名与描述同构，`/` 面板与管理页不需要特判。
- **代价**：8 个包里有 5 个只有 30–40 行（字段词表 + 提示词）；内容词表反而集中在
  `harness-agent` 里（`commerce-preset-kit.ts` 240 行、`menu-preset-kit.ts` 290 行、
  `furniture-preset-kit.ts` 376 行）。也就是说「一个智能体一个包」只对视觉五件套成立，
  商品三件套的实体词表仍在运行时包里。
- **判断**：命名统一是净收益；**包拆分的标准不统一是遗留问题**（R-04）。按 AGENTS.md「按 seam 拆包」，
  正确切法是「执行器/契约」与「预设骨架+词表」两个 seam，而不是「按智能体个数」切。

### D4 封闭 AgentGateway 作为隔离落地

- **收益**：`ctx.isolate('llm').isolate('comfy')` 的等价物，且比 `ctx.isolate` 更容易测——
  单测直接断言执行器公开面与上下文键集合。
- **代价**：宿主能力每加一项，就要在网关上加一个方法（`completeText`/`invokeSkill`/`readArtifact`/
  `persistRun`/`persistStep`/`audit`），网关会慢慢变成「第二个内核」。
- **判断**：正确，但要立一条规则：**网关方法数不得成为能力清单**。新增能力应先问「这是不是又开了一个洞」，
  再决定加方法还是加新的受控通道。当前 6 个方法都在「文本/技能/只写持久化/审计」四类内，未越界。

### D5 运行态内存化

- **收益**：实现简单；队列、确认门、续跑都在一个进程里，语义直观。
- **代价**：重启即丢；`interrupted` 不可达（R-01）；`#runs` 无淘汰（R-11）；运行历史有库内副本但从不回读
  （`listAgentRuns` 只被 `agents:runs-list` 用来展示），内存态与库内态没有对账。
- **判断**：对 v1 可接受，但**必须把语义说清楚**。两个选项：
  - A 启动对账：把库内非终态运行标为 `interrupted`，执行器增加「从快照恢复并续跑」入口
    （复用现有 `steps[].output` 与 `firstUnfinishedIndex`）。成本小，能兑现「断点续跑」的承诺。
  - B 事件溯源：`agent/step` 事件即日志，运行态可从日志重建。成本大，收益在多端/远程宿主时才显现。
  - **建议**：A 进下一批；B 只在做远程宿主时再评估。

## 6. 逐层发现

### 6.1 内核与装配

装配纯函数化（`assembly.ts`）与「插件表编译期常量」是本仓最健康的部分。唯一值得注意的是
`HARNESS_PLUGIN_IDS` 里有 5 个 id 永远处于「已声明未实现」：这本身是诚实的设计（预留位），
但缺少一条判据防止它们被悄悄装配进 profile——目前靠 bundle 手工维护。建议在边界检查里加一条：
`bundle 里的 id ∩ 未实现集合 = ∅`，让「声明未实现」不会变成运行时 `plugin_missing`。

### 6.2 智能体域

- 执行器状态机（`queued → running → awaiting-confirmation → succeeded/partial/failed/cancelled`）
  写得很完整，`isActive` / `isLive` 两个口径分开是正确的（等待确认既不能算完成，也不能算可并发）。
- 队列实现按账号计数、全局 FIFO、`#starting` 占位防抢占，边界处理到位。
- 问题集中在四处：`persist` 步骤名不符实（R-06）；重试判定靠码表猜（R-02）；
  确认门无超时且占用唯一并发槽（R-07 的一部分）；计划确认门与原生逐次确认叠加（R-13）。

### 6.3 技能与运行时

- 来源端口（`HarnessSkillSource`）设计干净：注册表只聚合与鉴权，参数解释归来源。
- 但「技能是什么」没有单一事实源：名称/描述/参数在 `harness-runtime/src/skills.ts`，
  默认值与模板在 `harness-domain/src/workflow`，图像标签在协议/领域，参数剥离在
  `harness-agent-host.ts` 的 `normalizeAgentSkillArguments`。新增一个内置技能要改四处（R-08）。
- `archive` 仍以「角色档案」出现在内置目录里，而智能体作用域只有 `t2i`/`edit`：
  这不是 bug，但两条边界（工作台技能 / 智能体技能）没有被文档写清楚，容易被读成「1079 没删干净」。

### 6.4 宿主与 IPC

- `bindings/ipc/*` 分域清晰，内核服务调用期解析、宿主自有能力构造期绑定——这个区分让「内核挂了
  桌面数据链路仍可用」成立，是有价值的退化设计。
- `agent-ipc.ts` 的运行历史直接读库（`db.listAgentRuns`），与内存执行器是两套事实——R-01 的界面表现就在这里。
- 66 个 handler 分散在 15 个文件，缺一张「channel → 域 → 是否需要登录/许可」的清单；
  契约文档只覆盖了新增通道。

### 6.5 客户端核心

`core/` 自包含这条守住了（判据 2），未来平板/手机复用路径成立。风险不在结构而在**语义漂移**：
同一个 `agents` 概念在 `core/types`、`harness-protocol`、`apps/desktop/src/shared` 三处都有类型入口，
后两者是 re-export 垫片，新增字段时容易只改一处。建议在协议包里加一条「垫片文件只允许 export」的判据。

### 6.6 数据与引擎

`WorkspaceDb` 1654 行，是全仓最大的单文件；整库加密快照 + 全表 `user_id` 键控 + 逐请求校验归属，
方向正确。风险是它同时承担「表结构 + 迁移 + 业务查询 + 加密快照」，继续加表会超过单文件可维护上限。
另：智能体运行表只写不读（除列表展示），没有保留策略，长期会变成只增不减的日志表。

### 6.7 文档与仓库内 AI 技能

- 文档数字漂移（R-09）：`ARCHITECTURE.md` 写「63 handler」，实际 66；写「10 workspace」，
  实际 16 个工作区声明 typecheck；`docs/README.md` 与 `REQUIREMENTS.md` 各有两个 1084 条目。
- `.agents/skills/` 与当前 checkout 不一致（R-10）：`go-project-layout`、`prod-deploy` 描述的是
  另一个仓库（本仓无 `go.mod`/`go.work`，无 `docs/90-支撑`）；`five-piece-writing-standard` 引用了
  `STD-01/02/06`、`ARC-02/03` 等本 checkout 不存在的文档，而 AGENTS.md §3 明令「不引用不存在的文档」。
  这会直接误导在本仓工作的 AI 代理——属于「职责文档失效」，与本次「补全 agent 与 skills 职责」直接相关。

## 7. 发现清单

级别口径：P1 = 影响用户可感知行为或成本；P2 = 结构与一致性债，不阻塞当前功能。

| ID | 级别 | 发现 | 证据 | 建议 |
| --- | --- | --- | --- | --- |
| R-01 | P1 | 运行态仅内存，`interrupted` 无写入点；重启后库内在途快照无法取消/续跑 | `executor.ts` 的 `#runs`；`resumeRun` 仅接受 `failed`/`interrupted`；全仓 `interrupted` 只出现在类型、通知判断与前置条件 | 启动对账把非终态置 `interrupted`；增加从快照恢复的续跑入口 |
| R-02 | P1 | 可重试性靠错误码猜：`run_limit`、`quota_exceeded`、`plugin_unavailable` 都会被重试；`not_configured` 被映射成 `service_unavailable` 后可重试一次 | `executor.ts` `RETRYABLE_CODES`；`harness-agent-host.ts` `completeText` 的 `LlmError` 映射 | 协议层给出「错误码 → 是否可重试」映射，执行器查表；配置缺失不重试 |
| R-03 | P2 | 白名单类字段「缺省即放行」且无强制点：`toolWhitelist` 全仓无人读取；`skillScope` 缺省时不校验 | `toolWhitelist` 仅出现在预设与测试断言里；`executor.ts` 的 `if (preset.descriptor.skillScope && …)` | 删除或标注为展示字段；`skillScope` 对有 skill 步骤的预设改为必填 |
| R-04 | P2 | 内容骨架与运行时同包：`harness-agent` 2229 行，其中 1092 行是四套骨架（三套商品域 906 行） | `packages/harness-agent/src/*` 行数 | 抽 `harness-agent-kit`（骨架+契约），内容词表归各 agent 包；新包需先决策 |
| R-05 | P2 | 四套骨架重复默认值：`LLM_RETRIES`/`LLM_TIMEOUT_MS`/`SKILL_TIMEOUT_MS` 各 4 份，`['t2i','edit']` 作用域常量各 3 份 | 四个 `*-preset-kit.ts` | 上提为 `harness-agent` 导出的执行策略常量与统一 `AGENT_SKILL_SCOPE` |
| R-06 | P2 | `persist`（归档）步骤不落库，只返回 `archivedAt`；真正落库在 `persistRun`/`persistStep` | `executor.ts` `#runStep` 的 `persist` 分支 | 改名 `finalize`，或让该步真正写一条归档快照 |
| R-07 | P2 | 超时与等待层叠且口径不一：步骤 20min、网关 deadline 30min、runtime 30min、轮询 600ms；确认门无超时且占用唯一并发槽 | `preset-kit.ts`、`harness-agent-host.ts`（`wait`）、`runtime.ts`（`RUN_TIMEOUT_MS`） | 单一「步骤截止时间」下传；确认门加超时或允许第二并发槽 |
| R-08 | P2 | 技能定义分散四处，新增内置技能需同步改 runtime/domain/protocol/host | `skills.ts`、`harness-domain/src/workflow`、`protocol`、`harness-agent-host.ts` | 定义 `SkillDefinition` 编译期单源，runtime 只解释 |
| R-09 | P2 | 文档数字漂移：`ARCHITECTURE.md` 原写 63 handler（实 66）、10 workspace（实 16），本次已订正；仍余 `docs/README.md` 与 `REQUIREMENTS.md` 各两个 1084 条目 | `docs/ARCHITECTURE.md`、`docs/README.md`、`docs/REQUIREMENTS.md` | 计数改由脚本输出或删除；合并重复的需求台账行 |
| R-10 | P2 | `.agents/skills` 与当前 checkout 不一致：两技能描述另一仓库，一技能引用不存在的 STD/ARC 文档 | `go-project-layout/SKILL.md`、`prod-deploy/SKILL.md`、`five-piece-writing-standard/SKILL.md`；无 `go.mod`、无 `docs/90-支撑` | 按仓库标注适用范围，或移出 `.agents/skills` |
| R-11 | P2 | `#runs` 无淘汰，终态快照（含图片地址与提示词）常驻内存；库内运行表只增不减 | `executor.ts` 无 `delete`/`clear`；`workspace-db.ts` `listAgentRuns(limit = 50)` 仅列表用 | 保留最近 N 条 + 终态 TTL；库表加保留策略 |
| R-12 | P2 | 预设插件卸载不中断在途运行（执行器已持有 preset 闭包），只影响后续提交 | `#pump` 里对 `registry.get` 失败的兜底；`#execute` 不复查注册表 | 明确规则并写进契约：允许跑完，禁止再提交，运行事件标注预设已卸载 |
| R-13 | P2 | 确认语义叠加：智能体技能步骤以 `client = 'agent'` 调 runtime，不命中 `desktop` 豁免，因此每次出图会再弹一次原生确认；而计划里已有确认门 | `harness-agent-host.ts` `invokeSkill` 的 `client: 'agent'`；`bindings/confirm-native.ts` 的 `CONFIRM_EXEMPT_CLIENTS = ['desktop']` | 明确「计划确认门是否等同于逐次确认」；若是，把 agent 纳入豁免并留审计；若否，删掉计划确认门避免双重打扰 |

## 8. 复杂度热点

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `host/src/main/workspace-db.ts` | 1654 | 表结构 + 迁移 + 查询 + 加密快照四合一 |
| `packages/harness-agent/src/executor.ts` | 845 | 状态机 + 队列 + 重试 + 确认门 + 续跑，单类承担五件事 |
| `packages/harness-runtime/src/mcp.ts` | 833 | 传输 + 鉴权 + 四工具 schema，可接受 |
| `host/src/main/locale.ts` | 614 | 六语词表，机械重复 |
| `packages/harness-runtime/src/runtime.ts` | 558 | 技能运行与 ComfyUI 轮询 |
| `packages/harness-runtime/src/skills.ts` | 513 | 内置/自定义技能参数校验与默认合并 |
| `host/src/main/index.ts` | 535 | 装配根 + 生命周期 + 窗口 |

判断：`executor.ts` 是下一个该拆的文件（建议按「状态机 / 队列 / 步骤执行」三块拆，类内仍是一个门面）；
`workspace-db.ts` 是最后一个该拆的文件（拆它等于重做迁移策略，收益不足以抵消风险）。

## 9. 演进路线

**批 1（不改协议形状，可与任一需求并行）**：R-01 启动对账 + 续跑入口；R-02 可重试映射；
R-03 白名单措辞与 fail-closed；R-06 改名；R-09 数字脚本化；R-10 技能适用范围标注。

**批 2（结构，需单独立项）**：R-04 骨架拆包；R-05 常量上提；R-08 技能定义单源；R-07 超时归一。

**批 3（观察，等触发条件）**：R-11 保留策略（触发条件：单进程运行超过 8 小时或运行数 > 200）；
R-12 卸载语义（触发条件：真的出现运行中卸载插件的场景）；远程宿主（触发条件：多端并发需求成立）。

## 10. ADR 提案

### ADR-001 智能体控制流静态化

- **Status**：Accepted（沿用 1070 决策，本次补记代价）
- **Context**：LLM 自主决定步骤会带来不可审计、不可重放与越权风险；本仓选择了计划固定。
- **Decision**：步骤顺序、数量、技能绑定与比例白名单由预设编译期常量决定；LLM 只产出文本与提示词。
- **Consequences**：可审计、可重放、失败语义可枚举；表达力受限，长尾需求只能加骨架或加 `*From` 字段。
  必须以「路径表达式 + 装配期校验」控制后者，否则预设会退化成无人能静态读懂的半 DSL。

### ADR-002 运行态增加启动对账（替代「纯内存」）

- **Status**：Proposed
- **Context**：进程内 Map 是唯一事实，库内快照只写不读；`interrupted` 无写入点。
- **Decision**：启动时把库内非终态运行标为 `interrupted`；提供「从快照恢复」的续跑入口，复用已完成步骤输出。
- **Consequences**：兑现「断点续跑」承诺；需要一条幂等的对账查询与一次额外启动耗时（毫秒级）。
  不引入事件溯源，远程宿主时再评估。

### ADR-003 预设骨架与内容词表分家

- **Status**：Proposed
- **Context**：`harness-agent` 同时是执行器契约包与四套内容骨架的宿主，包内两类关注点行数接近 1:1。
- **Decision**：新增 `harness-agent-kit` 承载骨架与执行策略常量；内容词表留在各自 `harness-agent-*` 包。
- **Consequences**：运行时包可独立演进、骨架改动有明确归属；代价是多一个包与一次构建链调整，
  且需要保持现有导出路径兼容（先 re-export，再迁移）。

### ADR-004 技能定义单源

- **Status**：Proposed
- **Context**：一个内置技能的描述符、参数、默认值、模板、阶段与参考图策略分散在四个包。
- **Decision**：定义 `SkillDefinition` 编译期常量（id/名称/参数/默认/模板键/阶段/参考图策略），
  runtime 只解释，domain 只做模板映射，host 只做错误归一。
- **Consequences**：新增技能从「改四处」变成「加一条定义」；代价是一次性迁移三个技能与相关测试。

### ADR-005 工具白名单：删除或强制

- **Status**：Proposed
- **Context**：`toolWhitelist` 出现在协议与全部预设中，执行器从未读取；AGENTS.md 的措辞容易被读成已强制。
- **Decision**：二选一——(a) 删除字段，能力面只保留 `skillScope`；(b) 保留字段并在执行器 assert 空集/白名单，
  同时把 `tools` 注册表接入执行面。
- **Consequences**：(a) 最省，但要改协议（只删字段属破坏性，需按「只增不删」纪律走弃用流程）；
  (b) 为未来的工具型智能体留门，但要先想清楚「工具调用是否需要逐次确认」。

## 11. 后续批次的处置（2026-12-02 同日）

本评审是快照；同日「能力工具化与职责接线」批次已处置三项，原文保留以便回溯：

| 发现 | 处置 | 证据 |
| --- | --- | --- |
| R-03 白名单无强制点 | 已处置：技能经 `skillBindings` 绑定工具，执行器在步骤边界校验 `toolWhitelist`（未声明才放行） | `executor.ts`；`harness-agent-tool-binding.test.ts` 10 例 |
| R-05 四份重复作用域/常量 | 部分处置：`skillScope` 由步骤派生，四份 `*_SKILL_SCOPE` 删除；重试/超时常量仍在四个骨架里 | 四个 `*-preset-kit.ts` |
| R-08 技能定义分散 | ~~部分处置：技能→工具绑定已单源~~ **本行结论已于 2026-12-03 第二轮审查修正**：实际存在 3 份映射（`preset.ts skillToolId()` / 协议 `spec.toolId` / `tools.ts BY_SKILL`），参数与模板仍在两处 | 见 [ARCHITECTURE-REVIEW-2026-12-03.md](ARCHITECTURE-REVIEW-2026-12-03.md) A-02、A-04 |

详见 [变更说明-2026-12-02-能力工具化与职责接线.md](变更说明-2026-12-02-能力工具化与职责接线.md)。

## 12. 复算命令

```bash
node scripts/check-package-boundaries.mjs
node scripts/contract-snapshot.mjs --check
npm run typecheck
npm test -w @spaceforge/harness-agent
# 辅助核对（本次用到的手工计数口径）
grep -rho "handle(IPC\.[A-Za-z]*" host/src/main/bindings/ipc/*.ts | wc -l   # 66
grep -rn "toolWhitelist" --include=*.ts packages host core | wc -l           # 仅声明与断言
```
