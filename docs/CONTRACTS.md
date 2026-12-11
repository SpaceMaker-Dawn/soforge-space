# SoForge Harness 契约

> 客户端与宿主之间的**事实源**是 `packages/harness-protocol`（方法、事件、错误码、DTO 类型与
> 结构校验器）。Electron IPC 与 MCP 都只是它的投影。改契约前先读本文件；
> **字段只增不删，枚举只增不改义**，改契约必须同批更新协议、投影类型与本文。
> 2026-12-03（1087 I-06）起，工作区/能力词表（`IMAGE_TOOL_IDS`、`BUILTIN_SKILL_SPECS` 等）
> 归 `harness-tool`/`harness-skill`（工作区类型留在 `harness-domain`），协议只保留客户端↔宿主线上契约与桌面 IPC 投影类型，见文末「协议包职责边界」。

## MCP 四工具（形状不变；冻结已解除，2026-12-07 第九轮）

> D-09 第九轮定案（2026-12-07）：MCP 面**冻结解除**，但本批不扩 MCP——旧四工具**不留兼容投影**，
> 也不做过渡期双读；契约基线按新代码重算，`--write` 需单独授权。新能力只走桌面 IPC。
> 本批未改 MCP 形状：`node scripts/contract-snapshot.mjs --check` 仍 EXIT 0（四工具 / 11 字段），
> 基线待获授权后再重算。

MCP 传输（`packages/harness-runtime` → `transport-mcp` 插件，HTTP on 127.0.0.1 + Bearer token +
Origin/Host 校验）暴露且仅暴露四个工具；`skillId` 语义保持，逐次确认自 1097 第 18a 轮起随授权档位（见下表 `skills.invoke` 行）：

| 工具 | 语义 |
| --- | --- |
| `skills.list` | 列出宿主层 `comfyui` 类别技能（含启停过滤与不可用原因） |
| `skills.invoke` | 逐次确认后提交生成；授权档位取 `full-access` 时免应答（由宿主在工具管道之前注入 `allow`，并写 `skills.autoapprove` 审计行）；确认作用域里的 `client` 由宿主加 `mcp:` 前缀（见「授权档位与确认面」节）；`params` 封闭，未知字段拒绝 |
| `runs.get` | 按 `runId` 取运行快照（幂等，终态不可逆） |
| `runs.cancel` | 取消在途运行并回传 ComfyUI stop 结果（失败进快照与审计） |

- `skills.invoke` 保留单数 `reference` 兼容；内置 `edit` 可改用 `references` 传入 1–4 张图片，二者互斥，其他内置/自定义技能仍只接受单图。
- 协议版本串：`2025-03-26` / `2025-06-18` / `2025-11-25` / `2026-07-28`（legacy 与 modern 双分发）。
- `llm-text` 类技能默认不对 MCP 暴露；`agents.*` 默认不注册。
- 快照基线：`gates/mcp-tools.snapshot.json`（`contract-snapshot.mjs` 默认比对，
  `--write` 显式覆写且须单独授权；基线重算与契约变更同一批提交）。

## 错误分类

协议侧定义 27 类（`HarnessErrorCode`，唯一定义源 `harness-protocol`）：
`invalid_arguments`、`not_authenticated`、`access_denied`、`skill_disabled`、`permission_denied`、
`capability_denied`、`extension_disabled`、`confirmation_denied`、`run_limit`、`quota_exceeded`、
`engine_offline`、`provider_offline`、`run_not_found`、`parent_cancelled`、`execution_failed`、
`service_unavailable`、`plugin_unavailable`、`forbidden`，以及 1093 I-02/I-03 只增的 9 类：
`TOOL_APPROVAL_REJECTED`、`TOOL_APPROVAL_CANCELLED`、`TOOL_APPROVAL_UNAVAILABLE`、`TOOL_ABORTED`、
`TOOL_UNKNOWN`、`TOOL_ARGS_INVALID`、`TOOL_ENVIRONMENT_UNAVAILABLE`、`SKILL_NOT_FOUND`、
`SKILL_BODY_TOO_LARGE`。

运行时 / 工具栈的冻结发射面为其中 19 类：原 10 类子集 `invalid_arguments`、`not_authenticated`、
`access_denied`、`skill_disabled`、`permission_denied`、`run_limit`、`engine_offline`、`run_not_found`、
`forbidden`、`execution_failed`，加上上述 1093 新增 9 类。新增错误码只增不改义。

## 方法与事件（目标 RPC 契约）

