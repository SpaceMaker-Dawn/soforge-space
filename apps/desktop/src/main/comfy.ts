import { BrowserWindow } from 'electron'
import WebSocket from 'ws'
import type { RawData } from 'ws'
import type {
  ComfyEvent,
  ComfyImageRef,
  ComfyProbeResult,
  ComfyQueueResult,
  ComfyQueueSnapshot,
  ComfyStopResult,
} from '../shared/ipc'
import { IPC } from '../shared/ipc'
import { tNative } from './locale'

const PROBE_TIMEOUT = 3000
const REQUEST_TIMEOUT = 30_000

export function normalizeEndpoint(input: unknown): string {
  if (typeof input !== 'string') throw new Error(tNative('comfy.invalidEndpoint'))
  const value = input.trim()
  if (!value) throw new Error(tNative('comfy.emptyEndpoint'))
  const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `http://${value}`)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(tNative('comfy.protocol'))
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(`HTTP ${response.status}${text ? ` · ${text.slice(0, 240)}` : ''}`)
    }
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

interface QueuePayload {
  prompt_id?: string
  number?: number
  error?: { message?: string; details?: string }
  node_errors?: Record<string, { class_type?: string; errors?: { message?: string; details?: string }[] }>
}

function formatQueueError(payload: QueuePayload, status: number): string {
  const pieces: string[] = []
  if (payload.error?.message) pieces.push(payload.error.message)
  if (payload.error?.details) pieces.push(payload.error.details)
  for (const [nodeId, node] of Object.entries(payload.node_errors ?? {})) {
    const detail = node.errors
      ?.map((item) => item.message || item.details)
      .filter(Boolean)
      .join('；')
    if (detail) pieces.push(`${node.class_type ?? nodeId}: ${detail}`)
  }
  return pieces.join('；') || tNative('comfy.queueRejected', { status })
}

export class ComfyBridge {
  private configuredEndpoint = ''
  private readonly sockets = new Map<string, WebSocket>()
  private readonly listeners = new Set<(event: ComfyEvent) => void>()

  constructor(private window: BrowserWindow) {}

  setWindow(window: BrowserWindow): void {
    this.window = window
  }

  configure(endpoint: unknown): string {
    const normalized = normalizeEndpoint(endpoint)
    this.configuredEndpoint = normalized
    return normalized
  }

  endpointFor(raw: unknown): string {
    const endpoint = normalizeEndpoint(raw)
    if (this.configuredEndpoint && endpoint !== this.configuredEndpoint) {
      throw new Error(tNative('comfy.endpointMismatch'))
    }
    return endpoint
  }

