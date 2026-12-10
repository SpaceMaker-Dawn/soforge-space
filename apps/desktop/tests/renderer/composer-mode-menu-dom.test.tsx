import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { WorkspaceComposer } from '@/components/WorkspaceComposer'
import type { ComposerEnvironment } from '@/components/WorkspaceComposer'
import { agentCatalogStore } from '@/services/agents'
import { toastStore } from '@/services/toast'
import { selectableComposerModes } from '@/workspace/composerMode'

/**
 * 1094 会话态可扩展轮 · C-17 ①/② · C-18 · C-20 ②③ 的**挂载态**判据（jsdom 真渲真点）。
 *
 * 为什么必须挂在 DOM 上而不是读源码串：C-17 的问法是「只在注册表追加一条假形态，界面是否
 * 自动多一项」——只有真渲染能回答「自动」两个字；源码 `toContain` 只能证明那一行字还在，
 * 证明不了它是数据源。注入夹具（改元组 + 注册表 push）与它覆盖的全部面见
 * `tests/renderer/composer-mode-inject-dom.test.tsx`，本节负责存量两态的挂载半边。
 *
 * 目录注入与 `@/services/agents` 的取数替身沿用 `composer-plan-toggle.test.tsx` 的口径：
 * 绕开的只有「无桥时 loadAgentCatalog 恒置空数组」这一环，菜单/撤销条/提交分叉全是组件真代码。
 */

vi.mock('@/services/agents', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/agents')>()
  return { ...actual, loadAgentCatalog: async () => actual.agentCatalogStore.get() }
})

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const COMPOSER = join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')

const contextUsage = { percent: 0, usedTokens: 0, windowTokens: 0, model: null, estimated: false }
const environment: ComposerEnvironment = { name: null, path: null, branch: null }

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
    agentMode: 'create' as const,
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

/** 打开「+」菜单并取出「会话态」子菜单里的行（行序 = 菜单 DOM 序，供 order 断言） */
async function openModeRows(container: HTMLElement) {
  await userEvent.click(container.querySelector('.composer-add') as HTMLElement)
  const menu = (await screen.findByRole('menu')) as HTMLElement
  return Array.from(menu.querySelectorAll<HTMLElement>('[data-composer-mode]'))
}

