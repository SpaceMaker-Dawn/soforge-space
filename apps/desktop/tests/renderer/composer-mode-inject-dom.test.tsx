import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

/**
 * 1095 集群三 · 把 1094 批 C-17 的**人证换成可重跑夹具**。
 *
 * 1094 当时的交付口径是「注入一枚假形态，界面自动多一项」，证据却是一段人工注入记录，
 * 且它当时引用的两个载体都复算不了：1094 五件套目录已随历史文档清理出仓（`git log --oneline -- docs/02-需求/`
 * 回溯），`tests/renderer/composer-mode-table.test.ts` 从未落盘——既复算不了也重跑不了。本文件把它变成闸：**只写「加一个会话态」该写的两处**
 * （协议元组 + 渲染层注册表行），其余面必须自己长出来。
 *
 * 为什么第 1 写点走 `vi.mock`、第 4 写点走运行时 `push`：注册表的值域校验读 `PROTOCOL_MODE_IDS`
 * （`composerModes.ts:165`），那是 `AGENT_RUN_MODES` 的**模块加载期快照**，运行时改元组改不动它，
 * 所以元组必须在被测模块求值前扩；注册表本身是活数组，push 即生效——这枚差异也正是本夹具要暴露的
 * 「快照型派生面」（门面的 `COMPOSER_INPUT_FORMS` / `COMPOSER_RUN_MODE_ICONS` 只在模块加载期算一次，
 * 组件面不读它们，见末节源码锁）。
 *
 * 与 `docs/CONTRACTS.md:68`「五处写点」的对应关系：
 * - 写点 1 协议元组 / 写点 4 注册表行：**成对**——只补元组不补行时 `composerModeTableProblem()` 点名缺哪一行；
 * - 写点 5 六语词条：**硬写点**——第二枚探针刻意不补词条，菜单当场露裸键名；接住这条的表驱动门禁是
 *   `locale-mode-terms.test.ts`「注册表每行的 labelKey / hintKey 六语齐备」；
 * - 三处 UI（`WorkspaceComposer.tsx` / `WorkspaceView.tsx` / `SettingsAgentsPanel.tsx`）与用例面：
 *   注入期间**一行不改**，各面多一项由真挂载证明。
 *
 * 已知边界（不装成已覆盖）：写点 2（`packages/harness-agent` 的 `AGENT_RUN_MODES_SPECS` 声明表）与
 * 写点 3（`packages/harness-domain/src/types/workspace.ts` 的 `mode` 联合，纯类型无运行面）在渲染层
 * 测试里注入不到；协议元组是 `as const` 冻结数组，包侧成对性由
 * `packages/harness-agent/test/run-modes.test.ts` 的「表行数与协议元组同集」守。
 * 宿主 IPC 白名单与 `agents:run` 落库仍要实机点，本文件不替代。
 */

const { PROBE, PROBE_NO_TERM, PROBE_ALIAS, WORKSPACE_ID } = vi.hoisted(() => ({
  /** 探针 A：进用户面且复用既有词条（模拟「写点齐备」） */
  PROBE: 'storyboard',
  /** 探针 B：进用户面但**不补词条**（模拟漏写点 5 的症状面） */
  PROBE_NO_TERM: 'nocopy',
  /** 探针 C：`selectable: false` 的别名行（负向对照：不该出现在任何用户面） */
  PROBE_ALIAS: 'storyboard-old',
  WORKSPACE_ID: 'ws-inject-1',
}))

// 写点 1 的替身：值域校验读的是模块加载期快照，必须在 `@/workspace/*` 求值前扩元组
vi.mock('@desktop/shared/ipc', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    AGENT_RUN_MODES: [...(actual.AGENT_RUN_MODES as string[]), PROBE, PROBE_NO_TERM, PROBE_ALIAS],
  }
})