`HARNESS_METHODS`：`host.describe`、`skills.list`、`skills.invoke`、`runs.get`、`runs.cancel`、
`agents.list`、`agents.run`、`agents.run.get`、`agents.run.cancel`、`sessions.list`。
事件：`run/updated`、`skills/changed`、`host/status`、`agent/step`。
`agents.list/run/run.get/run.cancel` 与 `agent/step` 已由宿主实现（1070；桌面 IPC 投影
`agents:list/run/run-get/run-cancel/step-event`，另有账号级 `agents:settings-list/put`、
`agents:runs-list`）；`agents.*` 仍不对 MCP 暴露；`sessions.list` 保持类型级声明（对应会话批次）。
运行输入 `AgentRunInput = { mode: AgentRunInputMode, sessionId?, chapterText?, instruction?, toolId?, promptPresetText?, promptPresetNegative?, promptPresetIds? }`（`mode` 值域即 `AGENT_RUN_MODES` 元组，本文件不再内联抄写枚举）；
1079/1090 只增可选字段，旧调用方无需变更。`sessionId?` 为 1093 I-02 新增的会话归属（只进桌面 IPC 面，
不进 MCP 工具快照）；`toolId?` 是 1090 历史字段（极简档出图工具身份），1093 I-06 档位轴取消后
执行面零消费，字段保留为历史书写面。
1089 形态改名只增：`'analyze'` 为新的常态值，`'extract'` 降为只读历史别名（白名单不删、历史快照不迁移不改写），
宿主 `agents:run` 入口把 `extract` 归一为 `analyze` 后再交给执行器。
1093 I-06（2026-12-07）：档位轴与 `minimal` 模式已删除，界面不再有「极简」第三态，渲染层不发送 `minimal`；
协议值域收敛为 `analyze`/`create`/`extract` 三值，`minimal` 未进入本协议类型。
1094 会话态可扩展轮（路线 (b)，用户当次授权枚举增员）：值域的唯一事实源改为
`packages/harness-protocol` 的 `export const AGENT_RUN_MODES = ['analyze', 'create', 'extract'] as const`
（`AgentRunInputMode` 由该元组派生），宿主 `agents:run` 白名单 `VALID_MODES` 从元组构造、执行器按
`packages/harness-agent` 的 `AGENT_RUN_MODE_SPECS` 声明表校验（`payloadField` / `requiresPayload`）。
**值集本身不变**（三值、`extract` 仍是只读历史别名、归一收口两处：桌面 IPC 入口 `host/src/main/bindings/ipc/agent-ipc.ts` 的 `extract → analyze` 与渲染层注册表的 `composerCanonicalMode`——水合、记忆读写、默认链共用后一枚），故 MCP 四工具快照零差异；
新增会话态＝五处写点各加一项（1094 C-17 假形态注入实测）：`AGENT_RUN_MODES` 元组 1 行、`AGENT_RUN_MODE_SPECS` 声明表 1 行、`packages/harness-domain/src/types/workspace.ts` 的 `mode` 联合 1 行、渲染层 `composerModes.ts` 注册表 1 个对象、六语 `agents.form.*` 与 `agents.formHint.*` 各 1 行（12 行）；三处 UI（`WorkspaceComposer.tsx` / `WorkspaceView.tsx` / `SettingsAgentsPanel.tsx`）与全部用例面注入期间零改动（按 md5 复算）。
1093 I-04（2026-12-07）：`AgentRunStatus` 不增枚举，`interrupted` 由声明变为**可达**——启动装配时
`WorkspaceDb.interruptActiveAgentRuns()` 把本库内在途（queued/running/awaiting-confirmation）运行统一标为
`interrupted` 并保留 `outputs`；不提供跨重启续跑，旧库中的历史运行随整库重建失效、不批量改写。
枚举 1070 只增：`RunStatus` 增 `'skipped'`（计划条件步骤跳过）、`AgentStepKind` 增 `'llm'`
（计划内文本步骤，提示词模板内置于步骤定义）。
1078 智能体预设扩展：新增 `agent-scene`/`agent-monster`/`agent-weapon`/`agent-vehicle` 4 个预设插件，
`agents.list` 多返回 4 个描述符（`presetId`/`name`/`description`/`skillScope`/`inputHints`/`plan` 概要），
**不新增或修改方法、事件与 DTO 字段，线上形状不变**。技能由建议调用序列声明（`generate` 固定 `t2i`、`detail` 固定 `edit`，
并派生 `skillScope`）；1093 I-04 起执行面为运行期自主循环，建议序列只进提示词、实际步数可变，
描述符形状不变；宿主网关按技能类型归一参数
（`archive` 不携带 `count`/`ratio` 等，1079 后为历史/内部调用防御）属宿主适配层实现，不改变技能参数契约。

2026-12-02 智能体工作流强化（字段只增，方法不增不减）：
- 桌面 IPC 新增两个通道 `agents:run-confirm`（参数 `agentRunId`, `'approve' | 'reject'`）与
  `agents:run-resume`（参数 `agentRunId`），对应桥接方法 `agentsRunConfirm`/`agentsRunResume`；
  MCP 暴露面不变（`agents.*` 仍不注册）。1093 I-04 起渲染层无调用点（`services/agents.ts` 的包装导出
  仍在但零消费者）；宿主保留这两个通道作防御，**未删除**。
- `AgentRunStatus` 复用既有 `'awaiting-confirmation'`（此前仅声明，2026-12-02 起由人工确认门步骤产生；1093 I-06 后自主循环不再产生该门，仅保留历史/防御口径）；`AgentStepKind`
  复用既有 `'gate'`（此前预留）。`AgentStepSnapshot` 只增可选 `startedAt`/`endedAt`/`durationMs`。
- 预设层新增步骤级可选执行策略 `retries`/`backoffMs`/`timeoutMs`（llm 与 skill 步骤）与 `kind: 'gate'`
  步骤（含可选 `confirmText`）；这些是编译期常量字段，不进线上 DTO。
- 失败运行的 `snapshot.outputs` 现在也会写入（此前仅成功/部分完成时写），属只增行为。
- 同账号并发改为排队：`agents.run` 在有在途运行时返回 `status: 'queued'` 的快照，快照只增 `queuePosition`；
  队列上限 3（不含执行中的那个），**队列满**才返回 `run_limit`（错误码不变，触发条件由「已有在途」变为
  「队列已满」）。排队运行可由 `agents:run-cancel` 取消且不产生任何技能/模型调用。

2026-12-04 智能体运行并入会话输入（1088，**零契约改动**）：`agents.*` 方法集、桌面 IPC 通道与 DTO 字段均未增删改，
MCP 四工具快照 sha256 无 diff；变化只在消费侧——运行入口从弹窗移到底部输入框，`agent/step` 事件与 `agents.run.get`
轮询由常驻生命周期桥持有。会话文档 `WorkspaceMessageDoc` 联合只增一种 `kind: 'agent'`（字段见已清理的
1088 前端对接文档 §3.2，按 `git log --oneline -- 'docs/02-需求/1088-*'` 回溯），
`schemaVersion` 保持 `1`、工作台 `SCHEMA_VERSION` 本条登记时为 `5`（现值 `6`，见 `host/src/main/workspace-db.ts` 的 `SCHEMA_VERSION`：1093 I-01+I-09 单向抬升、旧库命中即隔离重建）；产物图存引用不存 URL，因此云端推送的媒体改写与
缩略图清理不遍历 agent 消息。`agents:runs-list`（账号级历史）通道与 `AgentRunRecordSummary` 保留，UI 不再消费。
`AgentPresetDescriptor` 的**字段集不受 MCP 快照保护**（2026-12-09 第 4 轮补写，避免把 `--check` 的绿当成描述符兼容闸）：
`gates/mcp-tools.snapshot.json` 只快照 `skills.list` / `skills.invoke` / `runs.get` / `runs.cancel` 四工具的入参形状，
`agents.*` 不对 MCP 暴露（见本节上文），所以描述符增删字段（例：`inputModes` 已随 1095 A1 方案 ② 从协议类型、
4 份 kit 与 8 份 `AGENT.md` frontmatter 退场）不会让 `node scripts/contract-snapshot.mjs --check` 变红。
描述符字段的真实守卫是三处：`packages/harness-protocol/src/index.ts` 的类型面、
`scripts/lib/ai-doc-checks.mjs:238` 与 `scripts/lib/ai-doc-checks.mjs:247` 的 `inputModes` 负探针（出现即按未知键失败），
以及 `apps/desktop/tests/domain/agent-preset-manifest.test.ts:112` 的「descriptor 不再声明 `inputModes`」断言。