describe('1094 C-17/C-18/C-20：会话态切换面由注册表驱动（挂载态）', () => {
  afterEach(() => {
    agentCatalogStore.set([])
    toastStore.set({ visible: false, message: '' })
  })

  test('「+」里的会话态行数＝注册表可选项数，顺序按 order，当前项带 aria-current', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const { container } = render(<WorkspaceComposer {...composerProps()} />)
    const rows = await openModeRows(container)
    const expected = selectableComposerModes()
    // 判定对象：菜单里承载会话态的 `<button>` 枚数与行序（不是样式类出现次数）。
    // 何时必须变：注册表增删「可选项」时自动跟随——本行不得改成点名两态的字面量。
    expect(rows).toHaveLength(expected.length)
    expect(rows.map((row) => row.getAttribute('data-composer-mode'))).toEqual(expected.map((row) => row.id))
    // 当前形态那行标 aria-current，且把说明换成「当前」（帧 19 ②）
    const current = rows.find((row) => row.getAttribute('aria-current') === 'true')
    expect(current?.getAttribute('data-composer-mode')).toBe('create')
    expect(current?.querySelector('small')?.textContent).toBe('当前')
    // 非当前项给一行说明（词条，不是键名——注入假形态而不补六语词条时这里会露原始键名）
    const other = rows.find((row) => row !== current) as HTMLElement
    expect(other.querySelector('small')?.textContent).toBe('粘贴资料，智能体分析后出图')
    expect(other.getAttribute('aria-current')).toBeNull()
    // 每一行的名词与说明都必须是解析后的词条：注入假形态而不补六语词条时这里先红
    // （帧 20 第 4 行「漏掉的后果」栏写的正是「菜单会露原始键名」，判据要能替人报警）
    for (const row of rows) {
      const id = row.getAttribute('data-composer-mode')
      expect(row.querySelector('b')?.textContent ?? '', `${id} 的形态名露了键名`).not.toMatch(/^agents\./)
      expect(row.querySelector('small')?.textContent ?? '', `${id} 的说明露了键名`).not.toMatch(/^(agents|composer)\./)
    }
  })

  test('C-18 / D-02：撤销条播报的是「切后」那一档，不是「切前」那一档', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    // 生产形状由 `applyComposerMode` 给：`mode` = 切前（撤销目标）、`switchedTo` = 切后（播报对象）。
    // 夹具把两枚值取成**不同**的形态，方向一旦写反本条立刻红（1095 D-02 的验证载体）。
    const { getByTestId } = render(
      <WorkspaceComposer {...composerProps({ modeUndo: { mode: 'create', switchedTo: 'analyze', chapterLoaded: false } })} />,
    )
    const undo = getByTestId('composer-mode-undo')
    expect(undo.textContent).toContain('已切到分析模式')
    expect(undo.textContent).not.toContain('已切到创作模式')
    // 载荷回滚方向读的是「切前」那一档的快照（视图 `undoComposerMode` 用 `undo.mode` + `undo.chapterLoaded`）
    expect(undo.querySelectorAll('[role="combobox"]')).toHaveLength(0)
  })

  test('C-18：菜单与撤销条的用户可见文本里不出现形态枚举字面量', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const { container } = render(
      <WorkspaceComposer {...composerProps({ modeUndo: { mode: 'create', switchedTo: 'analyze', chapterLoaded: true } })} />,
    )
    const rows = await openModeRows(container)
    const menuText = (screen.getByRole('menu') as HTMLElement).textContent ?? ''
    expect(menuText.length).toBeGreaterThan(0)
    expect(menuText).not.toMatch(/\b(analyze|create|extract|minimal)\b/)
    // 行标识走 data-* 属性（给判据用），文本只给名词（给人看用）
    expect(rows.length).toBeGreaterThan(0)
    const undo = screen.getByTestId('composer-mode-undo')
    expect(undo.textContent).toContain('已切到分析模式，正文仍保留')
    expect(undo.textContent).not.toMatch(/\b(analyze|create|extract|minimal)\b/)
  })

  test('C-20 ②：点非当前会话态只上抛一次切换意图，输入框文本不被清空', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const onModeSwitch = vi.fn()
    const onChange = vi.fn()
    const { container } = render(<WorkspaceComposer {...composerProps({ onModeSwitch, onChange })} />)
    const rows = await openModeRows(container)
    const target = rows.find((row) => row.getAttribute('data-composer-mode') !== 'create') as HTMLElement
    await userEvent.click(target)
    expect(onModeSwitch).toHaveBeenCalledTimes(1)
    // 上抛的是注册表 id（视图再经 applyComposerMode 决定是否落值/记账），不是词条也不是枚举硬编码
    expect(onModeSwitch).toHaveBeenCalledWith(target.getAttribute('data-composer-mode'))
    // 「切态即清正文」是帧 19 的硬禁（C-20 ②）：组件不得改文本框内容
    expect(onChange).not.toHaveBeenCalled()
    // 菜单点完即收，不留死入口
    expect(container.querySelector('.composer-add-menu')).toBeNull()
  })

  test('C-20 ③：撤销条只在视图给了载荷快照时显，点撤销上抛一次 onModeUndo', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const onModeUndo = vi.fn()
    const { container, rerender } = render(<WorkspaceComposer {...composerProps({ onModeUndo })} />)
    // 无快照 = 没有可撤销的变化（切态未发生、或视图 TTL 已收）
    expect(container.querySelector('[data-testid="composer-mode-undo"]')).toBeNull()

    rerender(
      <WorkspaceComposer
        {...composerProps({ onModeUndo, modeUndo: { mode: 'create', switchedTo: 'analyze', chapterLoaded: true } })}
      />
    )
    const undo = screen.getByTestId('composer-mode-undo')
    expect(undo).toHaveAttribute('aria-live', 'polite')
    await userEvent.click(undo.querySelector('button') as HTMLElement)
    expect(onModeUndo).toHaveBeenCalledTimes(1)
    // 撤销条是提示面，不放第二枚形态控件（帧 19 ①：hero 行仍无形态下拉）
    expect(undo.querySelectorAll('[role="combobox"]')).toHaveLength(0)
    expect(container.querySelector('.composer-mode-select')).toBeNull()
  })

  test('D-03 / AC-40：锁定态下「指定智能体」不是死钮——锁定即控件不存在', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const { container, rerender } = render(<WorkspaceComposer {...composerProps({ seatLocked: true })} />)
    await userEvent.click(container.querySelector('.composer-add') as HTMLElement)
    const lockedMenu = (await screen.findByRole('menu')) as HTMLElement
    // 锁态下座位已是只读标签（WorkspaceView 渲 `agent-seat-locked`），这一项按下去无事发生 → 移除
    expect(lockedMenu.textContent).not.toContain('指定智能体')
    expect(lockedMenu.querySelectorAll('[data-composer-mode]').length).toBeGreaterThan(0)
    // 解锁后同一入口回来（移除的是锁态，不是整个「+」菜单）
    rerender(<WorkspaceComposer {...composerProps({ seatLocked: false })} />)
    const openMenu = (screen.getByRole('menu') as HTMLElement).textContent ?? ''
    expect(openMenu).toContain('指定智能体')
  })

  test('D-04：切档在 hero 行与输入框上都可见，且徽章是信息位不是控件', () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const { container, rerender } = render(<WorkspaceComposer {...composerProps({ agentMode: 'create' })} />)
    const badgeOf = () => container.querySelector('[data-testid="composer-mode-badge"]')
    expect(badgeOf()?.textContent).toBe('创作模式')
    expect((container.querySelector('textarea') as HTMLTextAreaElement).placeholder).toBe(
      '创作指令（如：赛博朋克世界，义体少女剑士）',
    )
    // 视图落值后重渲：两枚面都随注册表行改口，不需要组件加形态分支
    rerender(<WorkspaceComposer {...composerProps({ agentMode: 'analyze' })} />)
    expect(badgeOf()?.textContent).toBe('分析模式')
    expect((container.querySelector('textarea') as HTMLTextAreaElement).placeholder).toBe(
      '粘贴或上传小说章节文本…',
    )
    // 徽章只读：不带 role、不是下拉（C-05 的控件计数与 C-06 的写回判据都不受影响）
    expect(badgeOf()?.getAttribute('role')).toBeNull()
    expect(container.querySelectorAll('.composer-mode-select')).toHaveLength(0)
  })

  /**
   * D-04 的**病文本体**：座位未判定（新会话空框）时 `activeAgent` 为空，占位此前一律落
   * `skills.<mode>.placeholder`，于是切档在输入框上零反馈。上面那条用例带着 `activeAgentId`
   * 挂载，取的是「归属已定」那条腿——复现不了病态，所以两条都要在。
   */
  test('D-04：净态（新会话空框、座位未判定）切档同样改写占位与徽章', () => {
    const { container, rerender } = render(
      <WorkspaceComposer
        {...composerProps({ value: '', activeAgentId: null, seatSource: 'auto', agentMode: 'create' })}
      />,
    )
    expect(container.querySelector('[data-testid="composer-mode-badge"]')?.textContent).toBe('创作模式')
    expect((container.querySelector('textarea') as HTMLTextAreaElement).placeholder).toBe(
      '创作指令（如：赛博朋克世界，义体少女剑士）',
    )
    rerender(
      <WorkspaceComposer
        {...composerProps({ value: '', activeAgentId: null, seatSource: 'auto', agentMode: 'analyze' })}
      />,
    )
    expect(container.querySelector('[data-testid="composer-mode-badge"]')?.textContent).toBe('分析模式')
    expect((container.querySelector('textarea') as HTMLTextAreaElement).placeholder).toBe(
      '粘贴或上传小说章节文本…',
    )
  })

  /**
   * 帧 19 ② / C-17 ① 的组件半边静态证据：会话态子菜单与资料导入项**只读注册表**，
   * 组件里没有按形态点名的分支。判定对象是剥注释后的代码，不含文案。
   */
  test('组件源码零形态字面量、零按形态点名分支（加第三态不必改本文件）', () => {
    const code = readFileSync(COMPOSER, 'utf8')
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\/\/|\*)/.test(line))
      .join('\n')
    for (const literal of ["'analyze'", "'create'", "'extract'", "'minimal'"]) {
      expect(code, `组件仍点名形态 ${literal}`).not.toContain(literal)
    }
    expect(code).toContain('selectableComposerModes()')
    expect(code).toContain('row.importAction')
    // 数据轴读法仍在（撤销条与 hero 徽章都取注册表行的词条键），但不再有常驻形态控件；
    // 1095 D-05：撤销条改名后 `composerModeName` 在本文件计数归零（C-08 原判据复位）。
    expect(code).toContain('composerModeOf(modeUndo.switchedTo)')
    expect(code).not.toContain('composerModeName')
  })

  /**
   * 1095 验收第 2 轮 N1 的第三条腿：回切不再清空正文后，「空框」只剩用户自己删空这一条来源，
   * 而它必须撞形态轴的空值文案（`emptyErrorKey`）——可理解的拦截，不是静默发空包。
   */
  test('N1 第三腿：空框回车被分析态空值文案拦下，不发起运行', async () => {
    agentCatalogStore.set([
      { presetId: 'agent-character', name: '角色设计', version: '1', capabilities: ['image'], available: true },
    ] as never)
    const onRunAgent = vi.fn()
    render(
      <WorkspaceComposer
        {...composerProps({ value: '', agentMode: 'analyze' as const, chapterLoaded: true, onRunAgent })}
      />,
    )
    toastStore.set({ visible: false, message: '' })
    await userEvent.click(screen.getByRole('textbox') as HTMLTextAreaElement)
    await userEvent.keyboard('{Enter}')
    expect(onRunAgent).not.toHaveBeenCalled()
    expect(toastStore.get().message).toContain('粘贴小说章节文本后才能开始分析')
  })
})