/** 设置面板的默认值链要读本机偏好：与 `settings-default-mode-dom.test.tsx` 同一口径的内存替身 */
vi.mock('@/services/prefs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/prefs')>()
  const values = new Map<string, Record<string, unknown>>()
  const prefsService = Object.create(actual.prefsService as object, {
    pluginValues: { value: (pluginId: string) => ({ ...(values.get(pluginId) ?? {}) }) },
    readPluginValue: { value: (pluginId: string, key: string) => values.get(pluginId)?.[key] },
    writePluginValue: {
      value: (pluginId: string, key: string, value: unknown) => {
        const next = { ...(values.get(pluginId) ?? {}) }
        if (value === undefined) delete next[key]
        else next[key] = value
        values.set(pluginId, next)
      },
    },
  })
  return {
    ...actual,
    prefsService,
    readLastWorkspace: () => WORKSPACE_ID,
    writeLastWorkspace: () => {},
  }
})

vi.mock('@/services/desktop', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listWorkspaces: async () => {
    throw new Error('无桥：工作区名单取不到')
  },
}))

// 目录取数替身沿用 `composer-mode-menu-dom.test.tsx` 的口径：绕开的只有「无桥时恒置空数组」
vi.mock('@/services/agents', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/agents')>()
  return { ...actual, loadAgentCatalog: async () => actual.agentCatalogStore.get() }
})

import { WorkspaceComposer } from '@/components/WorkspaceComposer'
import type { ComposerEnvironment } from '@/components/WorkspaceComposer'
import { SettingsAgentsPanel } from '@/components/settings/SettingsAgentsPanel'
import { agentCatalogStore } from '@/services/agents'
import { toastStore } from '@/services/toast'
import {
  COMPOSER_MODE_TABLE,
  applyComposerMode,
  chainableComposerModeIds,
  composerModeOf,
  composerRunPayload,
  composerSubmitPlan,
  composerSubmitWireMode,
  composerWireMode,
  defaultableComposerModes,
  selectableComposerModes,
} from '@/workspace/composerMode'
import type { ComposerModeDescriptor } from '@/workspace/composerMode'
import { composerModeTableProblem } from '@/workspace/composerModes'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const ZH_DIR = join(ROOT, 'apps/desktop/src/renderer/src/locales/zh-CN')
const UI_FACES = [
  join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx'),
  join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'),
  join(ROOT, 'apps/desktop/src/renderer/src/components/settings/SettingsAgentsPanel.tsx'),
]

const contextUsage = { percent: 0, usedTokens: 0, windowTokens: 0, model: null, estimated: false }
const environment: ComposerEnvironment = { name: null, path: null, branch: null }

/**
 * 按运行时的查词顺序读 zh-CN 词条（`runtime/services/i18n.ts` 的 `buildLocaleMessages`：
 * 根级 = workspace ∪ desktop）——期望值由表推导，不在测试里手抄形态名。
 */
function termOf(key: string): string {
  const segments = key.split('.')
  for (const file of ['desktop.json', 'workspace.json']) {
    const json = JSON.parse(readFileSync(join(ZH_DIR, file), 'utf8')) as Record<string, unknown>
    let current: unknown = json
    for (const segment of segments) {
      if (!current || typeof current !== 'object') {
        current = undefined
        break
      }
      current = (current as Record<string, unknown>)[segment]
    }
    if (typeof current === 'string') return current
  }
  return ''
}

function composerProps(overrides: Record<string, unknown> = {}) {
  return {
    value: '把主角改成短发',
    mode: 't2i' as never,
    running: false,
    runProgress: 0,
    runStep: 0,
    runSteps: 0,
    runCount: 0,
    runStage: 0,
    runArchive: false,
    invocation: 'local' as never,
    environment,
    contextUsage,
    onChange: vi.fn(),
    onModeChange: vi.fn(),
    onSubmit: vi.fn(),
    activeAgentId: 'agent-character',
    seatSource: 'manual' as const,
    seatLocked: false,
    onSeatPick: vi.fn(),
    agentMode: 'create' as never,
    onModeSwitch: vi.fn(),
    onModeUndo: vi.fn(),
    modeUndo: null as { mode: string; switchedTo: string; chapterLoaded: boolean } | null,
    onChapterImport: vi.fn(),
    chapterLoaded: false,
    onChapterClear: vi.fn(),
    organizePrompt: false,
    onOrganizePromptChange: vi.fn(),
    onRunAgent: vi.fn(),
    onCancel: vi.fn(),
    onOpenFolder: vi.fn(),
    onRefreshBranch: vi.fn(),
    onOpenModelSettings: vi.fn(),
    planPhase: null as 'planning' | 'review' | 'locked' | null,
    planBusy: false,
    onTogglePlan: vi.fn(),
    ...overrides,
  }
}

