# SoForge Harness 契约

> 客户端与宿主之间的**事实源**是 `packages/harness-protocol`（方法、事件、错误码、DTO 类型与
> 结构校验器）。Electron IPC 与 MCP 都只是它的投影。改契约前先读本文件；
> **字段只增不删，枚举只增不改义**，改契约必须同批更新协议、投影类型与本文。
> 2026-12-03（1087 I-06）起，工作区/能力词表（`IMAGE_TOOL_IDS`、`BUILTIN_SKILL_SPECS` 等）
> 归 `harness-tool`/`harness-skill`（工作区类型留在 `harness-domain`），协议只保留客户端↔宿主线上契约与桌面 IPC 投影类型，见文末「协议包职责边界」。

## MCP 四工具（冻结）

MCP 传输（`packages/harness-runtime` → `transport-mcp` 插件，HTTP on 127.0.0.1 + Bearer token +
Origin/Host 校验）暴露且仅暴露四个工具；`skillId` 与逐次确认行为冻结：

| 工具 | 语义 |
| --- | --- |
| `skills.list` | 列出宿主层 `comfyui` 类别技能（含启停过滤与不可用原因） |
| `skills.invoke` | 逐次确认后提交生成；`params` 封闭，未知字段拒绝 |
| `runs.get` | 按 `runId` 取运行快照（幂等，终态不可逆） |
| `runs.cancel` | 取消在途运行并回传 ComfyUI stop 结果（失败进快照与审计） |

- `skills.invoke` 保留单数 `reference` 兼容；内置 `edit` 可改用 `references` 传入 1–4 张图片，二者互斥，其他内置/自定义技能仍只接受单图。
- 协议版本串：`2025-03-26` / `2025-06-18` / `2025-11-25` / `2026-07-28`（legacy 与 modern 双分发）。
- `llm-text` 类技能默认不对 MCP 暴露；`agents.*` 默认不注册。
- 快照基线：`gates/mcp-tools.snapshot.json`（`contract-snapshot.mjs` 默认比对，
  `--write` 显式覆写；基线变更必须随契约变更同批提交）。

## 错误分类

协议侧定义 18 类（`HarnessErrorCode`，唯一定义源 `harness-protocol`）：
`invalid_arguments`、`not_authenticated`、`access_denied`、`skill_disabled`、`permission_denied`、
`capability_denied`、`extension_disabled`、`confirmation_denied`、`run_limit`、`quota_exceeded`、
`engine_offline`、`provider_offline`、`run_not_found`、`parent_cancelled`、`execution_failed`、
`service_unavailable`、`plugin_unavailable`、`forbidden`。

运行时冻结发射面为其中 10 类子集：`invalid_arguments`、`not_authenticated`、`access_denied`、
`skill_disabled`、`permission_denied`、`run_limit`、`engine_offline`、`run_not_found`、`forbidden`、
`execution_failed`。新增错误码只增不改义。

## 方法与事件（目标 RPC 契约）

`HARNESS_METHODS`：`host.describe`、`skills.list`、`skills.invoke`、`runs.get`、`runs.cancel`、
`agents.list`、`agents.run`、`agents.run.get`、`agents.run.cancel`、`sessions.list`。
事件：`run/updated`、`skills/changed`、`host/status`、`agent/step`。
`agents.list/run/run.get/run.cancel` 与 `agent/step` 已由宿主实现（1070；桌面 IPC 投影
`agents:list/run/run-get/run-cancel/step-event`，另有账号级 `agents:settings-list/put`、
`agents:runs-list`）；`agents.*` 仍不对 MCP 暴露；`sessions.list` 保持类型级声明（对应会话批次）。
运行输入 `AgentRunInput = { mode: 'analyze' | 'create' | 'extract', chapterText?, instruction?, promptPresetText?, promptPresetNegative?, promptPresetIds? }`；1079 仅新增可选字段，旧调用方无需变更；
1089 形态改名只增：`'analyze'` 为新的常态值，`'extract'` 降为只读历史别名（白名单不删、历史快照不迁移不改写），
宿主 `agents:run` 入口把 `extract` 归一为 `analyze` 后再交给执行器；界面的第三态「极简」只存在于渲染层运行上下文，
不进协议、不进领域、不进宿主，也不会发往 `agents:run`。
枚举 1070 只增：`RunStatus` 增 `'skipped'`（计划条件步骤跳过）、`AgentStepKind` 增 `'llm'`
（计划内文本步骤，提示词模板内置于步骤定义）。
1078 智能体预设扩展：新增 `agent-scene`/`agent-monster`/`agent-weapon`/`agent-vehicle` 4 个预设插件，
`agents.list` 多返回 4 个描述符（`presetId`/`name`/`description`/`skillScope`/`inputModes`/`plan` 概要），
**不新增或修改方法、事件与 DTO 字段，线上形状不变**。技能由计划固定（`generate` 固定 `t2i`、`detail` 固定 `edit`，
受 `skillScope` 约束），执行器在步骤边界强制校验，不引入动态技能选择字段；宿主网关按技能类型归一参数
（`archive` 不携带 `count`/`ratio` 等，1079 后为历史/内部调用防御）属宿主适配层实现，不改变技能参数契约。

