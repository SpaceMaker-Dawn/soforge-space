import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1089 Q-02：界面术语全量改口的词条门禁——六语必须同键同数，
 * 且「分析模式 / 极简模式」两枚新词条齐备、历史 `agents.form.extract` 退出界面。
 */

const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE'] as const
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const localeDir = (locale: string) => join(ROOT, 'apps/desktop/src/renderer/src/locales', locale)

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
}

function flatten(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return prefix ? [prefix] : []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  )
}

function dig(value: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, value)
}

describe('1089 模式词条六语齐备', () => {
  const files = new Map<string, Record<string, unknown>>(
    LOCALES.map((locale) => [locale, readJson(join(localeDir(locale), 'desktop.json'))]),
  )

  test('六语 desktop.json 键集合与数量一致', () => {
    const baseline = flatten(files.get('zh-CN')!).sort()
    expect(baseline.length).toBeGreaterThan(800)
    for (const locale of LOCALES) {
      const keys = flatten(files.get(locale)!).sort()
      expect(keys, `${locale} 键数与 zh-CN 不一致`).toEqual(baseline)
    }
  })

  test('模式名与分析/创作/极简三态说明齐全且非空', () => {
    for (const locale of LOCALES) {
      for (const key of ['agents.form.analyze', 'agents.form.create', 'agents.form.minimal']) {
        const text = dig(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      for (const key of ['agents.formHint.analyze', 'agents.formHint.create', 'agents.formHint.minimal']) {
        const text = dig(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      for (const key of ['agents.minimal.organize', 'agents.minimal.organizeTitle', 'agents.minimal.toolTitle']) {
        expect(typeof dig(files.get(locale)!, key), `${locale} 缺 ${key}`).toBe('string')
      }
    }
  })

  test('Q-02 口径：zh-CN 叫「分析模式」，en 叫 Analysis mode，历史 extract 退出界面', () => {
    expect(dig(files.get('zh-CN')!, 'agents.form.analyze')).toBe('分析模式')
    expect(dig(files.get('zh-CN')!, 'agents.form.minimal')).toBe('极简模式')
    expect(dig(files.get('zh-TW')!, 'agents.form.analyze')).toBe('分析模式')
    expect(dig(files.get('en-US')!, 'agents.form.analyze')).toBe('Analysis mode')
    expect(dig(files.get('en-US')!, 'agents.form.minimal')).toBe('Minimal mode')
    expect(dig(files.get('ja-JP')!, 'agents.form.analyze')).toBe('分析モード')
    expect(dig(files.get('ko-KR')!, 'agents.form.analyze')).toBe('분석 모드')
    expect(dig(files.get('de-DE')!, 'agents.form.analyze')).toBe('Analysemodus')
    for (const locale of LOCALES) {
      expect(dig(files.get(locale)!, 'agents.form.extract'), `${locale} 仍在用 extract 词条`).toBeUndefined()
    }
  })
})

/**
 * 1089 第三批（B4）：zh-TW 的极简说明原本是简体「不经智能体」。
 * 只钉本批改动过的区域（模式名 / 三态说明 / agents.minimal.* / workspace.draft.*），
 * 口径是「繁简异形单字」黑名单——命中即视为泄漏；不做全量繁体验证（那是 1080 的存量面）。
 */
describe('1089 B4：zh-TW 模式区不混入简体字形', () => {
  const SIMPLIFIED_ONLY_GLYPHS = [
    '经', '过', '于', '与', '确', '认', '档', '据', '关', '联', '简', '单', '图', '后', '个',
    '为', '说', '请', '运', '动', '变', '让', '从', '会', '线', '产', '亲', '启', '删', '复',
    '准', '滤', '离', '集', '频', '徽', '标', '势', '实', '举', '久', '及', '泛', '略', '域',
  ]

  function entries(value: unknown, prefix = ''): Array<[string, unknown]> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return prefix ? [[prefix, value]] : []
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      entries(child, prefix ? `${prefix}.${key}` : key),
    )
  }

  const desktop = readJson(join(localeDir('zh-TW'), 'desktop.json'))
  const workspace = readJson(join(localeDir('zh-TW'), 'workspace.json'))
  const areas: Array<[string, unknown]> = [
    ['agents.form', dig(desktop, 'agents.form')],
    ['agents.formHint', dig(desktop, 'agents.formHint')],
    ['agents.minimal', dig(desktop, 'agents.minimal')],
    ['workspace.draft', dig(workspace, 'draft')],
  ]

  test('逐条扫描本批改动区域的字符串值', () => {
    let checked = 0
    for (const [area, value] of areas) {
      expect(value, `${area} 区域不存在`).toBeTypeOf('object')
      for (const [key, leaf] of entries(value, area)) {
        if (typeof leaf !== 'string') continue
        checked += 1
        const hits = SIMPLIFIED_ONLY_GLYPHS.filter((glyph) => leaf.includes(glyph))
        expect(hits, `${key} 含简体字形：${leaf}`).toEqual([])
      }
    }
    // 断言扫描面本身没有缩水（模式 3 + 说明 3 + minimal 3 + 草稿 30+）
    expect(checked).toBeGreaterThan(30)
  })

  test('原报的那一条仍走繁体字形（1090 I-06 只改了值，字形口径不变）', () => {
    expect(dig(desktop, 'agents.formHint.minimal')).toBe('經智能代理單步出圖，選工具即確認')
  })
})
/**
 * 1089 第二批（O-A）：确认卡标题不再是硬编码英文。
 * 第五批收口：措辞按 O-E 定稿（卡片头是「草稿」这件事，不是「整理」这个动作，且不与模式名「分析模式」冲撞）；
 * O-M 把失败态标题也收进词条；O-I 补完 zh-CN/zh-TW 的 `toasts.syncUnavailable`（1080 存量漂移）后，
 * 六语键集合一致**成为契约**——上一批把「唯一差异」钉死的断言随之作废（缺口已闭，钉差异等于钉 bug）。
 */
describe('1089 O-A/O-E/O-M/O-I：草稿词条六语齐备且键集合一致', () => {
  const workspace = new Map<string, Record<string, unknown>>(
    LOCALES.map((locale) => [locale, readJson(join(localeDir(locale), 'workspace.json'))]),
  )
  const desktop = new Map<string, Record<string, unknown>>(
    LOCALES.map((locale) => [locale, readJson(join(localeDir(locale), 'desktop.json'))]),
  )
  const DRAFT_TITLE: Record<(typeof LOCALES)[number], string> = {
    'zh-CN': '提示词草稿',
    'zh-TW': '提示詞草稿',
    'en-US': 'Prompt draft',
    'ja-JP': 'プロンプト草稿',
    'ko-KR': '프롬프트 초안',
    'de-DE': 'Prompt-Entwurf',
  }

  test('draft.title 六语齐备且与 O-E 定稿措辞一致', () => {
    for (const locale of LOCALES) {
      expect(dig(workspace.get(locale)!, 'draft.title'), `${locale} 缺 draft.title`).toBe(DRAFT_TITLE[locale])
    }
  })

  test('O-B 放行门禁与第五批守卫的提示词条六语齐备且非空', () => {
    for (const locale of LOCALES) {
      for (const key of ['draft.chainBlocked', 'draft.replaced', 'draft.emptyBlocked']) {
        const text = dig(workspace.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
    }
  })

  test('卡片改用词条，硬编码英文标题已退出源码', () => {
    const card = readFileSync(
      join(ROOT, 'apps/desktop/src/renderer/src/components/workspace/WorkspacePromptDraftCard.tsx'),
      'utf8',
    )
    expect(card).toContain("t('workspace.draft.title')")
    expect(card).toContain('{t(\'workspace.draft.title\')} · {skillTitle(draft.request.mode)}')
    expect(card).not.toMatch(/PROMPT ORGANIZER/)
    // O-M：失败态标题不再是硬编码英文
    expect(card).toContain("<b>{t('workspace.draft.titleFailed')}</b>")
    expect(card).not.toMatch(/ORGANIZER FAILED/)
  })

  test('O-I：workspace.json 六语键集合一致（缺口已闭，不再钉"唯一差异"）', () => {
    const baseline = flatten(workspace.get('en-US')!).sort()
    for (const locale of LOCALES) {
      const keys = flatten(workspace.get(locale)!).sort()
      expect(keys, `${locale} 的 workspace.json 键集合与 en-US 不一致`).toEqual(baseline)
    }
  })

  test('O-F：六语 needChapter 不再出现退役模式名（zh-CN 取「粘贴…后才能开始分析」口径）', () => {
    const RETIRED = ['提取', '抽取']
    for (const locale of LOCALES) {
      const text = dig(desktop.get(locale)!, 'agents.error.needChapter')
      expect(typeof text, `${locale} 缺 agents.error.needChapter`).toBe('string')
      for (const word of RETIRED) {
        expect(text as string, `${locale} 的 needChapter 仍含退役模式名「${word}」`).not.toContain(word)
      }
    }
    expect(dig(desktop.get('zh-CN')!, 'agents.error.needChapter')).toBe('粘贴小说章节文本后才能开始分析')
  })
})