## 能力工具与技能绑定（内部契约，2026-12-02；2026-12-03 纠偏；2026-12-07 1093 收敛）

工具与技能的接线是**实现层契约**，不进 MCP 四工具、不新增 MCP 方法，线上形状只增字段
（桌面侧 1093 新增工具审批通道，见下文「IPC 投影」）：

- `IMAGE_TOOL_IDS`（2026-12-03 由 `harness-protocol` 迁出，1092 I-08 归入 `harness-tool`）定义四个能力工具：
  `image.t2i`、`image.edit`、`image.archive`、`image.custom`。内置技能声明 `BUILTIN_SKILL_SPECS`、
  技能→工具映射 `skillToolId`、`builtinSkillSpecOf` 同在 `harness-skill/src/skill-specs.ts`；
  `harness-agent` 依赖 `@soforge/harness-tool` 与 `@soforge/harness-skill`。
- **工具是模型可调用的能力，不拥有编译器**（2026-12-03 1087 I-05；2026-12-07 1093 I-02 扩为可调用能力）：
  `harness-tool/src/tools.ts` 的 `IMAGE_TOOLS` 声明 id、名称与描述，注册面注入 `inputSchema`/`policy`/`available`；
  执行只经 `harness-runtime` 的 `ToolExecutionPipeline`（`policy → approval → guard → exec → post-execute`），
  「请求 → ComfyUI 工作流」的**唯一编译入口**仍是 `harness-workflow` 的 `prepareWorkflow`，
  其唯一调用点在管道的 guard 段。工具目录不持有 `prepare`。
- **技能→工具允许同键多对一**（1093 I-03，Z-07）：`skillToolId` 单源在 `harness-skill/src/skill-specs.ts`；
  `HarnessSkillCatalog.prepare`（`harness-runtime/src/skills.ts`）按「内置 → project → custom → user」
  多来源解析，多个技能可共享同一工具。描述符与计划必须指向同一工具；未登记工具以 `TOOL_UNKNOWN` 拒绝
  （参数非法抛 `invalid_arguments`），fail closed。1087 的「单一分派键唯一，否则 `invalid_arguments`」硬断言
  已取消（历史决策保留于此）。`packages/harness-skill/src/skills.ts` 不存在，历史引用以 `skill-specs.ts` 为准。
- `HarnessSkillDescriptor` 只增可选字段：2026-12-02 增 `toolId`（内置技能分别为
  `image.t2i`/`image.edit`/`image.archive`，`custom-*` 统一为 `image.custom`）；
  2026-12-03（1087 I-03）增 `maxCount`/`agentCallable`，返回体字段集正式冻结，见下节。
- `AgentPresetDescriptor` 只增可选 `skillBindings`（`{ skillId, toolId, responsibilities }[]`）；
  `AgentPlanStepSummary` 只增可选 `responsibility`（`main-visual`/`detail`/`scene`/`variant`/`proof`）。
  预设步骤的 `responsibility` 是编译期常量字段，不进线上 DTO，经计划摘要投影给界面。`AgentPresetDescriptor.capabilities` 是展示/审计用字符串，**不构成授权**；授权一律来自注册表与运行期 `policy`（1093 I-02b；W-11）。
- **行为变化（同一批）**：内置预设的 `toolWhitelist` 由 `[]` 改为 `['image.t2i','image.edit']`；
  1093 I-04/I-06 起统一由 `toolWhitelistOf(steps)` 从建议调用序列派生，是运行期**能力面的唯一来源**：
  `capabilitySurfaceOf` 按「白名单 ∩ 工具注册表」构造可调用面（另加恒定的 `skill_load` 与规划工具），
  自主循环在调用边界拒绝面外工具（`invalid_arguments`），未知白名单 id 静默跳过（fail closed）。
  该字段不构成授权，实际放行由运行期 `policy → approval → guard → exec` 管道裁决。
- 治理边界不变：确认、并发限额、审计、运行快照仍由技能与 runtime 负责；工具不向渲染层或 MCP 直接暴露通道，
  模型侧调用一律经宿主运行的 `ToolExecutionPipeline`，不绕过治理。MCP 四工具与 `agents.*` 暴露面、
  `skillId`、逐次确认语义至该批次止均未变（外部链确认形态的现行口径见首段「MCP 四工具」）。
