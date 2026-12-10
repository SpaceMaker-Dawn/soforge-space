// 工作台同步契约：Web C 端（apps/site）与同步引擎共用。
//
// 桌面端复用这些类型同步会话与工作区元数据，但不上传图片与缩略图（1055）。
// 字段只增不删，枚举只增不改义。服务端 payload 与本地存档使用同一形状，
// 差异只体现在服务端会覆盖 id/userId/workspaceId/updatedAt/revision 与 sync。

/** 账号默认工作区；所有账号都有，且不可归档。 */
export const WORKSPACE_DEFAULT_ID = 'cloud'
/** @deprecated 使用 WORKSPACE_DEFAULT_ID；保留别名避免一次性改完调用方 */
export const WORKSPACE_CLOUD_ID = WORKSPACE_DEFAULT_ID
/** 工作区标识长度上限，兼容既有 UUID 与 ULID。 */
export const WORKSPACE_ID_MAX_CHARS = 64
/** 工作区名称长度上限（去空白后）。 */
export const WORKSPACE_NAME_MAX_CHARS = 40

/** 单会话文档序列化上限（含内嵌参考图缩略图） */
export const WORKSPACE_DOC_MAX_BYTES = 2 * 1024 * 1024
/** 每账号活跃会话上限；墓碑不计入 */
export const WORKSPACE_ACTIVE_SESSION_LIMIT = 500
/** 单次同步最多推送的文档数 */
export const WORKSPACE_PUSH_BATCH_LIMIT = 20
/** 单张图片上限 */
export const WORKSPACE_MEDIA_MAX_BYTES = 20 * 1024 * 1024
/** 每账号云端媒体累计上限 */
export const WORKSPACE_MEDIA_ACCOUNT_LIMIT_BYTES = 2 * 1024 * 1024 * 1024
/** 拉取分页默认值与服务端上限 */
export const WORKSPACE_PULL_PAGE_LIMIT = 20
export const WORKSPACE_PULL_PAGE_MAX = 50

export type SkillId = string

export type ArchiveStage = 'main' | 'turnaround' | 'breakdown'

/** 角色档案后两段允许在「高级」里单独覆盖提示词 */
export type ArchiveSheetStage = 'turnaround' | 'breakdown'

export interface ArchiveStagePromptOverride {
  positive?: string
  negative?: string
  replaceNegative?: boolean
}

export type ArchiveStagePrompts = Partial<Record<ArchiveSheetStage, ArchiveStagePromptOverride>>

/** KSampler 采样器候选；顺序固定，界面下拉与归一化共用同一份，避免两处各写一套。 */
export const ARCHIVE_SAMPLERS = [
  'euler',
  'euler_ancestral',
  'heun',
  'dpm_2',
  'dpm_2_ancestral',
  'lms',
  'dpmpp_2s_ancestral',
  'dpmpp_sde',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_3m_sde',
  'ddpm',
  'ddim',
  'uni_pc',
  'lcm',
] as const

export type ArchiveSampler = (typeof ARCHIVE_SAMPLERS)[number]

/** KSampler 调度器候选；对齐 ComfyUI 内置 scheduler 下拉。 */
export const ARCHIVE_SCHEDULERS = [
  'simple',
  'sgm_uniform',
  'karras',
  'exponential',
  'ddim_uniform',
  'beta',
  'normal',
  'linear_quadratic',
  'kl_optimal',
] as const

export type ArchiveScheduler = (typeof ARCHIVE_SCHEDULERS)[number]

export function isArchiveSampler(value: unknown): value is ArchiveSampler {
  return typeof value === 'string' && (ARCHIVE_SAMPLERS as readonly string[]).includes(value)
}

export function isArchiveScheduler(value: unknown): value is ArchiveScheduler {
  return typeof value === 'string' && (ARCHIVE_SCHEDULERS as readonly string[]).includes(value)
}

