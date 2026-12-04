/**
 * Harness 客户端协议（I-02 空壳）。
 *
 * 事实源：ARC-07 第 12 章的方法与事件、1068 实施方案 4.1。
 * 本文件只放纯类型与纯校验：不依赖 Node、Electron 或内核。
 */

export const HARNESS_PROTOCOL_VERSION = 1 as const

// 宿主与桌面共享的纯 IPC/配置契约；不依赖 Electron、Node 或客户端核心。
export * from './desktop-config.ts'
export * from './desktop-engine.ts'
export * from './desktop-models.ts'
export * from './desktop-types.ts'
export * from './desktop-ipc.ts'
export type HarnessProtocolVersion = typeof HARNESS_PROTOCOL_VERSION

export const HARNESS_METHODS = [
  'host.describe',
  'skills.list',
  'skills.invoke',
  'runs.get',
  'runs.cancel',
  'agents.list',
  'agents.run',
  'agents.run.get',
  'agents.run.cancel',
  'sessions.list',
] as const

export type HarnessMethod = (typeof HARNESS_METHODS)[number]

export const HARNESS_EVENT_TYPES = [
  'run/updated',
  'skills/changed',
  'host/status',
  'agent/step',
] as const

export type HarnessEventType = (typeof HARNESS_EVENT_TYPES)[number]

export type HarnessErrorCode =
  | 'invalid_arguments'
  | 'not_authenticated'
  | 'access_denied'
  | 'skill_disabled'
  /** 运行时冻结发射面使用的既有分类（B7 并入，保持只增）。 */
  | 'permission_denied'
  | 'capability_denied'
  | 'extension_disabled'
  | 'confirmation_denied'
  | 'run_limit'
  | 'quota_exceeded'
  | 'engine_offline'
  | 'provider_offline'
  | 'run_not_found'
  | 'parent_cancelled'
  | 'execution_failed'
  | 'service_unavailable'
  | 'plugin_unavailable'
  | 'forbidden'

export type HostKind = 'desktop' | 'headless' | 'remote'

const HARNESS_ERROR_CODES: readonly HarnessErrorCode[] = [
  'invalid_arguments', 'not_authenticated', 'access_denied', 'skill_disabled',
  'permission_denied', 'capability_denied', 'extension_disabled', 'confirmation_denied',
  'run_limit', 'quota_exceeded', 'engine_offline', 'provider_offline', 'run_not_found',
  'parent_cancelled', 'execution_failed', 'service_unavailable', 'plugin_unavailable', 'forbidden',
]

export function isHarnessErrorCode(value: unknown): value is HarnessErrorCode {
  return typeof value === 'string' && (HARNESS_ERROR_CODES as readonly string[]).includes(value)
}
export type SkillCategory = 'comfyui' | 'llm-text'
export type SkillSource = 'builtin' | 'custom' | 'extension'
export type SkillScope = 'host' | `agent:${string}`
export type ConfirmationPolicy = 'per-call' | 'first-egress' | 'none'
export type SkillParameterKind = 'number' | 'text' | 'boolean' | 'image'
export type SkillUnavailableReason =
  | 'disabled'
  | 'provider_unavailable'
  | 'executor_missing'
  | 'capability_denied'

export interface SkillParameter {
  id: string
  kind: SkillParameterKind
  label: string
  required?: boolean
  min?: number
  max?: number
  step?: number
  suggestions?: readonly string[]
}

export interface SkillDescriptor {
  skillId: string
  name: string
  description: string
  category: SkillCategory
  source: SkillSource
  scope: SkillScope
  rank: number
  capabilities: readonly string[]
  parameters: readonly SkillParameter[]
  confirmation: ConfirmationPolicy
  mcpExposure: boolean
  available: boolean
  unavailableReason?: SkillUnavailableReason
}

export interface HostDescribeResult {
  hostId: string
  kind: HostKind
  schemaVersion: number
  capabilities: readonly string[]
  skillsCategories: readonly SkillCategory[]
}

export interface SkillListParams {
  categories?: readonly SkillCategory[]
  scope?: SkillScope
}

export interface SkillListResult {
  skills: readonly SkillDescriptor[]
  /** 提供方本次发现不完整时为 true；消费方应保留上一份可用目录。 */
  stale?: boolean
}

export interface SkillReferenceInput {
  name: string
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
  dataBase64: string
}

