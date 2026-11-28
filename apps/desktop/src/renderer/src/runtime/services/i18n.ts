import type { AppLocale } from '@desktop/shared/ipc'
import { isAppLocale } from '@desktop/shared/ipc'
import type { Translator } from '@client-core'
import { prefsService } from './prefs'
import { platformService } from './platform'
import { createStore, useStore } from '../store'
import zhCNDesktop from '../../locales/zh-CN/desktop.json'
import zhCNWorkspace from '../../locales/zh-CN/workspace.json'
import zhTWDesktop from '../../locales/zh-TW/desktop.json'
import zhTWWorkspace from '../../locales/zh-TW/workspace.json'
import enUSDesktop from '../../locales/en-US/desktop.json'
import enUSWorkspace from '../../locales/en-US/workspace.json'
import jaJPDesktop from '../../locales/ja-JP/desktop.json'
import jaJPWorkspace from '../../locales/ja-JP/workspace.json'
import koKRDesktop from '../../locales/ko-KR/desktop.json'
import koKRWorkspace from '../../locales/ko-KR/workspace.json'
import deDEDesktop from '../../locales/de-DE/desktop.json'
import deDEWorkspace from '../../locales/de-DE/workspace.json'

export type DesktopLocale = AppLocale

export interface DesktopLocaleOption {
  id: DesktopLocale
  label: string
}

export const desktopLocaleOptions: readonly DesktopLocaleOption[] = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'zh-TW', label: '繁體中文' },
  { id: 'en-US', label: 'English' },
  { id: 'ja-JP', label: '日本語' },
  { id: 'ko-KR', label: '한국어' },
  { id: 'de-DE', label: 'Deutsch' },
]

export const desktopLocaleStorageKey = 'locale'

const htmlLang: Record<DesktopLocale, string> = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-Hant',
  'en-US': 'en',
  'ja-JP': 'ja',
  'ko-KR': 'ko',
  'de-DE': 'de',
}

type LocaleMessages = Record<string, unknown>

function buildLocaleMessages(
  workspace: Record<string, unknown>,
  desktop: Record<string, unknown>,
): LocaleMessages {
  // 工作台词条同时展开到根级，桌面壳词条覆盖同名根键
  return {
    ...workspace,
    ...desktop,
    workspace,
    desktop,
  }
}

const messages: Record<DesktopLocale, LocaleMessages> = {
  'zh-CN': buildLocaleMessages(zhCNWorkspace, zhCNDesktop),
  'zh-TW': buildLocaleMessages(zhTWWorkspace, zhTWDesktop),
  'en-US': buildLocaleMessages(enUSWorkspace, enUSDesktop),
  'ja-JP': buildLocaleMessages(jaJPWorkspace, jaJPDesktop),
  'ko-KR': buildLocaleMessages(koKRWorkspace, koKRDesktop),
  'de-DE': buildLocaleMessages(deDEWorkspace, deDEDesktop),
}

export const localeStore = createStore<DesktopLocale>('zh-CN')

function lookup(source: unknown, path: string[]): unknown {
  let current: unknown = source
  for (const segment of path) {
    if (!current || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

// vue-i18n 用 {'@'} / {'|'} / {'{'} 表示字面量，迁移后需还原
function unescapeLiteral(template: string): string {
  return template.replace(/\{'([^']*)'\}/g, '$1')
}

// 词条里的 `|` 是 vue-i18n 单复数分隔符，按当前语言的 PluralRules 取对应形式
function selectPlural(template: string, locale: DesktopLocale, count: number): string {
  if (!template.includes('|')) return template
  const protectedTemplate = template.replace(/\{'\|'\}/g, '\u0000')
  const forms = protectedTemplate.split('|').map((form) => form.trim())
  if (forms.length < 2) return template
  let index = count === 1 ? 0 : 1
  try {
    const rule = new Intl.PluralRules(htmlLang[locale] ?? locale)
    const categories = rule.resolvedOptions().pluralCategories
    const selected = categories.indexOf(rule.select(count))
    if (selected >= 0) index = selected
  } catch {
    // 环境不支持 Intl.PluralRules 时退回单复数二分
  }
  const picked = forms[Math.min(index, forms.length - 1)] ?? forms[0]
  return picked.replace(/\u0000/g, '|')
}

function pluralCount(params?: Record<string, unknown> | number): number | null {
  if (typeof params === 'number') return params
  if (!params) return null
  const raw = typeof params.count === 'number' ? params.count : params.n
  return typeof raw === 'number' ? raw : null
}

function interpolate(template: string, params?: Record<string, unknown> | number): string {
  const count = pluralCount(params)
  const selected =
    count === null ? template : selectPlural(template, localeStore.get(), count)
  const source = unescapeLiteral(selected)
  if (typeof params === 'number') {
    return source
      .replace(/\{count\}/g, String(params))
      .replace(/\{n\}/g, String(params))
  }
  if (!params) return source
  return source.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  )
}

/** 与 vue-i18n 的查找口径对齐：先根级，再 workspace 命名空间，最后回退 zh-CN */
export function translate(
  key: string,
  countOrNamed?: number | Record<string, unknown>,
  named?: Record<string, unknown>,
): string {
  const locale = localeStore.get()
  const path = key.split('.')
  const candidates = [messages[locale], messages['zh-CN']]
  for (const source of candidates) {
    let value = lookup(source, path)
    if (value === undefined) value = lookup(source.workspace, path)
    if (value === undefined) value = lookup(source.desktop, path)
    if (typeof value === 'string') {
      return interpolate(value, typeof countOrNamed === 'number' ? (named ?? countOrNamed) : countOrNamed)
    }
  }
  return key
}

export function isDesktopLocale(value: string | null | undefined): value is DesktopLocale {
  return isAppLocale(value)
}

export function readDesktopLocale(): DesktopLocale {
  const value = prefsService.readLocale()
  return isDesktopLocale(value) ? value : 'zh-CN'
}

export function applyDesktopLocale(locale: DesktopLocale): void {
  localeStore.set(locale)
  document.documentElement.lang = htmlLang[locale]
  platformService.setLocale(locale)
  prefsService.writeLocale(locale)
}

export function useLocale(): DesktopLocale {
  return useStore(localeStore)
}

/** 根服务：当前语言、切换与词条 */
export class I18nService implements Translator {
  readonly options = desktopLocaleOptions

  locale(): string {
    return localeStore.get()
  }

  t(key: string, params?: Record<string, unknown>): string {
    return translate(key, params)
  }

  setLocale(locale: DesktopLocale): void {
    applyDesktopLocale(locale)
  }

  readLocale(): DesktopLocale {
    return readDesktopLocale()
  }
}

export const i18nService = new I18nService()