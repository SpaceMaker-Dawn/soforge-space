export type LlmRole = 'system' | 'user' | 'assistant'

export interface LlmMessage {
  role: LlmRole
  content: string
}

export interface LlmRequest {
  messages: readonly LlmMessage[]
  /** 覆盖默认模型；不传时使用配置里的 model */
  model?: string
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}

export interface LlmUsage {
  promptTokens?: number
  completionTokens?: number
}

export interface LlmResult {
  text: string
  model: string
  usage?: LlmUsage
}

export type LlmErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'rate_limited'
  | 'timeout'
  | 'upstream_error'
  | 'invalid_response'
  | 'aborted'

export class LlmError extends Error {
  readonly code: LlmErrorCode
  readonly status?: number

  constructor(code: LlmErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'LlmError'
    this.code = code
    this.status = status
  }
}

/** 模型访问的最小契约；提供商由插件装配，调用方只依赖这个接口。 */
export interface LlmProbeResult {
  ok: boolean
  latencyMs: number
  model: string | null
  sample?: string
  error?: { code: LlmErrorCode; message: string }
}

export interface LlmService {
  readonly configured: boolean
  readonly model: string | null
  complete(request: LlmRequest): Promise<LlmResult>
  /** 可达性探测：一次最小补全，返回延迟与模型摘要，不抛错。 */
  testConnection(signal?: AbortSignal): Promise<LlmProbeResult>
}
