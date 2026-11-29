import type { DesktopPrefs, KeyValueStore } from '@core'
import { lastSessionKey, lastWorkspaceKey, normalizePrefs } from '@core'
import { desktopStorage } from '../adapters/storage/local-storage'
import { createStore, type Store } from '../store'

export const PREFS_KEY = 'sf.desktop.prefs'
export const LOCALE_KEY = 'locale'
export const COMFY_ENDPOINT_KEY = 'spaceforge.workspace.comfyEndpoint'
export const RAIL_WIDTH_KEY = 'spaceforge.workspace.railWidth'
export const RAIL_WIDTH_DEFAULT = 292
export const RAIL_WIDTH_MIN = 232
export const RAIL_WIDTH_MAX = 460

export function clampRailWidth(width: number): number {
  return Math.min(RAIL_WIDTH_MAX, Math.max(RAIL_WIDTH_MIN, Math.round(width)))
}

export { lastSessionKey, lastWorkspaceKey }

/** 根偏好：restoreLastSession/autoProbe 沿用旧键，plugins 为 1051 新增字段 */
export class PrefsService {
  readonly store: Store<DesktopPrefs>

  constructor(private readonly storage: KeyValueStore = desktopStorage) {
    this.store = createStore(normalizePrefs(this.storage.get(PREFS_KEY)))
  }

  get state(): DesktopPrefs {
    return this.store.get()
  }

  update(patch: Partial<DesktopPrefs>): void {
    const next = { ...this.state, ...patch }
    this.store.set(next)
    try {
      this.storage.set(PREFS_KEY, this.snapshot(next))
    } catch {
      // 写入失败时偏好仅当前会话生效
    }
  }

  updatePlugins(patch: Partial<DesktopPrefs['plugins']>): void {
    this.update({ plugins: { ...this.state.plugins, ...patch } })
  }

  pluginValues(pluginId: string): Record<string, unknown> {
    return { ...(this.state.plugins.values[pluginId] ?? {}) }
  }

  readPluginValue(pluginId: string, key: string): unknown {
    return this.state.plugins.values[pluginId]?.[key]
  }

  /** 扩展偏好按 id 命名空间保存；undefined 表示删除该键 */
  writePluginValue(pluginId: string, key: string, value: unknown): void {
    const current = this.state.plugins.values[pluginId] ?? {}
    const next = { ...current }
    if (value === undefined) delete next[key]
    else next[key] = value
    this.updatePlugins({ values: { ...this.state.plugins.values, [pluginId]: next } })
  }

  private snapshot(state: DesktopPrefs): DesktopPrefs {
    return {
      restoreLastSession: state.restoreLastSession,
      autoProbe: state.autoProbe,
      fontSize: state.fontSize,
      uiFontSize: state.uiFontSize,
      plugins: {
        enabled: [...state.plugins.enabled],
        activeShell: state.plugins.activeShell,
        values: Object.fromEntries(
          Object.entries(state.plugins.values).map(([id, entry]) => [id, { ...entry }]),
        ),
      },
    }
  }

  readLastSession(userId: string): string | null {
    if (!this.state.restoreLastSession) return null
    try {
      return this.storage.get<string>(lastSessionKey(userId))
    } catch {
      return null
    }
  }

  writeLastSession(userId: string, sessionId: string | null): void {
    try {
      if (sessionId) this.storage.set(lastSessionKey(userId), sessionId)
      else this.storage.remove(lastSessionKey(userId))
    } catch {
      // 偏好写入失败不影响会话本身
    }
  }

  readLastWorkspace(userId: string): string | null {
    try {
      return this.storage.get<string>(lastWorkspaceKey(userId))
    } catch {
      return null
    }
  }

  writeLastWorkspace(userId: string, workspaceId: string | null): void {
    try {
      if (workspaceId) this.storage.set(lastWorkspaceKey(userId), workspaceId)
      else this.storage.remove(lastWorkspaceKey(userId))
    } catch {
      // 偏好写入失败不影响工作区本身
    }
  }

  readLocale(): string | null {
    try {
      return this.storage.get<string>(LOCALE_KEY)
    } catch {
      return null
    }
  }

  writeLocale(locale: string): void {
    try {
      this.storage.set(LOCALE_KEY, locale)
    } catch {
      // 偏好写入失败时仅本次运行生效
    }
  }

  readComfyEndpoint(): string {
    try {
      return this.storage.get<string>(COMFY_ENDPOINT_KEY) ?? ''
    } catch {
      return ''
    }
  }

  writeComfyEndpoint(endpoint: string | null): void {
    try {
      if (endpoint) this.storage.set(COMFY_ENDPOINT_KEY, endpoint)
      else this.storage.remove(COMFY_ENDPOINT_KEY)
    } catch {
      // 隐私模式下不可写时，配置退化为当前会话有效
    }
  }

  readRailWidth(): number {
    try {
      const stored = Number(this.storage.get<number | string>(RAIL_WIDTH_KEY))
      return Number.isFinite(stored) && stored > 0 ? clampRailWidth(stored) : RAIL_WIDTH_DEFAULT
    } catch {
      return RAIL_WIDTH_DEFAULT
    }
  }

  writeRailWidth(width: number): void {
    try {
      this.storage.set(RAIL_WIDTH_KEY, clampRailWidth(width))
    } catch {
      // 写入失败时宽度仅当前会话生效
    }
  }
}

export const prefsService = new PrefsService()
export const prefsStore = prefsService.store

export function updatePrefs(patch: Partial<DesktopPrefs>): void {
  prefsService.update(patch)
}

export function readLastSession(userId: string): string | null {
  return prefsService.readLastSession(userId)
}

export function writeLastSession(userId: string, sessionId: string | null): void {
  prefsService.writeLastSession(userId, sessionId)
}

export function readLastWorkspace(userId: string): string | null {
  return prefsService.readLastWorkspace(userId)
}

export function writeLastWorkspace(userId: string, workspaceId: string | null): void {
  prefsService.writeLastWorkspace(userId, workspaceId)
}

export function readRailWidth(): number {
  return prefsService.readRailWidth()
}

export function writeRailWidth(width: number): void {
  prefsService.writeRailWidth(width)
}