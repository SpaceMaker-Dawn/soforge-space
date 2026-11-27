import type {
  ArchiveStagePrompts,
  ArchiveStageSamplingMap,
  SkillGenerationConfig,
} from '@spaceforge/harness-domain/workspace'

export const HARNESS_PROTOCOL_VERSIONS = [
  '2025-03-26',
  '2025-06-18',
  '2025-11-25',
  '2026-07-28',
] as const

export type HarnessProtocolVersion = (typeof HARNESS_PROTOCOL_VERSIONS)[number]
export type HarnessRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
export type HarnessSkillKind = 'builtin' | 'custom'
export type HarnessErrorCode =
  | 'invalid_arguments'
  | 'not_authenticated'
  | 'access_denied'
  | 'skill_disabled'
  | 'permission_denied'
  | 'run_limit'
  | 'engine_offline'
  | 'run_not_found'
  | 'forbidden'
  | 'execution_failed'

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
  reference?: HarnessReferenceInput
  params?: Record<string, number | string | boolean>
  /** 角色档案：按次覆盖分阶段提示词 */
  stagePrompts?: ArchiveStagePrompts
  /** 角色档案：按次覆盖分阶段采样与分辨率 */
  stageSampling?: ArchiveStageSamplingMap
  /** 内置单段技能：按次覆盖分辨率、采样器、调度器与降噪 */
  skillConfig?: SkillGenerationConfig
}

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

export interface HarnessAuditEntry {
  time: string
  client: string
  tool: string
  skillId?: string
  runId?: string
  confirmation?: 'allowed' | 'denied'
  status?: HarnessRunStatus
  errorCode?: HarnessErrorCode
}

export class HarnessToolError extends Error {
  readonly code: HarnessErrorCode

  constructor(code: HarnessErrorCode, message: string) {
    super(message)
    this.name = 'HarnessToolError'
    this.code = code
  }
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
