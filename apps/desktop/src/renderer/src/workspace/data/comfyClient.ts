import { translate } from '@/i18n'
import { requireDesktopBridge } from '@/runtime/adapters/electron/bridge'
import { comfyEndpointValue } from './config'
import type { ComfyWorkflow } from './workflows'
import type { WorkflowStage } from '../types'
import type { ComfyEvent, IpcResult } from '@desktop/shared/ipc'
import type { WorkspaceFileSource } from '@desktop/shared/workspace'

export interface ComfyImageRef {
  filename: string
  subfolder?: string
  type?: string
}

interface ComfyHistoryEntry {
  outputs?: Record<string, { images?: ComfyImageRef[] }>
  status?: {
    status_str?: string
    completed?: boolean
    messages?: [string, Record<string, unknown>][]
  }
}

export interface ComfyProgressEvent {
  overall: number
  value: number
  max: number
  stage?: WorkflowStage
}

export interface ComfyEarlyImage {
  image: ComfyImageRef
  index: number
}

export interface RunComfyOptions {
  workflow: ComfyWorkflow
  outputNodes: string[]
  progressNodes: Record<string, [number, number]>
  progressLabels: Record<string, WorkflowStage>
  signal: AbortSignal
  onProgress: (event: ComfyProgressEvent) => void
  onQueued?: (promptId: string) => void
  onImage?: (event: ComfyEarlyImage) => void
}

function bridge() {
  return requireDesktopBridge()
}

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message || '桌面服务调用失败')
  return result.data
}

export async function probeComfy(timeoutMs = 3000) {
  return unwrap(await bridge().comfyProbe(comfyEndpointValue(), timeoutMs))
}

export async function uploadComfyImage(file: WorkspaceFileSource): Promise<string> {
  const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '.png'
  const filename = `spaceforge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extension}`
  const bytes = await file.arrayBuffer()
  const image = unwrap(await bridge().comfyUpload(comfyEndpointValue(), filename, file.type || 'image/png', bytes))
  return image.subfolder ? `${image.subfolder}/${image.filename}` : image.filename
}

export function comfyViewUrl(image: ComfyImageRef): string {
  const params = new URLSearchParams({
    filename: image.filename,
    subfolder: image.subfolder ?? '',
    type: image.type ?? 'output',
    endpoint: comfyEndpointValue(),
  })
  return `sf-media://comfy/view?${params.toString()}`
}

async function waitForHistory(
  promptId: string,
  signal: AbortSignal,
  readSocketError: () => string,
): Promise<ComfyHistoryEntry> {
  const deadline = Date.now() + 30 * 60 * 1000
  let failures = 0

  while (Date.now() < deadline) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const socketError = readSocketError()
    if (socketError) throw new Error(socketError)

    let payload: Record<string, ComfyHistoryEntry> | null = null
    try {
      payload = unwrap(await bridge().comfyHistory(comfyEndpointValue(), promptId)) as Record<
        string,
        ComfyHistoryEntry
      > | null
      failures = 0
    } catch {
      failures += 1
      if (failures >= 3) throw new Error(translate('workspace.errors.historyFailed', { status: 0 }))
    }

    const entry = payload?.[promptId]
    if (entry) {
      if (entry.status?.status_str === 'error') {
        const detail = entry.status.messages?.find((item) => item[0] === 'execution_error')?.[1]
        const message = typeof detail?.exception_message === 'string' ? detail.exception_message : ''
        throw new Error(message || translate('workspace.errors.executionFailed'))
      }
      if (entry.outputs && Object.keys(entry.outputs).length) return entry
      if (entry.status?.completed) throw new Error(translate('workspace.errors.noImages'))
    }

    await sleep(900, signal)
  }

  throw new Error(translate('workspace.errors.timeout'))
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function collectImages(entry: ComfyHistoryEntry, outputNodes: string[]): ComfyImageRef[] {
  const images: ComfyImageRef[] = []
  for (const nodeId of outputNodes) {
    for (const image of entry.outputs?.[nodeId]?.images ?? []) {
      if (image?.filename) images.push(image)
    }
  }
  return images
}

export async function runComfyWorkflow(options: RunComfyOptions) {
  const clientId = crypto.randomUUID()
  const earlyByNode = new Map<string, ComfyImageRef[]>()
  let promptId = ''
  let socketError = ''

  const unsubscribe = bridge().onComfyEvent((event: ComfyEvent) => {
    if (event.clientId !== clientId) return
    const data = (event.data ?? {}) as {
      prompt_id?: string
      node?: string | null
      value?: number
      max?: number
      exception_message?: string
      output?: { images?: ComfyImageRef[] }
    }
    if (event.type === 'progress') {
      if (promptId && data.prompt_id && data.prompt_id !== promptId) return
      const node = String(data.node ?? '')
      const range = options.progressNodes[node]
      if (!range) return
      const value = Number(data.value) || 0
      const max = Number(data.max) || 0
      const overall = max > 0 ? range[0] + (value / max) * (range[1] - range[0]) : range[0]
      options.onProgress({ overall, value, max, stage: options.progressLabels[node] })
    } else if (event.type === 'executed') {
      if (!promptId || data.prompt_id !== promptId) return
      const nodeId = String(data.node ?? '')
      const nodeIndex = options.outputNodes.indexOf(nodeId)
      if (nodeIndex < 0) return
      const images = (data.output?.images ?? []).filter((image) => image?.filename)
      if (!images.length) return
      const bucket = earlyByNode.get(nodeId) ?? []
      const offset = options.outputNodes
        .slice(0, nodeIndex)
        .reduce((sum, id) => sum + (earlyByNode.get(id)?.length ?? 0), 0)
      images.forEach((image, position) => {
        options.onImage?.({ image, index: offset + bucket.length + position })
      })
      earlyByNode.set(nodeId, [...bucket, ...images])
    } else if (event.type === 'execution_error') {
      if (!promptId || data.prompt_id === promptId) {
        socketError = data.exception_message || translate('workspace.errors.executionFailed')
      }
    }
  })

  const onAbort = () => {
    void bridge().comfyDisconnect(clientId)
  }
  options.signal.addEventListener('abort', onAbort, { once: true })

  try {
    await bridge().comfyConfigure(comfyEndpointValue())
    unwrap(await bridge().comfyConnect(comfyEndpointValue(), clientId))
    if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const queued = unwrap(await bridge().comfyQueue(comfyEndpointValue(), options.workflow, clientId))
    promptId = queued.promptId
    options.onQueued?.(promptId)
    options.onProgress({ overall: 2, value: 0, max: 0 })
    const entry = await waitForHistory(promptId, options.signal, () => socketError)
    const images = collectImages(entry, options.outputNodes)
    if (!images.length) throw new Error(translate('workspace.errors.noImages'))
    options.onProgress({ overall: 100, value: 0, max: 0 })
    return { images, promptId }
  } finally {
    options.signal.removeEventListener('abort', onAbort)
    unsubscribe()
    void bridge().comfyDisconnect(clientId)
  }
}

export async function stopComfyPrompt(promptId: string): Promise<boolean> {
  try {
    const result = unwrap(await bridge().comfyStop(comfyEndpointValue(), promptId))
    return result.interrupted || result.removed
  } catch {
    return false
  }
}