- 声明字段与运行时对齐（2026-12-03，1087 I-02；1093 I-04 迁移强制点）：`builtinParameters(spec)` 的 `count.min/max`
  由 `spec.maxCount` 派生、`acceptsReference` 取 spec 值；`agentCallable` 由宿主网关在技能调用入口强制
  （`host/src/main/harness-agent-host.ts` 的 `callTool` 分支；`agentCallable: false` 的 `archive` 即使被误写进能力面也以 `invalid_arguments` 失败）。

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
- 1093 I-01 会话投影只读通道：`session:projection`（`DesktopBridge.sessionProjection(userId, sessionId)`）
  返回 `SessionProjection {plan,goal,todo,watermark}`——计划 / 目标 / 清单一次折叠给出，投影**不落库**
  （`session_events` 是唯一权威，无事件即三面 `known: false` 的未知态，界面走「本会话未记录」支）。
  类型单源 `packages/harness-domain/src/session-projection.ts`，协议包 `desktop-ipc.ts` 只转发。
  评审应修#8：首批那三条 `session:events` / `session:plan` / `session:todo` 已合并为本条单通道
  （两张卡同屏不再各扫一遍全表、各折叠一次），事件日志本身不再单独外抛。可验上界：
  单会话累计 `SESSION_EVENT_MAX_PER_SESSION = 2000` 行、单批 `SESSION_EVENT_BATCH_MAX = 200` 行、
  单事件载荷 `SESSION_EVENT_MAX_BYTES = 64 KiB`、整批载荷 `SESSION_EVENT_BATCH_MAX_BYTES = 1 MiB`，
  超限即整批拒写（`workspace.eventTooMany` / `workspace.eventTooLarge` / `workspace.eventBatchTooLarge`，
  文案带 `现值/上限`）；第四批应修#6 起越界条目**一次报全**（文案尾部带 `#序号`，序号与入参同序、从 1 起）。
  1093 I-02 起运行侧接入写事件（`tool/call`、`tool/result`，经宿主 `WorkspaceDb`；审批事件不落库），
  1093 I-03 增 `skill/load`（模型经 `skill_load` 装载技能包正文，载荷 `{skillId,source,hash,bytes}`），
  满 2000 行时只滚动淘汰最旧的工具观测事件并写一条 `system/trim` 标记，`plan/*`/`goal/set`/`todo/write`
  与 `skill/load` 等状态/装载事件永不裁剪，可裁行不足时 fail closed。
  整库重建的**动盘前告知**不走 IPC：宿主在重建**前**用原生同步框落下。四类判据（`version`/`shape`/`corrupt`/`unsealable`）
  一律两枚钮且**钮 0 即安全项**：`version`/`shape`/`corrupt` 为「取消 / 继续重建」，`unsealable` 为「保留原件并退出 /
  继续重建」；`defaultId = cancelId = 0`、放行只认钮 1，Enter / ESC / × 三种输入同落安全项，六语文案同批改
  （2026-12-07 第五批必修#2 / DEF-28 取 A 案：上一批只有 `unsealable` 一支落对了钮序，另三支把「继续重建」摆在钮 0，
  误按 Enter 就等于授权动盘）。
  取消一侧的口径是「除构造期可能新建的 `workspace.key.bin` 外不动你的存档」，不写「不改动任何文件」的零副作用承诺
  （2026-12-07 第四批必修#2 之前这一句曾被 DEF-21 窄缩为「只保证存档字节」——形状判定把只读探测开在原件上，
  SQLite 会回写 `-shm`；判定改到 `mkdtemp` 临时副本上做后 `-shm` 已从例外清单划销，例外只剩密钥件一枚）。
  第五批必修#1 把同一口径推到**导入侧**：`inspectArchive()` 与启动侧共用副本探针，版本 / 表集 / 行数一律读副本，
  且副本**不再带 `-shm`**（应修#3：带上它反而读出一张空库）。可验判据：
  `grep -n "readOnly: true" host/src` 只剩「副本」与 `VACUUM INTO` 临时件两类命中。
  件名即实际隔离件名（授权-13 / AC-61）；WAL 现场**三件同搬**，侧件按同后缀映射为 `{隔离件名}-wal` /
  `{隔离件名}-shm`，弹框与投影只报件数（`sidecars`）；主件没能挪走时侧件一件不动、整套如实进 `residue`
  （第五批应修#4 / DEF-27：旧实现先删侧件再挪主件，主件失败会把一套存档拆成两半）。副本读不出可信结构
  （WAL 现场却 `user_version ≤ 0` 且一张活表都没有）判「不确定」⇒ 本轮既不重建也不动盘、报错退出
  （第五批应修#3）：不再拿「原件能开、副本判空」的形状差去换重建授权。留不出副本时按成因分开措辞
  （`backupAbsent` = `storage` / `empty` / `unmovable`），且动盘前一律写「将另存」而非「已另存」
  （第五批应修#7 / DEF-24）。渲染层无需实现确认界面。
- 1093 I-05 规划写通道：`session:plan-set`（`DesktopBridge.sessionPlanSet(userId, SessionPlanSetInput)`），
  `SessionPlanSetInput { sessionId, action: 'enter' | 'write' | 'submit' | 'approve' | 'keep-planning' | 'exit', body? }`；
  动作只追加 `session_events`（`plan/set`、`todo/write`、`plan/mode` 等）并返回重折后的
  `SessionProjection {plan,goal,todo,watermark}`，计划/清单不写入 `sessions.messages_json`（投影不是第二份真值）。
  与只读的 `session:projection` 成对：一读一写，信封仍是 `IpcResult`。
- 1093 IX-09 启动告知只读通道：`app:startup-notice`（`DesktopBridge.appStartupNotice()`）返回
  `StartupNoticeProjection | null`——`{kind:'rebuilt'|'corrupted'|'flush', backup?, from?, residue?, unsealable?, sidecars?, flushFailed?}`
  事后回执（隔离件名、原结构版本、未能移走/封装/清理的残留件名——第五批应修#5 起也含构造期按前缀 +
  龄期回收不掉的 `sf-archive-probe-*` 探针目录名，一律只给件名不给路径；解不开时的成因 `header`/`auth`、
  同批封入的侧件件数、本轮快照写盘失败次数），DTO 单源 `packages/harness-protocol/src/desktop-ipc.ts`，
  宿主取数口是 `IpcHostBindings.startupNotice?()` → `WorkspaceDb.startupNoticeState()`（第四批应修#5 起为**现读**，
  不再是启动期一次性暂存，故启动之后才暴露的 `flush` 支也取得到）。**只读**：通道不回传存档内容、绝对路径与任何密钥，
  读一次不清空（界面重载仍可读到）；无告知即 `null`。渲染端消费者当前为 0，消费批 = `I-03` / `I-05`。
- 1093 I-02 工具审批面：请求推送 `tools:approval-event`（`ToolApprovalRequest {requestId,toolId,toolName,reason,sessionId?,agentRunId?}`，
  桌面实现推给渲染层 `ToolApprovalDialog`；`client === 'desktop'` 没有窗口时以 `unavailable` 收口，
  窗口销毁按 `cancelled` 收口），决策通道 `tool:approval-decide`（`requestId` + `'allow-once' | 'allow-session' | 'reject'`，
  `DesktopBridge.toolApprovalDecide` / `onToolApprovalEvent`）。`allow-session` 的授予只存在管道的会话内存态，
  账号切换即清空；既有 `agents:run-confirm` 的 `'approve' | 'reject'` **不扩值**（一个批计划门、一个批本次工具调用）。
  新增错误码 `TOOL_APPROVAL_REJECTED` / `TOOL_APPROVAL_CANCELLED` / `TOOL_APPROVAL_UNAVAILABLE` /
  `TOOL_ABORTED` / `TOOL_UNKNOWN` / `TOOL_ARGS_INVALID` / `TOOL_ENVIRONMENT_UNAVAILABLE` 与
  `SKILL_NOT_FOUND` / `SKILL_BODY_TOO_LARGE`，只增不改义。
