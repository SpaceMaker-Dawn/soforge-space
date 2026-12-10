import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1093 I-05：规划/清单卡词条的六语契约。
 *
 * 键集合必须六语一致（少一条即 `t()` 回退中文，等于界面混语）；
 * 占位符沿用 `interpolate` 的单花括号口径（`{done}/{total}`），双花括号会把花括号原样漏到界面。
 */

const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE'] as const
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function workspaceOf(locale: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/locales', locale, 'workspace.json'), 'utf8'),
  ) as Record<string, unknown>
}

function flatten(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return prefix ? [prefix] : []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  )
}

function leaf(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, value)
}

describe('1093 I-05 规划/清单词条六语齐备', () => {
  const files = new Map<string, Record<string, unknown>>(LOCALES.map((locale) => [locale, workspaceOf(locale)]))

  test('plan/todo 键集合六语一致，且没有空词条', () => {
    const baseline = ['plan', 'todo'].flatMap((area) => flatten(files.get('zh-CN')![area], area)).sort()
    expect(baseline.length).toBeGreaterThan(20)
    for (const locale of LOCALES) {
      const keys = ['plan', 'todo'].flatMap((area) => flatten(files.get(locale)![area], area)).sort()
      expect(keys, `${locale} 的 plan/todo 键集合与 zh-CN 不一致`).toEqual(baseline)
      for (const key of keys) {
        const text = leaf(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect(text, `${locale} 的 ${key} 为空`).not.toBe('')
      }
    }
  })

  test('清单计数占位符用单花括号（与 interpolate 口径一致）', () => {
    for (const locale of LOCALES) {
      const count = leaf(files.get(locale)!, 'todo.count') as string
      expect(typeof count, `${locale} 缺 todo.count`).toBe('string')
      expect(count).toContain('{done}')
      expect(count).toContain('{total}')
      expect(count).not.toContain('{{')
    }
  })

  test('zh-CN 三相位与文档提示措辞锁定', () => {
    const zh = files.get('zh-CN')!
    expect(leaf(zh, 'plan.chip.planning')).toBe('规划中')
    expect(leaf(zh, 'plan.chip.review')).toBe('待评审')
    expect(leaf(zh, 'plan.chip.locked')).toBe('已批准')
    expect(leaf(zh, 'plan.titleMissing')).toContain('缺少标题')
    expect(leaf(zh, 'plan.approve')).toBe('批准')
    expect(leaf(zh, 'plan.keepPlanning')).toBe('继续规划')
  })
})