/** 写点 4 的夹具行：形状与既有行同构，新的只有 id / 词条键 / 排序位 */
function probeRow(
  id: string,
  order: number,
  opts: { selectable: boolean; labelKey: string; hintKey: string },
): ComposerModeDescriptor {
  return {
    id: id as ComposerModeDescriptor['id'],
    order,
    wireMode: id as ComposerModeDescriptor['wireMode'],
    payloadField: 'instruction',
    requiresPayload: true,
    labelKey: opts.labelKey,
    hintKey: opts.hintKey,
    placeholderKey: `agents.input.${id}Placeholder`,
    emptyErrorKey: 'agents.error.needInstruction',
    icon: 'i-sparkles',
    runsAgent: true,
    selectable: opts.selectable,
    defaultable: opts.selectable,
    ...(opts.selectable ? {} : { normalizesTo: PROBE as ComposerModeDescriptor['id'] }),
  } as ComposerModeDescriptor
}

const PROBE_ROWS: ComposerModeDescriptor[] = [
  // 探针 A 复用既有词条 → 只验「面会自动长」；探针 B 不补词条 → 验「漏写点 5 会露键名」
  probeRow(PROBE, 3, {
    selectable: true,
    labelKey: 'agents.form.create',
    hintKey: 'agents.formHint.create',
  }),
  probeRow(PROBE_NO_TERM, 4, {
    selectable: true,
    labelKey: `agents.form.${PROBE_NO_TERM}`,
    hintKey: `agents.formHint.${PROBE_NO_TERM}`,
  }),
  // 探针 C 是别名行：留表但不显，用来证「selectable 才是用户面的唯一过滤器」
  probeRow(PROBE_ALIAS, 5, {
    selectable: false,
    labelKey: 'agents.form.create',
    hintKey: 'agents.formHint.create',
  }),
]

const table = COMPOSER_MODE_TABLE as ComposerModeDescriptor[]
const baseline = { selectable: 0, defaultable: 0, chainable: 0, rows: 0, imports: 0 }

