export interface PluginPrefs {
  enabled: string[]
  activeShell: string
  /** 扩展自己的键值偏好，按扩展 id 隔离；只保存可 JSON 序列化的值 */
  values: Record<string, Record<string, unknown>>
}

/** 会话正文与提示词输入框的字号档位；只存枚举，不存像素值。 */
export type FontSize = 'small' | 'medium' | 'large'

export const FONT_SIZES: readonly FontSize[] = ['small', 'medium', 'large']

export const DEFAULT_FONT_SIZE: FontSize = 'small'

/** 缺失、旧数据与非法值一律回落「小」。 */
export function normalizeFontSize(value: unknown): FontSize {
  return value === 'medium' || value === 'large' ? value : DEFAULT_FONT_SIZE
}

export interface DesktopPrefs {
  restoreLastSession: boolean
  autoProbe: boolean
  /** 1062 新增：默认「小」，只影响会话正文与输入框 */
  fontSize: FontSize
  plugins: PluginPrefs
}

export const DEFAULT_PREFS: DesktopPrefs = {
  restoreLastSession: true,
  autoProbe: true,
  fontSize: DEFAULT_FONT_SIZE,
  plugins: { enabled: [], activeShell: 'default', values: {} },
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))]
}

function pluginValues(value: unknown): Record<string, Record<string, unknown>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, Record<string, unknown>> = {}
  for (const [pluginId, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!pluginId || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    result[pluginId] = { ...(entry as Record<string, unknown>) }
  }
  return result
}

/** 旧版偏好没有 plugins / fontSize 字段；读取时补默认值，未知字段忽略 */
export function normalizePrefs(raw: unknown): DesktopPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS, plugins: { ...DEFAULT_PREFS.plugins, values: {} } }
  const value = raw as {
    restoreLastSession?: unknown
    autoProbe?: unknown
    fontSize?: unknown
    plugins?: { enabled?: unknown; activeShell?: unknown; values?: unknown }
  }
  return {
    restoreLastSession: value.restoreLastSession !== false,
    autoProbe: value.autoProbe !== false,
    fontSize: normalizeFontSize(value.fontSize),
    plugins: {
      enabled: stringArray(value.plugins?.enabled),
      activeShell:
        typeof value.plugins?.activeShell === 'string' && value.plugins.activeShell
          ? value.plugins.activeShell
          : 'default',
      values: pluginValues(value.plugins?.values),
    },
  }
}

export function lastSessionKey(userId: string): string {
  return `sf.desktop.lastSession.${userId}`
}

export function lastWorkspaceKey(userId: string): string {
  return `sf.desktop.lastWorkspace.${userId}`
}