/**
 * 技能生成配置：段内采样与输出参数。
 *
 * 角色档案按段各存一份（`ArchiveStageConfig` 在此基础上多带提示词），
 * 单段内置技能（文生图、参考图编辑）整份生效。字段缺省表示沿用工作流模板。
 */
export interface SkillGenerationConfig {
  steps?: number
  cfg?: number
  seed?: number | null
  /** 输出分辨率覆盖；宽高必须成对 */
  width?: number
  height?: number
  /** 采样器与调度器；取值受白名单约束 */
  sampler?: string
  scheduler?: string
  /** 降噪强度 0–1 */
  denoise?: number
}

export interface ArchiveStageSampling {
  steps: number
  cfg: number
  seed?: number
  /** 输出分辨率覆盖；缺省沿用工作流模板（主视觉由分辨率选择器推导） */
  width?: number
  height?: number
  /** 采样器与调度器；缺省沿用模板 */
  sampler?: string
  scheduler?: string
  /** 降噪强度 0–1；缺省沿用模板 */
  denoise?: number
}

export type ArchiveStageSamplingMap = Partial<Record<ArchiveStage, ArchiveStageSampling>>

/** 图片名签存结构而非成品文案，切换语言后仍能按当前语言重算 */
export type WorkspaceImageLabel =
  | { kind: 'mode'; mode: SkillId; index: number }
  | { kind: 'stage'; stage: ArchiveStage }

export type WorkspaceImageSource =
  | { kind: 'comfy'; filename: string; subfolder?: string; type?: string }
  | { kind: 'remote'; url: string; key?: string }
  | { kind: 'file'; workspaceId: string; relPath: string }

export type WorkspaceGenerationStatus = 'running' | 'done' | 'error' | 'cancelled'

export interface RatioOption {
  ratio: string
  aspect: string
  css: string
  res: string
}

export interface WorkspaceImageDoc {
  id: string
  label: WorkspaceImageLabel
  archived: boolean
  ratioCss?: string
  source: WorkspaceImageSource
}

export interface WorkspaceRequestDoc {
  mode: SkillId
  prompt: string
  count: number
  ratio: RatioOption
  negative: string
  seed: string
  steps: string
  cfg: string
  stagePrompts?: ArchiveStagePrompts
  stageSampling?: ArchiveStageSamplingMap
  /** 单段内置技能本次生效的生成配置（分辨率、采样器、调度器、降噪） */
  skillConfig?: SkillGenerationConfig
  /** 仅自定义技能使用：本次覆盖的参数值 */
  customParams?: Record<string, number | string | boolean>
}

export interface WorkspaceReferenceDoc {
  alt: string
  label: string
  note: string
  /** 图库引用名；存在时优先于内嵌副本 */
  thumbRef?: string
  /** 内嵌缩略图（data URL）；未上传时使用 */
  thumbDataUrl?: string
  /** 云端缩略图（/files/...）；上传后存在 */
  thumbUrl?: string
}

export interface WorkspaceUserMessageDoc {
  kind: 'user'
  id: string
  text: string
  time: string
  /** 兼容单参考图旧文档；新文档应优先写入 references。 */
  reference?: WorkspaceReferenceDoc
  /** 多参考图文档；字段只增不删。 */
  references?: WorkspaceReferenceDoc[]
}

export interface WorkspaceGenerationMessageDoc {
  kind: 'generation'
  id: string
  batch: string
  mode: SkillId
  prompt: string
  status: WorkspaceGenerationStatus
  time: string
  duration?: string
  count: number
  ratio: string
  ratioCss: string
  resolution: string
  seed: string
  steps: number
  cfg: string
  error?: string
  images: WorkspaceImageDoc[]
  request?: WorkspaceRequestDoc
}

/**
 * 1088：会话流里的智能体运行态。与协议 `AgentRunStatus` 同词表——
 * `harness-domain` 不依赖 `harness-protocol`，故在此独立声明，枚举只增不改义。
 */
export type WorkspaceAgentRunStatus =
  | 'queued'
  | 'running'
  | 'awaiting-confirmation'
  | 'succeeded'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