2026-12-02 智能体工作流强化（字段只增，方法不增不减）：
- 桌面 IPC 新增两个通道 `agents:run-confirm`（参数 `agentRunId`, `'approve' | 'reject'`）与
  `agents:run-resume`（参数 `agentRunId`），对应桥接方法 `agentsRunConfirm`/`agentsRunResume`；
  MCP 暴露面不变（`agents.*` 仍不注册）。
- `AgentRunStatus` 复用既有 `'awaiting-confirmation'`（此前仅声明，现由人工确认门步骤产生）；`AgentStepKind`
  复用既有 `'gate'`（此前预留）。`AgentStepSnapshot` 只增可选 `startedAt`/`endedAt`/`durationMs`。
- 预设层新增步骤级可选执行策略 `retries`/`backoffMs`/`timeoutMs`（llm 与 skill 步骤）与 `kind: 'gate'`
  步骤（含可选 `confirmText`）；这些是编译期常量字段，不进线上 DTO。
- 失败运行的 `snapshot.outputs` 现在也会写入（此前仅成功/部分完成时写），属只增行为。
- 同账号并发改为排队：`agents.run` 在有在途运行时返回 `status: 'queued'` 的快照，快照只增 `queuePosition`；
  队列上限 3（不含执行中的那个），**队列满**才返回 `run_limit`（错误码不变，触发条件由「已有在途」变为
  「队列已满」）。排队运行可由 `agents:run-cancel` 取消且不产生任何技能/模型调用。

2026-12-04 智能体运行并入会话输入（1088，**零契约改动**）：`agents.*` 方法集、桌面 IPC 通道与 DTO 字段均未增删改，
MCP 四工具快照 sha256 无 diff；变化只在消费侧——运行入口从弹窗移到底部输入框，`agent/step` 事件与 `agents.run.get`
轮询由常驻生命周期桥持有。会话文档 `WorkspaceMessageDoc` 联合只增一种 `kind: 'agent'`（字段见
[1088 前端对接文档](02-需求/1088-智能体运行并入会话输入/1088-智能体运行并入会话输入-前端对接文档.md) §3.2），
`schemaVersion` 保持 `1`、工作台 `SCHEMA_VERSION` 保持 `5`；产物图存引用不存 URL，因此云端推送的媒体改写与
缩略图清理不遍历 agent 消息。`agents:runs-list`（账号级历史）通道与 `AgentRunRecordSummary` 保留，UI 不再消费。

## 能力工具与技能绑定（内部契约，2026-12-02；2026-12-03 纠偏）

工具与技能的接线是**实现层契约**，不进 MCP 四工具、不新增方法或 IPC 通道，线上形状只增字段：

- `IMAGE_TOOL_IDS`（2026-12-03 由 `harness-protocol` 迁出，1092 I-08 归入 `harness-tool`）定义四个能力工具：
  `image.t2i`、`image.edit`、`image.archive`、`image.custom`。内置技能声明 `BUILTIN_SKILL_SPECS`、
  技能→工具唯一映射 `skillToolId`、`builtinSkillSpecOf` 同在 `harness-skill/src/skill-specs.ts`；
  `harness-agent` 依赖 `@soforge/harness-tool` 与 `@soforge/harness-skill`。
