/** 预设提示词分类：工作流按触发词自动挑选并拼接到生成提示词。 */
export type PromptPresetCategory = 'character' | 'clothing' | 'style' | 'other'

export const PROMPT_PRESET_CATEGORIES: readonly PromptPresetCategory[] = [
  'character',
  'clothing',
  'style',
  'other',
]

export interface PromptPreset {
  id: string
  name: string
  category: PromptPresetCategory
  /** 用户输入命中任一触发词时启用该片段；匹配忽略空白与大小写。 */
  triggers: string[]
  /** 正向提示词片段，原样拼接到工作流提示词中。 */
  prompt: string
  /** 负向提示词片段，原样追加到工作流负向提示词中。 */
  negativePrompt: string
  enabled: boolean
  /** 内置片段来自原角色档案工作流；可编辑、可停用，但不可删除。 */
  builtin: boolean
  updatedAt: number
}

export interface ResolvedPromptPresets {
  matched: PromptPreset[]
  prompt: string
  negativePrompt: string
  presetIds: string[]
}

const BODY_PROMPT =
  '(杰作，最高质量，超精细，高分辨率:1.3)。一位清丽出尘的成熟女性，(10头身比例：1.5)。（头小：1.3），（极修长美腿:1.7），（高挑身材:1.3），修长脖颈,肩膀自然舒展，纤细腰肢（A4腰），窄胯，丰盈的女性身材，离谱的超级巨乳，极致沙漏型身材，离谱胸部尺寸是绝对的焦点，全身构图，竖版构图，双脚完整可见，极致的沙漏比例，正确的人体结构，皮肤白皙。'

const HANFU_PROMPT = `【核心服装（交领右衽汉服）】
(交领右衽:1.4)，传统汉服，米白色交领上襦（丝绸材质，带有细腻的暗纹），领口和袖口有深蓝色精美镶边，胸口服装正确的包裹乳房。宽大的广袖，袖口内衬为深蓝色。下半身穿着深蓝色高腰百褶裙（马面裙样式，裙摆有海浪和鲸鱼的暗纹）。`

const XIANXIA_COSTUME_PROMPT = '身着神话故事中的青霞仙子服饰，飘逸灵动。'

const CG_STYLE_PROMPT = `【画面风格与画质】
3D CG渲染，虚幻引擎5（UE5），Octane渲染器，顶级画质，杰作，超精细细节，次世代游戏角色，电影级光影，全局光照，次表面散射（SSS），纯灰色背景。`

/** 从原角色档案工作流抽取的可管理预设，首次使用时作为账号默认值。 */
export const DEFAULT_PROMPT_PRESETS: readonly PromptPreset[] = [
  {
    id: 'preset-adult-female',
    name: '成年女性角色 · 国漫身材',
    category: 'character',
    triggers: ['成年女性角色', '国漫身材', '成熟女性', '女性角色', '沙漏身材'],
    prompt: BODY_PROMPT,
    negativePrompt: '',
    enabled: true,
    builtin: true,
    updatedAt: 0,
  },
  {
    id: 'preset-ancient-hanfu',
    name: '古风汉服 · 交领右衽',
    category: 'clothing',
    triggers: ['古风汉服', '汉服', '交领右衽', '马面裙'],
    prompt: HANFU_PROMPT,
    negativePrompt: '',
    enabled: true,
    builtin: true,
    updatedAt: 0,
  },
  {
    id: 'preset-xianxia-costume',
    name: '青霞仙子服饰',
    category: 'clothing',
    triggers: ['青霞仙子', '仙子服饰', '神话服饰'],
    prompt: XIANXIA_COSTUME_PROMPT,
    negativePrompt: '',
    enabled: true,
    builtin: true,
    updatedAt: 0,
  },
  {
    id: 'preset-cg-style',
    name: '3D CG 画面风格',
    category: 'style',
    triggers: ['3D CG', 'CG渲染', 'UE5', 'Octane', '次世代游戏角色'],
    prompt: CG_STYLE_PROMPT,
    negativePrompt: '',
    enabled: true,
    builtin: true,
    updatedAt: 0,
  },
]

function clonePreset(preset: PromptPreset): PromptPreset {
  return { ...preset, triggers: [...preset.triggers] }
}

export function defaultPromptPresets(): PromptPreset[] {
  return DEFAULT_PROMPT_PRESETS.map(clonePreset)
}

function normalizeTriggerList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const triggers: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const trigger = item.trim()
    const key = trigger.toLowerCase()
    if (!trigger || seen.has(key)) continue
    seen.add(key)
    triggers.push(trigger)
  }
  return triggers
}

export function normalizePromptPreset(value: unknown): PromptPreset | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  if (!id || !name) return null
  const rawCategory = typeof record.category === 'string' ? record.category : ''
  const category = (PROMPT_PRESET_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as PromptPresetCategory)
    : 'other'
  const updatedAt = typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
    ? Math.max(0, Math.trunc(record.updatedAt))
    : 0
  return {
    id,
    name,
    category,
    triggers: normalizeTriggerList(record.triggers),
    prompt: typeof record.prompt === 'string' ? record.prompt.trim() : '',
    negativePrompt: typeof record.negativePrompt === 'string' ? record.negativePrompt.trim() : '',
    enabled: record.enabled !== false,
    builtin: record.builtin === true,
    updatedAt,
  }
}

export function normalizePromptPresets(value: unknown): PromptPreset[] {
  if (!Array.isArray(value)) return defaultPromptPresets()
  const seen = new Set<string>()
  const presets: PromptPreset[] = []
  for (const item of value) {
    const preset = normalizePromptPreset(item)
    if (!preset || seen.has(preset.id)) continue
    seen.add(preset.id)
    presets.push(preset)
  }
  return presets.length ? presets : defaultPromptPresets()
}

function normalizedText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

/** 命中规则：输入文本包含任一触发词（不区分空白/大小写）。 */
export function promptPresetMatches(text: string, preset: PromptPreset): boolean {
  if (!preset.enabled) return false
  const haystack = normalizedText(text)
  if (!haystack) return false
  return preset.triggers.some((trigger) => {
    const needle = normalizedText(trigger)
    return Boolean(needle) && haystack.includes(needle)
  })
}

/**
 * 将命中的预设片段按管理页顺序拼接；同一预设只出现一次。
 * 正向片段用空行分隔，负向片段用中文逗号连接。
 */
export function resolvePromptPresets(text: string, presets: readonly PromptPreset[]): ResolvedPromptPresets {
  const matched = presets.filter((preset) => promptPresetMatches(text, preset))
  return {
    matched,
    prompt: matched.map((preset) => preset.prompt.trim()).filter(Boolean).join('\n\n'),
    negativePrompt: matched.map((preset) => preset.negativePrompt.trim()).filter(Boolean).join('，'),
    presetIds: matched.map((preset) => preset.id),
  }
}
