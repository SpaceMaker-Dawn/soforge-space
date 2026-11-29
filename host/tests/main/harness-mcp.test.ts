import { request as httpRequest } from 'node:http'
import { createServer as createNetServer, type Server as NetServer } from 'node:net'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HarnessMcpServer, HarnessToolError, type HarnessApi } from '@spaceforge/harness-runtime'
import { McpTransportFileStore } from '@host/main/mcp-transport-store'
import type { HarnessRunSnapshot } from '@spaceforge/harness-runtime'

const directories: string[] = []
const mcpServers: HarnessMcpServer[] = []
const blockers: NetServer[] = []

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'spaceforge-harness-mcp-'))
  directories.push(directory)
  return directory
}

function snapshot(status: HarnessRunSnapshot['status'] = 'queued'): HarnessRunSnapshot {
  return {
    runId: 'run-1',
    skillId: 't2i',
    status,
    progress: status === 'succeeded' ? 100 : 0,
    step: 0,
    steps: 50,
    promptId: status === 'queued' ? undefined : 'prompt-1',
    images: status === 'succeeded' ? [{
      index: 0,
      filename: 'output.png',
      subfolder: '',
      type: 'output',
      mimeType: 'image/png',
      url: '/artifacts/run-1/0',
    }] : [],
  }
}

function fakeApi(): HarnessApi {
  return {
    async listSkills() {
      return [{
        skillId: 't2i',
        kind: 'builtin',
        name: 'Text to image',
        description: 'Generate images',
        acceptsReference: false,
        parameters: [],
      }]
    },
    async invoke() {
      return snapshot()
    },
    async getRun() {
      return snapshot('succeeded')
    },
    async cancelRun() {
      return snapshot('cancelled')
    },
    async getArtifact() {
      return { bytes: new Uint8Array([137, 80, 78, 71]), mimeType: 'image/png' }
    },
  }
}

async function start(preferredPort?: number, api: HarnessApi = fakeApi()): Promise<{ endpoint: string; token: string; server: HarnessMcpServer }> {
  const directory = tempDirectory()
  const store = new McpTransportFileStore(directory)
  if (preferredPort !== undefined) store.updatePort(preferredPort)
  const server = new HarnessMcpServer({ store, api, serverVersion: '1.2.3', audit: () => undefined })
  mcpServers.push(server)
  const endpoint = await server.listen()
  return { endpoint, token: store.token, server }
}

function modernBody(method: string, params: Record<string, unknown> = {}, id = 1) {
  return {
    jsonrpc: '2.0',
    id,
    method,
    params: {
      ...params,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientInfo': { name: 'test-harness', version: '1.0.0' },
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    },
  }
}

