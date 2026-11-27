import type { ComfyEvent, ComfyImageRef, ComfyProbeResult } from '@desktop/shared/ipc'
import type { WorkspaceFileSource } from '@desktop/shared/workspace'
import type {
  ComfyGateway,
  ComfyRunHandlers,
  ComfyRunInput,
  ComfyRunResult,
  Translator,
} from '@/core'
import { DesktopError, toDesktopError } from '@/core'
import { callBridge, desktopBridge, hasDesktopBridge } from './bridge'

interface ComfyHistoryEntry {
  outputs?: Record<string, { images?: ComfyImageRef[] }>
  status?: {
    status_str?: string
    completed?: boolean
    messages?: [string, Record<string, unknown>][]
  }
}

const HISTORY_POLL_MS = 900
const HISTORY_DEADLINE_MS = 30 * 60 * 1000

/** Comfy 传输适配器：事件、轮询与取消都留在运行时，核心协调器只消费结果 */
export class ElectronComfyGateway implements ComfyGateway {
  constructor(
    private readonly translator: Translator,
    private readonly endpointOf: () => string,
  ) {}

  probe(endpoint: string, timeoutMs?: number): Promise<ComfyProbeResult> {
    return callBridge((bridge) => bridge.comfyProbe(endpoint, timeoutMs))
  }

  async upload(endpoint: string, file: WorkspaceFileSource): Promise<ComfyImageRef> {
    const extension = file.name.includes('.')
      ? file.name.slice(file.name.lastIndexOf('.'))
      : '.png'
    const filename = `spaceforge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extension}`
    const bytes = await file.arrayBuffer()
    return callBridge((bridge) =>
      bridge.comfyUpload(endpoint, filename, file.type || 'image/png', bytes),
    )
  }

  viewUrl(image: ComfyImageRef): string {
    const params = new URLSearchParams({
      filename: image.filename,
      subfolder: image.subfolder ?? '',
      type: image.type ?? 'output',
      endpoint: this.endpointOf(),
    })
    return `sf-media://comfy/view?${params.toString()}`
  }

