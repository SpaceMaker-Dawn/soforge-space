import type { KeyValueStore } from '@core'
import {
  defaultPromptPresets,
  normalizePromptPreset,
  normalizePromptPresets,
  resolvePromptPresets,
  type PromptPreset,
  type ResolvedPromptPresets,
} from '@desktop/shared/workspace'
import { desktopStorage } from '@/runtime/adapters/storage/local-storage'
import { createStore, useStore, type Store } from '@/runtime/store'

export const PROMPT_PRESETS_KEY_PREFIX = 'sf.desktop.promptPresets'

function presetsKey(userId: string): string {
  return `${PROMPT_PRESETS_KEY_PREFIX}.${userId}`
}

/** 预设提示词按账号存放在本地偏好；管理页与智能体运行共享同一份只读快照。 */
export class PromptPresetService {
  readonly store: Store<PromptPreset[]>
  private loadedUser = ''

  constructor(private readonly storage: KeyValueStore = desktopStorage) {
    this.store = createStore(defaultPromptPresets())
  }

  load(userId: string): PromptPreset[] {
    this.loadedUser = userId
    const stored = userId ? this.storage.get<unknown>(presetsKey(userId)) : null
    const next = normalizePromptPresets(stored)
    this.store.set(next)
    return next
  }

  save(userId: string, preset: PromptPreset): PromptPreset[] {
    if (!userId) throw new Error('请先登录后再保存预设提示词')
    this.ensureLoaded(userId)
    const normalized = normalizePromptPreset(preset)
    if (!normalized) throw new Error('预设提示词不合法')
    const current = this.store.get()
    const index = current.findIndex((item) => item.id === normalized.id)
    const nextPreset = { ...normalized, updatedAt: Date.now() }
    const next = index >= 0
      ? current.map((item, itemIndex) => (itemIndex === index ? nextPreset : item))
      : [...current, nextPreset]
    this.persist(userId, next)
    return next
  }

  remove(userId: string, presetId: string): PromptPreset[] {
    if (!userId) throw new Error('请先登录后再删除预设提示词')
    this.ensureLoaded(userId)
    const current = this.store.get()
    const target = current.find((item) => item.id === presetId)
    if (!target) return current
    if (target.builtin) throw new Error('内置预设不可删除，可停用或编辑')
    const next = current.filter((item) => item.id !== presetId)
    this.persist(userId, next)
    return next
  }

  reset(userId: string): PromptPreset[] {
    if (!userId) throw new Error('请先登录后再恢复默认预设')
    const next = defaultPromptPresets()
    this.persist(userId, next)
    return next
  }

  resolve(text: string): ResolvedPromptPresets {
    return resolvePromptPresets(text, this.store.get())
  }

  private ensureLoaded(userId: string): void {
    if (this.loadedUser !== userId) this.load(userId)
  }

  private persist(userId: string, next: PromptPreset[]): void {
    this.loadedUser = userId
    this.store.set(next)
    this.storage.set(presetsKey(userId), next)
  }
}

export const promptPresetService = new PromptPresetService()

export function usePromptPresets(): PromptPreset[] {
  return useStore(promptPresetService.store)
}

export function loadPromptPresets(userId: string): PromptPreset[] {
  return promptPresetService.load(userId)
}

export function savePromptPreset(userId: string, preset: PromptPreset): PromptPreset[] {
  return promptPresetService.save(userId, preset)
}

export function removePromptPreset(userId: string, presetId: string): PromptPreset[] {
  return promptPresetService.remove(userId, presetId)
}

export function resetPromptPresets(userId: string): PromptPreset[] {
  return promptPresetService.reset(userId)
}

export function resolveCurrentPromptPresets(text: string): ResolvedPromptPresets {
  return promptPresetService.resolve(text)
}
