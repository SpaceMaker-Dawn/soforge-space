import type {
  ArchiveStage,
  ArchiveStagePrompts,
  SkillGenerationConfig,
  ArchiveStageSamplingMap,
  RatioOption,
  WorkspaceAgentMessageDoc,
  WorkspaceGenerationStatus,
  WorkspaceSyncState,
  WorkspaceImageLabel,
  WorkspaceImageSource,
  SkillId,
} from './types/workspace.ts'
import type { ProductModeId } from './product-mode.ts'

export {
  WORKSPACE_DEFAULT_ID,
  WORKSPACE_DOC_MAX_BYTES,
  WORKSPACE_ID_MAX_CHARS,
  WORKSPACE_MEDIA_MAX_BYTES,
  WORKSPACE_NAME_MAX_CHARS,
  WORKSPACE_PULL_PAGE_LIMIT,
  WORKSPACE_PUSH_BATCH_LIMIT,
} from './types/workspace.ts'

export type {
  ArchiveSampler,
  ArchiveScheduler,
  SkillGenerationConfig,
  ArchiveSheetStage,
  ArchiveStage,
  ArchiveStagePromptOverride,
  ArchiveStagePrompts,
  ArchiveStageSampling,
  ArchiveStageSamplingMap,
  RatioOption,
  WorkspaceChangePage,
  WorkspaceAgentImageRefDoc,
  WorkspaceAgentMessageDoc,
  WorkspaceAgentRunStatus,
  WorkspaceAgentStepDoc,
  WorkspaceAgentStepStatus,
  WorkspaceDoc,
  WorkspaceGenerationMessageDoc,
  WorkspaceGenerationStatus,
  WorkspaceImageDoc,
  WorkspaceImageLabel,
  WorkspaceImageSource,
  WorkspaceMediaResult,
  WorkspaceListResult,
  WorkspaceMessageDoc,
  WorkspaceMetaPushRequest,
  WorkspaceMetaPushResult,
  WorkspacePushRequest,
  WorkspacePushResult,
  WorkspaceReferenceDoc,
  WorkspaceRequestDoc,
  WorkspaceSessionDoc,
  WorkspaceSyncErrorData,
  WorkspaceSyncErrorReason,
  WorkspaceSyncState,
  WorkspaceUserMessageDoc,
} from './types/workspace.ts'

export {
  ARCHIVE_SAMPLERS,
  ARCHIVE_SCHEDULERS,
  isArchiveSampler,
  isArchiveScheduler,
} from './types/workspace.ts'

export type BuiltinSkillId = 't2i' | 'edit' | 'archive'

/** 内置技能沿用固定 id，自定义技能使用 `custom-` 前缀的运行时 id */
export type { SkillId }

export function isBuiltinSkillId(id: string): id is BuiltinSkillId {
  return id === 't2i' || id === 'edit' || id === 'archive'
}

/** 角色档案每个阶段的默认配置；空字符串表示沿用模板，种子留空表示自动派生 */
export interface ArchiveStageConfig extends SkillGenerationConfig {
  positive?: string
  negative?: string
}

export type ArchiveStageConfigMap = Partial<Record<ArchiveStage, ArchiveStageConfig>>

export type WorkflowStage = ArchiveStage | 'generate' | 'upload'

/** 内置参考图编辑工作流当前配置的图片输入槽位数量。 */
export const MAX_EDIT_REFERENCE_IMAGES = 4

export interface WorkspaceReference {
  src: string
  alt: string
  label: string
  note: string
  /** 图库引用名；存在时优先于内嵌副本 */
  thumbRef?: string
  thumbDataUrl?: string
  /** 云端缩略图；同步后存在 */
  thumbUrl?: string
}

export interface WorkspaceImage {
  id: string
  src: string
  label: WorkspaceImageLabel
  archived: boolean
  ratioCss?: string
  source?: WorkspaceImageSource
}

