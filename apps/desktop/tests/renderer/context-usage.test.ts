import { beforeEach, describe, expect, test } from 'vitest'
import {
  clearAllUsage,
  clearSessionUsage,
  DEFAULT_CONTEXT_WINDOW,
  estimateTokens,
  modelContextWindow,
  recordAiUsage,
  sessionContextUsage,
} from '@/workspace/contextUsage'

describe('1081 上下文窗口映射', () => {
  test('常见预设模型命中内置窗口', () => {
    expect(modelContextWindow('moonshot-v1-8k')).toBe(8192)
    expect(modelContextWindow('moonshot-v1-32k')).toBe(32768)
    expect(modelContextWindow('moonshot-v1-128k')).toBe(131072)
    expect(modelContextWindow('deepseek-chat')).toBe(65536)
    expect(modelContextWindow('deepseek-ai/DeepSeek-V3')).toBe(65536)
    expect(modelContextWindow('gpt-4o-mini')).toBe(128000)
    expect(modelContextWindow('llama3.1')).toBe(131072)
    expect(modelContextWindow('glm-4-flash')).toBe(131072)
    expect(modelContextWindow('qwen-plus')).toBe(131072)
    expect(modelContextWindow('MiniMax-Text-01')).toBe(1000000)
  })

  test('未知、空与 null 模型回落默认 64K', () => {
    expect(modelContextWindow('some-custom-model')).toBe(DEFAULT_CONTEXT_WINDOW)
    expect(modelContextWindow('')).toBe(DEFAULT_CONTEXT_WINDOW)
    expect(modelContextWindow(null)).toBe(DEFAULT_CONTEXT_WINDOW)
    expect(DEFAULT_CONTEXT_WINDOW).toBe(65536)
  })
})

describe('1081 token 估算', () => {
  test('空文本为 0', () => {
    expect(estimateTokens('')).toBe(0)
  })

  test('CJK 按字计、其余按 4 字符 1 token 向上取整', () => {
    expect(estimateTokens('你好世界')).toBe(4)
    expect(estimateTokens('hello world')).toBe(3)
    expect(estimateTokens('你好 hi')).toBe(2 + Math.ceil(3 / 4))
  })
})

describe('1081 会话累计用量', () => {
  beforeEach(() => {
    clearAllUsage()
  })

  test('供应商 usage 优先，按模型窗口换算百分比', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 1000, completionTokens: 500 }, '你好', 'hi')
    const usage = sessionContextUsage('s1', null)
    expect(usage.usedTokens).toBe(1500)
    expect(usage.windowTokens).toBe(65536)
    expect(usage.model).toBe('deepseek-chat')
    expect(usage.percent).toBe(2)
    expect(usage.estimated).toBe(false)
  })

  test('同会话多次成功响应累计递增', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 1000, completionTokens: 500 }, '', '')
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 1000, completionTokens: 500 }, '', '')
    const usage = sessionContextUsage('s1', null)
    expect(usage.usedTokens).toBe(3000)
    expect(usage.percent).toBe(5)
  })

  test('会话之间互相隔离', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 1000, completionTokens: 500 }, '', '')
    recordAiUsage('s2', 'moonshot-v1-8k', { promptTokens: 4000 }, '', '')
    expect(sessionContextUsage('s1', null).usedTokens).toBe(1500)
    expect(sessionContextUsage('s2', null).usedTokens).toBe(4000)
    expect(sessionContextUsage('s2', null).percent).toBe(49)
    expect(sessionContextUsage('s3', null).usedTokens).toBe(0)
  })

  test('删除会话与清空全部用量', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 1000 }, '', '')
    recordAiUsage('s2', 'deepseek-chat', { promptTokens: 2000 }, '', '')
    clearSessionUsage('s1')
    expect(sessionContextUsage('s1', null).usedTokens).toBe(0)
    expect(sessionContextUsage('s2', null).usedTokens).toBe(2000)
    clearAllUsage()
    expect(sessionContextUsage('s2', null).usedTokens).toBe(0)
  })

  test('usage 缺失时按文本估算并标记 estimated', () => {
    recordAiUsage('s1', 'deepseek-chat', undefined, '你好世界', 'silver hair girl')
    const usage = sessionContextUsage('s1', null)
    expect(usage.usedTokens).toBe(4 + 4)
    expect(usage.percent).toBe(1)
    expect(usage.estimated).toBe(true)
  })

  test('零用量不记录', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 0, completionTokens: 0 }, '', '')
    const usage = sessionContextUsage('s1', null)
    expect(usage.usedTokens).toBe(0)
    expect(usage.percent).toBe(0)
  })

  test('超过窗口封顶 100%，保留真实 tokens', () => {
    recordAiUsage('s1', 'moonshot-v1-8k', { promptTokens: 20000 }, '', '')
    const usage = sessionContextUsage('s1', null)
    expect(usage.percent).toBe(100)
    expect(usage.usedTokens).toBe(20000)
    expect(usage.windowTokens).toBe(8192)
  })

  test('非零但不足 1% 时最低显示 1%', () => {
    recordAiUsage('s1', 'deepseek-chat', { promptTokens: 100 }, '', '')
    expect(sessionContextUsage('s1', null).percent).toBe(1)
  })

  test('无记录时使用回退模型窗口', () => {
    const usage = sessionContextUsage('s1', 'moonshot-v1-8k')
    expect(usage.usedTokens).toBe(0)
    expect(usage.percent).toBe(0)
    expect(usage.windowTokens).toBe(8192)
    expect(usage.model).toBe('moonshot-v1-8k')
  })

  test('空会话 id 不记录', () => {
    recordAiUsage('  ', 'deepseek-chat', { promptTokens: 100 }, '', '')
    expect(sessionContextUsage('', null).usedTokens).toBe(0)
  })
})
