/**
 * Harness 客户端协议（I-02 空壳）。
 *
 * 事实源：ARC-07 第 12 章的方法与事件、1068 实施方案 4.1。
 * 本文件只放纯类型与纯校验：不依赖 Node、Electron 或内核。
 */

export const HARNESS_PROTOCOL_VERSION = 1 as const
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
  reference?: SkillReferenceInput
  params?: Readonly<Record<string, string | number | boolean>>
  purpose?: SkillPurpose
}

export interface SkillInvokeParams {
  skillId: string
  input: SkillInput
  requestId: string
}

export type RunStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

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

export type AgentStepKind = 'skill' | 'gate' | 'persist'

export interface AgentPresetDescriptor {
  presetId: string
  name: string
  version: string
  capabilities: readonly string[]
  available: boolean
  unavailableReason?: string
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
}

export interface AgentRunSnapshot {
  agentRunId: string
  presetId: string
  status: AgentRunStatus
  steps: readonly AgentStepSnapshot[]
  outputs?: Readonly<Record<string, unknown>>
  error?: RunError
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