- 1093 I-03 技能文件系统能力包：目录能力包成为技能权威载体（`SKILL.md` + frontmatter + 可选资源，或根级扁平 `.md`）。
  - 根路径与默认开关：`project` = 应用资源 `resources/skills`（打包在 asar，只读、默认启用、不可改路径）；
    `custom` = `userData/skills/custom`；`user` = `userData/skills/user`。custom/user 默认停用，由用户在设置页
    显式开启（D-15 C 双层：目录级信任之外，调用仍必经运行期工具管道）。
  - 描述符（`packages/harness-protocol/src/desktop-ipc.ts`）：`SkillPackageDescriptor
    {id,name,description,source,path,enabled,executable,trusted,hash,resourceCount,editable,error?}` 与
    `SkillRootDescriptor {source,path,enabled,editable,exists}`；`source` 闭集 `builtin|project|custom|user`。
  - 通道：`skill:list-packages`（四源并集）、`skill:roots`（只读）、`skill:set-root`、`skill:pick-root`、
    `skill:set-package-enabled`、`skill:trust-confirm`（id + 当前内容哈希）、`skill:trust-revoke`，以及热更新事件
    `skill:changed`。桥接方法 `DesktopBridge.skillListPackages/skillRoots/skillSetRoot/skillPickRoot/
    skillSetPackageEnabled/skillConfirmTrust/skillRevokeTrust/onSkillChanged`。**MCP 投影不变**：`skills.list` 仍为
    11 字段基线，以上字段不进 MCP。
  - `skill:list-custom` 只增 `source` / `path`（legacy 行固定 `source:'custom'`、`path:''`；`enabled` 沿用既有字段，
    不增义），`skill:list` 行只增 `source:'builtin'`；旧 `skill:put-custom` / `skill:delete-custom` 保留为 1091
    自定义编辑器写面，不代表目录来源权威。
  - 信任（D-03/D-15）：含可执行内容（脚本/二进制/可 `import`/`require` 的模块、POSIX 执行位或 shebang）的包
    首次启用必须显式确认**当前内容哈希**；同包同哈希不重复确认，内容变化或撤销后须重新确认；未确认不可调用。
    确认/撤销写 `HarnessAuditEntry` 既有闭键（`tool:'skills.trust'`、`skillId`、`confirmation:'allowed'|'denied'`），
    不开自由文本位。信任状态独立 JSON `userData/skill-packages.json`（`version:1`、三根启停、
    `packages['<source>:<id>'] {enabled?,trustedHash?,trustedAt?}`），临时件 + rename 原子写、0600；
    不进数据库、不动 `SCHEMA_VERSION`。
  - 错误码（`HarnessToolError` / `SkillFsError`，只增不改义）：`SKILL_NOT_FOUND`、`SKILL_BODY_TOO_LARGE`
    （正文上限 `SKILL_BODY_MAX_BYTES = 128 KiB`）、`SKILL_FRONTMATTER_INVALID`、`SKILL_DISABLED`、
    `SKILL_TRUST_REQUIRED`；frontmatter 键闭集，未知/重复键即拒载。
  - 数据面：`custom_skills` 表不删除、不迁移、不双写，退化为只读 legacy；工作台快照照旧。
- `IpcResult` 信封与 channel 名不变；错误响应为 `{ok:false,error:{code,message}}`，`HarnessToolError`、
  `AgentError`、`LlmError` 的协议错误码透传，其他宿主异常归为 `desktop_error`。
- 每次 invoke 有独立 AbortSignal，sender 销毁即触发；harness 调用将 signal 传入运行时，请求中止会
  取消对应 run。MCP `notifications/cancelled` 按 requestId 中止在途请求，四工具与逐次确认语义至该批次止不变（外部链确认形态的现行口径见首段「MCP 四工具」）。

## 隔离与安全

- 智能体上下文（1070 落地）：执行面经封闭 `AgentGateway`（文本补全 / 技能调用 / 只写持久化 / 审计）
  访问宿主能力，不把 `llm`、`comfy`、`store`、`secrets` 传给智能体执行面；单测断言执行器公开面
  与上下文键集合。技能步骤沿用 `HarnessRuntime` 逐次确认与审计链；`ctx.isolate` 的等价语义
  即此封闭网关（偏差记录见 1070 方案评估 D-03）。
- 1079 预设提示词注入：桌面设置页按账号保存预设片段，底部输入框（1088 起，此前为运行弹窗）按触发词解析后写入
  `promptPresetText/promptPresetNegative/promptPresetIds`；执行器在 skill 调用前原样追加正负片段，
  不改变 MCP 四工具、`agents.*` 暴露面或宿主数据库结构。
- 智能体技能选择作用域（1078；1093 I-04 改义）：`skillScope` 由建议调用序列派生（视觉四预设为 `t2i`/`edit`），
  随描述符展示，不再是执行器的步骤边界校验；技能可达性由能力面（`capabilitySurfaceOf`）决定，
  `archive` 等 `agentCallable: false` 的技能由宿主网关在调用入口以 `invalid_arguments` 拒绝；
  选择结果只留在包内步骤输出，不改线上契约。
- 传输层内核服务解析（1070 修复）：IPC 请求期一律经内核宿主 `getService`（内核根上下文）解析，
  不在插件作用域 ctx 上惰性读取其他插件的服务（cordis 以 without inject 拒绝）。
- MCP 传输安全：Bearer token `timingSafeEqual`、Host/Origin 校验、72MB body 上限。
- 密钥：API Key/令牌/加密密钥不进协议消息（唯一例外：1076 `models:save`/`models:probe` 请求体，
  只写不读）、日志、审计与任务快照；本地密钥走 `config/config.local.yaml`（已忽略）；
  用户添加的模型连接密钥只存于 safeStorage 加密的 `userData/models.bin`，界面仅显示 `hasKey`。

## 授权档位与确认面（1097 第 18a/18b/18d 轮、第 20 轮与第 23a/23b/25/29 轮已落码，2026-12-10 登记）