function withCatalog() {
  agentCatalogStore.set([
    { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
  ] as never)
}

async function openMenuItems(container: HTMLElement) {
  await userEvent.click(container.querySelector('.composer-add') as HTMLElement)
  const menu = (await screen.findByRole('menu')) as HTMLElement
  return Array.from(menu.querySelectorAll<HTMLElement>('.composer-add-item'))
}

describe('1095 C-17 注入夹具 · 注入前：漏写点必须自检报警', () => {
  test('协议元组加了行而注册表漏行 → 自检点名「缺少注册表行」，且不进任何派生面', () => {
    const problem = composerModeTableProblem() ?? ''
    // 这条是「写点 1 与写点 4 成对」的载体：只改元组不会静默半改
    expect(problem, '元组与注册表脱钩时自检空转').toContain('缺少注册表行')
    expect(problem).toContain(PROBE)
    expect(selectableComposerModes().some((row) => row.id === PROBE)).toBe(false)
    expect(composerModeOf(PROBE)).toBeNull()
    // 表外值在提交面兜到内置层，不原样发给宿主（1095 评审建议 2 的同一条口径）
    expect(composerSubmitWireMode(PROBE)).toBe(composerModeOf('create')?.wireMode)
  })
})

describe('1095 C-17 注入夹具 · 注入后：各面多一项（三处 UI 一行未改）', () => {
  beforeAll(() => {
    baseline.selectable = selectableComposerModes().length
    baseline.defaultable = defaultableComposerModes().length
    baseline.chainable = chainableComposerModeIds().length
    baseline.rows = table.length
    baseline.imports = selectableComposerModes().filter((row) => row.importAction).length
    table.push(...PROBE_ROWS)
  })

  afterAll(() => {
    table.splice(baseline.rows, PROBE_ROWS.length)
  })

  afterEach(() => {
    agentCatalogStore.set([])
    toastStore.set({ visible: false, message: '' })
  })

  test('自检转绿；可选集/可默认集/链值域按表自动多两枚，别名行不入用户面', () => {
    expect(composerModeTableProblem()).toBeUndefined()
    const selectable = selectableComposerModes()
    expect(selectable).toHaveLength(baseline.selectable + 2)
    // 前 baseline 项仍是原序（探针按 `order` 落在尾部——加形态不必动组件的排序逻辑）
    expect(selectable.slice(0, baseline.selectable).map((row) => row.id)).not.toContain(PROBE)
    expect(selectable.map((row) => row.id).indexOf(PROBE)).toBeGreaterThan(
      selectable.map((row) => row.id).indexOf('create'),
    )
    expect(defaultableComposerModes()).toHaveLength(baseline.defaultable + 2)
    expect(table).toHaveLength(baseline.rows + 3)
    expect(chainableComposerModeIds()).toHaveLength(baseline.chainable + 2)
    expect(selectable.some((row) => row.id === PROBE_ALIAS)).toBe(false)
    expect(composerSubmitWireMode(PROBE_ALIAS)).toBe(PROBE)
  })

  test('提交面/载荷面/切换面按表复算即通，视图与组件不必补分支', () => {
    expect(composerSubmitWireMode(PROBE)).toBe(PROBE)
    expect(composerRunPayload(PROBE, '一段文本')).toEqual({ instruction: '一段文本' })
    expect(composerSubmitPlan(PROBE, { chapterLoaded: false })).toEqual({
      mode: PROBE,
      payloadField: 'instruction',
    })
    // 切到探针：目标落值，撤销载荷播报切**后**那一档（D-02 的方向由同一枚表承载）
    const switched = applyComposerMode(PROBE, { mode: 'create', chapterLoaded: true })
    expect(switched.mode).toBe(PROBE)
    expect(switched.undo?.switchedTo).toBe(PROBE)
    expect(switched.undo?.mode).toBe('create')
    expect(switched.chapterLoaded).toBe(false)
    // 别名行读出归一目标（表里 `normalizesTo` 一列，无第二份 if 链）
    expect(composerRunPayload(PROBE_ALIAS, 'x')).toEqual({ instruction: 'x' })
    expect(composerWireMode(PROBE_ALIAS)).toBe(PROBE)
  })

  test('「+」菜单自动多两项、位置按 order；漏补词条那行当场露裸键名；导入项一枚不多', async () => {
    withCatalog()
    const { container } = render(<WorkspaceComposer {...composerProps()} />)
    const items = await openMenuItems(container)
    const rows = items.filter((item) => item.hasAttribute('data-composer-mode'))
    const expected = selectableComposerModes()
    expect(rows).toHaveLength(expected.length)
    expect(rows.map((row) => row.getAttribute('data-composer-mode'))).toEqual(expected.map((row) => row.id))
    const probe = rows.find((row) => row.getAttribute('data-composer-mode') === PROBE) as HTMLElement
    // 探针 A 复用了既有词条 → 名字直接来自表（写点齐备时 UI 零改动）
    expect(probe.querySelector('b')?.textContent).toBe(termOf(PROBE_ROWS[0].labelKey))
    const noCopy = rows.find((row) => row.getAttribute('data-composer-mode') === PROBE_NO_TERM) as HTMLElement
    // 探针 B 没补词条 → 症状当场可见（写点 5 是硬写点，这条断言就是「不许拿假绿交差」的牙）
    expect(noCopy.querySelector('b')?.textContent).toBe(`agents.form.${PROBE_NO_TERM}`)
    // 资料导入项只读表的 `importAction` 列：探针没声明，所以导入项枚数不变
    const importTerms = expected.flatMap((row) => (row.importAction ? [termOf(row.importAction.labelKey)] : []))
    const importHits = items.filter((item) => importTerms.includes(item.querySelector('b')?.textContent ?? ''))
    expect(importHits).toHaveLength(baseline.imports)
    expect(rows.some((row) => row.getAttribute('data-composer-mode') === PROBE_ALIAS)).toBe(false)
  })

  test('点探针那一行：只上抛表里的 id，输入框文本不动（C-20 ② 对新形态同样成立）', async () => {
    withCatalog()
    const onModeSwitch = vi.fn()
    const onChange = vi.fn()
    const { container } = render(<WorkspaceComposer {...composerProps({ onModeSwitch, onChange })} />)
    const items = await openMenuItems(container)
    const probe = items.find((item) => item.getAttribute('data-composer-mode') === PROBE) as HTMLElement
    await userEvent.click(probe)
    expect(onModeSwitch).toHaveBeenCalledTimes(1)
    expect(onModeSwitch).toHaveBeenCalledWith(PROBE)
    expect(onChange).not.toHaveBeenCalled()
  })

  test('座位徽章与输入框占位随表长（D-04 的两枚面都不点名形态）', () => {
    withCatalog()
    const { container } = render(<WorkspaceComposer {...composerProps({ agentMode: PROBE })} />)
    const badge = container.querySelector('[data-testid="composer-mode-badge"]') as HTMLElement
    expect(badge.textContent).toBe(termOf(PROBE_ROWS[0].labelKey))
    expect(badge.getAttribute('title')).toBe(termOf(PROBE_ROWS[0].hintKey))
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement
    // 探针的 placeholderKey 没进六语 → 占位落裸键名，证明「占位读表的 placeholderKey，不是按形态分支」
    expect(textarea.placeholder).toBe(`agents.input.${PROBE}Placeholder`)
  })

  test('设置页「默认会话态」下拉自动多两项', async () => {
    const user = userEvent.setup()
    render(<SettingsAgentsPanel />)
    const trigger = await screen.findByRole('combobox', { name: '默认会话态' })
    await user.click(trigger)
    const listbox = await screen.findByRole('listbox')
    const options = Array.from(listbox.querySelectorAll('[role="option"]'))
    const expected = defaultableComposerModes()
    expect(options).toHaveLength(expected.length)
    expect(options.length).toBe(baseline.defaultable + 2)
    const labels = options.map((node) => node.textContent ?? '')
    for (const [index, row] of expected.entries()) {
      expect(labels[index]).toContain(termOf(row.labelKey) || row.labelKey)
    }
  })

  test('三处 UI 与用例面在注入期间零改动；组件不读门面里的加载期快照', () => {
    for (const face of UI_FACES) {
      const code = readFileSync(face, 'utf8')
      for (const probe of [PROBE, PROBE_NO_TERM, PROBE_ALIAS]) {
        expect(code, `${face.split('/').pop()} 里出现了探针 ${probe}`).not.toContain(probe)
      }
    }
    // 菜单枚数读的是 `selectableComposerModes()`（活函数），不是门面的加载期常量
    const composer = readFileSync(UI_FACES[0], 'utf8')
    expect(composer).toContain('selectableComposerModes()')
    expect(composer).not.toContain('COMPOSER_INPUT_FORMS')
    const panel = readFileSync(UI_FACES[2], 'utf8')
    expect(panel).toContain('defaultableComposerModes()')
    // 用例面半边：门禁测试没有一个把探针写死，也没有把可选集枚数写死
    const menuTest = readFileSync(
      join(ROOT, 'apps/desktop/tests/renderer/composer-mode-menu-dom.test.tsx'),
      'utf8',
    )
    for (const probe of [PROBE, PROBE_NO_TERM, PROBE_ALIAS]) {
      expect(menuTest, `用例面写死了探针 ${probe}`).not.toContain(probe)
    }
  })
})
