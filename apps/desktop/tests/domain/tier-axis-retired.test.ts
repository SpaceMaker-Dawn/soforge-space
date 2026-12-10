import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1093 I-06（D-08=A）：档位轴退场的结构性护栏。
 *
 * 档位轴（`ProductModeId` 那一族）与旧静态计划路径已整体删除；本用例替换 1090 I-02 的
 * `product-mode.test.ts`，把「生产命中 0 / 包已退场 / 词条已删」钉成可重复执行的判据
 * （D 段复算期望：MODE_AGENT_IDS、stepsByMode、AgentStepsByMode、resolveRunTier、planOf(、
 * deriveSessionTier、tierOfInputForm 的生产命中为 0；`SettingsModesPanel` 为 0）。
 *
 * 判据只看**代码**：注释与历史说明允许保留（用户口径），因此先剥注释再匹配。
 * 扫描根显式列在 `SCAN_ROOTS`，新增目录不会被静默漏掉，也不会扫到 node_modules。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

const SCAN_ROOTS = ['packages', 'host/src', 'core', 'ui', 'apps/desktop/src']
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite', 'test', 'tests'])

const RETIRED = [
  'PRODUCT_MODES',
  'MODE_AGENT_IDS',
  'INPUT_FORM_TIERS',
  'tierOfInputForm',
  'resolveLlmSlot',
  'AgentStepsByMode',
  'composeTieredPreset',
  'resolveRunTier',
  'createMinimalPlan',
  'MINIMAL_TOOL_REF',
  'deriveSessionTier',
  'sessionLockCarrier',
  'stepsByMode',
  'ProductModeId',
  'SettingsModesPanel',
  'legacyGate',
  'legacyPlan',
] as const

function codeOnly(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

function rel(file: string): string {
  return file.slice(ROOT.length + 1).split(sep).join('/')
}

describe('1093 I-06 档位轴退场：生产代码零命中', () => {
  test('档位/静态计划符号不再出现在扫描根的生产代码里', () => {
    const hits: string[] = []
    for (const dir of SCAN_ROOTS) {
      const root = join(ROOT, dir)
      if (!existsSync(root)) continue
      for (const file of sourceFiles(root)) {
        const code = codeOnly(readFileSync(file, 'utf8'))
        for (const name of RETIRED) {
          if (new RegExp(`\\b${name}\\b`).test(code)) hits.push(`${rel(file)} [${name}]`)
        }
      }
    }
    expect(hits).toEqual([])
  })

  test('依赖矩阵里没有第二个档位词表：harness-mode 包与依赖已删除', () => {
    expect(existsSync(join(ROOT, 'packages/harness-mode'))).toBe(false)
    for (const manifest of ['package.json', 'packages/harness-agent/package.json', 'packages/harness-domain/package.json', 'apps/desktop/package.json']) {
      const text = readFileSync(join(ROOT, manifest), 'utf8')
      expect(text, `${manifest} 仍引用 harness-mode`).not.toContain('harness-mode')
    }
  })

  test('六语词条不再有 productModes 段', () => {
    for (const locale of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']) {
      const desktop = JSON.parse(
        readFileSync(join(ROOT, `apps/desktop/src/renderer/src/locales/${locale}/desktop.json`), 'utf8'),
      ) as Record<string, unknown>
      expect(desktop.productModes, `${locale} 仍有 productModes`).toBeUndefined()
    }
  })
})
