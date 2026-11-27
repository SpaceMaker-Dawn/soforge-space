import {
  LlmError,
  type LlmProbeResult,
  type LlmRequest,
  type LlmResult,
  type LlmService,
} from './contracts.ts'

export interface OpenAiCompatibleOptions {
  baseUrl?: string
  apiKey?: string
  model?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

interface ChatCompletionResponse {
  model?: string
  choices?: Array<{ message?: { content?: string | null } }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

const DEFAULT_TIMEOUT_MS = 60_000

function normalizeBaseUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '')
}

function elapsed(started: number): number {
  return Math.max(0, Math.round(performance.now() - started))
}

/**
 * OpenAI 兼容的 `chat/completions` 适配器。
 *
 * 只做单轮/多轮补全，不猜提供商私有字段；错误按可识别分类抛出，
 * 由上层决定是否重试或提示配置。密钥由宿主注入，不落盘。
 */
export function createOpenAiCompatibleLlm(options: OpenAiCompatibleOptions): LlmService {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const model = options.model?.trim() || null
  const apiKey = options.apiKey?.trim() ?? ''
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const fetchImpl = options.fetchImpl ?? fetch
  const configured = Boolean(baseUrl && model)

  async function complete(request: LlmRequest): Promise<LlmResult> {
    if (!configured) {
      throw new LlmError('not_configured', '未配置模型：需要 baseUrl 与 model')
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new LlmError('timeout', '模型请求超时')), timeoutMs)
    const signal = request.signal
      ? AbortSignal.any([request.signal, controller.signal])
      : controller.signal

    try {
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (apiKey) headers.authorization = `Bearer ${apiKey}`

      const response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify({
          model: request.model ?? model,
          messages: request.messages,
          ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          ...(request.maxTokens === undefined ? {} : { max_tokens: request.maxTokens }),
        }),
      })

      if (response.status === 401 || response.status === 403) {
        throw new LlmError('unauthorized', '模型鉴权失败，请检查密钥', response.status)
      }
      if (response.status === 429) {
        throw new LlmError('rate_limited', '模型请求被限流', response.status)
      }
      if (!response.ok) {
        throw new LlmError(
          'upstream_error',
          `模型请求失败（HTTP ${response.status}）`,
          response.status,
        )
      }

      let payload: ChatCompletionResponse
      try {
        payload = (await response.json()) as ChatCompletionResponse
      } catch {
        throw new LlmError('invalid_response', '模型返回不是合法 JSON')
      }

      const text = payload.choices?.[0]?.message?.content
      if (typeof text !== 'string') {
        throw new LlmError('invalid_response', '模型返回缺少 choices[0].message.content')
      }

      return {
        text,
        model: payload.model ?? request.model ?? (model as string),
        ...(payload.usage
          ? {
              usage: {
                ...(payload.usage.prompt_tokens === undefined
                  ? {}
                  : { promptTokens: payload.usage.prompt_tokens }),
                ...(payload.usage.completion_tokens === undefined
                  ? {}
                  : { completionTokens: payload.usage.completion_tokens }),
              },
            }
          : {}),
      }
    } catch (error) {
      if (error instanceof LlmError) throw error
      if (controller.signal.reason instanceof LlmError) throw controller.signal.reason
      if (signal.aborted) throw new LlmError('aborted', '模型请求已取消')
      throw new LlmError(
        'upstream_error',
        error instanceof Error ? error.message : '模型请求失败',
      )
    } finally {
      clearTimeout(timer)
    }
  }

  async function testConnection(signal?: AbortSignal): Promise<LlmProbeResult> {
    const started = performance.now()
    if (!configured) {
      return {
        ok: false,
        latencyMs: 0,
        model: null,
        error: { code: 'not_configured', message: '未配置模型：需要 baseUrl 与 model' },
      }
    }
    try {
      const result = await complete({
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 16,
        temperature: 0,
        signal,
      })
      return {
        ok: true,
        latencyMs: elapsed(started),
        model: result.model,
        sample: result.text.slice(0, 80),
      }
    } catch (error) {
      const failure = error instanceof LlmError
        ? error
        : new LlmError('upstream_error', error instanceof Error ? error.message : '模型请求失败')
      return {
        ok: false,
        latencyMs: elapsed(started),
        model,
        error: { code: failure.code, message: failure.message },
      }
    }
  }

  return { configured, model, complete, testConnection }
}