/** 1088：步骤态，与协议 `RunStatus` 同词表（'skipped' 供条件步骤使用）。 */
export type WorkspaceAgentStepStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'skipped'

/** 1088：智能体步骤在会话卡片里的展示形状。 */
export interface WorkspaceAgentStepDoc {
  key: string
  kind: 'skill' | 'gate' | 'persist' | 'llm'
  title: string
  status: WorkspaceAgentStepStatus
  durationMs?: number
  error?: string
  /** 1093 I-04：轮次/调用语义（只增）；轮次记录缺 callIndex。 */
  turnIndex?: number
  callIndex?: number
}

/** 1088：智能体产物图只存 ComfyUI 引用，不存 URL——展示时按当前端点重新解析，历史文档因此不含本机地址。 */
export interface WorkspaceAgentImageRefDoc {
  index: number
  filename: string
  subfolder?: string
  type?: string
}

/** 1088：智能体运行并入会话后，一次运行在会话文档里的完整形状。 */
export interface WorkspaceAgentMessageDoc {
  kind: 'agent'
  id: string
  time: string
  agentRunId: string
  presetId: string
  agentName: string
  /**
   * 1089 只增：书写面统一为 `'analyze' | 'create'`；`'extract'` 是 1088 及更早写入的
   * 历史别名，仍出现在已存快照里——不迁移、不改写，读边界（水合点）归一为 `'analyze'`。
   */
  mode: 'analyze' | 'create' | 'extract'
  /** 用户当次提交的原文（章节文本或创作指令），供会话搜索与重跑复用 */
  input: string
  status: WorkspaceAgentRunStatus
  steps: WorkspaceAgentStepDoc[]
  images: WorkspaceAgentImageRefDoc[]
  /** 确认门提示（gate 步骤自带的 confirmText），缺省时界面回落词条 */
  gateHint?: string
  /** 智能体结构化产物（产品卡/设定卡），按预设各自形状存储 */
  structured?: Record<string, unknown>
  promptPresetIds?: readonly string[]
  error?: string
}

export type WorkspaceMessageDoc =
  | WorkspaceUserMessageDoc
  | WorkspaceGenerationMessageDoc
  | WorkspaceAgentMessageDoc
  | WorkspacePlanMessageDoc
  | WorkspaceTodoMessageDoc

export type WorkspaceSyncStatus = 'local' | 'pending' | 'synced'

/** 本地同步元数据；服务端不保存，响应时统一覆盖为 synced */
export interface WorkspaceSyncState {
  state: WorkspaceSyncStatus
  lastSyncedAt: number | null
  /** 上次成功同步的云端修订号；推送时作为 baseRevision */
  remoteRevision: number | null
}

/** 账号下的工作区元数据；本机路径与缓存不进入该文档。 */
export interface WorkspaceDoc {
  schemaVersion: 1
  id: string
  userId: string
  name: string
  icon: string
  color: string
  pinned: boolean
  archived: boolean
  createdAt: number
  updatedAt: number
  revision: number
  sync: WorkspaceSyncState
}

export interface WorkspaceMetaPushRequest {
  baseRevision: number
  workspace: WorkspaceDoc
}

export interface WorkspaceMetaPushResult {
  workspace: WorkspaceDoc
  revision: number
  updatedAt: number
}

export interface WorkspaceListResult {
  workspaces: WorkspaceDoc[]
}

export interface WorkspaceSessionDoc {
  schemaVersion: 1
  id: string
  userId: string
  /** 工作区 ID：默认工作区为 cloud，其他为账号内的工作区标识。 */
  workspaceId: string
  skill: SkillId
  title: string
  cover: WorkspaceImageDoc | null
  imageCount: number
  messages: WorkspaceMessageDoc[]
  createdAt: number
  updatedAt: number
  revision: number
  deletedAt: number | null
  sync: WorkspaceSyncState
}

export interface WorkspacePushRequest {
  baseRevision: number
  doc: WorkspaceSessionDoc
}