- **工具不编译工作流**（2026-12-03，1087 I-05）：工具是**能力标签 / 权限与观测单元**，
  `harness-tool/src/tools.ts` 的 `IMAGE_TOOLS` 只声明 id、名称与描述，不再持有 `prepare`；
  「请求 → ComfyUI 工作流」的**唯一编译入口**是 `harness-workflow` 的 `prepareWorkflow`，runtime 直接调用。
  `HarnessSkillCatalog.prepare` 增加单一分派键断言：`plan.toolId === skillToolId(skillId)`
  （含 `custom-*`），白名单依据与运行时真实分派依据分叉即 `invalid_arguments`，不静默错位。
- `HarnessSkillDescriptor` 只增可选字段：2026-12-02 增 `toolId`（内置技能分别为
  `image.t2i`/`image.edit`/`image.archive`，`custom-*` 统一为 `image.custom`）；
  2026-12-03（1087 I-03）增 `maxCount`/`agentCallable`，返回体字段集正式冻结，见下节。
- `AgentPresetDescriptor` 只增可选 `skillBindings`（`{ skillId, toolId, responsibilities }[]`）；
  `AgentPlanStepSummary` 只增可选 `responsibility`（`main-visual`/`detail`/`scene`/`variant`/`proof`）。
  预设步骤的 `responsibility` 是编译期常量字段，不进线上 DTO，经计划摘要投影给界面。
- **行为变化（同一批）**：内置预设的 `toolWhitelist` 由 `[]` 改为 `['image.t2i','image.edit']`；
  执行器在技能步骤边界校验「技能绑定到的工具 ∈ 白名单」。规则：
  - 未声明 `toolWhitelist`（`undefined`）→ 保持旧行为，不校验（兼容自定义/历史预设）；
  - 声明了（含空数组）→ 必须命中绑定工具，否则 `invalid_arguments`；技能没有绑定同样失败（fail closed）。
- 治理边界不变：确认、并发限额、审计、运行快照仍由技能与 runtime 负责；工具不对客户端或 MCP 直接暴露，
  避免绕过治理。MCP 四工具与 `agents.*` 暴露面、`skillId`、逐次确认语义均未变。
- 声明字段与运行时对齐（2026-12-03，1087 I-02）：`builtinParameters(spec)` 的 `count.min/max`
  由 `spec.maxCount` 派生、`acceptsReference` 取 spec 值；`agentCallable` 由 `executor.ts` 在步骤边界强制
  （`agentCallable: false` 的内置技能如 `archive` 即使被误写进预设也以 `invalid_arguments` 失败）。

### `skills.list` 返回体冻结字段集（2026-12-03，1087 I-03）

`HarnessSkillDescriptor` 的字段集由协议常量 `HARNESS_SKILL_DESCRIPTOR_FIELDS` 冻结，共 **11 个**：

`skillId`、`kind`、`name`、`description`、`acceptsReference`、`parameters`、`imageLabels`、
`imageRatios`、`toolId`、`maxCount`、`agentCallable`。

- `maxCount`/`agentCallable` 是 2026-12-03 只增的可选字段（内置技能提供，自定义技能缺省）；
  旧 MCP 客户端忽略即可。接口只增字段时必须同批登记到冻结字段集，类型级断言
  `SkillDescriptorFieldsComplete` 会让漏登记在 `typecheck` 失败。
- `listSkills` / `builtinDescriptor` **显式构造**描述符，不再展开 `BUILTIN_SKILL_SPECS`
  （对象展开会绕过 TS excess property check，曾把未声明字段泄漏进返回体）。
