# SoForge Harness 现行架构

> 本文描述 checkout 的**当前真实状态**（2026-12-03，1070/1078 智能体域扩展、1087 分层对齐纠偏后）。
> 历史需求五件套（1063–1068）与架构规划（ARC-06/07/08）已从工作区清理，按提交 `ceb3edb` 及其后各提交在 git 历史中可回溯。
> 2026-12-03 的 1087 只归位分层、词表归属与门禁形态，不改运行时行为与线上形状，
> 细节见 [变更说明-2026-12-03-分层对齐纠偏.md](变更说明-2026-12-03-分层对齐纠偏.md)。

## 分层总览

> 智能体与技能的职责边界（八个内置智能体、三类内置技能、横切关注点归属）见
> [DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md)；本架构的评审结论、发现清单与 ADR 提案见
> [ARCHITECTURE-REVIEW-2026-12-02.md](ARCHITECTURE-REVIEW-2026-12-02.md)。本文只描述现状，不复述职责判定规则。

依赖单向：**形态层 → core → 协议栈；宿主 ↔ 形态层只经协议交互**。
八条判据由 `node scripts/check-package-boundaries.mjs` 复算：

1. `packages/*` 与 `ui/*` 零 electron 引用；包之间只经入口导入，无深路径（包在 exports 公开的子路径除外）；
2. `core/` 零 `@desktop/*`、零 `apps/*`、零 `host/*` 引用（自包含）；
3. `host/src` 零 core、零 apps、零 `@desktop/*`/渲染层别名引用；
4. `apps/desktop` 的 electron 代码只在产品装配与 `host/`；
5. Harness 包全部 `private` 且 `type: module`，单一入口；
6. `harness-protocol` 对 `harness-domain` **零值导入**（只允许 `import type`；
   2026-12-03，1087 I-06）；
7. 五层依赖矩阵与秩：`harness-mode` 零出边；infra（`harness-core`/`harness-protocol`/`harness-llm`）只允许
   `protocol → domain` 的 `import type`；全图无环；合法边必须 `rank(from) > rank(to)`
   （mode 1 / domain 2 / tool 3 / skill 4 / workflow 5 / agent 6 / runtime 7，1092 I-08）；
8. 工作流模板隔离：`apps/desktop/src/renderer` 与 `core/` 不得直接导入 qwen-image-2.1 模板 JSON，
   也不得硬编码 `qwen-image-2.1-{t2i,edit,character}` 模板 id（1092 I-08）。

```
形态层    apps/desktop（Electron UI + 产品装配）；未来 apps/web|cli|mobile 只自带 UI 交互层与适配装配
展示层    ui/react-ui（39 个展示组件 + 三主题令牌，被形态层引用，不引用任何 harness 包）
客户端核心 core/        领域(domain) 端口(ports) 应用服务(application) 云端 BFF(api) 协议数据层(workspace) 词表(types)
宿主层    host/src/main  内核装配(harness-kernel-host/plugins/bindings) 系统绑定 bindings/ipc/*(66 handler)
协议栈    packages/harness-{core,protocol,runtime,llm}（基础设施）+ harness-{mode,agent,skill,tool,workflow}（五层能力）+ harness-domain（工作区类型残留）
```

## 运行时（Cordis）

内核 = `packages/harness-core`（`cordis@4.0.0-rc.14` 精确锁定）。**Harness 是内核，不是应用**：
全部产品能力以插件形式装配，注册走 `ctx.effect`/`ctx.on`，卸载自动撤销；依赖用 `inject` 声明，
未就绪保持 `PENDING`，提供方消失时依赖方自动卸载、恢复后重载。

- **插件清单（25 个实现 / 30 个编译期 id，1086 起）**：`store-workspace-db`、`auth-bridge`、`audit-jsonl`、
  `confirm-native`、`llm-gateway`、`comfy-gateway`、`engine-comfyui`、`tool-registry`、`skill-registry`、
  `skill-provider-builtin`、`skill-provider-custom`、`runtime-core`、`tool-comfy-image`、`agent-runtime`、
  `agent-character`、`agent-scene`、`agent-monster`、`agent-weapon`、`agent-vehicle`、`agent-ecommerce`、
  `agent-food`、`agent-furniture`、`transport-mcp`、`transport-ipc`、`dev-hmr`（仅未打包装配）。
  桌面 profile 24 个、dev profile 25 个。
  已声明未实现：`tool-llm-text`、`skill-provider-extension`、`policy-approval/quota/egress`
  （归属策略批次）。
