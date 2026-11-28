/**
 * ComfyUI 探活的单一实现（B3 去重）。
 *
 * ComfyBridge.probe 与 EngineManager.fetchOnline 共用同一 `/system_stats` 判定，
 * 通过 options 保留各自原有的失败文案与可注入点，行为零变更。
 */
export interface ProbeOutcome {
  online: boolean
  latencyMs: number
  message: string
}

export interface ProbeOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  /** payload 缺少 system 字段时的文案 */
  invalidMessage: string
  /** 非 Error 异常时的兜底文案 */
  failureMessage: string
}

export async function probeComfyui(
  endpoint: string,
  timeoutMs: number,
  options: ProbeOptions,
): Promise<ProbeOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const started = now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(`${endpoint}/system_stats`, {
      cache: 'no-store',
      signal: controller.signal,
    })
    const latencyMs = now() - started
    if (!response.ok) return { online: false, latencyMs, message: `HTTP ${response.status}` }
    const payload = (await response.json().catch(() => null)) as { system?: unknown } | null
    return payload?.system
      ? { online: true, latencyMs, message: '' }
      : { online: false, latencyMs, message: options.invalidMessage }
  } catch (error) {
    return {
      online: false,
      latencyMs: now() - started,
      message: error instanceof Error ? error.message : options.failureMessage,
    }
  } finally {
    clearTimeout(timer)
  }
}