  async probe(raw: unknown, timeoutMs = PROBE_TIMEOUT): Promise<ComfyProbeResult> {
    const endpoint = normalizeEndpoint(raw)
    const started = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(30_000, Math.max(500, timeoutMs)))
    try {
      const response = await fetch(`${endpoint}/system_stats`, { cache: 'no-store', signal: controller.signal })
      const latencyMs = Date.now() - started
      if (!response.ok) return { online: false, latencyMs, status: `HTTP ${response.status}` }
      const payload = (await response.json().catch(() => null)) as { system?: unknown } | null
      return { online: Boolean(payload?.system), latencyMs, status: payload?.system ? 'online' : 'invalid' }
    } catch (error) {
      return {
        online: false,
        latencyMs: Date.now() - started,
        status: error instanceof Error ? error.message : 'probe failed',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async upload(raw: unknown, filename: unknown, mimeType: unknown, bytes: unknown): Promise<ComfyImageRef> {
    const endpoint = normalizeEndpoint(raw)
    if (typeof filename !== 'string' || !filename) throw new Error(tNative('comfy.fileName'))
    if (!(bytes instanceof ArrayBuffer)) throw new Error(tNative('comfy.imageData'))
    if (bytes.byteLength === 0 || bytes.byteLength > 50 * 1024 * 1024) throw new Error(tNative('comfy.imageSize'))
    const safeName = filename.replace(/[^\w.-]+/g, '-').slice(-120) || 'spaceforge.png'
    const blob = new Blob([bytes], { type: typeof mimeType === 'string' ? mimeType : 'image/png' })
    const form = new FormData()
    form.append('image', blob, safeName)
    form.append('overwrite', 'true')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 60_000)
    try {
      const response = await fetch(`${endpoint}/upload/image`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(tNative('comfy.uploadFailed', { status: response.status }))
      const payload = (await response.json()) as { name?: string; subfolder?: string; type?: string }
      if (!payload.name) throw new Error(tNative('comfy.uploadNoName'))
      return {
        filename: payload.name,
        subfolder: payload.subfolder ?? '',
        type: payload.type ?? 'input',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async queue(raw: unknown, workflow: unknown, clientId: unknown): Promise<ComfyQueueResult> {
    const endpoint = normalizeEndpoint(raw)
    if (!workflow || typeof workflow !== 'object') throw new Error(tNative('comfy.workflowInvalid'))
    if (typeof clientId !== 'string' || !clientId) throw new Error(tNative('comfy.clientId'))
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
    try {
      const response = await fetch(`${endpoint}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
        signal: controller.signal,
      })
      const payload = (await response.json().catch(() => ({}))) as QueuePayload
      if (!response.ok || !payload.prompt_id) throw new Error(formatQueueError(payload, response.status))
      return { promptId: payload.prompt_id, number: payload.number ?? 0 }
    } finally {
      clearTimeout(timer)
    }
  }

  async connect(raw: unknown, clientId: unknown): Promise<void> {
    const endpoint = normalizeEndpoint(raw)
    if (typeof clientId !== 'string' || !clientId) throw new Error(tNative('comfy.clientId'))
    this.disconnect(clientId)
    const url = new URL(endpoint)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/ws`
    url.search = ''
    url.searchParams.set('clientId', clientId)

    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url)
      const timer = setTimeout(() => {
        socket.terminate()
        reject(new Error(tNative('comfy.wsTimeout')))
      }, 1800)
      socket.once('open', () => {
        clearTimeout(timer)
        this.sockets.set(clientId, socket)
        resolve()
      })
      socket.once('error', (error) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(tNative('comfy.wsFailed')))
      })
      socket.on('message', (data: RawData) => {
        this.send(clientId, data)
      })
      socket.on('close', () => {
        this.sockets.delete(clientId)
        this.emit({ clientId, type: '__closed', data: null })
      })
    })
  }

  private send(clientId: string, data: RawData) {
    try {
      const parsed = JSON.parse(data.toString()) as ComfyEvent
      this.emit({ clientId, type: String(parsed.type ?? ''), data: parsed.data ?? null })
    } catch {
      // ComfyUI 偶发发送非 JSON 帧，忽略即可，进度由历史轮询兜底
    }
  }

  private emit(event: ComfyEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // 单个订阅者失败不能中断 ComfyUI 事件转发
      }
    }
    if (!this.window.isDestroyed()) this.window.webContents.send(IPC.comfyEvent, event)
  }