- **根服务（13）**：`store`、`auth`、`audit`、`confirm`、`skills`、`tools`、`harness`、`llm`、`models`、`comfy`、`engine`、
  `mcp`、`agents`（1070：智能体注册表 + 计划执行器，落位 `packages/harness-agent`；八个内置预设也收在该包，
  `src/presets/{character,scene,monster,weapon,vehicle,ecommerce,food,furniture}.ts` 与插件 id `agent-character`/
  `agent-scene`/`agent-monster`/`agent-weapon`/`agent-vehicle`/`agent-ecommerce`/`agent-food`/`agent-furniture`
  一一对应，词表在 `src/presets/data/<short>/`，文档在 `agents/<short>/AGENT.md`，清单经子路径
  `@soforge/harness-agent/presets` 对外提供；视觉族五个共用本包的 `createVisualPreset`（章节提取→设定补全→主体生成 `t2i`→
  细节设定图 `edit`→设定归档，技能步骤受 `skillScope`（`t2i`/`edit`）约束并由执行器强制校验、提示词由 LLM 优化并与
  1079 预设提示词注入协同）；
  `src/presets/ecommerce.ts`（插件 `agent-ecommerce`）的骨架为本包的 `createCommercePreset`
  （商品识别→方案确认→主图 `t2i`→场景图 `t2i`→卖点图 `edit`→归档），风格由 `src/presets/data/ecommerce/` 两组编译期词表
  「12 类目范式 × 10 平台档案」决定，主图/场景图比例经步骤 `ratioFrom` 在白名单内运行期解析（越界回退静态 `ratio`）；
  `src/presets/food.ts`（插件 `agent-food`）的骨架为本包的 `createMenuPreset`
  （菜品识别→方案确认→菜品主图 `t2i`→质感特写 `edit`（参考主图）→套餐场景 `t2i`→归档），面向点餐系统配图；
  分类用**正交矩阵**而非单树——形态 14（决定器皿/视角/质感事件/禁忌）× 风味 11（只注入点缀）× 点餐渠道 5
  （决定三图比例/底色/构图/文案位），外加器皿/食材/烹饪/口味/上桌温度/份型六个属性轴；三组比例同样经
  `ratioFrom` + 白名单解析；食材白名单进硬约束（提示词只能出现菜品卡声明的食材）；
  `src/presets/furniture.ts`（插件 `agent-furniture`）的骨架为本包的
  `createFurniturePreset`（家具识别→方案确认→白底主图 `t2i`→空间场景 `t2i`→材质细节 `edit`（参考主图）→
  成套系列 `t2i`→归档），面向家具商品系统配图；分类仍是**正交矩阵**——形态 14（结构聚类，决定拍法与结构核对项）×
  空间 11（决定硬装、光位与尺度参照物），再由风格 12（造型语言与细节件）与材质 14（质感事件与崩坏表现）修饰，
  发布渠道 6（电商/画册/3D 样板间/灯箱/工程/社媒）决定四图比例与合规口径，另挂尺寸/组合度/安装形态/人群/色系/
  五金六个属性轴；**结构清单白名单**（腿数、门数、抽屉数、格数、扶手、五金只增不删）与**尺度锚**（门高 2.1m、
  层高 2.8m、坐高 42cm）是家具区别于电商/食品的两条硬约束；
  执行面经封闭 `AgentGateway` 访问宿主能力，单测断言无 llm/comfy/store/secrets 句柄）。
