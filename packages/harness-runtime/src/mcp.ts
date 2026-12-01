import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import {
  HARNESS_PROTOCOL_VERSIONS,
  HarnessToolError,
  type HarnessAuditEntry,
  type HarnessInvokeArguments,
  type HarnessProtocolVersion,
  type HarnessRunSnapshot,
  type HarnessSkillDescriptor,
} from './contracts.ts'

const BODY_LIMIT = 72 * 1024 * 1024
const SERVER_INFO = { name: 'SoForge Harness', version: '0.1.0' }

type JsonObject = Record<string, unknown>
type RpcId = string | number
type ToolContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }

interface HarnessRequestContext {
  client: string
  protocolVersion?: HarnessProtocolVersion
  signal: AbortSignal
}

interface HarnessArtifact {
  bytes: Uint8Array
  mimeType: string
}

export interface HarnessApi {
  listSkills(context: HarnessRequestContext): Promise<HarnessSkillDescriptor[]>
  invoke(args: HarnessInvokeArguments, context: HarnessRequestContext): Promise<HarnessRunSnapshot>
  getRun(runId: string, context: HarnessRequestContext): Promise<HarnessRunSnapshot>
  cancelRun(runId: string, context: HarnessRequestContext): Promise<HarnessRunSnapshot>
  getArtifact(runId: string, index: number, context: HarnessRequestContext): Promise<HarnessArtifact>
}

export interface McpTransportStore {
  preferredPort: number
  token: string
  endpoint(port: number): string
  updatePort(port: number): void
}

interface HarnessMcpOptions {
  store: McpTransportStore
  api: HarnessApi
  serverVersion?: string
  /** 审计经调用方注入（B14：transport-mcp 不再直写存储，统一走 ctx.audit）。 */
  audit(entry: HarnessAuditEntry): void
}

class HttpFailure extends Error {
  readonly status: number
  readonly code: number
  readonly data?: unknown
  readonly id?: RpcId

  constructor(status: number, code: number, message: string, data?: unknown, id?: RpcId) {
    super(message)
    this.status = status
    this.code = code
    this.data = data
    this.id = id
  }
}

export class HarnessMcpServer {
  private readonly store: McpTransportStore
  private readonly api: HarnessApi
  private readonly audit: (entry: HarnessAuditEntry) => void
  private readonly serverInfo: { name: string; version: string }
  private readonly requests = new Map<string, AbortController>()
  private server: Server | null = null
  private port = 0

  constructor(options: HarnessMcpOptions) {
    this.store = options.store
    this.api = options.api
    this.audit = options.audit
    this.serverInfo = { name: SERVER_INFO.name, version: options.serverVersion ?? SERVER_INFO.version }
  }

  async listen(): Promise<string> {
    if (this.server) return this.store.endpoint(this.port)
    this.server = createServer((request, response) => {
      void this.handle(request, response)
    })
    try {
      try {
        this.port = await this.listenOn(this.store.preferredPort)
      } catch (error) {
        if (!isAddressInUse(error) || this.store.preferredPort === 0) throw error
        this.port = await this.listenOn(0)
      }
    } catch (error) {
      this.server = null
      throw error
    }
    this.store.updatePort(this.port)
    return this.store.endpoint(this.port)
  }

  async close(): Promise<void> {
    const server = this.server
    if (!server) return
    for (const controller of this.requests.values()) controller.abort()
    this.requests.clear()
    server.closeAllConnections?.()
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
    this.server = null
    this.port = 0
  }

