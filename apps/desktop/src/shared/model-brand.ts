/**
 * 模型展示派生：品牌判定与友好名称映射只存在于展示层，
 * 模型请求 ID、连接存储与协议 DTO 不受影响。
 */

export type ModelBrandId =
  | 'deepseek'
  | 'openai'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'minimax'
  | 'siliconflow'
  | 'openrouter'
  | 'ollama'
  | 'meta'
  | 'generic'

const MODEL_FAMILY_RULES: Array<{ brand: ModelBrandId; pattern: RegExp }> = [
  { brand: 'deepseek', pattern: /deepseek/i },
  { brand: 'openai', pattern: /gpt-|^o[1-4]|openai/i },
  { brand: 'qwen', pattern: /qwen|tongyi/i },
  { brand: 'zhipu', pattern: /glm|chatglm|zhipu/i },
  { brand: 'moonshot', pattern: /moonshot|kimi/i },
  { brand: 'minimax', pattern: /minimax/i },
  { brand: 'meta', pattern: /llama/i },
]

const BASE_URL_HOST_RULES: Array<{ brand: ModelBrandId; host: string }> = [
  { brand: 'deepseek', host: 'api.deepseek.com' },
  { brand: 'openai', host: 'api.openai.com' },
  { brand: 'moonshot', host: 'api.moonshot.cn' },
  { brand: 'zhipu', host: 'open.bigmodel.cn' },
  { brand: 'qwen', host: 'dashscope.aliyuncs.com' },
  { brand: 'minimax', host: 'api.minimax.chat' },
  { brand: 'siliconflow', host: 'api.siliconflow.cn' },
  { brand: 'openrouter', host: 'openrouter.ai' },
]

const PRESET_BRANDS: Record<string, ModelBrandId> = {
  openai: 'openai',
  deepseek: 'deepseek',
  moonshot: 'moonshot',
  zhipu: 'zhipu',
  qwen: 'qwen',
  minimax: 'minimax',
  siliconflow: 'siliconflow',
  openrouter: 'openrouter',
  ollama: 'ollama',
}

/** 友好名称：大小写不敏感精确匹配，未知模型原样返回。 */
const DISPLAY_NAMES: Record<string, string> = {
  'deepseek-chat': 'DeepSeek-V4.1 Flash',
  'deepseek-flash': 'DeepSeek-V4.1 Flash',
  'deepseek-reasoner': 'DeepSeek-V4 Pro',
  'deepseek-v3': 'DeepSeek-V3',
  'deepseek-ai/deepseek-v3': 'DeepSeek-V3',
  'deepseek-r1': 'DeepSeek-R1',
  'gpt-4o': 'GPT-4o',
  'gpt-4o-mini': 'GPT-4o mini',
  'openai/gpt-4o-mini': 'GPT-4o mini',
  'gpt-4.1': 'GPT-4.1',
  'moonshot-v1-8k': 'Moonshot v1 8K',
  'moonshot-v1-32k': 'Moonshot v1 32K',
  'moonshot-v1-128k': 'Moonshot v1 128K',
  'glm-4-flash': 'GLM-4 Flash',
  'qwen-plus': 'Qwen Plus',
  'minimax-text-01': 'MiniMax Text 01',
  'llama3.1': 'Llama 3.1',
}

function hostnameOf(baseUrl: string | null | undefined): string | null {
  const raw = baseUrl?.trim()
  if (!raw) return null
  try {
    return new URL(raw).hostname.toLowerCase()
  } catch {
    const match = raw.match(/^(?:https?:\/\/)?([^/:?#]+)/i)
    return match ? match[1]!.toLowerCase() : null
  }
}

export function matchModelBrand(
  model: string | null | undefined,
  baseUrl?: string | null,
): ModelBrandId {
  const id = model?.trim()
  if (id) {
    for (const rule of MODEL_FAMILY_RULES) {
      if (rule.pattern.test(id)) return rule.brand
    }
  }
  const host = hostnameOf(baseUrl)
  if (host) {
    for (const rule of BASE_URL_HOST_RULES) {
      if (host === rule.host || host.endsWith(`.${rule.host}`)) return rule.brand
    }
  }
  return 'generic'
}

export function presetBrand(presetId: string): ModelBrandId {
  return PRESET_BRANDS[presetId.trim().toLowerCase()] ?? 'generic'
}

export function modelDisplayName(model: string | null | undefined): string {
  const id = model?.trim() ?? ''
  if (!id) return ''
  return DISPLAY_NAMES[id.toLowerCase()] ?? id
}