- **能力工具层（2026-12-02 落地；2026-12-03 正名，1087 I-05）**：`packages/harness-tool/src/tools.ts` 定义四个能力工具
  `image.t2i`（文生图）/`image.edit`（参考图编辑）/`image.archive`（三阶段档案）/`image.custom`（自定义工作流），
  执行侧的 `imageToolOfSkill` 适配留在 `packages/harness-runtime/src/tools.ts`（1092 I-04/I-08）；
  但工具是**能力标签 / 权限与观测单元**：只声明能力边界与绑定关系，不编译工作流。
  id 词表 `IMAGE_TOOL_IDS` 归 `packages/harness-tool/src/`，内置技能声明 `BUILTIN_SKILL_SPECS` 与技能→工具映射
  `skillToolId` 归 `packages/harness-skill/src/`；「请求 → ComfyUI 工作流」的**唯一编译入口**是 workflow 的
  `prepareWorkflow`（`packages/harness-workflow/src/`），
  runtime 按 `plan.toolId` 校验工具已登记后直接调用它，工具目录不再持有 `prepare`。
  技能用 `toolId` 绑定工具，`HarnessSkillCatalog.prepare` 断言 `plan.toolId === skillToolId(skillId)`
  （**单一分派键**，分叉即 `invalid_arguments`）；智能体用描述符的 `skillBindings` 声明每个技能承担的职责
  （`main-visual`/`detail`/`scene`/`variant`/`proof`），执行器按绑定校验 `toolWhitelist`
  （声明了白名单就 fail closed；不声明时保持旧行为）。工具**不**承担确认、限额、审计与运行快照——
  这些治理仍归技能与 runtime，分层为：智能体 → 技能 → 工具（能力标签/权限单元）→ `comfy.*` 原语 → ComfyUI。
  （2026-12-02 版「工具拥有工作流编译入口」的措辞已按 1087 订正。）
- **工作流执行策略（2026-12-02）**：步骤级 `retries`/`backoffMs`/`timeoutMs`（仅对超时、模型/引擎不可用、
  执行失败等可重试错误生效，参数非法/权限类不重试）；`gate` 步骤在执行器中暂停为
  `awaiting-confirmation`，由 `confirmGate` 裁决（approve 继续 / reject 取消），取消、账号切换与退出都会解开
  等待中的门；`resumeRun` 从第一个未成功步骤续跑并复用已完成步骤输出；失败运行同样写入 `outputs`
  （保留已完成的结构化结果）。等待确认计入「在途」；同账号改为串行排队——1 个运行 + 最多 3 个等待（FIFO，
  队列满才 `run_limit`），并发槽空出后由 `#pump` 自动拉起下一个，排队快照带 `queuePosition`。
  `KernelHostStatus.services` 布尔投影仍为 12 项——`models` 未进状态位，经内核根上下文 `ctx.models` 提供）。
- **重载**：`reloadPlugin(id)` / `disposePlugin(id)`——内核 Promise 队列串行化 dispose/reload/stop，卸载触发
  cordis 原生依赖级联（依赖方自动 PENDING→重提供自动 ACTIVE）；停止后不得重载复活；
  宿主 `status()` 每次按 Fiber 与服务事实重算，运行中关键依赖 PENDING 报 degraded，启动时 fail closed。
- **装配**：Profile（`desktop`/`mcp-only`/`dev`）→ Bundle（`host/src/main/harness-bundles.ts` 代码内常量）
  → Patch（按插件 id 覆盖配置）；桌面 profile 经 `transport-desktop` 同时装配 IPC 与 MCP，dev 额外装配 `dev-hmr`。
  插件表编译期常量，不做目录扫描、不加载第三方代码。

## 宿主（host/）

- **装配根**：`host/src/main/index.ts`——构造 WorkspaceDb/EngineManager/ComfyBridge/AuthStore/License
  等宿主对象 → 组装插件表 → `kernelHost.start()`；退出链 `kernelHost.stop() → engine.dispose()`
  （冒烟断言：插件全 ACTIVE、退出无残留）。
- **共享契约独立**：宿主只从 `harness-protocol` 消费 IPC/DTO/配置/引擎类型，工作区类型从
  `harness-domain` 消费；不反向依赖 `apps/desktop` 或 `core/`。协议对 domain 只剩 **type-only 边**
  （IPC/工作区 DTO 用到的类型），零值导入由边界判据第 6 条复算（2026-12-03，1087 I-06）；
  `IMAGE_TOOL_IDS`/`BUILTIN_SKILL_SPECS`/`skillToolId` 等词表分别在 `harness-tool`/`harness-skill`，
  `prepareWorkflow` 等编译入口在 `harness-workflow`，`harness-agent` 与 `harness-runtime` 均从各属主包消费，
  协议包不再充当全局词表桶。
- **IPC 投影**：66 个 handler 按域拆在 `bindings/ipc/*`，由 `transport-ipc` 插件在 effect 内注册、
  卸载即逐个 `removeHandler`；重复 channel 拒绝覆盖，部分注册失败整体回滚。信封统一
  `{ok,data}/{ok:false,error:{code,message}}`，`HarnessToolError`/`AgentError` 的协议错误码原样保留。
  每次 invoke 建立请求级 AbortSignal，
  sender 销毁即取消；harness 请求信号中止会取消对应运行。
  内核服务（harness/llm/comfy/engine）调用期解析，宿主自有能力（db/authStore/license/tray）构造期绑定——
  内核失败时桌面数据链路仍可用。
