import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { defaultableComposerModes, selectableComposerModes } from '@/workspace/composerModes'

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

  test('模式名与分析/创作两态说明齐全且非空（1093 I-06 起用户面不再有极简形态）', () => {
    for (const locale of LOCALES) {
      for (const key of ['agents.form.analyze', 'agents.form.create']) {
        const text = dig(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      for (const key of ['agents.formHint.analyze', 'agents.formHint.create']) {
        const text = dig(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      // 极简形态词条随档位轴退场；`agents.minimal.*` 仍服务无智能体直调链的工具面文案
      for (const key of ['agents.form.minimal', 'agents.formHint.minimal']) {
        expect(dig(files.get(locale)!, key), `${locale} 仍有退役的 ${key}`).toBeUndefined()
      }
      for (const key of ['agents.minimal.organize', 'agents.minimal.organizeTitle', 'agents.minimal.toolTitle']) {
        expect(typeof dig(files.get(locale)!, key), `${locale} 缺 ${key}`).toBe('string')
      }
    }
  })

  /**
   * 1094 C-18 的六语半边（帧 20 ① 第 8 步 designed symptom）：词条键是注册表的数据列，
   * 所以「齐备」必须按表复算——上面那节点名 analyze/create 两枚只能守住存量措辞，
   * 注入第三枚会话态而漏补某一语时，只有本节会红（界面症状＝菜单/下拉露出 `agents.form.probe` 裸键名）。
   * 判定对象：`selectable ∪ defaultable` 行的 `labelKey` / `hintKey` 在六语都是非空串。
   * 何时必须变：只有词条键的列名换了（`labelKey` 改名）才允许动这里，加形态不必动。
   */
  test('注册表每行的 labelKey / hintKey 六语齐备（表驱动，不点名形态）', () => {
    const rows = [...selectableComposerModes(), ...defaultableComposerModes()]
    const keys = [...new Set(rows.flatMap((row) => [row.labelKey, row.hintKey]).filter(Boolean))]
    expect(keys.length).toBeGreaterThanOrEqual(4)
    for (const locale of LOCALES) {
      for (const key of keys) {
        const text = dig(files.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
    }
    // 历史别名不进用户面：它的词条键若被某行当 labelKey 用，六语会跟着复活退役措辞
    for (const locale of LOCALES) {
      expect(dig(files.get(locale)!, 'agents.form.extract'), `${locale} 仍在用 extract 词条`).toBeUndefined()
    }
  })

  test('Q-02 口径：zh-CN 叫「分析模式」，en 叫 Analysis mode，历史 extract 退出界面', () => {
    expect(dig(files.get('zh-CN')!, 'agents.form.analyze')).toBe('分析模式')
    expect(dig(files.get('zh-TW')!, 'agents.form.analyze')).toBe('分析模式')
    expect(dig(files.get('en-US')!, 'agents.form.analyze')).toBe('Analysis mode')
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
 * 只钉改动过的区域（模式名 / 三态说明 / agents.minimal.* / workspace.draft.*，
 * 1094 起再并入座位、路由提示条、「+」菜单、会话态撤销条四组与 `settings.agents.defaultMode*`），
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
    // 1094 座位重构新增的三组（同一台 face：workspace.json）
    ['composer.agentSeat', dig(workspace, 'composer.agentSeat')],
    ['composer.routing', dig(workspace, 'composer.routing')],
    ['composer.addMenu', dig(workspace, 'composer.addMenu')],
    // 1094 会话态可扩展轮：撤销条一组（同文件）
    ['composer.modeUndo', dig(workspace, 'composer.modeUndo')],
    // 1094 帧 17：设置页新增的 12 枚默认会话态键（整组 `settings.agents` 有 1070 存量简体串，只扫本批新增）
    [
      'settings.agents.defaultMode*',
      Object.fromEntries(
        Object.entries((dig(desktop, 'settings.agents') ?? {}) as Record<string, unknown>).filter(([key]) =>
          key.startsWith('defaultMode'),
        ),
      ),
    ],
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
    // 断言扫描面本身没有缩水（实测 98 = 模式 2 + 说明 2 + minimal 3 + 草稿 38 + 1094 四组 41 + 设置新增 12，
    // 四组 = 座位 10 / 路由 13（含 1095 c+ 的弱线索三枚 hitWeak / tieWeak / weakWords）/「+」菜单 16 / 撤销条 2）
    expect(checked).toBeGreaterThan(60)
  })

  test('原报区域的字形口径不变：分析说明仍走繁体字形', () => {
    expect(dig(desktop, 'agents.formHint.analyze')).toBe('貼上資料，智慧代理分析後出圖')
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

/**
 * 1094 座位重构的词条门禁：hero 行座位 / 路由提示条 / 「+」菜单 / 会话态撤销条四组。
 * 键集合六语一致由上一节 O-I 全局兜底，这里守三件 O-I 兜不到的事：
 * ① 新增键非空且带插值参数；② 源码引用集与词条集双向对账（少键=运行期露 key，多键=死词条）——
 *    帧 16 之后「+」菜单项的键位一部分住在注册表，故扫描面含 `composerModes.ts`；
 * ③ 随面板/芯片退场的旧键不得回流。
 */
describe('1094 座位/路由/「+」菜单词条六语齐备且与源码对账', () => {
  // 1094 会话态可扩展轮：撤销条一组并入，且「+」菜单的章节两项改由注册表持有（扫描面随之加一个文件）
  const GROUPS = ['agentSeat', 'routing', 'addMenu', 'modeUndo'] as const
  const workspace = new Map<string, Record<string, unknown>>(
    LOCALES.map((locale) => [locale, readJson(join(localeDir(locale), 'workspace.json'))]),
  )
  const code = [
    readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx'), 'utf8'),
    readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'), 'utf8'),
    // 帧 16 之后词条键是注册表的数据列（`labelKey` / `hintKey` / `importAction.*`），不再是组件里的字面量
    readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/workspace/composerModes.ts'), 'utf8'),
  ].join('\n')
  // 源码里出现过的四组键（带引号词条与拼接两种写法都收）
  const used = new Set<string>(
    [...code.matchAll(/['"`]composer\.(agentSeat|routing|addMenu|modeUndo)\.([A-Za-z]+)['"`]/g)].map(
      (m) => `composer.${m[1]}.${m[2]}`,
    ),
  )
  const declared = GROUPS.flatMap((group) =>
    Object.keys((dig(workspace.get('zh-CN')!, `composer.${group}`) ?? {}) as Record<string, unknown>).map(
      (key) => `composer.${group}.${key}`,
    ),
  )
  const PLACEHOLDER: Record<string, string> = {
    'composer.routing.hit': '{name}',
    'composer.routing.manual': '{name}',
    'composer.routing.tie': '{name}',
    'composer.routing.words': '{words}',
    // 1095 c+：二级命中的三枚同样带插值参数
    'composer.routing.hitWeak': '{name}',
    'composer.routing.tieWeak': '{name}',
    'composer.routing.weakWords': '{words}',
    'composer.addMenu.chapterDone': '{name}',
    // 1094 帧 19 ②：撤销条只说「切到了哪一态」，形态名是插值参数
    'composer.modeUndo.text': '{name}',
  }

  test('源码引用集＝词条集（双向对账，且扫描面没有空转）', () => {
    expect(used.size).toBeGreaterThan(25)
    expect([...used].sort()).toEqual([...declared].sort())
  })

  test('六语四组键齐备、非空且插值参数不丢', () => {
    for (const locale of LOCALES) {
      for (const key of declared) {
        const text = dig(workspace.get(locale)!, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      for (const [key, param] of Object.entries(PLACEHOLDER)) {
        expect(dig(workspace.get(locale)!, key), `${locale} 的 ${key} 丢了 ${param}`).toContain(param)
      }
      // 纯生成与自动分派是两种不同落点，措辞不得共用一句
      expect(dig(workspace.get(locale)!, 'composer.agentSeat.generate')).not.toBe(
        dig(workspace.get(locale)!, 'composer.agentSeat.auto'),
      )
      expect(dig(workspace.get(locale)!, 'composer.routing.miss')).not.toBe(
        dig(workspace.get(locale)!, 'composer.routing.manualGenerate'),
      )
    }
  })

  /**
   * 1095 c+ / 帧 5 + C-16：二级命中必须在**文案**上区别于一级——
   * 分值在 c+ 下不再表示置信度（一级常 1–2 分，二级也是），所以措辞是唯一载体。
   * 这里同时钉三件事：六语都带本语言的「弱线索」词、二级不与一级共用整句、zh-CN 用签字稿口径。
   */
  test('c+ 弱线索词条：六语带本语言词根、与一级措辞不同句', () => {
    const WEAK_TOKEN: Record<(typeof LOCALES)[number], string> = {
      'zh-CN': '弱线索',
      'zh-TW': '弱線索',
      'en-US': 'weak',
      'ja-JP': '弱い手がかり',
      'ko-KR': '약한 단서',
      'de-DE': 'schwache Hinweise',
    }
    for (const locale of LOCALES) {
      const token = WEAK_TOKEN[locale]
      for (const key of ['composer.routing.hitWeak', 'composer.routing.tieWeak', 'composer.routing.weakWords']) {
        const text = dig(workspace.get(locale)!, key) as string
        expect(text.toLowerCase(), `${locale} 的 ${key} 丢了「${token}」`).toContain(token.toLowerCase())
      }
      // 一级与二级不能是同一句（否则 tier 在界面上等于没暴露）
      for (const [strong, weak] of [
        ['composer.routing.hit', 'composer.routing.hitWeak'],
        ['composer.routing.tie', 'composer.routing.tieWeak'],
        ['composer.routing.words', 'composer.routing.weakWords'],
      ] as const) {
        expect(dig(workspace.get(locale)!, weak), `${locale} 的 ${weak} 与 ${strong} 同句`).not.toBe(
          dig(workspace.get(locale)!, strong),
        )
      }
    }
    // zh-CN 签字稿措辞（帧 10：弱线索 · 命中词 · 改选入口）
    expect(dig(workspace.get('zh-CN')!, 'composer.routing.weakWords')).toBe('弱线索 {words}')
    expect(dig(workspace.get('zh-CN')!, 'composer.routing.hitWeak')).toBe('按弱线索分派给 {name}')
  })

  test('zh-CN 口径按签字稿定稿：徽章三态与「+」菜单说明', () => {
    expect(dig(workspace.get('zh-CN')!, 'composer.agentSeat.badgeAuto')).toBe('自动分派')
    expect(dig(workspace.get('zh-CN')!, 'composer.agentSeat.badgeManual')).toBe('手动改选')
    expect(dig(workspace.get('zh-CN')!, 'composer.agentSeat.badgeUnassigned')).toBe('未分派')
    expect(dig(workspace.get('zh-CN')!, 'composer.addMenu.hint')).toContain('不改会话归属')
    expect(dig(workspace.get('zh-CN')!, 'composer.addMenu.pickAgentHint')).toContain('座位')
  })

  test('退役键不回流：面板 / 芯片 / 旧附件入口的词条已清空', () => {
    for (const locale of LOCALES) {
      for (const key of ['composer.palette', 'composer.agentChip', 'composer.addReference']) {
        expect(dig(workspace.get(locale)!, key), `${locale} 仍有退役的 ${key}`).toBeUndefined()
      }
      // 三态说明只剩分析/创作两枚（极简形态词条随档位轴退场，见上一节）
      const forms = dig(workspace.get(locale)!, 'composer.modeForms')
      expect(forms, `${locale} 复活了 composer.modeForms`).toBeUndefined()
    }
  })
})

/**
 * 1094 帧 17：设置页「本工作区默认会话态」一节的 12 枚新键 + 撤销条两枚。
 * 六语键集合一致由 O-I 全局兜底、繁简字形由 B4 黑名单兜底，这里只补两者都兜不到的一件：
 * **带插值参数的键不许丢参数**（少一枚花括号就是界面上露出 `{name}` 原文），
 * 且新增键不得含模式名硬编码（形态名一律由 `composerModeName` 插值进来，判据 C-18）。
 */
describe('1094 帧 17：默认会话态词条齐备、带参且不硬编码形态名', () => {
  const desktop = new Map<string, Record<string, unknown>>(
    LOCALES.map((locale) => [locale, readJson(join(localeDir(locale), 'desktop.json'))]),
  )
  const NEW_KEYS = [
    'defaultModeTitle',
    'defaultModeScope',
    'defaultModeScopeUnknown',
    'defaultModeLabel',
    'defaultModeNote',
    'defaultModeReset',
    'defaultModeEffective',
    'defaultModeSourceWorkspace',
    'defaultModeSourceBuiltin',
    'defaultModeSourceRegistry',
    'defaultModeStale',
    'defaultModeBuiltin',
  ]
  const PARAMS: Record<string, string[]> = {
    'settings.agents.defaultModeScope': ['{name}'],
    'settings.agents.defaultModeStale': ['{value}', '{name}'],
    'settings.agents.defaultModeBuiltin': ['{name}'],
    'composer.modeUndo.text': ['{name}'],
    'composer.toasts.unknownMode': ['{value}', '{name}'],
  }
  /** 界面全量用「会话态」这一称谓（帧 13 的口径），新词条不得回退成历史「模式」字样 */
  const RETIRED = ['分析模式', '创作模式', '极简模式']

  test('六语 14 枚键非空、插值参数齐备', () => {
    for (const locale of LOCALES) {
      const workspace = readJson(join(localeDir(locale), 'workspace.json'))
      for (const key of NEW_KEYS) {
        const text = dig(desktop.get(locale)!, `settings.agents.${key}`)
        expect(typeof text, `${locale} 缺 settings.agents.${key}`).toBe('string')
        expect((text as string).trim(), `${locale} 的 ${key} 为空`).not.toBe('')
      }
      for (const [key, params] of Object.entries(PARAMS)) {
        const source = key.startsWith('composer.') ? workspace : desktop.get(locale)!
        const text = dig(source, key)
        expect(typeof text, `${locale} 缺 ${key}`).toBe('string')
        for (const param of params) {
          expect(text as string, `${locale} 的 ${key} 丢了 ${param}`).toContain(param)
        }
      }
      for (const key of NEW_KEYS) {
        const text = dig(desktop.get(locale)!, `settings.agents.${key}`) as string
        for (const word of RETIRED) {
          expect(text, `${locale} 的 ${key} 写死了形态名「${word}」`).not.toContain(word)
        }
      }
    }
  })
})
