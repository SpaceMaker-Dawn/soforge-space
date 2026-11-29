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

/** 界面整体缩放档位，与 FontSize 同域；只存枚举，不存倍率。 */
export type UiFontSize = FontSize

export const UI_FONT_SCALES: Record<UiFontSize, number> = {
  small: 0.9,
  medium: 1,
  large: 1.1,
}

export const DEFAULT_UI_FONT_SIZE: UiFontSize = 'medium'

/** 缺失、旧数据与非法值一律回落「中」= 100%，保证升级后视觉不变。 */
export function normalizeUiFontSize(value: unknown): UiFontSize {
  return value === 'small' || value === 'large' ? value : DEFAULT_UI_FONT_SIZE
}

export interface DesktopPrefs {
  restoreLastSession: boolean
  autoProbe: boolean
  /** 1062 新增：默认「小」，只影响会话正文与输入框 */
  fontSize: FontSize
  /** 1077 新增：默认「中」= 100%，缩放除会话外的全部界面 */
  uiFontSize: UiFontSize
  plugins: PluginPrefs
}

export const DEFAULT_PREFS: DesktopPrefs = {
  restoreLastSession: true,
  autoProbe: true,
  fontSize: DEFAULT_FONT_SIZE,
  uiFontSize: DEFAULT_UI_FONT_SIZE,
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

/** 旧版偏好没有 plugins / fontSize / uiFontSize 字段；读取时补默认值，未知字段忽略 */
export function normalizePrefs(raw: unknown): DesktopPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS, plugins: { ...DEFAULT_PREFS.plugins, values: {} } }
  const value = raw as {
    restoreLastSession?: unknown
    autoProbe?: unknown
    fontSize?: unknown
    uiFontSize?: unknown
    plugins?: { enabled?: unknown; activeShell?: unknown; values?: unknown }
  }
  return {
    restoreLastSession: value.restoreLastSession !== false,
    autoProbe: value.autoProbe !== false,
    fontSize: normalizeFontSize(value.fontSize),
    uiFontSize: normalizeUiFontSize(value.uiFontSize),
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