export type SkillPurpose = 'profile' | 'field-rewrite' | 'image-prompt'


export interface SkillInput {
  prompt?: string
  negativePrompt?: string
  count?: number
  ratio?: string
  seed?: string
  steps?: number
  cfg?: number
  /** 兼容单参考图调用；内置参考图编辑请优先使用 references。 */
  reference?: SkillReferenceInput
  /** 内置参考图编辑支持的多参考图输入（最多 4 张）。 */
  references?: SkillReferenceInput[]
  params?: Readonly<Record<string, string | number | boolean>>
  purpose?: SkillPurpose
}

export interface SkillInvokeParams {
  skillId: string
  input: SkillInput
  requestId: string
}

// 1070：枚举只增——'skipped' 供智能体计划的条件步骤跳过语义使用
export type RunStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'skipped'

export interface RunImage {
  index: number
  filename: string
  mimeType: string
  url: string
}

export interface RunError {
  code: HarnessErrorCode
  message: string
}

export interface RunSnapshot {
  runId: string
  skillId: string
  status: RunStatus
  progress: number
  stage?: string
  stageIndex?: number
  images: readonly RunImage[]
  error?: RunError
}

export interface SkillInvokeResult {
  runId: string
  status: RunStatus
  requestId: string
}

export interface RunGetParams {
  runId: string
}

export interface RunCancelParams {
  runId: string
}

export type AgentRunStatus =
  | 'queued'
  | 'running'
  | 'awaiting-confirmation'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

// 1070：枚举只增——'llm' 为计划内文本步骤（提示词模板 + 输出解析），'gate' 仍为策略批次预留
export type AgentStepKind = 'skill' | 'gate' | 'persist' | 'llm'

export interface AgentPresetDescriptor {
  presetId: string
  name: string
  version: string
  capabilities: readonly string[]
  available: boolean
  unavailableReason?: string
  /** 1070 只增：管理界面展示与运行所需的可选描述字段 */
  description?: string
  icon?: string
  skillScope?: readonly string[]
  toolWhitelist?: readonly string[]
  inputModes?: readonly AgentRunInputMode[]
  plan?: readonly AgentPlanStepSummary[]
  /** 1084 只增：运行弹窗输入位文案（预设自带中文，缺省回退界面词条） */
  inputHints?: AgentInputHints
  /**
   * 2026-12-02 只增：技能—工具绑定。每个技能在该智能体里承担哪些职责，
   * 以及它落到哪个能力工具；执行器按此校验 `toolWhitelist`，
   * 管理页可直接展示「这个智能体用哪些能力、各自负责什么」。
   */
  skillBindings?: readonly AgentSkillBinding[]
}

/**
 * 1084：智能体运行输入位文案。提示词与预设内容本就是预设自带的中文常量，
 * 因此这里不做六语词条，界面仅在缺省时回退到 i18n。
 *
 * 1089 只增：模式更名「工作模式 → 分析模式」后新增三个 `analyze*` 字段。
 * 旧 `extract*` 保留为历史书写面（字段只增不删），渲染层读取顺序
 * `analyze* ?? extract* ?? 词条`，因此未升级的旧预设包仍能出文案。
 * 1089 第五批（O-G）改准口径：这里的「等价」指**字段位的回退读取关系**，不是同文案——
 * 现行文案以 `analyze*` 为准，`extract*` 原样冻结（三个 kit 的 `extractEmptyError` 仍含退役的
 * 「提取」字样，与 `analyzeEmptyError` 不同字）；`*Label` 在 1089 第二批后渲染层零消费。
 */
export interface AgentInputHints {
  /** @deprecated 1089：历史书写面，与 `analyzeLabel` 同位；芯片文案改取六语词条后本字段渲染层零消费 */
  extractLabel?: string
  createLabel?: string
  /** @deprecated 1089：历史书写面，仅在 `analyzePlaceholder` 缺省时回退读取（见 `composerModePlaceholder`） */
  extractPlaceholder?: string
  instructionPlaceholder?: string
  /** @deprecated 1089：历史书写面，仅在 `analyzeEmptyError` 缺省时回退读取；存量值含退役的「提取」字样，与 `analyzeEmptyError` 不同字 */
  extractEmptyError?: string
  /** 1089 只增：分析形态输入位标签（预设自带的中文描述，如「粘贴商品资料」） */
  analyzeLabel?: string
  /** 1089 只增：分析形态输入位占位符 */
  analyzePlaceholder?: string
  /** 1089 只增：分析形态下未填写资料时的提示 */
  analyzeEmptyError?: string
}

