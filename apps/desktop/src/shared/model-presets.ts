/**
 * 常见 OpenAI 兼容厂商的接入预设：只填接口地址与示例模型 ID，
 * 用户仍可在表单里覆盖。顺序按使用频率排列。
 */
export interface ModelProviderPreset {
  id: string
  label: string
  baseUrl: string
  model: string
}

export const CUSTOM_PROVIDER_ID = 'custom'

export const MODEL_PROVIDER_PRESETS: ModelProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'moonshot', label: 'Moonshot Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'zhipu', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  {
    id: 'qwen',
    label: '通义千问 DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  { id: 'minimax', label: 'MiniMax', baseUrl: 'https://api.minimax.chat/v1', model: 'MiniMax-Text-01' },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
  },
  { id: 'ollama', label: 'Ollama / vLLM', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
]

export function matchModelPreset(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  const preset = MODEL_PROVIDER_PRESETS.find((item) => item.baseUrl === normalized)
  return preset?.id ?? CUSTOM_PROVIDER_ID
}