  private listenOn(port: number): Promise<number> {
    const server = this.server
    if (!server) return Promise.reject(new Error('MCP server is not initialized'))
    return new Promise((resolve, reject) => {
      const onError = (error: Error) => {
        server.off('listening', onListening)
        reject(error)
      }
      const onListening = () => {
        server.off('error', onError)
        const address = server.address() as AddressInfo
        resolve(address.port)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, '127.0.0.1')
    })
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      this.validateHost(request)
      this.validateOrigin(request)
      this.validateToken(request, response)
      if (url.pathname === '/mcp') {
        if (request.method !== 'POST') {
          response.setHeader('Allow', 'POST')
          throw new HttpFailure(405, -32600, 'Method not allowed')
        }
        await this.handlePost(request, response)
        return
      }
      if (url.pathname.startsWith('/artifacts/')) {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET')
          throw new HttpFailure(405, -32600, 'Method not allowed')
        }
        await this.handleArtifact(url.pathname, request, response)
        return
      }
      throw new HttpFailure(404, -32601, 'Not found')
    } catch (error) {
      this.sendFailure(response, error)
    }
  }

  private validateHost(request: IncomingMessage): void {
    const host = request.headers.host
    const allowed = new Set([`127.0.0.1:${this.port}`, `localhost:${this.port}`])
    if (!host || !allowed.has(host)) throw new HttpFailure(403, -32600, 'Invalid Host')
  }

  private validateOrigin(request: IncomingMessage): void {
    if (request.headers.origin !== undefined) {
      throw new HttpFailure(403, -32600, 'Browser origins are not allowed')
    }
  }

  private validateToken(request: IncomingMessage, response: ServerResponse): void {
    const header = request.headers.authorization
    const prefix = 'Bearer '
    if (!header?.startsWith(prefix)) {
      response.setHeader('www-authenticate', 'Bearer')
      throw new HttpFailure(401, -32000, 'Unauthorized')
    }
    const supplied = Buffer.from(header.slice(prefix.length))
    const expected = Buffer.from(this.store.token)
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      response.setHeader('www-authenticate', 'Bearer')
      throw new HttpFailure(401, -32000, 'Unauthorized')
    }
  }

  private async handlePost(request: IncomingMessage, response: ServerResponse): Promise<void> {
    this.validatePostHeaders(request)
    const body = await this.readBody(request)
    if (!isRecord(body)) throw new HttpFailure(400, -32600, 'Invalid Request')
    if (Array.isArray(body)) throw new HttpFailure(400, -32600, 'Batch requests are not supported')
    if (body.jsonrpc !== '2.0' || typeof body.method !== 'string' || !body.method) {
      throw new HttpFailure(400, -32600, 'Invalid Request')
    }
    const id = rpcIdOf(body)
    const notification = !Object.prototype.hasOwnProperty.call(body, 'id')
    if (Object.prototype.hasOwnProperty.call(body, 'id') && id === undefined) {
      throw new HttpFailure(400, -32602, 'Invalid request id')
    }

    const modern = this.isModernRequest(body, request)
    if (!modern && request.headers['mcp-protocol-version'] !== undefined &&
      !isLegacyProtocolVersion(request.headers['mcp-protocol-version'])) {
      throw new HttpFailure(400, -32022, 'Unsupported protocol version', {
        supported: HARNESS_PROTOCOL_VERSIONS,
        requested: request.headers['mcp-protocol-version'],
      }, id)
    }
    const controller = new AbortController()
    const requestKey = id === undefined ? null : this.requestKey(request, id)
    response.on('close', () => {
      if (!response.writableEnded) controller.abort()
    })
    let context: HarnessRequestContext
    try {
      context = modern
        ? this.modernContext(body, request, controller.signal)
        : { client: 'legacy-mcp-client', signal: controller.signal }
    } catch (error) {
      if (error instanceof HttpFailure && id !== undefined) {
        throw new HttpFailure(error.status, error.code, error.message, error.data, id)
      }
      throw error
    }

    if (notification) {
      if (body.method !== 'notifications/initialized' && body.method !== 'notifications/cancelled') {
        throw new HttpFailure(400, -32601, 'Unknown notification')
      }
      if (body.method === 'notifications/cancelled') {
        const params = isRecord(body.params) ? body.params : {}
        const cancelledId = params.requestId
        if (typeof cancelledId === 'string' || (typeof cancelledId === 'number' && Number.isSafeInteger(cancelledId))) {
          this.requests.get(this.requestKey(request, cancelledId))?.abort()
        }
      }
      response.writeHead(202).end()
      return
    }

    if (requestKey) this.requests.set(requestKey, controller)
    try {
      const result = modern
        ? await this.dispatchModern(body, context)
        : await this.dispatchLegacy(body, context)
      const status = modern && result.error?.code === -32601 ? 404 : 200
      this.sendJson(response, status, { jsonrpc: '2.0', id, ...result })
    } catch (error) {
      if (error instanceof HttpFailure && id !== undefined) {
        throw new HttpFailure(error.status, error.code, error.message, error.data, id)
      }
      throw error
    } finally {
      if (requestKey && this.requests.get(requestKey) === controller) this.requests.delete(requestKey)
    }
  }

  private requestKey(request: IncomingMessage, id: RpcId): string {
    return `${request.socket.remoteAddress ?? 'local'}:${typeof id}:${id}`
  }

  private validatePostHeaders(request: IncomingMessage): void {
    const contentType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType !== 'application/json') throw new HttpFailure(415, -32600, 'Content-Type must be application/json')
    const accept = request.headers.accept ?? ''
    if (!acceptsMediaType(accept, 'application/json') || !acceptsMediaType(accept, 'text/event-stream')) {
      throw new HttpFailure(406, -32600, 'Accept must include application/json and text/event-stream')
    }
  }

  private isModernRequest(body: JsonObject, request: IncomingMessage): boolean {
    if (body.method === 'server/discover' || request.headers['mcp-method'] !== undefined ||
      request.headers['mcp-name'] !== undefined || request.headers['mcp-protocol-version'] === '2026-07-28') return true
    const params = isRecord(body.params) ? body.params : null
    const meta = params && isRecord(params._meta) ? params._meta : null
    return Boolean(meta && Object.prototype.hasOwnProperty.call(meta, 'io.modelcontextprotocol/protocolVersion'))
  }

  private modernContext(
    body: JsonObject,
    request: IncomingMessage,
    signal: AbortSignal,
  ): HarnessRequestContext {
    const params = isRecord(body.params) ? body.params : {}
    const meta = isRecord(params._meta) ? params._meta : null
    const version = meta?.['io.modelcontextprotocol/protocolVersion']
    if (typeof version !== 'string') {
      throw new HttpFailure(400, -32602, 'Missing protocol version')
    }
    const headerVersion = request.headers['mcp-protocol-version']
    if (typeof headerVersion !== 'string' || headerVersion !== version) {
      throw new HttpFailure(400, -32020, 'Header mismatch: MCP-Protocol-Version')
    }
    if (!isModernProtocolVersion(version)) {
      throw new HttpFailure(400, -32022, 'Unsupported protocol version', {
        supported: HARNESS_PROTOCOL_VERSIONS,
        requested: version,
      })
    }
    if (!isRecord(meta?.['io.modelcontextprotocol/clientCapabilities'])) {
      throw new HttpFailure(400, -32602, 'Missing client capabilities')
    }
    const methodHeader = request.headers['mcp-method']
    if (typeof methodHeader !== 'string' || methodHeader !== body.method) {
      throw new HttpFailure(400, -32020, 'Header mismatch: Mcp-Method')
    }
    const nameHeader = request.headers['mcp-name']
    if (body.method === 'tools/call') {
      const name = typeof params.name === 'string' ? params.name : ''
      if (typeof nameHeader !== 'string' || decodeHeaderValue(nameHeader) !== name) {
        throw new HttpFailure(400, -32020, 'Header mismatch: Mcp-Name')
      }
    } else if (nameHeader !== undefined) {
      throw new HttpFailure(400, -32020, 'Unexpected Mcp-Name header')
    }
    const clientInfo = meta?.['io.modelcontextprotocol/clientInfo']
    if (clientInfo !== undefined && !isClientInfo(clientInfo)) {
      throw new HttpFailure(400, -32602, 'Invalid client info')
    }
    return {
      client: clientInfo?.name ?? 'modern-mcp-client',
      protocolVersion: version,
      signal,
    }
  }

  private async dispatchLegacy(
    body: JsonObject,
    context: HarnessRequestContext,
  ): Promise<{ result?: JsonObject; error?: JsonObject }> {
    if (body.method === 'initialize') {
      const params = isRecord(body.params) ? body.params : {}
      const requested = params.protocolVersion
      const version = isLegacyProtocolVersion(requested) ? requested : '2025-11-25'
      return {
        result: {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: this.serverInfo,
          instructions: 'Use skills.list to discover enabled skills. Every skills.invoke call requires desktop confirmation.',
        },
      }
    }
    if (body.method === 'tools/list') {
      const cursor = isRecord(body.params) ? body.params.cursor : undefined
      if (cursor !== undefined) return rpcError(-32602, 'Pagination is not supported')
      return { result: { tools: toolDefinitions() } }
    }
    if (body.method === 'tools/call') {
      const result = await this.callTool(body, context, false)
      return { result }
    }
    return rpcError(-32601, 'Method not found')
  }

  private async dispatchModern(
    body: JsonObject,
    context: HarnessRequestContext,
  ): Promise<{ result?: JsonObject; error?: JsonObject }> {
    if (body.method === 'server/discover') {
      return {
        result: this.modernResult({
          supportedVersions: HARNESS_PROTOCOL_VERSIONS,
          capabilities: { tools: { listChanged: false } },
          instructions: 'Use skills.list to discover enabled skills. Every skills.invoke call requires desktop confirmation.',
          ttlMs: 3_600_000,
          cacheScope: 'private',
        }),
      }
    }
    if (body.method === 'tools/list') {
      const cursor = isRecord(body.params) ? body.params.cursor : undefined
      if (cursor !== undefined) return rpcError(-32602, 'Pagination is not supported')
      return {
        result: this.modernResult({
          tools: toolDefinitions(),
          ttlMs: 5_000,
          cacheScope: 'private',
        }),
      }
    }
    if (body.method === 'tools/call') {
      return { result: this.modernResult(await this.callTool(body, context, true)) }
    }
    return rpcError(-32601, 'Method not found')
  }

  private modernResult(value: JsonObject): JsonObject {
    return {
      resultType: 'complete',
      ...value,
      _meta: { 'io.modelcontextprotocol/serverInfo': this.serverInfo },
    }
  }

  private async callTool(body: JsonObject, context: HarnessRequestContext, modern: boolean): Promise<JsonObject> {
    const params = isRecord(body.params) ? body.params : {}
    const name = params.name
    if (typeof name !== 'string' || !toolDefinitions().some((tool) => tool.name === name)) {
      throw new HttpFailure(400, -32602, 'Unknown tool')
    }
    const args = params.arguments === undefined ? {} : params.arguments
    if (!isRecord(args)) throw new HttpFailure(400, -32602, 'Tool arguments must be an object')

    let structured: JsonObject
    let images: ToolContent[] = []
    let skillId: string | undefined
    let runId: string | undefined
    try {
      if (name === 'skills.list') {
        requireEmptyArguments(args)
        structured = { skills: await this.api.listSkills(context) }
      } else if (name === 'skills.invoke') {
        const invoke = parseInvokeArguments(args)
        skillId = invoke.skillId
        const snapshot = await this.api.invoke(invoke, context)
        runId = snapshot.runId
        structured = snapshot as unknown as JsonObject
      } else if (name === 'runs.get') {
        runId = requireRunId(args)
        const snapshot = await this.api.getRun(runId, context)
        structured = this.absoluteSnapshot(snapshot) as unknown as JsonObject
        if (snapshot.status === 'succeeded') {
          images = await this.imageContent(snapshot, context)
        }
      } else {
        runId = requireRunId(args)
        const snapshot = await this.api.cancelRun(runId, context)
        structured = this.absoluteSnapshot(snapshot) as unknown as JsonObject
      }
      this.audit({
        time: new Date().toISOString(),
        client: context.client,
        tool: name,
        skillId,
        runId,
        status: typeof structured.status === 'string' ? structured.status as HarnessRunSnapshot['status'] : undefined,
      })
      const text = JSON.stringify(structured)
      return {
        content: [{ type: 'text', text }, ...images],
        ...(modern ? { structuredContent: structured } : {}),
        isError: false,
      }
    } catch (error) {
      const failure = error instanceof HarnessToolError
        ? error
        : new HarnessToolError('execution_failed', 'Skill execution failed')
      this.audit({
        time: new Date().toISOString(),
        client: context.client,
        tool: name,
        skillId,
        runId,
        errorCode: failure.code,
      })
      const payload = { error: { code: failure.code, message: failure.message } }
      return {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        ...(modern ? { structuredContent: payload } : {}),
        isError: true,
      }
    }
  }

  private absoluteSnapshot(snapshot: HarnessRunSnapshot): HarnessRunSnapshot {
    const origin = `http://127.0.0.1:${this.port}`
    return {
      ...snapshot,
      images: snapshot.images.map((image) => ({
        ...image,
        url: image.url.startsWith('/') ? `${origin}${image.url}` : image.url,
      })),
    }
  }

  private async imageContent(
    snapshot: HarnessRunSnapshot,
    context: HarnessRequestContext,
  ): Promise<ToolContent[]> {
    const content: ToolContent[] = []
    for (const image of snapshot.images) {
      if (context.signal.aborted) break
      try {
        const artifact = await this.api.getArtifact(snapshot.runId, image.index, context)
        content.push({ type: 'image', data: Buffer.from(artifact.bytes).toString('base64'), mimeType: artifact.mimeType })
      } catch {
        content.push({ type: 'text', text: `Generated image ${image.index} is unavailable for download.` })
      }
    }
    return content
  }

  private async handleArtifact(
    pathname: string,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    void request
    const match = /^\/artifacts\/([^/]+)\/(\d+)$/.exec(pathname)
    if (!match) throw new HttpFailure(404, -32602, 'Artifact not found')
    const context: HarnessRequestContext = { client: 'artifact-client', signal: requestAbortSignal(response) }
    try {
      const artifact = await this.api.getArtifact(match[1]!, Number(match[2]), context)
      response.writeHead(200, {
        'content-type': artifact.mimeType,
        'content-length': artifact.bytes.byteLength,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      response.end(Buffer.from(artifact.bytes))
    } catch (error) {
      if (error instanceof HarnessToolError) {
        throw new HttpFailure(error.code === 'forbidden' ? 403 : 404, -32602, error.message)
      }
      throw new HttpFailure(404, -32602, 'Artifact not found')
    }
  }

  private async readBody(request: IncomingMessage): Promise<unknown> {
    const length = Number(request.headers['content-length'] ?? 0)
    if (length > BODY_LIMIT) {
      request.resume()
      throw new HttpFailure(413, -32600, 'Request body too large')
    }
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buffer.byteLength
      if (size > BODY_LIMIT) {
        request.resume()
        throw new HttpFailure(413, -32600, 'Request body too large')
      }
      chunks.push(buffer)
    }
    if (!chunks.length) throw new HttpFailure(400, -32700, 'Parse error')
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw new HttpFailure(400, -32700, 'Parse error')
    }
  }

  private sendFailure(response: ServerResponse, error: unknown): void {
    if (response.headersSent) {
      response.end()
      return
    }
    if (error instanceof HttpFailure) {
      response.setHeader('cache-control', 'no-store')
      this.sendRpcError(response, error.status, error.id, error.code, error.message, error.data)
      return
    }
    this.sendRpcError(response, 500, undefined, -32603, 'Internal error')
  }

  private sendRpcError(
    response: ServerResponse,
    status: number,
    id: RpcId | undefined,
    code: number,
    message: string,
    data?: unknown,
  ): void {
    const error: JsonObject = { code, message }
    if (data !== undefined) error.data = data
    const body: JsonObject = { jsonrpc: '2.0', error }
    if (id !== undefined) body.id = id
    this.sendJson(response, status, body)
  }

  private sendJson(response: ServerResponse, status: number, body: unknown): void {
    if (response.writableEnded) return
    const payload = JSON.stringify(body)
    response.writeHead(status, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(payload),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    })
    response.end(payload)
  }
}