/**
 * 1070：智能体运行输入形态（资料分析 / 从零创作）。1089 只增：书写面统一用 `'analyze'`（界面称「分析模式」）。
 * `@deprecated` `'extract'` 降级为历史别名——枚举不改义、不删除，仍接受历史调用方与历史快照；归一化收口在宿主
 * `agents:run` 边界与渲染层水合点两处（不迁移、不改写已存数据）。1090 I-06 只增（Q-12=A + N-04）：`'minimal'`
 * ——极简档的提交同样进 `agents:run`，该形态值因此进协议；它仍是**输入形态轴**取值，与档位轴 `ProductModeId`
 * （`packages/harness-domain/src/product-mode.ts:24`）同名不同义（B-19），换算只发生在 `harness-agent` 的 `resolveRunTier`。
 */
export type AgentRunInputMode = 'analyze' | 'create' | 'extract' | 'minimal'

export interface AgentRunInput {
  mode: AgentRunInputMode
  /** 分析形态（1089 前名 extract）粘贴的资料文本；字段名与语义按「只增」约定不动 */
  chapterText?: string
  /** create 模式的自由创作指令 */
  instruction?: string
  /**
   * 1090 I-06 只增（N-08）：极简档唯一生成步的出图工具身份（`image.t2i` / `image.edit`）。**`mode === 'minimal'`
   * 时必填**、其它档位忽略；取值域 = 该预设的 `descriptor.toolWhitelist`，越界由既有强制点拒绝（执行器
   * `validateInput` 管必填、技能步骤的工具白名单执行点管越界），不新增第二条校验入口。极简短计划把它写成
   * `{{input.toolId}}` 占位（`MINIMAL_TOOL_REF`），故本字段属**桌面 IPC 面**：`agents:run` 不进 MCP 工具快照
   * （快照源是 `packages/harness-runtime/src/mcp.ts` 的 `toolDefinitions()`），Q-05 四工具面零 diff 不受影响。
   */
  toolId?: string
  /** 管理页按触发词解析后的正向预设提示词；执行器会原样追加到技能正向提示词。 */
  promptPresetText?: string
  /** 管理页按触发词解析后的负向预设提示词；执行器会追加到技能负向提示词。 */
  promptPresetNegative?: string
  /** 本次命中的预设标识，供运行记录追溯。 */
  promptPresetIds?: readonly string[]
}

/** 1070：计划步骤概要（管理界面展示；执行细节在预设插件内） */
/**
 * 2026-12-02：智能体步骤里技能承担的职责。
 * 用来回答「这一步为什么用这个技能」，而不是只记一个 skillId；
 * 计划摘要与描述符的 `skillBindings` 共用这套枚举。
 */
export type AgentSkillResponsibility = 'main-visual' | 'detail' | 'scene' | 'variant' | 'proof'

/** 智能体声明的技能—工具绑定：一个技能在某个智能体里负责哪些职责。 */
export interface AgentSkillBinding {
  skillId: string
  toolId: string
  responsibilities: readonly AgentSkillResponsibility[]
}

export interface AgentPlanStepSummary {
  key: string
  kind: AgentStepKind
  title: string
  optional?: boolean
  /** 2026-12-02 只增：技能步骤的职责（非技能步骤为空） */
  responsibility?: AgentSkillResponsibility
}

export interface AgentListResult {
  agents: readonly AgentPresetDescriptor[]
}

export interface AgentRunParams {
  presetId: string
  input: Readonly<Record<string, unknown>>
  requestId: string
}

export interface AgentStepSnapshot {
  stepId: string
  key: string
  kind: AgentStepKind
  status: RunStatus
  attempt: number
  runId?: string
  error?: RunError
  /** 1070 只增：步骤标题与输出摘要（技能产物图引用 / llm 解析结果） */
  title?: string
  output?: Readonly<Record<string, unknown>>
  /** 2026-12-02 只增：步骤起止时间与耗时（毫秒），供进度展示与排查 */
  startedAt?: string
  endedAt?: string
  durationMs?: number
}

