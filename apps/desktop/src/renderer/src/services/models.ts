import type {
  LlmProbeResult,
  ModelConnectionInput,
  ModelProbeRequest,
  ModelState,
} from '@desktop/shared/ipc'
import { createStore, useStore } from '@/runtime/store'
import { sfConfig } from '@/runtime/services/app-config'
import {
  activateModelConnection,
  deleteModelConnection,
  hasDesktopBridge,
  listModelConnections,
  probeModelConnection,
  saveModelConnection,
} from '@/services/desktop'

export type ModelsStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

export interface ModelsSnapshot {
  state: ModelState
  status: ModelsStatus
}

/** 无宿主或尚未加载时的回落：沿用统一配置下发的只读模型名。 */
export function fallbackModelState(): ModelState {
  const model = sfConfig()?.llm.model?.trim() ?? ''
  return {
    connections: [],
    activeId: null,
    persisted: false,
    effective: model
      ? { source: 'config', model, connectionId: null, connectionName: null }
      : { source: 'none', model: null, connectionId: null, connectionName: null },
  }
}

export const modelsStore = createStore<ModelsSnapshot>({
  state: fallbackModelState(),
  status: 'idle',
})

export function useModels(): ModelsSnapshot {
  return useStore(modelsStore)
}

let loadPromise: Promise<void> | null = null

export function ensureModelsLoaded(force = false): Promise<void> {
  const current = modelsStore.get()
  if (!hasDesktopBridge()) {
    if (current.status !== 'unavailable') {
      modelsStore.set({ ...current, status: 'unavailable' })
    }
    return Promise.resolve()
  }
  if (!force && (current.status === 'ready' || current.status === 'loading')) {
    return loadPromise ?? Promise.resolve()
  }
  modelsStore.set({ ...current, status: 'loading' })
  loadPromise = listModelConnections()
    .then((state) => {
      modelsStore.set({ state, status: 'ready' })
    })
    .catch(() => {
      const latest = modelsStore.get()
      modelsStore.set({ ...latest, status: 'error' })
    })
    .finally(() => {
      loadPromise = null
    })
  return loadPromise
}

function applyState(state: ModelState): ModelState {
  modelsStore.set({ state, status: 'ready' })
  return state
}

export async function saveModel(input: ModelConnectionInput): Promise<ModelState> {
  return applyState(await saveModelConnection(input))
}

export async function deleteModel(id: string): Promise<ModelState> {
  return applyState(await deleteModelConnection(id))
}

export async function activateModel(id: string | null): Promise<ModelState> {
  return applyState(await activateModelConnection(id))
}

export function probeModel(request: ModelProbeRequest): Promise<LlmProbeResult> {
  return probeModelConnection(request)
}
