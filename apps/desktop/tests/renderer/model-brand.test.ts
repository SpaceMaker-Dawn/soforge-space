import { describe, expect, test } from 'vitest'
import {
  matchModelBrand,
  modelDisplayName,
  presetBrand,
} from '@desktop/shared/model-brand'

describe('1083 友好名称映射', () => {
  test('DeepSeek 显示名按 C-2 映射', () => {
    expect(modelDisplayName('deepseek-chat')).toBe('DeepSeek-V4.1 Flash')
    expect(modelDisplayName('deepseek-flash')).toBe('DeepSeek-V4.1 Flash')
    expect(modelDisplayName('deepseek-reasoner')).toBe('DeepSeek-V4 Pro')
    expect(modelDisplayName('deepseek-v3')).toBe('DeepSeek-V3')
    expect(modelDisplayName('deepseek-ai/DeepSeek-V3')).toBe('DeepSeek-V3')
    expect(modelDisplayName('deepseek-r1')).toBe('DeepSeek-R1')
  })

  test('常见预设模型友好化且大小写不敏感', () => {
    expect(modelDisplayName('gpt-4o-mini')).toBe('GPT-4o mini')
    expect(modelDisplayName('openai/gpt-4o-mini')).toBe('GPT-4o mini')
    expect(modelDisplayName('GPT-4.1')).toBe('GPT-4.1')
    expect(modelDisplayName('moonshot-v1-8k')).toBe('Moonshot v1 8K')
    expect(modelDisplayName('Moonshot-V1-128K')).toBe('Moonshot v1 128K')
    expect(modelDisplayName('glm-4-flash')).toBe('GLM-4 Flash')
    expect(modelDisplayName('qwen-plus')).toBe('Qwen Plus')
    expect(modelDisplayName('MiniMax-Text-01')).toBe('MiniMax Text 01')
    expect(modelDisplayName('llama3.1')).toBe('Llama 3.1')
  })

  test('未知模型与空值原样返回，不改变请求 ID', () => {
    expect(modelDisplayName('my-private-model')).toBe('my-private-model')
    expect(modelDisplayName('')).toBe('')
    expect(modelDisplayName(null)).toBe('')
    expect(modelDisplayName(undefined)).toBe('')
  })
})

describe('1083 品牌判定', () => {
  test('模型 ID 家族优先于 baseUrl', () => {
    expect(matchModelBrand('deepseek-chat')).toBe('deepseek')
    expect(matchModelBrand('gpt-4o-mini')).toBe('openai')
    expect(matchModelBrand('o3-mini')).toBe('openai')
    expect(matchModelBrand('qwen-plus', 'https://api.deepseek.com/v1')).toBe('qwen')
    expect(matchModelBrand('glm-4-flash')).toBe('zhipu')
    expect(matchModelBrand('moonshot-v1-8k')).toBe('moonshot')
    expect(matchModelBrand('kimi-k2')).toBe('moonshot')
    expect(matchModelBrand('MiniMax-Text-01')).toBe('minimax')
    expect(matchModelBrand('llama3.1')).toBe('meta')
  })

  test('未知模型回退 baseUrl 主机', () => {
    expect(matchModelBrand('custom-a', 'https://api.deepseek.com/v1')).toBe('deepseek')
    expect(matchModelBrand('custom-a', 'https://api.openai.com/v1')).toBe('openai')
    expect(matchModelBrand('custom-a', 'https://api.moonshot.cn/v1')).toBe('moonshot')
    expect(matchModelBrand('custom-a', 'https://open.bigmodel.cn/api/paas/v4')).toBe('zhipu')
    expect(
      matchModelBrand('custom-a', 'https://dashscope.aliyuncs.com/compatible-mode/v1'),
    ).toBe('qwen')
    expect(matchModelBrand('custom-a', 'https://api.minimax.chat/v1')).toBe('minimax')
    expect(matchModelBrand('custom-a', 'https://api.siliconflow.cn/v1')).toBe('siliconflow')
    expect(matchModelBrand('custom-a', 'https://openrouter.ai/api/v1')).toBe('openrouter')
  })

  test('无法判定时回退 generic', () => {
    expect(matchModelBrand('custom-a')).toBe('generic')
    expect(matchModelBrand(null)).toBe('generic')
    expect(matchModelBrand('custom-a', 'https://example.com/v1')).toBe('generic')
    expect(matchModelBrand('custom-a', 'not a url')).toBe('generic')
  })

  test('厂商预设单独映射', () => {
    expect(presetBrand('openai')).toBe('openai')
    expect(presetBrand('deepseek')).toBe('deepseek')
    expect(presetBrand('siliconflow')).toBe('siliconflow')
    expect(presetBrand('ollama')).toBe('ollama')
    expect(presetBrand('custom')).toBe('generic')
    expect(presetBrand('unknown')).toBe('generic')
  })
})