function isAddressInUse(error: unknown): boolean {
  return isRecord(error) && error.code === 'EADDRINUSE'
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function rpcIdOf(body: JsonObject): RpcId | undefined {
  const id = body.id
  return typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id)) ? id : undefined
}

function isProtocolVersion(value: unknown): value is HarnessProtocolVersion {
  return typeof value === 'string' && (HARNESS_PROTOCOL_VERSIONS as readonly string[]).includes(value)
}

function isLegacyProtocolVersion(value: unknown): value is HarnessProtocolVersion {
  return isProtocolVersion(value) && value !== '2026-07-28'
}

function isModernProtocolVersion(value: unknown): value is HarnessProtocolVersion {
  return value === '2026-07-28'
}

function isClientInfo(value: unknown): value is { name: string; version: string } {
  return isRecord(value) && isBoundedHeaderText(value.name) && isBoundedHeaderText(value.version)
}

function isBoundedHeaderText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 160 &&
    !/[\u0000-\u001f\u007f]/.test(value)
}

function acceptsMediaType(accept: string, expected: string): boolean {
  const [expectedType] = expected.split('/')
  let best: { specificity: number; quality: number } | undefined
  for (const entry of accept.split(',')) {
    const [rawType, ...rawParameters] = entry.split(';')
    const type = rawType?.trim().toLowerCase()
    if (!type) continue
    const [major, minor] = type.split('/')
    const specificity = type === expected ? 2 : major === expectedType && minor === '*' ? 1 : type === '*/*' ? 0 : -1
    if (specificity < 0) continue
    let quality = 1
    for (const parameter of rawParameters) {
      const [name, ...value] = parameter.trim().split('=')
      if (name?.toLowerCase() !== 'q') continue
      const rawQuality = value.join('=').trim()
      quality = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(rawQuality) ? Number(rawQuality) : 0
    }
    if (!best || specificity > best.specificity ||
      (specificity === best.specificity && quality > best.quality)) {
      best = { specificity, quality }
    }
  }
  return Boolean(best && best.quality > 0)
}

