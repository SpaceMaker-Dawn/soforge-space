import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LlmError } from '../src/contracts.ts'
import { createOpenAiCompatibleLlm } from '../src/openai.ts'

const base = {
  baseUrl: 'https://llm.example/v1',
  apiKey: 'k',
  model: 'demo',
}

test('baseUrl 与 model 都存在时 configured 为 true', () => {
  const llm = createOpenAiCompatibleLlm(base)
  assert.equal(llm.configured, true)
  assert.equal(llm.model, 'demo')
})

test('没有 apiKey 也可配置：本地兼容端点不需要密钥', () => {
  const llm = createOpenAiCompatibleLlm({ baseUrl: base.baseUrl, model: base.model })
  assert.equal(llm.configured, true)
})

test('缺少 baseUrl 时 configured 为 false，model 仍可读', () => {
  const llm = createOpenAiCompatibleLlm({ model: 'demo' })
  assert.equal(llm.configured, false)
  assert.equal(llm.model, 'demo')
})

test('缺少 model 时 configured 为 false，model 为 null', () => {
  const llm = createOpenAiCompatibleLlm({ baseUrl: base.baseUrl })
  assert.equal(llm.configured, false)
  assert.equal(llm.model, null)
})

test('空白配置按未配置处理', () => {
  const llm = createOpenAiCompatibleLlm({
    baseUrl: '   ',
    model: '   ',
    apiKey: '   ',
  })
  assert.equal(llm.configured, false)
  assert.equal(llm.model, null)
})

test('configured 时请求使用去除尾斜杠的 baseUrl 与去空格的 model', async () => {
  const calls: string[] = []
  let body: Record<string, unknown> = {}
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push(url)
    body = JSON.parse(String(init.body)) as Record<string, unknown>
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
      status: 200,
    })
  }) as unknown as typeof fetch

  const llm = createOpenAiCompatibleLlm({
    baseUrl: ' https://llm.example/v1/// ',
    model: ' demo ',
    fetchImpl,
  })
  assert.equal(llm.configured, true)
  assert.equal(llm.model, 'demo')

  await llm.complete({ messages: [{ role: 'user', content: 'hi' }] })
  assert.deepEqual(calls, ['https://llm.example/v1/chat/completions'])
  assert.equal(body.model, 'demo')
})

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

test('可达性探测成功返回延迟、模型与样例', async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({
    model: 'demo-live',
    choices: [{ message: { content: 'pong' } }],
  }), { status: 200 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  const probe = await llm.testConnection()
  assert.equal(probe.ok, true)
  assert.equal(probe.model, 'demo-live')
  assert.equal(probe.sample, 'pong')
  assert.ok(probe.latencyMs >= 0)
  assert.equal(probe.error, undefined)
})

test('可达性探测失败返回错误分类而不是抛错', async () => {
  const fetchImpl = (async () => new Response('', { status: 401 })) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ ...base, fetchImpl })
  const probe = await llm.testConnection()
  assert.equal(probe.ok, false)
  assert.equal(probe.error?.code, 'unauthorized')
  assert.ok(probe.latencyMs >= 0)
})

test('未配置时可达性探测直接返回 not_configured 且不发请求', async () => {
  let called = 0
  const fetchImpl = (async () => {
    called += 1
    return new Response('', { status: 200 })
  }) as unknown as typeof fetch
  const llm = createOpenAiCompatibleLlm({ fetchImpl })
  const probe = await llm.testConnection()
  assert.equal(probe.ok, false)
  assert.equal(probe.error?.code, 'not_configured')
  assert.equal(probe.latencyMs, 0)
  assert.equal(called, 0)
})