export interface AgentRunSnapshot {
  agentRunId: string
  presetId: string
  status: AgentRunStatus
  steps: readonly AgentStepSnapshot[]
  outputs?: Readonly<Record<string, unknown>>
  error?: RunError
  /** 2026-12-02 只增：排队位次（1 起，仅 status=queued 时有值） */
  queuePosition?: number
}

export interface SessionListParams {
  limit?: number
  cursor?: string
}

export interface SessionListResult {
  sessions: readonly { sessionId: string; updatedAt: number }[]
  nextCursor?: string
}

export type HarnessEvent =
  | { type: 'run/updated'; snapshot: RunSnapshot }
  | { type: 'skills/changed' }
  | { type: 'host/status'; host: HostDescribeResult }
  | { type: 'agent/step'; agentRunId: string; step: AgentStepSnapshot }

export interface RpcRequest<M extends HarnessMethod = HarnessMethod> {
  jsonrpc: '2.0'
  id: string | number
  method: M
  params?: unknown
  schemaVersion?: number
}

export interface RpcSuccess<T = unknown> {
  jsonrpc: '2.0'
  id: string | number
  result: T
}

export interface RpcFailure {
  jsonrpc: '2.0'
  id: string | number | null
  error: { code: number; message: string; data?: { code: HarnessErrorCode } }
}

export function isHarnessMethod(value: unknown): value is HarnessMethod {
  return typeof value === 'string' && (HARNESS_METHODS as readonly string[]).includes(value)
}

export function isHarnessEventType(value: unknown): value is HarnessEventType {
  return typeof value === 'string' && (HARNESS_EVENT_TYPES as readonly string[]).includes(value)
}

