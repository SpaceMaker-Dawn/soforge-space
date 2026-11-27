import {
  effectiveComfyEndpoint,
  type ComfyEngineConfig,
  type ComfyEngineMode,
  type ComfyEngineOwner,
  type ComfyEnginePhase,
  type ComfyEngineSaveResult,
  type ComfyEngineStatus,
} from '@desktop/shared/engine'
import type { ComfyLinkState } from '@/workspace/types'
import {
  comfyDefaultEndpoint,
  comfyEndpointValue,
  customComfyEndpointValue,
  setComfyEndpoint,
} from '@/workspace/data/config'
import {
  configureComfyEndpoint,
  getEngineConfig,
  getEngineStatus,
  onEngineEvent,
  probeComfyEngine,
  saveEngineConfig as saveEngineConfigApi,
  startComfyEngine,
  stopComfyEngine,
} from '@/services/desktop'
import { createStore, useStore } from '@/runtime/store'

export interface EngineSnapshot {
  state: ComfyLinkState
  phase: ComfyEnginePhase
  mode: ComfyEngineMode
  endpoint: string
  owner: ComfyEngineOwner
  pid: number | null
  latencyMs: number
  checkedAt: number
  message: string
  logTail: string
}

export const engineConfigStore = createStore<ComfyEngineConfig | null>(null)

export const engineStateStore = createStore<EngineSnapshot>({
  state: 'idle',
  phase: 'idle',
  mode: 'attach',
  endpoint: comfyEndpointValue(),
  owner: 'none',
  pid: null,
  latencyMs: 0,
  checkedAt: 0,
  message: '',
  logTail: '',
})

export function useEngineState(): EngineSnapshot {
  return useStore(engineStateStore)
}

let autoStartRequested = false

function patch(next: Partial<EngineSnapshot>): void {
  engineStateStore.set({ ...engineStateStore.get(), ...next })
}

function linkStateOf(phase: ComfyEnginePhase): ComfyLinkState {
  if (phase === 'online') return 'online'
  if (phase === 'idle') return 'idle'
  if (phase === 'offline' || phase === 'error') return 'offline'
  return 'checking'
}

function applyStatus(status: ComfyEngineStatus): void {
  patch({
    phase: status.phase,
    state: linkStateOf(status.phase),
    mode: status.mode,
    endpoint: status.endpoint,
    owner: status.owner,
    pid: status.pid,
    latencyMs: status.latencyMs,
    checkedAt: Date.now(),
    message: status.message,
    logTail: status.logTail,
  })
  if (status.endpoint && status.endpoint !== comfyEndpointValue()) setComfyEndpoint(status.endpoint)
  if (status.phase === 'online' && status.endpoint) {
    void configureComfyEndpoint(status.endpoint).catch(() => undefined)
  }
}

function applyConfigEndpoint(config: ComfyEngineConfig): string {
  const endpoint = effectiveComfyEndpoint(config)
  setComfyEndpoint(endpoint)
  patch({ endpoint, mode: config.mode })
  return endpoint
}

export async function loadEngineConfig(): Promise<ComfyEngineConfig> {
  const config = await getEngineConfig()
  engineConfigStore.set(config)
  return config
}

/**
 * 启动阶段调用：加载主进程配置、把生效端点同步到既有 comfyEndpoint/ComfyBridge，
 * 并在托管 + 自动启动时异步拉起源码进程（不阻塞启动页）。
 */
export async function configureEngine(): Promise<string> {
  let config = await loadEngineConfig()
  if (config.mode === 'attach') {
    const localCustom = customComfyEndpointValue()
    if (localCustom && localCustom !== config.attachEndpoint) {
      config = { ...config, attachEndpoint: localCustom }
      const saved = await saveEngineConfigApi(config)
      config = saved.config
      applyStatus(saved.status)
    }
  }
  engineConfigStore.set(config)
  const endpoint = applyConfigEndpoint(config)
  await configureComfyEndpoint(endpoint)
  try {
    applyStatus(await getEngineStatus())
  } catch {
    // 状态读取失败不阻塞启动；探活会再次刷新
  }
  if (
    config.mode === 'managed' &&
    config.managed.autoStart &&
    !autoStartRequested &&
    engineStateStore.get().phase !== 'starting' &&
    engineStateStore.get().phase !== 'online'
  ) {
    autoStartRequested = true
    void startEngine().catch(() => undefined)
  }
  return endpoint
}

export async function probeEngine(_timeoutMs = 3000): Promise<boolean> {
  patch({ state: 'checking', checkedAt: Date.now(), message: '' })
  try {
    const status = await probeComfyEngine()
    applyStatus(status)
    return status.phase === 'online'
  } catch (error) {
    patch({
      state: 'offline',
      phase: 'error',
      latencyMs: 0,
      checkedAt: Date.now(),
      message: error instanceof Error ? error.message : '探活失败',
    })
    return false
  }
}

export async function startEngine(): Promise<ComfyEngineStatus> {
  patch({ state: 'checking', phase: 'starting', checkedAt: Date.now(), message: '' })
  try {
    const status = await startComfyEngine()
    applyStatus(status)
    return status
  } catch (error) {
    patch({
      state: 'offline',
      phase: 'error',
      checkedAt: Date.now(),
      message: error instanceof Error ? error.message : '引擎启动失败',
    })
    throw error
  }
}

export async function stopEngine(): Promise<ComfyEngineStatus> {
  patch({ phase: 'stopping', state: 'checking' })
  try {
    const status = await stopComfyEngine()
    applyStatus(status)
    return status
  } catch (error) {
    patch({
      phase: 'error',
      state: 'offline',
      message: error instanceof Error ? error.message : '引擎停止失败',
    })
    throw error
  }
}

export async function saveEngine(config: ComfyEngineConfig): Promise<ComfyEngineSaveResult> {
  const result = await saveEngineConfigApi(config)
  engineConfigStore.set(result.config)
  applyConfigEndpoint(result.config)
  applyStatus(result.status)
  autoStartRequested = false
  return result
}

export function bindEngineEvents(): () => void {
  try {
    return onEngineEvent((status) => applyStatus(status))
  } catch {
    return () => undefined
  }
}

export function resetEngine(): void {
  patch({
    state: 'idle',
    phase: 'idle',
    latencyMs: 0,
    checkedAt: 0,
    message: '',
    logTail: '',
    pid: null,
    owner: 'none',
    endpoint: comfyEndpointValue(),
  })
}

export function defaultEngineEndpoint(): string {
  return comfyDefaultEndpoint
}