export interface WorkspacePushResult {
  doc: WorkspaceSessionDoc
  revision: number
  updatedAt: number
  serverSeq: number
}

export interface WorkspaceChangePage {
  sessions: WorkspaceSessionDoc[]
  cursor: number
  hasMore: boolean
  latestSeq: number
}

export interface WorkspaceMediaResult {
  id: string
  url: string
  key: string
  bucket: string
  size: number
  mimeType: string
  usedBytes: number
  limitBytes: number
}

export type WorkspaceSyncErrorReason =
  | 'revision'
  | 'sessionQuota'
  | 'mediaQuota'
  | 'mediaTooLarge'
  | 'documentTooLarge'
  | 'workspaceUnknown'
  | 'workspaceId'
  | 'defaultWorkspace'
  | 'membershipRequired'

/** 409/400 信封 data 的公共形状 */
export interface WorkspaceSyncErrorData {
  reason: WorkspaceSyncErrorReason
  /** reason='revision' 时的云端当前文档；null 表示云端不存在 */
  current?: WorkspaceSessionDoc | null
  /** 会话数上限（reason='sessionQuota'） */
  limit?: number
  /** 字节上限（媒体或文档） */
  limitBytes?: number
}

/**
 * 1090 I-07（R-07 / N-01）：会话锁定字段。
 *
 * 写成**同文件接口合并**（declaration merging）追加在文件末尾，是为了守住一条本批硬约束：
 * 1089 文档正按行引用本文件（`:260/:267/:268-271/:302/:341` 等 14 处锚点），新增字段若插进
 * 声明体内部会把它们整体推下去。字段本身仍是普通只增字段，位置不影响序列化与校验。
 *
 * 1093 I-06 起这两个字段**保留形状但不参与判定**：档位轴取消，会话锁定载体迁到会话事件
 * `agent/select`（读路径见 `./session-lock.ts` 与 `session-projection.ts`）。历史存档里的内嵌值
 * 不回填、不迁移、不再读写；`productMode` 收成不透明字符串，避免为历史字段复活档位词表。
 * `schemaVersion` 不递增（仍为 1）：字段只增不删，旧客户端读未知字段即忽略（AC-22 / AC-28）。
 */
export interface WorkspaceUserMessageDoc {
  /** @deprecated 1090 历史字段（1093 I-06 起不读不写）：旧存档可能仍带档位字面量，按不透明字符串保留 */
  productMode?: string
  /** @deprecated 1090 历史字段（1093 I-06 起不读不写）：锁定改由 `agent/select` 事件投影承载 */
  agentPresetId?: string | null
}

/**
 * 1090 I-07c（评审 M1）：I-07 曾在此声明顶层 `WorkspaceSessionDoc.mode?: ProductModeId`
 * 作「读时派生缓存」，本批**删除该声明与其唯一写点**——这是「字段只增不删」（本文件头 / AC-22）
 * 的一处有意例外，理由按实测写在这里：
 * 1. **零读者**：判定与展示一律走 `deriveSessionTier(doc)`（消息内嵌值），全仓无一处读会话级 `mode`
 *    （消息级 `doc.mode` 是 `WorkspaceGenerationMessageDoc` / `WorkspaceAgentMessageDoc` 的既有字段，
 *    与档位轴无关，B-19 不要混读）；
 * 2. **零持久性**：宿主按白名单列落库（`host/src/main/workspace-db.ts` 的 `putSession` 无 `mode` 列），
 *    服务端按字段重建文档——缓存写进文档只会造出「第二处定档真值」的错觉，且必然与消息面滞后；
 * 3. **零迁移负担**：本字段只随 I-07 引入、未随任何已发布版本出厂，历史快照里出现它也只可能来自
 *    I-07b 的冲突副本（`cloneDoc` 整篇照搬）与上行 payload。
 * 兼容性由用例把住：仍携带 `mode` 的旧文档读得回来、派生档位取消息内嵌值（未知字段即忽略）。
 */