function decodeHeaderValue(value: string): string | null {
  if (!value.startsWith('=?base64?') || !value.endsWith('?=')) return value
  const payload = value.slice(9, -2)
  if (!payload || !/^[A-Za-z\d+/]+={0,2}$/.test(payload)) return null
  const bytes = Buffer.from(payload, 'base64')
  if (bytes.toString('base64').replace(/=+$/, '') !== payload.replace(/=+$/, '')) return null
  const decoded = bytes.toString('utf8')
  return Buffer.from(decoded, 'utf8').equals(bytes) ? decoded : null
}

function rpcError(code: number, message: string): { error: JsonObject } {
  return { error: { code, message } }
}

function requireEmptyArguments(args: JsonObject): void {
  if (Object.keys(args).length) throw new HarnessToolError('invalid_arguments', 'skills.list does not accept arguments')
}

function requireRunId(args: JsonObject): string {
  if (Object.keys(args).some((key) => key !== 'runId')) {
    throw new HarnessToolError('invalid_arguments', 'Run tools only accept runId')
  }
  if (typeof args.runId !== 'string' || !args.runId || args.runId.length > 160) {
    throw new HarnessToolError('invalid_arguments', 'runId must be a non-empty string')
  }
  return args.runId
}

function parseInvokeArguments(args: JsonObject): HarnessInvokeArguments {
  const allowed = new Set(['skillId', 'prompt', 'negativePrompt', 'count', 'ratio', 'seed', 'steps', 'cfg', 'reference', 'references', 'params'])
  if (Object.keys(args).some((key) => !allowed.has(key))) {
    throw new HarnessToolError('invalid_arguments', 'skills.invoke received an unknown argument')
  }
  if (typeof args.skillId !== 'string' || !args.skillId || args.skillId.length > 160) {
    throw new HarnessToolError('invalid_arguments', 'skillId must be a non-empty string')
  }
  if (typeof args.prompt !== 'string' || !args.prompt.trim() || args.prompt.length > 100_000) {
    throw new HarnessToolError('invalid_arguments', 'prompt must be a non-empty string')
  }
  const result: HarnessInvokeArguments = { skillId: args.skillId, prompt: args.prompt }
  if (args.negativePrompt !== undefined) {
    if (typeof args.negativePrompt !== 'string' || args.negativePrompt.length > 100_000) {
      throw new HarnessToolError('invalid_arguments', 'negativePrompt must be a string')
    }
    result.negativePrompt = args.negativePrompt
  }
  copyOptionalNumber(args, result, 'count')
  copyOptionalNumber(args, result, 'steps')
  copyOptionalNumber(args, result, 'cfg')
  if (args.ratio !== undefined) {
    if (typeof args.ratio !== 'string') throw new HarnessToolError('invalid_arguments', 'ratio must be a string')
    result.ratio = args.ratio
  }
  if (args.seed !== undefined) {
    if (typeof args.seed !== 'string') throw new HarnessToolError('invalid_arguments', 'seed must be a string')
    result.seed = args.seed
  }
  if (args.reference !== undefined) result.reference = parseReference(args.reference)
  if (args.references !== undefined) result.references = parseReferences(args.references)
  if (args.params !== undefined) {
    if (!isRecord(args.params)) throw new HarnessToolError('invalid_arguments', 'params must be an object')
    const params = Object.create(null) as Record<string, number | string | boolean>
    for (const [key, value] of Object.entries(args.params)) {
      if (typeof value !== 'number' && typeof value !== 'string' && typeof value !== 'boolean') {
        throw new HarnessToolError('invalid_arguments', `params.${key} must be a primitive value`)
      }
      params[key] = value
    }
    result.params = params
  }
  return result
}

