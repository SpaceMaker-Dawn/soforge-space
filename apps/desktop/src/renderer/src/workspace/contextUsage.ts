import type { PromptOrganizeUsage } from '@desktop/shared/ipc'

/**
 * 1081：会话级 AI 上下文用量（仅内存，不落库）。
 * 口径：成功整理的 `promptTokens + completionTokens` 累计 ÷ 模型上下文窗口；
 * 供应商未返回 usage 时按字符启发式估算。窗口映射为静态表，未命中默认 64K。
 */

export const DEFAULT_CONTEXT_WINDOW = 65536

interface WindowRule {
  match: RegExp
  window: number
}

// 具体窗口标识（8k/32k/128k）先于厂商前缀匹配；扩充只增条目
const WINDOW_RULES: readonly WindowRule[] = [
  { match: /moonshot-v1-8k/, window: 8192 },
  { match: /moonshot-v1-32k/, window: 32768 },
  { match: /moonshot-v1-128k/, window: 131072 },
  { match: /gpt-4o/, window: 128000 },
  { match: /gpt-4\.1/, window: 128000 },
  { match: /deepseek/, window: 65536 },
  { match: /llama3\.1/, window: 131072 },
  { match: /glm-4/, window: 131072 },
  { match: /qwen/, window: 131072 },
  { match: /minimax/, window: 1000000 },
]

export function modelContextWindow(model: string | null | undefined): number {
  const id = (model ?? '').trim().toLowerCase()
  if (!id) return DEFAULT_CONTEXT_WINDOW
  return WINDOW_RULES.find((rule) => rule.match.test(id))?.window ?? DEFAULT_CONTEXT_WINDOW
}

const CJK_PATTERN = /[\u2e80-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/

/** CJK 按 1 字≈1 token，其余 4 字符≈1 token，向上取整 */
export function estimateTokens(text: string): number {
  if (!text) return 0
  let cjk = 0
  let total = 0
  for (const char of text) {
    total += 1
    if (CJK_PATTERN.test(char)) cjk += 1
  }
  return cjk + Math.ceil((total - cjk) / 4)
}

export interface AiContextUsage {
  percent: number
  usedTokens: number
  windowTokens: number
  model: string | null
  /** 任一次记录为估算（供应商未返回 usage） */
  estimated: boolean
}

interface SessionUsageEntry {
  tokens: number
  model: string | null
  estimated: boolean
}

const sessionUsage = new Map<string, SessionUsageEntry>()

export function recordAiUsage(
  sessionId: string,
  model: string,
  usage: PromptOrganizeUsage | undefined,
  sourceText: string,
  organizedText: string,
): void {
  const id = sessionId.trim()
  if (!id) return
  const promptTokens = usage?.promptTokens
  const completionTokens = usage?.completionTokens
  const estimated = promptTokens === undefined && completionTokens === undefined
  const tokens = estimated
    ? estimateTokens(sourceText) + estimateTokens(organizedText)
    : Math.max(0, promptTokens ?? 0) + Math.max(0, completionTokens ?? 0)
  if (tokens <= 0) return
  const current = sessionUsage.get(id)
  sessionUsage.set(id, {
    tokens: (current?.tokens ?? 0) + tokens,
    model: model.trim() || current?.model || null,
    estimated: Boolean(current?.estimated) || estimated,
  })
}

export function sessionContextUsage(
  sessionId: string | null | undefined,
  fallbackModel: string | null,
): AiContextUsage {
  const entry = sessionId ? sessionUsage.get(sessionId) : undefined
  const model = entry?.model ?? fallbackModel
  const windowTokens = modelContextWindow(model)
  const usedTokens = entry?.tokens ?? 0
  // 非零用量至少显示 1%，避免一次整理后仍停在 0%
  const percent =
    usedTokens > 0
      ? Math.min(100, Math.max(1, Math.round((usedTokens / windowTokens) * 100)))
      : 0
  return { percent, usedTokens, windowTokens, model, estimated: Boolean(entry?.estimated) }
}

export function clearSessionUsage(sessionId: string): void {
  sessionUsage.delete(sessionId)
}

export function clearAllUsage(): void {
  sessionUsage.clear()
}
