import type { LlmService, LlmUsage } from '@spaceforge/harness-llm'
import { LlmError } from '@spaceforge/harness-llm'
import type {
  PromptIntent,
  PromptOrganizeInput,
  PromptOrganizeResult,
  PromptOrganizeUsage,
} from '@spaceforge/harness-protocol'

const MAX_INPUT_CHARS = 100_000
const MAX_OUTPUT_TOKENS = 1_600
const MAX_INTENT_FIELD_CHARS = 600

const INTENT_KEYS = [
  'subject',
  'appearance',
  'scene',
  'composition',
  'lighting',
  'style',
  'quality',
] as const

const SYSTEM_PROMPT = [
  '你是图像生成工作流的提示词策划器。先深度理解用户意图，再把结果整理成可直接写入 ComfyUI 工作流的正向与反向提示词。',
  '分析要求：',
  '1. 识别主体、外观、服饰/道具、场景、构图、光线、风格、画质，以及用途、情绪、禁忌等隐含意图。',
  '2. 只补齐用户没有说、但为保证画面成立所必需的细节；不得改变用户明确设定，不得添加与要求冲突的元素。',
  '3. 正向提示词按「主体 → 外观 → 服饰/道具 → 场景 → 构图 → 光线 → 风格/画质」排序，使用简洁可执行短语，逗号分隔，单段输出，不加序号与解释。',
  '4. 反向提示词只写需要规避的画面缺陷与不想要的元素；不复述正向内容、不与正向冲突；必须保留用户已填写的全部负向要求。',
  '5. 输出语言与用户输入一致：中文输入输出中文，英文输入输出英文。',
  '6. 只输出一个 JSON 对象，不要 Markdown 代码块、不要注释、不要额外文字。格式：',
  '{"intent":{"subject":"","appearance":"","scene":"","composition":"","lighting":"","style":"","quality":""},"positive":"","negative":""}',
].join('\n')

const MODE_HINTS: Partial<Record<string, string>> = {
  t2i: '当前工作流：文生图（单段）。正向提示词写入正向编码开关，反向提示词追加到负向编码器；不要输出参数名或节点名。',
  edit: '当前工作流：参考图编辑（单段）。正向提示词描述编辑后的完整画面，明确保留项与改动项；反向只写需要规避的缺陷。',
  archive:
    '当前工作流：角色档案（主视觉 + 三视图 + 解构）。正向提示词用于主视觉，反向提示词对三段生效；保持角色一致性，避免只适用于单一视角的描述。',
  custom: '当前工作流：自定义 ComfyUI 工作流。正向提示词写入主正向槽位，反向提示词写入负向槽位。',
}

/** 去掉包裹引号、折叠换行与多余空白；整理结果必须是单段提示词文本 */
export function cleanOrganizedPrompt(value: string): string {
  let text = value.replace(/\r/g, '').replace(/\n+/g, ' ').trim()
  const quotePairs: ReadonlyArray<readonly [string, string]> = [
    ['"', '"'],
    ['\u201c', '\u201d'],
    ['\u2018', '\u2019'],
    ['`', '`'],
  ]
  for (const [open, close] of quotePairs) {
    if (text.length > 1 && text.startsWith(open) && text.endsWith(close)) {
      text = text.slice(1, -1).trim()
    }
  }
  return text
}

function projectIntentValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const text = cleanOrganizedPrompt(value)
    return text ? text.slice(0, MAX_INTENT_FIELD_CHARS) : undefined
  }
  if (Array.isArray(value)) {
    const parts = value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => cleanOrganizedPrompt(item))
      .filter(Boolean)
    return parts.length ? parts.join('，').slice(0, MAX_INTENT_FIELD_CHARS) : undefined
  }
  return undefined
}

/** 只保留已知字段与字符串值；空对象视为未返回，避免界面渲染空分析块 */
export function projectPromptIntent(value: unknown): PromptIntent | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const source = value as Record<string, unknown>
  const intent: PromptIntent = {}
  for (const key of INTENT_KEYS) {
    const text = projectIntentValue(source[key])
    if (text) intent[key] = text
  }
  return Object.keys(intent).length ? intent : undefined
}