三档授权表的唯一真值源在渲染层 `apps/desktop/src/renderer/src/workspace/authTiers.ts`（`ask-every-time` 注入 `policy:'ask'`、`auto-approve` 取 `policy:null` 即零注入、`full-access` 注入 `policy:'allow'` 且带 `suppresses:['tool.approval']`）。档位经 `pushExternalConfirmPolicy()`（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`）→ `externalConfirmPolicySet` 通道（`packages/harness-protocol/src/desktop-ipc.ts`）→ `host/src/main/bindings/ipc/app-ipc.ts` 的 handler → 进程内位（`host/src/main/external-confirm-policy.ts`）落到宿主；判定核 `packages/harness-runtime/src/tool-pipeline.ts` 冻结未动，档位只改变它拿到的入参。**本节锚点为 2026-12-10 快照**（HEAD `09b7f8c` + 工作树未提交改动；本节不在 `npm run check:docs` 扫描面内，行位靠自证），引用前复算。

- **档位管到外部 MCP 技能链**：`withExternalConfirmPolicy()`（`host/src/main/harness-plugins.ts`）只在解析出的 `policyOverride` 为 `allow` 时改动作——在工具管道之前给 `HarnessApi.invoke` 的上下文注入 `allow`（`withAllowOverride()`），并于调用之前写一条 `tool:'skills.autoapprove'`、`confirmation:'allowed'` 的决策时审计行；另外两档把原 context 对象原样转发（同一性由 `host/tests/main/harness-runtime.test.ts` 以 `toBe(incoming)` 举证）。
- **外部链 `client` 带不可伪造前缀**：`EXTERNAL_CLIENT_PREFIX`（值为 `mcp:`，同在 `host/src/main/harness-plugins.ts`）由 `withExternalClientTag()` 套在策略装饰器**外层**，五枚方法同形只重写 `client`。判据源是 `packages/harness-runtime/src/tool-pipeline.ts` 的 `scope = run.sessionId ?? client:<run.client>`——外部 MCP 链不带 sessionId，故恒走 `client:` 支；加前缀后外部作用域恒为 `client:mcp:*`，与可信的 `client:agent` / `client:desktop` 永不相交（按该作用域记账的进程级放行集合见 `packages/harness-tool/src/tool-policy.ts`）。传输层自报 `client` 的入口（`packages/harness-runtime/src/mcp.ts` 取 `clientInfo.name`）一字未动。
- **技能包装载受档管控（运行时侧）**：`loadSkill()`（`packages/harness-runtime/src/runtime.ts`）现把 `policyOverride`/`policyReason` 透传进 `pipeline.begin`，并补 `consent` 应答端口（只透传不接应答面会让 `ask` 抛 `TOOL_APPROVAL_UNAVAILABLE`）；被拒的装载写 `confirmation:'denied'` 留痕，与 `invoke()` 的 `APPROVAL_ERROR_CODES` 分支同形。`SKILL_LOAD_TOOL`（`packages/harness-tool/src/skills/skill-load.ts`）的声明值仍是 `allow`，只是运行时可被覆盖 ⇒ 默认档零注入照旧不问，最严档要应答。挂载现状：应用链已于第 20 轮挂上（见下方 R2 的已修记录）。
- **原生弹框静默面收窄**：`host/src/main/bindings/confirm-native.ts` 自第 7 轮把应用内来源（`desktop`/`agent`）的确认转应用内框；本批起自报 `agent` 的外部调用加了前缀后只能落 OS 原生框——这是 P1-1 的修复目的。
- **外部确认等待时长可配**：`externalConfirmDeadlineMs()`（`host/src/main/confirm-prefs.ts`）读 `confirm-prefs.json` 的 `externalConfirmWait` 键；`never` 刻意不在 `EXTERNAL_CONFIRM_DEADLINE_MS` 表内、对它返回 `null`，`withinNativeConfirmDeadline()`（同在 `confirm-native.ts`）对 `null` 不挂计时器 = 无上限永等（HEAD 旧行为）。落盘面是用户数据目录下一份小 JSON，不进 `WorkspaceDb`、不动 schema 版本。

- **外部链的免应答是「进程级」作用域，不是会话级（已签口径，非缺陷）**：渲染层写进来的那枚镜像位是宿主进程内的**单值**——`host/src/main/external-confirm-policy.ts:21` 的 `let slot`，缺省形态由 `packages/harness-protocol/src/desktop-ipc.ts:803` 的 `DEFAULT_EXTERNAL_CONFIRM_POLICY`（`policyOverride: 'ask'` = 逐次确认）给定，写侧唯一入口是同文件的 `setExternalConfirmPolicy()`（`host/src/main/external-confirm-policy.ts:52`），读侧在 `host/src/main/harness-plugins.ts` 的装饰器里现取、不缓存。⇒ 任一会话把档位抬到 `full-access`，免应答覆盖**整个宿主进程的全部外部调用**（跨会话、跨 workspace）；反向同理，任一回收腿打回的是整进程。这与判定核按 `scope = run.sessionId ?? client:<run.client>` 记账的会话级放行集合（`packages/harness-runtime/src/tool-pipeline.ts:64`）是两套东西，别混着读。落盘面为零：`auto-approve` 取 `policy:null` 即不注入，进程重启回缺省 `ask`。
- **回收面已落码（五条腿 + 六处镜像推送点：两条 prune 各自重镜像 + 七枚作用域指针写点重镜像，第 29 轮起、形制按第 34 轮 M-2 补齐、第 36 轮 R-1 补全），不再是规划态**：① 宿主切账号——`host/src/main/harness-plugins.ts:228` 在 `ctx.on('auth/account-changed')` 体内 `runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null)`；② 渲染层挂载同步——`apps/desktop/src/renderer/src/App.tsx:575` 的挂载 effect 内调 `resetAuthTierMemory()`；③ 主动登出——`apps/desktop/src/renderer/src/App.tsx:501` 的 `handleLogout()` 体内同一句；④ 令牌过期——`apps/desktop/src/renderer/src/App.tsx:516` 的 `handleAuthExpired()` 体内同一句（第 25 轮 R-3 补齐，与③逐字同形）；⑤ **同机换账号但不登出**——`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 的 `storeSignature` effect 在重载会话之前调 `resetAuthTierMemory()`（第 29 轮 A1；触发源是 `host/src/main/bindings/ipc/auth-ipc.ts:20` 的 `notifyAccountChange`：`authSave` 只要 `previousUserId !== nextUserId` 就广播，不走登出链，而渲染层自身没有任何自发的整页重载，宿主侧唯一一处在归档导入收尾的 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()`，且那枚重载之后接住档位内存的正是上面 ② 的挂载腿——`authSave` 换账号这条路径上没有重载，所以这条腿不是冗余）——这条腿此前是缺口：上一账号残留的运行期默认层会被 `apps/desktop/src/renderer/src/services/agents.ts:144` 的 `authTierRunPolicy` 随新账号载荷送出，并被下面的 prune 再镜像回宿主；⑥ 会话收敛重镜像——`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:141` 的 `pruneSessionTiers()` 用 `droppedMirror`（`:144`；〔2026-12-10 第 33 轮落盘批〕同一条循环的遍历集合已并入库面——该行现按「内存键 ∪ `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:263` 的 `storedSessionTierIds()`」扫，被删掉的会话顺手删掉 `session.<id>` 行，不留**本账号**的孤儿授权行；〔2026-12-10 第 34 轮 · M-1 改判〕盘上行的 `owner` 不只是载盘过滤条件——同文件 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:257` 的 `ownedRow()` 现在同时是**删除闸**：会话侧经 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:345` 的 `dropOwnedSessionTier()` 只删归属命中的行，工作区侧在 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:333` 的 `pruneWorkspaceTierDefaults()` 体内按 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:335` 的 `owned` 过滤只收本账号行，别账号的行留在盘上等自己的账号回来收（第 33 轮那句「不作为保留理由」据此作废）；同批 S-2 又在 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:143` 加了整轮跳过护栏——名单为空且上面那枚 `storedSessionTierIds()` 非空时 `pruneSessionTiers()` 直接 `return`，故「无桥 / 工作区同步失败传进空名单」不再抹光盘上会话行）判「被删掉的会话是否正是当前镜像那一档」，命中**且没有存活会话仍持同档**（`:145` 的 `pushExternalConfirmPolicy` 前置条件，第 29 轮 B1 收严：否则删掉同档两会话之一就把另一会话的档位冲掉）才按生效链默认层重推（`resolveEffectiveTier(null).tier`），调用点与 1088 的 `pruneAgentContext` 共用同一份 id 清单（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1369`）。镜像源的判定基准是 `pushedTier`（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:39`），**第 29 轮 A2 起它只在桥面推送成功的那条 `.then()` 分支里记账**（`:91`）——旧形「调用即记账」把意图当成宿主实况，一旦某次推 `ask` 落空，prune 就比不出镜像源、把永久免应答留在宿主里；协议面只开写侧通道（`host/src/main/bindings/ipc/app-ipc.ts:122` 的 `handle` 是渲染层唯一的生产写通道，没有配套的读侧入口）、无重试无读回，故失败方向按第 30 轮的双向口径：抬档落空＝多问一次（保守），**回收（推 `ask`）落空＝少问一次的 fail-open**——宿主留在 `allow` 而渲染层内存与界面已回默认档，只能靠下一次成功推送纠正。复位一律回到缺省 `ask`，且**复位这一步自身不写盘**（只清内存 + 读盘）；〔2026-12-10 第 33 轮落盘批〕这条链的形制是「**清内存 → 按当下归属载盘 → 按默认链推镜像**」——`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149` 的 `resetAuthTierMemory()` 依次执行同段 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:150` 的 `sessionTiers.clear()`、`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:151` 的 `hydrateAuthTierMemory()`（只认 `owner` 等于当下 uid 的盘上行，uid 塌成空串即整体跳过载盘）、`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:152` 的推送 ⇒ 登出 / 令牌过期腿照旧回缺省 `ask`，挂载与同机换账号腿在带登录态时会把本账号的盘上行载回来，推的是生效链解析值而非固定缺省。档位现在落盘，但只走既有 prefs 通道（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:234` 的 `NAMESPACE` = `spaceforge.authRunTier`，键形如 `session.<id>` / `ws.<id>`，各带一枚 `owner`）⇒ 仍不写 `WorkspaceDb`、不抬 schema 版本。取证分两层（〔2026-12-10 第 33 轮落盘批〕再加一层）：宿主腿 `host/tests/main/external-policy-account-reset.test.ts`、渲染层腿 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts`、落盘腿 `apps/desktop/tests/renderer/auth-tier-storage.test.ts`（现树 494 行 / 25 例，六个 describe 覆盖「写盘后复位仍读回同档 / 盘上坏值只让本层不生效且不回填 / 工作区互不影响 / 换账号复位与**不越界删**（④ 组两例按 M-1 改判）/ 装配线源码锁 / M-2 作用域触发面 + S-2 护栏 + S-1 界面前置判据（⑥ 组，第 34 轮新增）」）（其中渲染层腿用**两枚**计数锁钉复位面：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:69` 的 `toHaveLength(3)` 只数 `App.tsx` 文件内三处，`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:189` 的 `toBe(4)` 才跨文件数渲染层四处——「四处」只含渲染层，不含宿主 `host/src/main/harness-plugins.ts:228` 那条，故与本条标题「五条腿」差一层口径；另含 A1 源码锁⑤、A2 与 B1 各一枚效力例 + 两枚反证）；真机面第 19 轮取到四条腿读数，第 26–28 轮的收口口径与未执行腿见已清理的测试台账当前态段与第 29 轮探针读数（`git log --oneline -- docs/test-report.md 'docs/test-evidence/1097-accept-r29/*'` 回溯）。〔2026-12-10 第 34 轮 · M-2〕镜像触发面由四处增至**六处调用**，逐枚是 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:104` 的芯片写、`:137` 的设置页写、`:145` 的会话 prune 重镜像、`:152` 的复位收尾推、`:341` 的工作区 prune 重镜像（本批新增）、`:367` 的 `syncAuthTierMirror()`（本批新增）；后者由 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:824` 的自动回落与 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2443` 的 `selectWorkspace()` 在两处作用域指针写入之后各调一次。此前工作区指针是第五个能改变生效链的输入却没挂重镜像——从配了 `full-access` 的工作区切到未配的工作区，界面已回「逐次确认」而宿主位仍停在上一工作区推上去的 `allow`（fail-open），本批补上这条触发腿；新增效力例与装配线源码锁见 `apps/desktop/tests/renderer/auth-tier-storage.test.ts` 的 ⑥ 组与 ⑤ 组。〔2026-12-10 第 36 轮 · R-1/N-4〕上面那句「在两处作用域指针写入之后各调一次」是第 34 轮的时点值，现态是**七枚**：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:824` 的自动回落 effect 与 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2443` 的 `selectWorkspace()`（第 34 轮 M-2 两枚），加 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1452` 的 `loadSessions()`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1565` 的 `refreshAfterSync()`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2475` 的 `handleAddWorkspace()`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2573` 的 `reloadWorkspaceRecords()`（归档与恢复两条腿共用）、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2639` 的 `selectSession()`（第 36 轮 R-1 五枚，随 `4692bf0` 入库）⇒ 触发面总账为 prefs 六枚推送点 + WV 七枚指针写点共 13 枚能改宿主位的入口。枚数由落盘件 ⑤ 组那枚表驱动锁钉住（`apps/desktop/tests/renderer/auth-tier-storage.test.ts:379` 的 `WRITES` 逐枚点名 + 同件 `:381` 的全文本计数恰 7 与反序反证），效力面另由新建件 `apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts`（167 行 / 5 例）与源码顺序锁兜底；同批 N-1/N-4 把五份档位测试件的源码比对锁统一改走「代码面」（只剔 trimStart 后以 `//` 开头的整行），残余是块注释 / JSDoc ` * ` 行 / HTML `<!-- -->` 三形制仍不敏感，登记在已清理的测试台账文末那节（`git log --oneline -- docs/test-report.md` 回溯）。越界面另登 T-1（`core/application/workspace-service.ts:90` 起五枚 `this.persist()` 写同一指针、不挂镜像，但该服务四枚方法零生产调用点）与 T-2（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1373` 的 `resetWorkspaceState` 体内 :1375 那枚 `setActiveWorkspaceId` 不写盘 + `:1452` 的 `if (activeId)` 守卫可并存「UI 无活动区、作用域仍指残留指针」），按用户裁定登记不动码。

### 残余（本批只登记，未改代码）

- **R1 — 审计可见性差异，不是放行面差异**：传输层自写的审计行仍用对端自报的 `client`（`packages/harness-runtime/src/mcp.ts` 里 `skills.*` 成功支与失败支各一处 `this.audit`，本批未动），harness 层写的带前缀。同一次外部调用在 `harness-audit.jsonl` 里会同时出现 `agent`（传输层）与 `mcp:agent`（harness 层）两种形态；放行判定只看加前缀后的作用域，不受影响。
- **R2 —（第 19a 轮登记 · 2026-12-10 第 20 轮已修）装载档位已挂上应用链**：登记时点（19a 批）的原陈述是「`host/src/main/harness-agent-host.ts` 的 `skill_load` 分支给 `runtime.loadSkill` 组上下文时只带 `client`/`signal`/`sessionId`/`agentRunId`，未像同文件的 `invoke` 路径（`invokeRuntime` 的 `InvokeRuntimeOptions`）那样透传档位两枚」——那句话当时成立，且缺的只是应用链挂载点：内核侧早已收这两枚（`packages/harness-runtime/src/runtime.ts:48-59` 的 `HarnessRuntimeContext` 声明 `policyOverride`/`policyReason`，装载支在 `packages/harness-runtime/src/runtime.ts:192-193` 把覆盖透传进 `pipeline.begin`，调用支同形在 `packages/harness-runtime/src/runtime.ts:327-328`），属「写了但没挂上」。
- **R2 的修复与装配锁（第 20 轮）**：`host/src/main/harness-agent-host.ts:219` 按调用支 `host/src/main/harness-agent-host.ts:245` 的 `policyOverride` 同形补了双 spread ⇒ 已签口径「最严档也要问技能装载」自此在应用链生效；同段并列口径：默认档（`auto-approve` = `policy:null`）仍零注入零新问，第 20 轮唯一新增询问面 = `ask-every-time` 档。装载审批走应用内对话框、不弹 OS 框（`host/src/main/bindings/confirm-native.ts:23` 的 `request.client` 分支把 `desktop`/`agent` 两条链交给渲染层 `ToolApprovalDialog`，无应答面即落 `unavailable`，不回落原生框）；拒因文案取 `policyReason`，消费点在 `packages/harness-runtime/src/tool-pipeline.ts:77` 与 `packages/harness-runtime/src/tool-pipeline.ts:82-83`（冻结件，只读引用）。装配锁为新增文件 `host/tests/main/agent-load-skill-tier.test.ts`（6 枚：网关→`loadSkill` 的形制两枚、缺省零注入一枚、真管道下 ask 弹一次 / 拒装落 `denied` / allow 与缺省都不问三枚），回退该行透传有 4 枚变红。`host/tests/main/agent-loop-session-events.test.ts:207-251` 的 `callTool` 用例 token 不带档位，只证缺省形制、不构成挂载证明。装载支刻意未叠 `planReadOnly()`：`SKILL_LOAD_TOOL` 声明值 `allow`，规划态允许装载，装载只读 `SKILL.md` 正文、不执行不写盘（「规划态是否禁装载」口径未签，待拍）。本节小标题里的「本批只登记，未改代码」限定的是 19a 文档批，R2 的代码改动落在第 20 轮。
- **R3 —（2026-12-10 第 24 轮登记，未修）设置页「原地重选同一档」不重新授权宿主位**：根因在共享件 `ui/react-ui/src/utils.ts:35` 的受控同值早退（`if (Object.is(previousValue, resolvedValue)) return;`），不在档位模块——`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:95` 的 `writeSessionTier` 自己的同值早退已在第 25 轮撤除（产物层反证件已清理出仓，按 `git log --oneline -- 'docs/test-evidence/1097-accept-r26/*'` 回溯，其读数为 `SHORT_CIRCUIT_IN_BUNDLE_COUNT=0`）。现状口径必须两句并列写、不得写成「已修」：**设置页那条轴要两跳才恢复**（每次询问 → 完全访问；`apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx` 的 `commit()` 挂在 `UiSelect` 的 `onChange` 上，同值那一写根本不发）；**芯片那条轴可以原地复位**（`apps/desktop/src/renderer/src/components/workspace/AuthTierMenu.tsx:127` 的确认钮无条件 `state.select(row.id)`，`apps/desktop/src/renderer/src/components/workspace/AuthTierChip.tsx:58` 每次都调 `writeSessionTier`）。分流读数在第 26 轮的设置轴替代腿（`repickSameRestores:false` + `twoHopRestores:true`），芯片轴「回收态同值重选」的真机读数第 28 轮仍记**未执行**。`ui/react-ui` 是已发布包、受控语义外溢到全部下拉与开关，改它要另批授权，本批一字未动。