/** 客户端与服务端只按主版本协商；当前只有 1。 */
export function isProtocolCompatible(value: unknown): boolean {
  return value === HARNESS_PROTOCOL_VERSION
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 结构校验而非语义校验：只判断必填字段与类型，
 * 参数范围、技能是否存在、能力是否授予由宿主判定。
 */
export function isSkillInvokeParams(value: unknown): value is SkillInvokeParams {
  if (!isRecord(value)) return false
  if (typeof value.skillId !== 'string' || value.skillId.length === 0) return false
  if (typeof value.requestId !== 'string' || value.requestId.length === 0) return false
  if (!isRecord(value.input)) return false
  const input = value.input
  if (input.prompt !== undefined && typeof input.prompt !== 'string') return false
  if (input.negativePrompt !== undefined && typeof input.negativePrompt !== 'string') return false
  if (input.count !== undefined && typeof input.count !== 'number') return false
  if (input.ratio !== undefined && typeof input.ratio !== 'string') return false
  if (input.seed !== undefined && typeof input.seed !== 'string') return false
  if (input.steps !== undefined && typeof input.steps !== 'number') return false
  if (input.cfg !== undefined && typeof input.cfg !== 'number') return false
  if (input.params !== undefined && !isRecord(input.params)) return false
  if (input.reference !== undefined) {
    const reference = input.reference
    if (!isRecord(reference) || typeof reference.name !== 'string' ||
      typeof reference.mimeType !== 'string' || typeof reference.dataBase64 !== 'string') return false
  }
  return true
}

export function isRunIdParams(value: unknown): value is RunGetParams {
  return isRecord(value) && typeof value.runId === 'string' && value.runId.length > 0
}

// ---------------------------------------------------------------------------
// 当前代线上契约（B7 单源）：MCP 四工具与 IPC 投影今天实际收发的形状。
// harness-runtime/contracts.ts 与宿主 shared/ipc.ts 都从这里派生；冻结面以此为准。
// 2026-12-03（1087 D-16）：协议对 harness-domain 只保留 **type-only** 边——本文件的分阶段
// 采样/提示词类型与 desktop-ipc 的工作区 DTO 类型需要 domain 类型定义；词表与能力实现
// 已迁出协议（tool-ids/skill-specs → domain），协议零值导入由 check-package-boundaries 第 6 条复算。
// ---------------------------------------------------------------------------
import type {
  ArchiveStagePrompts,
  ArchiveStageSamplingMap,
  SkillGenerationConfig,
} from '@soforge/harness-domain'

export type HarnessSkillKind = 'builtin' | 'custom'

export type HarnessRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface HarnessSkillParameter {
  id: string
  kind: 'number' | 'text' | 'boolean' | 'image'
  label: string
  min?: number
  max?: number
  step?: number
  suggestions?: string[]
}

export interface HarnessSkillDescriptor {
  skillId: string
  kind: HarnessSkillKind
  name: string
  description: string
  acceptsReference: boolean
  parameters: HarnessSkillParameter[]
  /** 输出图片的阶段标签；缺省时调用方按 mode + index 生成 */
  imageLabels?: Array<'main' | 'turnaround' | 'breakdown'>
  /** 每张输出的画面比例 CSS；缺省时沿用请求比例 */
  imageRatios?: string[]
  /** 2026-12-02 只增：该技能绑定的能力工具 id（自定义技能为 `image.custom`） */
  toolId?: string
  /** 2026-12-03（1087 I-03）只增：内置技能单次产出上限（自定义技能缺省） */
  maxCount?: number
  /** 2026-12-03（1087 I-03）只增：智能体是否可调用（内置技能提供，自定义技能缺省） */
  agentCallable?: boolean
}

/**
 * `skills.list` 返回体冻结字段集（2026-12-03，1087 I-03）。
 *
 * 用途：契约快照（`scripts/contract-snapshot.mjs`）记录该字段集，运行时单测断言
 * 每个技能描述符的键集与它一致。字段只增不删；新增字段时接口与常量必须同批更新
 * ——下面的类型级断言会在只改接口时让 typecheck 失败。
 */
export const HARNESS_SKILL_DESCRIPTOR_FIELDS = [
  'skillId',
  'kind',
  'name',
  'description',
  'acceptsReference',
  'parameters',
  'imageLabels',
  'imageRatios',
  'toolId',
  'maxCount',
  'agentCallable',
] as const satisfies readonly (keyof HarnessSkillDescriptor)[]

type MissingSkillDescriptorField = Exclude<
  keyof HarnessSkillDescriptor,
  (typeof HARNESS_SKILL_DESCRIPTOR_FIELDS)[number]
>
type AssertTrue<T extends true> = T
/** 新增接口字段但未登记到冻结字段集时，本类型别名会让 typecheck 失败。 */
export type SkillDescriptorFieldsComplete = AssertTrue<
  MissingSkillDescriptorField extends never ? true : false
>

export interface HarnessReferenceInput {
  name: string
  mimeType: string
  dataBase64: string
}

export interface HarnessInvokeArguments {
  skillId: string
  prompt: string
  negativePrompt?: string
  count?: number
  ratio?: string
  seed?: string
  steps?: number
  cfg?: number
  /** 兼容单参考图调用；内置参考图编辑请优先使用 references。 */
  reference?: HarnessReferenceInput
  /** 内置参考图编辑支持的多参考图输入（最多 4 张）。 */
  references?: HarnessReferenceInput[]
  params?: Record<string, number | string | boolean>
  /** 角色档案：按次覆盖分阶段提示词 */
  stagePrompts?: ArchiveStagePrompts
  /** 角色档案：按次覆盖分阶段采样与分辨率 */
  stageSampling?: ArchiveStageSamplingMap
  /** 内置单段技能：按次覆盖分辨率、采样器、调度器与降噪 */
  skillConfig?: SkillGenerationConfig
}

export interface HarnessImageResult {
  index: number
  filename: string
  subfolder: string
  type: string
  mimeType: string
  url: string
}

export interface HarnessRunError {
  code: HarnessErrorCode
  message: string
}

export interface HarnessRunSnapshot {
  runId: string
  skillId: string
  status: HarnessRunStatus
  progress: number
  step: number
  steps: number
  stage?: 'upload' | 'generate' | 'main' | 'turnaround' | 'breakdown'
  stageIndex?: number
  promptId?: string
  images: HarnessImageResult[]
  error?: HarnessRunError
}

/** ComfyUI 网关的结构化结果；由宿主实现，运行时只消费。 */
export interface ComfyProbeResult {
  online: boolean
  latencyMs: number
  status?: string
}

export interface ComfyImageRef {
  filename: string
  subfolder?: string
  type?: string
}

export interface ComfyQueueResult {
  promptId: string
  number: number
}

export interface ComfyStopResult {
  interrupted: boolean
  removed: boolean
}

export interface ComfyEvent {
  clientId: string
  type: string
  data: unknown
}