export interface WorkspaceUserMessage {
  kind: 'user'
  id: string
  text: string
  time: string
  /** 兼容旧消息的单参考图字段。 */
  reference?: WorkspaceReference
  /** 多参考图消息；新写入优先使用该字段。 */
  references?: WorkspaceReference[]
}

export interface WorkspaceGenerationMessage {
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
  progress: number
  step: number
  stage?: WorkflowStage
  stageIndex?: number
  error?: string
  images: WorkspaceImage[]
}

/**
 * 1088：会话流里的智能体运行消息。形状与存档一致——产物图只带引用、
 * URL 在渲染时按当前引擎端点解析，因此不再维护第二份运行时形状。
 */
export type WorkspaceAgentMessage = WorkspaceAgentMessageDoc

export type WorkspaceMessage =
  | WorkspaceUserMessage
  | WorkspaceGenerationMessage
  | WorkspaceAgentMessage

export type WorkspaceSessionGroup = 'today' | 'week' | 'earlier'

/** 主进程 SQLite 中登记的工作目录；id 是本机行标识，remoteId 才是账号内同步身份 */
export interface WorkspaceRecord {
  id: string
  remoteId: string
  name: string
  path: string
  icon: string
  color: string
  pinned: boolean
  archived: boolean
  /** 默认工作区由系统维护：不可归档，首次装载时自动创建 */
  isDefault: boolean
  createdAt: number
  updatedAt: number
  revision: number
  sync: WorkspaceSyncState
  lastOpenedAt: number | null
}

/** 编辑工作区时可修改的字段 */
export interface WorkspacePatch {
  name?: string
  icon?: string
  color?: string
  pinned?: boolean
}

export const WORKSPACE_ICONS = [
  'i-folder',
  'i-box',
  'i-sparkles',
  'i-layers',
  'i-image',
  'i-cpu',
  'i-bookmark',
  'i-archive',
  'i-globe',
  'i-file',
  'i-cloud',
  'i-palette',
  'i-shield',
  'i-key',
  'i-play',
  'i-clock',
] as const

export const WORKSPACE_COLORS = [
  '#5eead4',
  '#38bdf8',
  '#818cf8',
  '#a78bfa',
  '#e879f9',
  '#f472b6',
  '#fb7185',
  '#f87171',
  '#fb923c',
  '#fbbf24',
  '#facc15',
  '#a3e635',
  '#4ade80',
  '#34d399',
  '#94a3b8',
  '#e2e8f0',
] as const

export interface WorkspaceSession {
  id: string
  workspaceId: string
  title: string
  thumb: string
  imageCount: number
  group: WorkspaceSessionGroup
  mode: SkillId
  createdAt: number
  updatedAt: number
}

export interface SkillGenerationDefaults {
  id: SkillId
  index: string
  icon: string
  defaultRatio: string
  defaultCount: number
  defaultSteps: string
  defaultCfg: string
}

/** 技能的启用状态与默认提示词，按账号保存在主进程 SQLite */
export interface SkillConfig {
  skillId: SkillId
  enabled: boolean
  prompt: string
  negativePrompt: string
  /** 内置角色档案的三段默认配置；主视图提示词仍以 prompt/negativePrompt 为准 */
  archive?: ArchiveStageConfigMap
  /** 单段内置技能（文生图、参考图编辑）的生成配置 */
  generation?: SkillGenerationConfig
  updatedAt: number
}

export type SkillParamKind = 'number' | 'text' | 'boolean' | 'image'

export interface SkillPromptSlot {
  /** `节点id:输入键`，作为默认值映射的稳定身份 */
  id: string
  nodeId: string
  inputKey: string
  role: 'positive' | 'negative'
  label: string
  defaultValue: string
  source?: string
  /** 该提示词槽被哪个采样器引用，用于自动生成配置板块 */
  samplerNodeId?: string
}

export interface SkillParamField {
  id: string
  nodeId: string
  inputKey: string
  kind: SkillParamKind
  label: string
  group: string
  value: number | string | boolean
  min?: number
  max?: number
  step?: number
  suggestions?: string[]
}