  async run(
    endpoint: string,
    input: ComfyRunInput,
    handlers: ComfyRunHandlers = {},
  ): Promise<ComfyRunResult> {
    if (!hasDesktopBridge()) {
      throw new DesktopError('bridge-unavailable', this.translator.t('workspace.errors.bridgeUnavailable'))
    }
    const clientId = globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}`
    const earlyByNode = new Map<string, ComfyImageRef[]>()
    let promptId = ''
    let socketError = ''

    const bridge = desktopBridge()
    const offEvent = bridge?.onComfyEvent((event: ComfyEvent) => {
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
        const range = input.progressNodes[node]
        if (!range) return
        const value = Number(data.value) || 0
        const max = Number(data.max) || 0
        const overall = max > 0 ? range[0] + (value / max) * (range[1] - range[0]) : range[0]
        handlers.onProgress?.({
          overall,
          value,
          max,
          stage: input.progressLabels[node],
        })
      } else if (event.type === 'executed') {
        if (!promptId || data.prompt_id !== promptId) return
        const nodeId = String(data.node ?? '')
        const nodeIndex = input.outputNodes.indexOf(nodeId)
        if (nodeIndex < 0) return
        const images = (data.output?.images ?? []).filter((image) => image?.filename)
        if (!images.length) return
        const bucket = earlyByNode.get(nodeId) ?? []
        const offset = input.outputNodes
          .slice(0, nodeIndex)
          .reduce((sum, id) => sum + (earlyByNode.get(id)?.length ?? 0), 0)
        images.forEach((image, position) => {
          handlers.onImage?.(image, offset + bucket.length + position)
        })
        earlyByNode.set(nodeId, [...bucket, ...images])
      } else if (event.type === 'execution_error') {
        if (!promptId || data.prompt_id === promptId) {
          socketError = data.exception_message || this.translator.t('workspace.errors.executionFailed')
        }
      }
    })

    const offAbort = input.signal.onAbort(() => {
      void callBridge((target) => target.comfyDisconnect(clientId)).catch(() => undefined)
    })

    try {
      await callBridge((target) => target.comfyConfigure(endpoint))
      await callBridge((target) => target.comfyConnect(endpoint, clientId))
      if (input.signal.aborted) throw this.cancelled()
      const queued = await callBridge((target) => target.comfyQueue(endpoint, input.workflow, clientId))
      promptId = queued.promptId
      handlers.onQueued?.(promptId)
      handlers.onProgress?.({ overall: 2, value: 0, max: 0 })
      const entry = await this.waitForHistory(endpoint, promptId, input.signal, () => socketError)
      const images = this.collectImages(entry, input.outputNodes)
      if (!images.length) throw new Error(this.translator.t('workspace.errors.noImages'))
      handlers.onProgress?.({ overall: 100, value: 0, max: 0 })
      return { images, promptId }
    } catch (error) {
      if (input.signal.aborted) throw this.cancelled()
      throw toDesktopError(error, 'unknown')
    } finally {
      offAbort()
      offEvent?.()
      void callBridge((target) => target.comfyDisconnect(clientId)).catch(() => undefined)
    }
  }

  async stop(endpoint: string, promptId: string): Promise<void> {
    try {
      await callBridge((target) => target.comfyStop(endpoint, promptId))
    } catch {
      // 停止失败不影响本地取消
    }
  }

  private cancelled(): DesktopError {
    return new DesktopError('generation-cancelled', this.translator.t('workspace.errors.cancelled'))
  }

  private collectImages(entry: ComfyHistoryEntry, outputNodes: string[]): ComfyImageRef[] {
    const images: ComfyImageRef[] = []
    for (const nodeId of outputNodes) {
      for (const image of entry.outputs?.[nodeId]?.images ?? []) {
        if (image?.filename) images.push(image)
      }
    }
    return images
  }

  private async waitForHistory(
    endpoint: string,
    promptId: string,
    signal: ComfyRunInput['signal'],
    readSocketError: () => string,
  ): Promise<ComfyHistoryEntry> {
    const deadline = Date.now() + HISTORY_DEADLINE_MS
    let failures = 0

    while (Date.now() < deadline) {
      if (signal.aborted) throw this.cancelled()
      const socketError = readSocketError()
      if (socketError) throw new Error(socketError)

      let payload: Record<string, ComfyHistoryEntry> | null = null
      try {
        payload = await callBridge((bridge) => bridge.comfyHistory(endpoint, promptId)) as Record<
          string,
          ComfyHistoryEntry
        > | null
        failures = 0
      } catch {
        failures += 1
        if (failures >= 3) {
          throw new Error(this.translator.t('workspace.errors.historyFailed', { status: 0 }))
        }
      }

      const entry = payload?.[promptId]
      if (entry) {
        if (entry.status?.status_str === 'error') {
          const detail = entry.status.messages?.find((item) => item[0] === 'execution_error')?.[1]
          const detailMessage =
            typeof detail?.exception_message === 'string' ? detail.exception_message : ''
          throw new Error(detailMessage || this.translator.t('workspace.errors.executionFailed'))
        }
        if (entry.outputs && Object.keys(entry.outputs).length) return entry
        if (entry.status?.completed) throw new Error(this.translator.t('workspace.errors.noImages'))
      }

      await this.sleep(HISTORY_POLL_MS, signal)
    }

    throw new Error(this.translator.t('workspace.errors.timeout'))
  }

  private sleep(ms: number, signal: ComfyRunInput['signal']): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(this.cancelled())
        return
      }
      const timer = setTimeout(() => {
        off()
        resolve()
      }, ms)
      const off = signal.onAbort(() => {
        clearTimeout(timer)
        reject(this.cancelled())
      })
    })
  }
}