async function post(
  endpoint: string,
  token: string | undefined,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  const auth = token ? { authorization: `Bearer ${token}` } : {}
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...auth,
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

afterEach(async () => {
  for (const server of mcpServers.splice(0)) await server.close()
  for (const server of blockers.splice(0)) {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('HarnessMcpServer', () => {
  it('rejects missing tokens and browser origins', async () => {
    const { endpoint, token } = await start()
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' }

    const unauthorized = await post(endpoint, undefined, body)
    expect(unauthorized.status).toBe(401)
    expect(unauthorized.headers.get('www-authenticate')).toBe('Bearer')

    const wrongToken = await post(endpoint, `${token}-wrong`, body)
    expect(wrongToken.status).toBe(401)

    const origin = await post(endpoint, token, body, { origin: 'https://example.test' })
    expect(origin.status).toBe(403)
  })

  it('aborts the in-flight request identified by notifications/cancelled', async () => {
    const api = fakeApi()
    let signal: AbortSignal | undefined
    let markStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    api.invoke = async (_args, context) => {
      signal = context.signal
      markStarted?.()
      return await new Promise<HarnessRunSnapshot>((_resolve, reject) => {
        context.signal.addEventListener('abort', () => {
          reject(new HarnessToolError('execution_failed', '请求已取消'))
        }, { once: true })
      })
    }
    const { endpoint, token } = await start(undefined, api)
    const pending = post(endpoint, token, modernBody('tools/call', {
      name: 'skills.invoke',
      arguments: { skillId: 't2i', prompt: 'cancel me' },
    }, 42), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': `=?base64?${Buffer.from('skills.invoke').toString('base64')}?=`,
    })
    await started

    const cancelled = await post(endpoint, token, {
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 42 },
    })
    expect(cancelled.status).toBe(202)
    expect(signal?.aborted).toBe(true)

    const response = await pending
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      id: 42,
      result: { isError: true },
    })
  })

  it.each(['2025-03-26', '2025-06-18', '2025-11-25'])(
    'serves the %s initialize handshake and stateless tool calls',
    async (protocolVersion) => {
      const { endpoint, token } = await start()
      const initialized = await post(endpoint, token, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion,
          capabilities: {},
          clientInfo: { name: 'legacy', version: '1.0.0' },
        },
      })
      expect(initialized.status).toBe(200)
      expect(await initialized.json()).toMatchObject({
        id: 1,
        result: { protocolVersion, capabilities: { tools: {} } },
      })

      const notification = await post(endpoint, token, {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      }, { 'mcp-session-id': 'ignored-session' })
      expect(notification.status).toBe(202)
      expect(await notification.text()).toBe('')

      const listed = await post(endpoint, token, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
      const listBody = await listed.json() as { result: { tools: Array<{ name: string }> } }
      expect(listBody.result.tools.map((tool) => tool.name)).toEqual([
        'skills.list', 'skills.invoke', 'runs.get', 'runs.cancel',
      ])

      const called = await post(endpoint, token, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'skills.list', arguments: {} },
      })
      expect(await called.json()).toMatchObject({
        id: 3,
        result: { isError: false, content: [{ type: 'text' }] },
      })
    },
  )

  it('serves modern discovery, cached tool lists and asynchronous invocation', async () => {
    const { endpoint, token } = await start()
    const discover = await post(endpoint, token, modernBody('server/discover'), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'server/discover',
    })
    expect(await discover.json()).toMatchObject({
      result: {
        resultType: 'complete',
        supportedVersions: ['2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'],
        cacheScope: 'private',
        _meta: { 'io.modelcontextprotocol/serverInfo': { version: '1.2.3' } },
      },
    })

    const listed = await post(endpoint, token, modernBody('tools/list'), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/list',
    })
    expect(await listed.json()).toMatchObject({
      result: { resultType: 'complete', ttlMs: 5000, cacheScope: 'private' },
    })

    const invoked = await post(endpoint, token, modernBody('tools/call', {
      name: 'skills.invoke',
      arguments: { skillId: 't2i', prompt: 'A lunar station' },
    }, 2), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': `=?base64?${Buffer.from('skills.invoke').toString('base64')}?=`,
    })
    expect(await invoked.json()).toMatchObject({
      id: 2,
      result: {
        resultType: 'complete',
        isError: false,
        structuredContent: { runId: 'run-1', status: 'queued' },
      },
    })
  })

  it('returns HeaderMismatch with the request id and 404 for unknown modern methods', async () => {
    const { endpoint, token } = await start()
    const mismatch = await post(endpoint, token, modernBody('tools/call', {
      name: 'skills.invoke',
      arguments: { skillId: 't2i', prompt: 'x' },
    }, 3), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/list',
      'mcp-name': 'skills.invoke',
    })
    expect(mismatch.status).toBe(400)
    expect(await mismatch.json()).toMatchObject({ id: 3, error: { code: -32020 } })

    const unknown = await post(endpoint, token, modernBody('missing/method'), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'missing/method',
    })
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toMatchObject({ id: 1, error: { code: -32601 } })
  })

  it('allows omitted modern client info but rejects malformed metadata and mixed protocol eras', async () => {
    const { endpoint, token } = await start()
    const missingClient = modernBody('tools/list')
    delete (missingClient.params._meta as Record<string, unknown>)['io.modelcontextprotocol/clientInfo']
    const missingClientResponse = await post(endpoint, token, missingClient, {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/list',
    })
    expect(missingClientResponse.status).toBe(200)
    expect(await missingClientResponse.json()).toMatchObject({ result: { resultType: 'complete' } })

    const malformedClient = modernBody('tools/list')
    ;(malformedClient.params._meta as Record<string, unknown>)['io.modelcontextprotocol/clientInfo'] = { name: '', version: '1' }
    const malformedClientResponse = await post(endpoint, token, malformedClient, {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/list',
    })
    expect(malformedClientResponse.status).toBe(400)
    expect(await malformedClientResponse.json()).toMatchObject({ error: { code: -32602 } })

    const legacyMeta = modernBody('tools/list')
    ;(legacyMeta.params._meta as Record<string, unknown>)['io.modelcontextprotocol/protocolVersion'] = '2025-11-25'
    const mixedEra = await post(endpoint, token, legacyMeta, {
      'mcp-protocol-version': '2025-11-25',
      'mcp-method': 'tools/list',
    })
    expect(mixedEra.status).toBe(400)
    expect(await mixedEra.json()).toMatchObject({ error: { code: -32022 } })

    const malformedName = await post(endpoint, token, modernBody('tools/call', {
      name: 'skills.list',
      arguments: {},
    }), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': '=?base64?***?=',
    })
    expect(malformedName.status).toBe(400)
    expect(await malformedName.json()).toMatchObject({ error: { code: -32020 } })
  })

  it('classifies a modern version header before legacy dispatch', async () => {
    const { endpoint, token } = await start()
    const response = await post(endpoint, token, { jsonrpc: '2.0', id: 7, method: 'tools/list' }, {
      'mcp-protocol-version': '2026-07-28',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ id: 7, error: { code: -32602 } })
  })

  it('returns image content and authenticated artifact bytes', async () => {
    const { endpoint, token } = await start()
    const response = await post(endpoint, token, modernBody('tools/call', {
      name: 'runs.get',
      arguments: { runId: 'run-1' },
    }), {
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': 'runs.get',
    })
    const body = await response.json() as {
      result: {
        structuredContent: HarnessRunSnapshot
        content: Array<{ type: string; data?: string }>
      }
    }
    expect(body.result.structuredContent.images[0]?.url).toBe(`${endpoint.replace('/mcp', '')}/artifacts/run-1/0`)
    expect(body.result.content).toContainEqual({
      type: 'image',
      data: 'iVBORw==',
      mimeType: 'image/png',
    })

    const artifactUrl = body.result.structuredContent.images[0]!.url
    const denied = await fetch(artifactUrl)
    expect(denied.status).toBe(401)
    const artifact = await fetch(artifactUrl, { headers: { authorization: `Bearer ${token}` } })
    expect(artifact.status).toBe(200)
    expect(artifact.headers.get('content-type')).toBe('image/png')
    expect([...new Uint8Array(await artifact.arrayBuffer())]).toEqual([137, 80, 78, 71])

    const wrongMethod = await fetch(artifactUrl, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    })
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('allow')).toBe('GET')
  })

  it('rejects batch requests and unsupported accept headers', async () => {
    const { endpoint, token } = await start()
    const batch = await post(endpoint, token, [{ jsonrpc: '2.0', id: 1, method: 'tools/list' }])
    expect(batch.status).toBe(400)
    expect(await batch.json()).toMatchObject({ error: { code: -32600 } })

    const accept = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(accept.status).toBe(406)

    for (const header of [
      'application/json;q=0, text/event-stream',
      'application/json;q=0, */*;q=1, text/event-stream',
      'application/json, text/event-stream;q=0, */*;q=1',
      'application/*;q=0, */*;q=1',
      'application/jsonp, text/event-stream',
    ]) {
      const rejected = await fetch(endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: header,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
      expect(rejected.status).toBe(406)
    }
  })

  it('rejects unknown tool arguments before calling the runtime', async () => {
    const { endpoint, token } = await start()
    const response = await post(endpoint, token, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'skills.invoke',
        arguments: { skillId: 't2i', prompt: 'x', endpoint: 'http://example.test' },
      },
    })
    const body = await response.json() as { result: { isError: boolean; content: Array<{ text: string }> } }
    expect(body.result.isError).toBe(true)
    expect(JSON.parse(body.result.content[0]!.text)).toMatchObject({ error: { code: 'invalid_arguments' } })
  })

  it('rejects oversized bodies and unsupported HTTP methods', async () => {
    const { endpoint, token } = await start()
    const oversized = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const request = httpRequest(endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'content-length': 72 * 1024 * 1024 + 1,
        },
      }, (response) => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => { body += chunk })
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body }))
      })
      request.on('error', reject)
      request.end()
    })
    expect(oversized.status).toBe(413)
    expect(JSON.parse(oversized.body)).toMatchObject({ error: { code: -32600 } })

    const get = await fetch(endpoint, { headers: { authorization: `Bearer ${token}` } })
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST')
  })

  it('falls back to an OS-assigned port and updates harness.json', async () => {
    const directory = tempDirectory()
    const blocker = createNetServer()
    blockers.push(blocker)
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve))
    const blockedAddress = blocker.address() as { port: number }
    const store = new McpTransportFileStore(directory)
    store.updatePort(blockedAddress.port)
    const server = new HarnessMcpServer({ store, api: fakeApi(), audit: () => undefined })
    mcpServers.push(server)

    const endpoint = await server.listen()
    const config = JSON.parse(readFileSync(join(directory, 'harness.json'), 'utf8')) as { endpoint: string }
    expect(endpoint).not.toBe(`http://127.0.0.1:${blockedAddress.port}/mcp`)
    expect(config.endpoint).toBe(endpoint)
  })
})
