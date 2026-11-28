// 运行时公开入口：根服务、账号作用域与扩展宿主。
// ui 只能从这里导入，不得直接引用 runtime 内部文件。
export { accountManager, AccountManager } from './account'
export type { AccountFactories, AccountScope, AccountServices } from './account'
export { authService, authStore } from './services/auth'
export type { AuthState } from './services/auth'
export { prefsService, prefsStore } from './services/prefs'
export { themeStyleStore } from './services/theme'
export type { DesktopLocale, DesktopLocaleOption } from './services/i18n'
export { applyDesktopLocale, desktopLocaleOptions, i18nService, localeStore, translate, useLocale } from './services/i18n'
export type { NotifyTone } from '@client-core'
export { notifyService, showToast, toastStore } from './services/notify'
export { platformService } from './services/platform'
export { filesService } from './services/files'
export { SLOT_NAMES, slotsService } from './services/slots'
export type {
  SlotContribution,
  SlotName,
  SlotRegistration,
  SettingsSectionContribution,
  SettingsSectionRegistration,
} from './services/slots'
export { commandsService } from './services/commands'
export type { CommandContribution } from './services/commands'
export { SHELL_REGIONS, DEFAULT_SHELL_ID, shellsService } from './services/shells'
export type { ShellContribution, ShellRegion, ShellRegistration } from './services/shells'
export { PluginService } from './services/plugins'
export type {
  PluginApi,
  PluginError,
  PluginRuntimeStatus,
  PluginSummary,
  PluginWorkspaceSnapshot,
} from './services/plugins'
export { applyTheme, initTheme, setTheme, themeStyles, useThemeStyle } from './services/theme'
export type { ThemeStyle } from './services/theme'
export { applyFontSize, initFontSize, setFontSize, currentFontSize, useFontSize } from './services/font-size'
export { createStore, useStore } from './store'

import { accountManager } from './account'
import { authService } from './services/auth'
import { commandsService } from './services/commands'
import { filesService } from './services/files'
import { i18nService } from './services/i18n'
import { notifyService } from './services/notify'
import { platformService } from './services/platform'
import { PluginService } from './services/plugins'
import { prefsService } from './services/prefs'
import { shellsService } from './services/shells'
import { slotsService } from './services/slots'

/** 根服务集合：跨账号存活，账号数据由 accountManager 按登录态装配 */
export const pluginService = new PluginService(
  platformService,
  prefsService,
  notifyService,
  filesService,
  accountManager,
  slotsService,
  commandsService,
  shellsService,
  i18nService,
  authService,
)

accountManager.bindAuth(authService)