/** 按顶层逗号/分号切分，保留括号内的采样权重与逗号 */
export function splitPromptTerms(value: string): string[] {
  const terms: string[] = []
  let current = ''
  let depth = 0
  for (const char of value.replace(/\r/g, '')) {
    if (char === '(' || char === '[' || char === '{') depth += 1
    else if (char === ')' || char === ']' || char === '}') depth = Math.max(0, depth - 1)
    if (
      depth === 0 &&
      (char === ',' || char === '，' || char === ';' || char === '；' || char === '、' || char === '\n')
    ) {
      if (current.trim()) terms.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) terms.push(current.trim())
  return terms
}

/** 合并输入框已有负向与模型补全项；按大小写不敏感去重，保持出现顺序 */
export function mergeNegativeTerms(base: string, extra: string): string {
  const merged: string[] = []
  const seen = new Set<string>()
  for (const term of [...splitPromptTerms(base), ...splitPromptTerms(extra)]) {
    const key = term.toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(term)
  }
  return merged.join('，')
}

interface ParsedOrganizePayload {
  prompt: string
  negative: string
  intent?: PromptIntent
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const unfenced = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  const candidates = [unfenced]
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(unfenced.slice(start, end + 1))
  for (const candidate of candidates) {
    for (const variant of [candidate, candidate.replace(/,\s*([}\]])/g, '$1')]) {
      try {
        const parsed: unknown = JSON.parse(variant)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>
        }
      } catch {
        // 继续尝试下一个候选片段（含去除尾逗号的变体）
      }
    }
  }
  return null
}

/**
 * 解析模型输出：
 * - 优先读取 JSON（允许代码块包裹或前后夹杂文字）；
 * - 兼容旧模型只返回一段正向提示词的纯文本；
 * - 形似 JSON 但解析失败按 invalid_response 拒绝，避免把 JSON 文本当提示词。
 */
export function parseOrganizePayload(text: string): ParsedOrganizePayload {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw) throw new LlmError('invalid_response', '模型未返回有效提示词')
  const parsed = extractJsonObject(raw)
  if (parsed) {
    const positive = cleanOrganizedPrompt(
      typeof parsed.positive === 'string'
        ? parsed.positive
        : typeof parsed.prompt === 'string'
          ? parsed.prompt
          : '',
    )
    if (!positive) throw new LlmError('invalid_response', '模型未返回有效正向提示词')
    const negative = cleanOrganizedPrompt(
      typeof parsed.negative === 'string' ? parsed.negative : '',
    )
    const intent = projectPromptIntent(parsed.intent) ?? projectPromptIntent(parsed.analysis)
    return { prompt: positive, negative, ...(intent ? { intent } : {}) }
  }
  if (raw.startsWith('{') || /^```(?:json)?/i.test(raw)) {
    throw new LlmError('invalid_response', '模型返回的提示词 JSON 无法解析')
  }
  const legacy = cleanOrganizedPrompt(raw)
  if (!legacy) throw new LlmError('invalid_response', '模型未返回有效提示词')
  return { prompt: legacy, negative: '' }
}

/** 只投影已定义的字段；空对象视为未返回，避免消费方把 {} 误当有效用量 */
function projectUsage(usage: LlmUsage | undefined): PromptOrganizeUsage | undefined {
  if (!usage) return undefined
  const projected: PromptOrganizeUsage = {
    ...(usage.promptTokens === undefined ? {} : { promptTokens: usage.promptTokens }),
    ...(usage.completionTokens === undefined ? {} : { completionTokens: usage.completionTokens }),
  }
  return Object.keys(projected).length ? projected : undefined
}

export async function organizePrompt(
  llm: LlmService,
  input: PromptOrganizeInput,
  signal?: AbortSignal,
): Promise<PromptOrganizeResult> {
  const text = typeof input?.text === 'string' ? input.text.trim() : ''
  if (!text || text.length > MAX_INPUT_CHARS) {
    throw new Error(`prompt 必须为 1–${MAX_INPUT_CHARS} 个字符`)
  }
  const negative = typeof input?.negative === 'string' ? input.negative.trim() : ''
  if (negative.length > MAX_INPUT_CHARS) {
    throw new Error(`negative 不能超过 ${MAX_INPUT_CHARS} 个字符`)
  }
  const hint = typeof input?.mode === 'string' ? (MODE_HINTS[input.mode] ?? '') : ''
  const userContent = [
    hint,
    negative ? `用户已填写的反向提示词：${negative}` : '',
    `用户创作要求：\n${text}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const result = await llm.complete({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    temperature: 0.35,
    maxTokens: MAX_OUTPUT_TOKENS,
    signal,
  })
  const payload = parseOrganizePayload(result.text)
  const mergedNegative = mergeNegativeTerms(negative, payload.negative)
  const usage = projectUsage(result.usage)
  return {
    prompt: payload.prompt,
    ...(mergedNegative ? { negative: mergedNegative } : {}),
    ...(payload.intent ? { intent: payload.intent } : {}),
    model: result.model,
    ...(usage ? { usage } : {}),
  }
}
