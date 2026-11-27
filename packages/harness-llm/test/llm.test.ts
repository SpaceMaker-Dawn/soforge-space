import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LlmError } from '../src/contracts.ts'
import { createOpenAiCompatibleLlm } from '../src/openai.ts'

const base = {
  baseUrl: 'https://llm.example/v1',
  apiKey: 'k',
  model: 'demo',
}

test('成功返回文本、模型与用量', async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({
    model: 'demo-20260101',
    choices: [{ message: { content: '你好' } }],
    usage: { prompt_tokens: 3, completion_tokens: 2 },
  }), { status: 200 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  const result = await llm.complete({ messages: [{ role: 'user', content: 'hi' }] })
  assert.equal(result.text, '你好')
  assert.equal(result.model, 'demo-20260101')
  assert.deepEqual(result.usage, { promptTokens: 3, completionTokens: 2 })
})

test('未配置时明确报 not_configured', async () => {
  const llm = createOpenAiCompatibleLlm({})
  assert.equal(llm.configured, false)
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'not_configured',
  )
})

test('鉴权失败映射为 unauthorized', async () => {
  const fetchImpl = (async () => new Response('', { status: 401 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'unauthorized',
  )
})

test('限流映射为 rate_limited', async () => {
  const fetchImpl = (async () => new Response('', { status: 429 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'rate_limited',
  )
})

test('非法 JSON 映射为 invalid_response', async () => {
  const fetchImpl = (async () => new Response('not-json', { status: 200 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'invalid_response',
  )
})

test('缺少 content 映射为 invalid_response', async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({ choices: [{}] }), { status: 200 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'invalid_response',
  )
})

test('超时映射为 timeout', async () => {
  const fetchImpl = ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
  })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl, timeoutMs: 10 })
  await assert.rejects(
    () => llm.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => error instanceof LlmError && error.code === 'timeout',
  )
})