- 契约快照基线 `gates/mcp-tools.snapshot.json` 由 `scripts/contract-snapshot.mjs` 生成，
  现含三段：四工具定义、`toolsSha256`、`skillsList`（11 字段与字段集 sha）。
  复算口径：`toolsSha256 = sha256(JSON.stringify({source,toolCount,tools}, null, 2) + "\n")`
  （与 1068 基线同一序列化方式，当前 `4bff648958c6…`）；`skillsList.sha256 = sha256(JSON.stringify(fields) + "\n")`
  （当前 `5e6eb34f8caa…`）；整体 `sha256` 为不含该字段的快照序列化摘要。默认 `--check` 比对，
  `--write` 显式覆写基线；四工具 `inputSchema` 形状未变。

### 协议包职责边界（2026-12-03，1087 I-06）

`harness-protocol` 的职责收敛为两类：

1. **客户端 ↔ 宿主线上契约**：方法名、事件、错误码、DTO 类型与结构校验器；
2. **桌面 IPC 投影类型**：`desktop-ipc.ts`/`desktop-models.ts` 的 channel 常量与桌面 DTO。

以下内容**不再**进协议：能力/技能词表（`IMAGE_TOOL_IDS` 在 `harness-tool`，`BUILTIN_SKILL_SPECS`、
`skillToolId` 在 `harness-skill`）、能力实现（`IMAGE_TOOLS` 目录在 `harness-tool`）。协议对 `harness-domain`
只保留 **type-only** 边（IPC/工作区 DTO 引用的类型）；**零值导入**由
`scripts/check-package-boundaries.mjs` 第 6 条判据复算。新增词表应按归属放入 `harness-tool`/`harness-skill`
等属主包，不要继续往协议里堆（评审 A-06 的已知债）。

## IPC 投影（桌面）

- channel 常量与桌面 DTO：`packages/harness-protocol/src/desktop-ipc.ts`（IPC channel、engine 配置与桌面类型同属协议包）；`apps/desktop/src/shared/{ipc,engine,config}.ts` 仅保留兼容 re-export；
- `core/types/ipc.ts` 从协议包 re-export 客户端所需类型，不再是第二份定义源；
- 云端 BFF 词表：`core/types/schema.ts`（与后端路由表同批维护）+ `core/types/index.ts`
  （ApiResponse/PageResult 信封与语义别名）；
- handler 分域：`host/src/main/bindings/ipc/{app,window,auth,harness,models,comfy,engine,files,
  workspace,session,data,skill,agents,plugins}-ipc.ts`。
- 1074 工作区环境只读投影：`workspaceEnv`（`workspace:env`）返回
  `WorkspaceEnvInfo {path,name,branch}`（分支只读解析 `.git/HEAD`，失败为 `null`）；
  `workspaceOpenFolder`（`workspace:open-folder`）由宿主 `shell.openPath` 打开库内路径。
  两者沿用 `workspaceUser` 归属校验，路径按 workspaceId 由宿主解析，渲染层不回传路径。
  公共配置投影 `PublicAppConfig` 只增 `llm.model`，`baseUrl`/`apiKey` 永不进入渲染层。
- 1076 模型连接投影：`models:list`、`models:save`、`models:delete`、`models:activate`、`models:probe`
  （DTO 定义于 `packages/harness-protocol/src/desktop-models.ts`）。密钥单向：`apiKey` 只允许出现在
  `models:save` / `models:probe` 请求体，任何响应、事件与公共投影只含 `hasKey`；密钥经系统安全存储
  加密落盘 `userData/models.bin`，明文不落盘、不入日志/审计/任务快照。连接上限 20；
  `models:activate` 传 `null` 表示取消激活（回落统一配置）。
- 1077 桌面桥同步方法：`DesktopBridge.setUiScale(factor)` 由沙箱 preload 经
  `webFrame.setZoomFactor` 直接应用界面缩放（0.9 / 1 / 1.1），不新增 IPC channel；非法值保持当前缩放。
  渲染层偏好 `sf.desktop.prefs.uiFontSize` 只增枚举字段（默认 `medium` = 100%），根节点 `--ui-zoom`
  仅在缩放实际生效时写入，供会话文字按档位像素做反向补偿；浏览器预览无桥时不缩放。
