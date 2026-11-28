import {
  archiveImageRatios,
  normalizeComfyEndpoint,
  ratioOptions,
  workspaceModes,
} from '@core'
import { prefsService } from '@/runtime/services/prefs'
import { createStore, useStore } from '@/runtime/store'

export { archiveImageRatios, normalizeComfyEndpoint, ratioOptions, workspaceModes }

// 桌面由主进程直连 ComfyUI，没有页面同源代理。默认值取统一配置注入，
// 其次构建期 VITE_COMFYUI_LOCAL_URL，最后回落本机 8188。
const COMFY_FALLBACK_ENDPOINT = 'http://127.0.0.1:8188'
export const comfyDefaultEndpoint = (
  window.sfConfig?.comfy.endpoint?.trim() ||
  (import.meta.env.VITE_COMFYUI_LOCAL_URL as string | undefined)?.trim() ||
  COMFY_FALLBACK_ENDPOINT
).replace(/\/+$/, '')

function readStoredEndpoint(): string {
  const raw = prefsService.readComfyEndpoint()
  return raw ? normalizeComfyEndpoint(raw) ?? '' : ''
}

export const comfyEndpointStore = createStore(readStoredEndpoint())

export function customComfyEndpointValue(): string {
  return comfyEndpointStore.get()
}

export function comfyEndpointValue(): string {
  return comfyEndpointStore.get() || comfyDefaultEndpoint
}

export function useComfyEndpoint(): string {
  return useStore(comfyEndpointStore) || comfyDefaultEndpoint
}

export function setComfyEndpoint(input: string): boolean {
  const normalized = normalizeComfyEndpoint(input)
  if (normalized === null) return false
  comfyEndpointStore.set(normalized)
  prefsService.writeComfyEndpoint(normalized || null)
  return true
}