  onEvent(listener: (event: ComfyEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async readImage(raw: unknown, image: ComfyImageRef): Promise<ArrayBuffer> {
    const endpoint = normalizeEndpoint(raw)
    if (!image || typeof image.filename !== 'string' || !image.filename ||
      image.filename === '.' || image.filename === '..' || /[\\/]/.test(image.filename)) {
      throw new Error(tNative('comfy.imageData'))
    }
    const subfolder = typeof image.subfolder === 'string' ? image.subfolder : ''
    const type = typeof image.type === 'string' ? image.type : 'output'
    if (/[\\]/.test(subfolder) || subfolder.split('/').some((part) => part === '..') ||
      !['output', 'input', 'temp'].includes(type)) {
      throw new Error(tNative('comfy.imageData'))
    }
    const url = new URL(`${endpoint}/view`)
    url.searchParams.set('filename', image.filename)
    url.searchParams.set('subfolder', subfolder)
    url.searchParams.set('type', type)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 60_000)
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
      if (!response.ok) throw new Error(tNative('comfy.historyFailed', { status: response.status }))
      if (!response.headers.get('content-type')?.toLowerCase().startsWith('image/')) {
        throw new Error(tNative('comfy.imageData'))
      }
      const declaredLength = Number(response.headers.get('content-length') ?? 0)
      if (declaredLength > 50 * 1024 * 1024) {
        await response.body?.cancel()
        throw new Error(tNative('comfy.imageSize'))
      }
      if (!response.body) throw new Error(tNative('comfy.imageData'))
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > 50 * 1024 * 1024) throw new Error(tNative('comfy.imageSize'))
          chunks.push(value)
        }
      } catch (error) {
        await reader.cancel().catch(() => null)
        throw error
      } finally {
        reader.releaseLock()
      }
      if (!size) throw new Error(tNative('comfy.imageSize'))
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.byteLength
      }
      return bytes.buffer
    } finally {
      clearTimeout(timer)
    }
  }

  disconnect(clientId: string) {
    const socket = this.sockets.get(clientId)
    if (!socket) return
    this.sockets.delete(clientId)
    try {
      socket.close()
    } catch {
      socket.terminate()
    }
  }

  dispose() {
    for (const clientId of [...this.sockets.keys()]) this.disconnect(clientId)
    this.listeners.clear()
  }

  async stop(raw: unknown, promptId: unknown): Promise<ComfyStopResult> {
    const endpoint = normalizeEndpoint(raw)
    if (typeof promptId !== 'string' || !promptId) throw new Error(tNative('comfy.taskId'))
    const jobsUrl = `${endpoint}/api/jobs/${encodeURIComponent(promptId)}/cancel`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
    try {
      const response = await fetch(jobsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: controller.signal,
      })
      if (response.ok) {
        const payload = (await response.json().catch(() => null)) as { cancelled?: boolean } | null
        return { interrupted: payload?.cancelled === true, removed: false }
      }
      if (response.status !== 404 && response.status !== 405) {
        throw new Error(tNative('comfy.queueFailed', { status: response.status }))
      }
    } finally {
      clearTimeout(timer)
    }

    const state = await this.queueState(endpoint, promptId)
    if (!state.running && !state.pending) return { interrupted: false, removed: false }
    if (state.running) throw new Error(tNative('comfy.cancelUnsupported'))

    const deleteController = new AbortController()
    const deleteTimer = setTimeout(() => deleteController.abort(), REQUEST_TIMEOUT)
    try {
      const response = await fetch(`${endpoint}/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delete: [promptId] }),
        signal: deleteController.signal,
      })
      if (!response.ok) throw new Error(tNative('comfy.queueFailed', { status: response.status }))
    } finally {
      clearTimeout(deleteTimer)
    }

    const remaining = await this.queueState(endpoint, promptId)
    if (remaining.running) throw new Error(tNative('comfy.cancelUnsupported'))
    if (remaining.pending) throw new Error(tNative('comfy.cancelFailed'))
    return { interrupted: false, removed: true }
  }

  async history(raw: unknown, promptId: unknown): Promise<unknown> {
    const endpoint = normalizeEndpoint(raw)
    if (typeof promptId !== 'string' || !promptId) throw new Error(tNative('comfy.taskId'))
    const response = await fetch(`${endpoint}/history/${encodeURIComponent(promptId)}`, { cache: 'no-store' })
    if (!response.ok) throw new Error(tNative('comfy.historyFailed', { status: response.status }))
    return response.json()
  }

  async queueState(raw: unknown, promptId: unknown): Promise<ComfyQueueSnapshot> {
    const endpoint = normalizeEndpoint(raw)
    if (typeof promptId !== 'string' || !promptId) throw new Error(tNative('comfy.taskId'))
    const payload = await fetchJson<{
      queue_running?: [number, string, ...unknown[]][]
      queue_pending?: [number, string, ...unknown[]][]
    }>(`${endpoint}/queue`, { cache: 'no-store' }, 10_000)
    return {
      running: payload.queue_running?.some((entry) => entry?.[1] === promptId) ?? false,
      pending: payload.queue_pending?.some((entry) => entry?.[1] === promptId) ?? false,
    }
  }
}

export { fetchJson }