- 通用设置新增桌面宿主偏好投影：`TrayPrefs` 增加 `closeBehavior`
  （`ask` / `minimize-to-tray` / `quit`，保留 `closeToTray` 兼容字段）；新增
  `notifications:prefs`、`notifications:set-prefs`、`notifications:capabilities`、`notifications:show`、
  `notifications:open-settings`，通知偏好独立落盘 `userData/notification-prefs.json`。
- 1080 会话内提示词整理投影：`DesktopBridge.llmPromptOrganize`（channel `llm:prompt-organize`），
  DTO `PromptOrganizeInput {text,mode,negative?}` / `PromptOrganizeResult {prompt,negative?,intent?,model,usage?}`
  定义于 `packages/harness-protocol/src/desktop-ipc.ts`。宿主 `prompt-organize` 模块经内核 `llm` 服务执行
  （系统提示与输出清洗在宿主，渲染层不持密钥）；错误透传 `LlmError` 的 code
  （`not_configured`/`unauthorized`/`rate_limited`/`timeout`/`upstream_error`/`invalid_response`/`aborted`），
  响应不含基址与密钥；草稿仅存在于渲染层内存，不改会话文档结构（v5）、云同步与 MCP 四工具快照。
  2026-12-02 强化：宿主先做意图分析再产出正向/反向提示词（`intent` 仅用于确认前展示）；
  `negative` 与输入框已有反向要求合并后返回，确认时分别写入工作流正向/负向输入；
  模型输出优先按 JSON 解析，兼容仅返回一段正向文本的旧输出。
  1081 只增可选 `usage?: {promptTokens?,completionTokens?}`（供应商 token 用量投影，缺失时消费方估算；
  不进 MCP、不落库）。
- `IpcResult` 信封与 channel 名不变；错误响应为 `{ok:false,error:{code,message}}`，`HarnessToolError`、
  `AgentError`、`LlmError` 的协议错误码透传，其他宿主异常归为 `desktop_error`。
- 每次 invoke 有独立 AbortSignal，sender 销毁即触发；harness 调用将 signal 传入运行时，请求中止会
  取消对应 run。MCP `notifications/cancelled` 按 requestId 中止在途请求，四工具与逐次确认语义不变。

## 隔离与安全

- 智能体上下文（1070 落地）：执行面经封闭 `AgentGateway`（文本补全 / 技能调用 / 只写持久化 / 审计）
  访问宿主能力，不把 `llm`、`comfy`、`store`、`secrets` 传给智能体执行面；单测断言执行器公开面
  与上下文键集合。技能步骤沿用 `HarnessRuntime` 逐次确认与审计链；`ctx.isolate` 的等价语义
  即此封闭网关（偏差记录见 1070 方案评估 D-03）。
- 1079 预设提示词注入：桌面设置页按账号保存预设片段，底部输入框（1088 起，此前为运行弹窗）按触发词解析后写入
  `promptPresetText/promptPresetNegative/promptPresetIds`；执行器在 skill 调用前原样追加正负片段，
  不改变 MCP 四工具、`agents.*` 暴露面或宿主数据库结构。
- 智能体技能选择作用域（1078）：执行器强制技能步骤的 `skillId ∈ preset.descriptor.skillScope`
  （视觉四预设 `skillScope` 为 `t2i`/`edit`，主体生成固定 `t2i`，`edit` 供静态细节步骤）；
  越界即步骤失败（`invalid_arguments`），不静默降级执行其他技能；
  选择结果只留在包内步骤输出，不改线上契约。
- 传输层内核服务解析（1070 修复）：IPC 请求期一律经内核宿主 `getService`（内核根上下文）解析，
  不在插件作用域 ctx 上惰性读取其他插件的服务（cordis 以 without inject 拒绝）。
- MCP 传输安全：Bearer token `timingSafeEqual`、Host/Origin 校验、72MB body 上限。
- 密钥：API Key/令牌/加密密钥不进协议消息（唯一例外：1076 `models:save`/`models:probe` 请求体，
  只写不读）、日志、审计与任务快照；本地密钥走 `config/config.local.yaml`（已忽略）；
  用户添加的模型连接密钥只存于 safeStorage 加密的 `userData/models.bin`，界面仅显示 `hasKey`。