/** 计划步态封闭集；词表是 `WorkspaceAgentStepStatus` 的同义子集（投影只用这五枚）。 */
export const WORKSPACE_PLAN_STEP_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'skipped'] as const

export type WorkspacePlanStepStatus = (typeof WORKSPACE_PLAN_STEP_STATUSES)[number]

/** 目标相位封闭集（对齐 DSH `packages/goal` 的 `GoalPhase`，枚举只增不改义）。 */
export const WORKSPACE_GOAL_PHASES = ['active', 'paused', 'blocked', 'complete'] as const

export type WorkspaceGoalPhase = (typeof WORKSPACE_GOAL_PHASES)[number]

/**
 * 1093 I-01（D-14=B）：规划投影在会话流里的两张卡。
 *
 * 消息 kind 的封闭集合由 `user | generation | agent` 扩到再加 `plan | todo`（只增不改义，
 * `schemaVersion` 仍为 1：未知字段与未知 kind 在旧客户端即忽略，同 AC-22 / AC-28 的读边界口径）。
 * 两张卡都是**投影物化结果**，权威在 `session_events` 表（折叠函数见 `../session-projection.ts`）——
 * 投影不落库、不回写事件，所以卡上的数字随时可由事件重放复现（R-10 / P-10）。
 * 计数自洽由构造保证：`done` 一律由 `steps` / `items` 现算，恒 `done <= total`；
 * `derivedFromSeq` 是该卡的折叠上界（IX-01 第七轮改判后的口径），跨卡计数不声明恒等。
 */
export interface WorkspacePlanStepDoc {
  key: string
  title: string
  status: WorkspacePlanStepStatus
}

/** 计划评审态（1093 I-05）：`pending` 即「待评审」，`approved` 后计划锁定。 */
export const WORKSPACE_PLAN_REVIEWS = ['none', 'pending', 'approved'] as const

export type WorkspacePlanReview = (typeof WORKSPACE_PLAN_REVIEWS)[number]

/** 计划三相位（1093 I-05）：规划中 / 待评审 / 已批准（锁定）。 */
export const WORKSPACE_PLAN_PHASES = ['planning', 'review', 'locked'] as const

export type WorkspacePlanPhase = (typeof WORKSPACE_PLAN_PHASES)[number]

export interface WorkspacePlanMessageDoc {
  kind: 'plan'
  /** 稳定标识 `plan-<会话 id>`：同一会话只渲染一枚计划卡，刷新不新建（「不跳位」） */
  id: string
  time: string
  /** 计划归属的运行标识；事件载荷未带时为 `null` */
  runId: string | null
  title: string
  /** 规划态（`plan/mode` 的 `active`）：`true` 表示仍在规划、未进入执行 */
  planning: boolean
  /** 计划正文（完整 Markdown；首行为 `# 标题`）；I-05 起随 `plan/set` 载荷保存 */
  body: string
  /** 评审态：`none` 无评审、`pending` 待评审、`approved` 已批准 */
  review: WorkspacePlanReview
  /** 三相位投影；未知态不产出卡片，故卡上恒有值 */
  phase: WorkspacePlanPhase
  /** 步数 m */
  total: number
  /** 成功步数 n，恒 `n <= m` */
  done: number
  steps: WorkspacePlanStepDoc[]
  /** 折叠上界：本卡据到哪一条事件算出 */
  derivedFromSeq: number
}

export interface WorkspaceTodoItemDoc {
  key: string
  title: string
  done: boolean
}

export interface WorkspaceTodoMessageDoc {
  kind: 'todo'
  /** 稳定标识 `todo-<会话 id>`（同上，FE-10 的清单卡） */
  id: string
  time: string
  total: number
  done: number
  /** 条目顺序即最后一次 `todo/write` 的数组序（事件序即展示序） */
  items: WorkspaceTodoItemDoc[]
  /** 目标相位指示（FE-10 与清单卡同区展示）；无目标事件时为 `null` */
  goalPhase: WorkspaceGoalPhase | null
  derivedFromSeq: number
}