export interface CustomWorkflowNode {
  class_type: string
  inputs: Record<string, unknown>
  _meta?: { title?: string }
}

export type CustomWorkflow = Record<string, CustomWorkflowNode>

/** 每个采样器对应一个配置板块，板块数量由工作流结构自动决定 */
export interface SkillWorkflowSection {
  id: string
  title: string
  slotIds: string[]
  paramIds: string[]
}

/** 导入时生成并随工作流持久化，运行时不再重新解析 */
export interface SkillWorkflowAnalysis {
  nodeCount: number
  outputNodes: string[]
  samplerNodes: string[]
  slots: SkillPromptSlot[]
  params: SkillParamField[]
  /** 旧记录没有该字段，界面按槽位分组兜底 */
  sections?: SkillWorkflowSection[]
  primaryPositiveSlotId: string | null
  primaryNegativeSlotId: string | null
  imageInputId: string | null
  importedFileName: string
  importedAt: number
}

export interface CustomSkillRecord {
  skillId: string
  name: string
  description: string
  icon: string
  enabled: boolean
  workflow: CustomWorkflow
  analysis: SkillWorkflowAnalysis
  slotDefaults: Record<string, string>
  paramDefaults: Record<string, number | string | boolean>
  createdAt: number
  updatedAt: number
}

export interface WorkflowFilePick {
  canceled: boolean
  name?: string
  content?: string
}

export type ComfyInvocationMode = 'local' | 'cloud'

export type ComfyLinkState = 'idle' | 'checking' | 'online' | 'offline'

/** 参考图最小结构：渲染层 File 满足该形状，核心层因此不依赖 DOM 类型 */
export interface WorkspaceFileSource {
  name: string
  type: string
  arrayBuffer(): Promise<ArrayBuffer>
}

export interface GenerationRequest {
  mode: SkillId
  prompt: string
  count: number
  ratio: RatioOption
  negative: string
  seed: string
  steps: string
  cfg: string
  /** 兼容自定义技能等单参考图调用。 */
  reference?: WorkspaceFileSource
  /** 内置参考图编辑的多参考图输入。 */
  references?: WorkspaceFileSource[]
  invocation: ComfyInvocationMode
  endpoint: string
  /** 仅角色档案使用：覆盖三视图 / 解构图的正负向提示词 */
  stagePrompts?: ArchiveStagePrompts
  /** 仅角色档案使用：覆盖三段的采样步数与 CFG */
  stageSampling?: ArchiveStageSamplingMap
  /** 单段内置技能：分辨率、采样器、调度器与降噪（步数/CFG/种子仍走上方字段） */
  skillConfig?: SkillGenerationConfig
  /** 仅自定义技能使用：本次覆盖的参数值 */
  customParams?: Record<string, number | string | boolean>
}

export interface StageState {
  labelKey: string
  tone: 'run' | 'done'
}

/**
 * 1090 I-07（R-07 / N-01）：渲染层会话模型的锁定字段。
 *
 * 与 `types/workspace.ts` 末尾同理——用同文件接口合并追加，避免把 1089 文档按行引用的
 * 本文件声明（`:71` 的内置技能 id 注释、`:153` 的 `WorkspaceAgentMessage` 别名）整体推下去。
 * `mode` 仍是技能位（`SkillId`），本批不改名（改名与四环链一起属 I-08a）；档位另起字段，
 * 两条轴不在同一列里混写（B-19）。
 */
export interface WorkspaceUserMessage {
  /** 随消息定格的档位；读侧权威见 `deriveSessionTier` */
  productMode?: ProductModeId
  /** 随消息定格的首个可用智能体；无归属时为 `null` */
  agentPresetId?: string | null
}

export interface WorkspaceSession {
  /** 档位缓存：新建时由提交面写入，回读时由 `deriveSessionTier(doc)` 派生（读路径唯一） */
  productMode?: ProductModeId
  /** 智能体位缓存：与 `productMode` 同批定格，后续消息沿用首值而不是当时的选中态 */
  agentPresetId?: string | null
}