function copyOptionalNumber(
  args: JsonObject,
  target: HarnessInvokeArguments,
  key: 'count' | 'steps' | 'cfg',
): void {
  const value = args[key]
  if (value === undefined) return
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new HarnessToolError('invalid_arguments', `${key} must be a number`)
  }
  target[key] = value
}

function parseReference(value: unknown): HarnessInvokeArguments['reference'] {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name ||
    typeof value.mimeType !== 'string' || typeof value.dataBase64 !== 'string') {
    throw new HarnessToolError('invalid_arguments', 'reference must include name, mimeType and dataBase64')
  }
  return { name: value.name, mimeType: value.mimeType, dataBase64: value.dataBase64 }
}

function parseReferences(value: unknown): NonNullable<HarnessInvokeArguments['references']> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) {
    throw new HarnessToolError('invalid_arguments', 'references must contain 1 to 4 images')
  }
  return value.map((item) => parseReference(item)!)
}

function toolDefinitions(): Array<{ name: string; description: string; inputSchema: JsonObject }> {
  return [
    {
      name: 'skills.list',
      description: 'List the enabled built-in and custom skills for the current desktop account.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
    {
      name: 'skills.invoke',
      description: 'Start an asynchronous skill run after native desktop confirmation. Returns an opaque runId immediately.',
      inputSchema: {
        type: 'object',
        properties: {
          skillId: { type: 'string', minLength: 1 },
          prompt: { type: 'string', minLength: 1 },
          negativePrompt: { type: 'string' },
          count: { type: 'integer', minimum: 1, maximum: 4 },
          ratio: { type: 'string' },
          seed: { type: 'string' },
          steps: { type: 'integer', minimum: 1, maximum: 150 },
          cfg: { type: 'number', minimum: 0, maximum: 30 },
          reference: {
            type: 'object',
            properties: {
              name: { type: 'string', minLength: 1 },
              mimeType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp'] },
              dataBase64: { type: 'string' },
            },
            required: ['name', 'mimeType', 'dataBase64'],
            additionalProperties: false,
          },
          references: {
            type: 'array',
            minItems: 1,
            maxItems: 4,
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', minLength: 1 },
                mimeType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp'] },
                dataBase64: { type: 'string' },
              },
              required: ['name', 'mimeType', 'dataBase64'],
              additionalProperties: false,
            },
          },
          params: { type: 'object', additionalProperties: { type: ['number', 'string', 'boolean'] } },
        },
        required: ['skillId', 'prompt'],
        additionalProperties: false,
      },
    },
    {
      name: 'runs.get',
      description: 'Read task status, progress, errors and generated images. Completed runs also include MCP image content.',
      inputSchema: {
        type: 'object',
        properties: { runId: { type: 'string', minLength: 1 } },
        required: ['runId'],
        additionalProperties: false,
      },
    },
    {
      name: 'runs.cancel',
      description: 'Cancel a queued or running task. Terminal tasks are returned unchanged.',
      inputSchema: {
        type: 'object',
        properties: { runId: { type: 'string', minLength: 1 } },
        required: ['runId'],
        additionalProperties: false,
      },
    },
  ]
}

function requestAbortSignal(response: ServerResponse): AbortSignal {
  const controller = new AbortController()
  response.on('close', () => {
    if (!response.writableEnded) controller.abort()
  })
  return controller.signal
}