- **确认语义**：`client === 'desktop'`（工作台 UI 起源）豁免原生确认，MCP 客户端逐次弹原生确认
  （`bindings/confirm-native.ts`，1066 登记决策）。
- **媒体协议**：`sf-media://`（工作区产物/缩略图/ComfyUI 预览），宿主投影，每请求现查账号。

## 客户端（core/ + apps/desktop）

- `core/` 自包含（判据 2）：领域、端口、应用服务、云端 BFF 客户端、协议数据层
  （`workspace/data/harnessRun.ts` 协议轮询、`workspaceSync.ts` 云端同步引擎）、词表（`types/`）。
  平板/手机/iPad 等未来客户端 = `packages/harness-*` + `core/` + 自带 UI 交互层与适配装配，
  工程执行层一行不改（门禁判据 2/3 保证）。
- `apps/desktop`：renderer（components/ui/layouts/locales/styles）、preload（桌面桥）、
  `src/shared` 作为协议类型/配置的兼容 re-export 垫片；IPC channel 与 DTO 事实源在协议包。
- 会话消息只有三种 `kind`：`user`、`generation`、`agent`（1088）。`agent` 卡片承载智能体运行的步骤、状态、产物图引用
  （`{index, filename, subfolder?, type?}`，不含 URL，按当前端点现拼）与结构化信息，历史呈现即会话流卡片，
  没有独立的运行弹窗或历史列表；运行生命周期（步骤事件绑定、1200ms 轮询兜底、终态后队列推进、等待确认通知）
  由常驻 `services/agent-run-bridge.ts` 持有，不挂在任何组件的 effect 上。所选智能体与输入形态按会话记忆在渲染层偏好
  的 `spaceforge.agentRunContext` 命名空间，不进会话文档、不参与云端同步。

## 数据与引擎

- **WorkspaceDb**：`:memory:` SQLite + AES-256-GCM 整库加密快照（`workspace.db.enc`，
  密钥经 Electron safeStorage 封装）；每次变异即落盘；全表 `user_id` 键控、逐请求校验归属；
  结构版本只增（当前 v5，见 `host/src/main/workspace-db.ts` 的 `SCHEMA_VERSION`）。
- **ComfyUI 引擎**：`EngineManager` 托管子进程（managed）或外接（attach）；`ctx.engine` 暴露
  生命周期与 `endpoint()`；探活统一走 `bindings/comfy-probe.ts`。
- **模型网关**：`ctx.llm` 为委派路由（`createModelRouter`），每次调用解析当前生效来源：
  激活的用户连接（`ctx.models`，整份清单经 safeStorage 加密持久化于 `userData/models.bin`）优先，
  否则回落 `SOFORGE_LLM_*` 环境变量与 `config/` 统一配置；切换激活无需重载插件。
  未配置时 `configured=false` 且调用抛 `not_configured`。运行时配置收口 `config/`（基线层入库，
  `config.local.yaml` 本地覆盖层不入库）。

## 门禁

```bash
npm run typecheck            # 12 workspace（desktop 含 web/node 双配置）
npm test                     # 五棵测试树：desktop（vitest，含 host/tests 与 core/tests）、harness-agent、harness-core、harness-llm、react-ui
npm run build                # 各 workspace 构建
npm run smoke:desktop        # 桌面冒烟：dev profile 25 插件 ACTIVE（生产 desktop 24）、窗口加载、退出无残留
node scripts/check-package-boundaries.mjs   # 分层门禁（判据 1–8）
npm run check:ai                            # AI 约束文档聚合门禁：各包 scripts/check.mjs（3 个入口：harness-agent（内置智能体清单与 8 份 AGENT.md）、harness-skill、harness-domain），根脚本只做覆盖与聚合、不 import 产品包
npm run check:docs                          # 五件套形式门禁：docs/02-需求/** 的命名/H1/文档头/章节序/五路互链/编号闭环/断链与历史规划引用溯源
node scripts/contract-snapshot.mjs          # MCP 契约快照比对（四工具 + skills.list 返回体字段集；默认比对，--write 显式覆写基线）
```
