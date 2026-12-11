import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

/** 设置面板的默认值链要读本机偏好：与 `composer-mode-inject-dom.test.tsx` 同一口径的内存替身 */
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
    readLastWorkspace: () => domScopeId, // 1097 第 34 轮 S-1：从常量改成模块级 `let`（声明在本文件末尾，闭包延后取值 ⇒ 前 652 行行位零位移），无作用域态才翻得动
    writeLastWorkspace: () => {},
  }
})

vi.mock('@/services/desktop', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listWorkspaces: async () => {
    throw new Error('无桥：工作区名单取不到')
  },
}))

import { WorkspaceComposer } from '@/components/WorkspaceComposer'; import { prefsService } from '@/services/prefs'
import type { ComposerEnvironment } from '@/components/WorkspaceComposer'
import { SettingsAgentsPanel } from '@/components/settings/SettingsAgentsPanel'
import { agentCatalogStore, agentRunStore } from '@/services/agents'
import type { AgentRunSnapshot, AgentRunStatus } from '@desktop/shared/ipc'
import {
  hasWorkspaceDefaultTier,
  resolveEffectiveTier,
  resetAuthTierMemory,
  writeSessionTier,
} from '@/services/auth-tier-prefs'
import {
  AUTH_TIER_TABLE,
  BUILTIN_DEFAULT_TIER,
  defaultableAuthTiers,
  selectableAuthTiers,
  type AuthTierDescriptor,
  type AuthTierId,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-2 / L1-3 / L1-4 / L1-6 / L1-7 的挂载级用证。
 *
 * 头部四条是本文件的原始靶（第 13 轮起），第 33/34 轮各自往末尾追加了一组，故不再用「共几件事」计数：
 * ① **菜单行数只来自注册表**——注入一枚假档，行数当场 3→4，四处界面代码一行未改；
 * ② 组件与样式**零档位名字面量、零硬编码色值**（源码串锁，不靠人眼）；
 * ③ Q-05 行内确认：第一次点高危行**不写值**，两枚按钮分别落「取消 / 生效」；
 * ④ 第 33 轮起档位**已落盘**（复位腿按当下归属载盘），第 34 轮 S-1 起无作用域态连「存本机」都不再承诺——两组都在文件末尾。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RENDERER = join(ROOT, 'apps/desktop/src/renderer/src')
const table = AUTH_TIER_TABLE as AuthTierDescriptor[]
const contextUsage = { percent: 0, usedTokens: 0, windowTokens: 0, model: null, estimated: false }
const environment: ComposerEnvironment = { name: null, path: null, branch: null }
const SESSION = 'sess-auth-1'

/** 期望值一律从 zh-CN 母本词条取（`buildLocaleMessages` 的查词顺序：workspace ∪ desktop），测试里不手抄文案 */
const zh = JSON.parse(
  readFileSync(join(RENDERER, 'locales/zh-CN/workspace.json'), 'utf8'),
) as Record<string, Record<string, unknown>>
/** `authTier` 组按 `translate()` 的走法展平成短键（`chip.aria` / `auto-approve.label`…），测试里不手抄文案 */
const tierCopy: Record<string, string> = (() => {
  const out: Record<string, string> = {}
  const walk = (node: Record<string, unknown>, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key
      if (typeof value === 'string') out[path] = value
      else walk(value as Record<string, unknown>, path)
    }
  }
  walk(zh.authTier as Record<string, unknown>, '')
  return out
})()

function composerProps(overrides: Record<string, unknown> = {}) {
  return {
    value: '把主图换成冬季场景',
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
    activeAgentId: null as string | null,
    seatSource: 'auto' as const,
    seatLocked: false,
    onSeatPick: vi.fn(),
    agentMode: 'create' as never,
    onModeSwitch: vi.fn(),
    onModeUndo: vi.fn(),
    modeUndo: null,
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
    authTierSessionId: SESSION,
    ...overrides,
  }
}

async function openTierMenu() {
  await userEvent.click(screen.getByTestId('auth-tier-chip'))
  return screen.findByTestId('auth-tier-menu')
}

function tierRows(menu: HTMLElement): HTMLElement[] {
  return Array.from(menu.querySelectorAll<HTMLElement>('[data-testid="auth-tier-row"]'))
}

function rowOf(menu: HTMLElement, tier: string): HTMLElement | undefined {
  return tierRows(menu).find((node) => node.getAttribute('data-tier') === tier)
}

const neutralRow = () => table.find((row) => !row.confirmOnSelect && row.id !== BUILTIN_DEFAULT_TIER)!
const defaultableRow = () => table.find((row) => row.defaultable && row.id !== BUILTIN_DEFAULT_TIER)!

/** 第 7 轮 F5：档位只接智能体链 ⇒ 在途说明行的判据源是 `agentRunStore`，不是 composer 的直调 `running` */
function agentRun(status: AgentRunStatus): AgentRunSnapshot {
  return { agentRunId: 'run-tier', presetId: 'agent-a', status, steps: [] }
}

function seedAgentRun(active: AgentRunSnapshot | null): void {
  agentRunStore.set({ active, history: [], queue: [] })
}

beforeEach(() => {
  resetAuthTierMemory(); clearAuthTierRows() // 第 33 轮：档位现在有盘上行，逐例从空盘起（否则上一例写的 `ws.*` 会串到下一例的生效链）
  agentCatalogStore.set([])
  seedAgentRun(null)
})

afterEach(() => {
  resetAuthTierMemory(); clearAuthTierRows()
  seedAgentRun(null)
})

describe('1097 L1-3 芯片：落位、默认态与可访问名', () => {
  test('不给会话作用域就没有芯片（本批档位是会话态，不是全局开关）', () => {
    render(<WorkspaceComposer {...composerProps({ authTierSessionId: null })} />)
    expect(screen.queryByTestId('auth-tier-chip')).toBeNull()
  })

  test('默认态取内置档（用户原话：自动审批），用中性色且不写库', () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const chip = screen.getByTestId('auth-tier-chip')
    expect(chip.getAttribute('data-tier')).toBe(BUILTIN_DEFAULT_TIER)
    expect(chip.getAttribute('data-tone')).toBe('neutral')
    expect(chip.querySelector('.auth-tier-chip-label')?.textContent).toBe(
      tierCopy[`${BUILTIN_DEFAULT_TIER}.label`],
    )
    expect(resolveEffectiveTier(SESSION).source).toBe('builtin')
    // 与「+」同处 `.composer-tools`，DOM 顺序在「+」之后（F-01）
    const tools = document.querySelector('.composer-tools') as HTMLElement
    const order = Array.from(tools.children).map((node) => node.className)
    expect(order.findIndex((name) => name.includes('composer-add-shell'))).toBeLessThan(
      order.findIndex((name) => name.includes('auth-tier-chip')),
    )
  })

  test('档名永远在可访问名里（F-04：窄屏只丢文字不丢语义）', () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const chip = screen.getByTestId('auth-tier-chip')
    expect(chip.getAttribute('aria-label')).toContain(tierCopy['chip.aria'])
    expect(chip.getAttribute('aria-label')).toContain(tierCopy[`${BUILTIN_DEFAULT_TIER}.label`])
    expect(chip.getAttribute('title')).toBe(tierCopy[`${BUILTIN_DEFAULT_TIER}.label`])
    expect(chip.getAttribute('aria-haspopup')).toBe('menu')
  })

  test('高危档选中后芯片恒为 danger 色（F-05 后果 ①）', () => {
    writeSessionTier(SESSION, 'full-access' as AuthTierId)
    render(<WorkspaceComposer {...composerProps()} />)
    const chip = screen.getByTestId('auth-tier-chip')
    expect(chip.getAttribute('data-tone')).toBe('danger')
    expect(chip.getAttribute('data-tier')).toBe('full-access')
  })
})

describe('1097 L1-2 弹层：行数只来自注册表', () => {
  test('行数 = `selectableAuthTiers()` 长度，行序按 order，当前项带 ✓', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const menu = await openTierMenu()
    const rows = tierRows(menu)
    const expected = selectableAuthTiers()
    expect(rows).toHaveLength(expected.length)
    expect(rows.map((row) => row.getAttribute('data-tier'))).toEqual(expected.map((row) => row.id))
    expect(menu.getAttribute('data-tier-count')).toBe(String(expected.length))
    const current = rows.find((row) => row.getAttribute('aria-checked') === 'true')
    expect(current?.getAttribute('data-tier')).toBe(BUILTIN_DEFAULT_TIER)
    expect(current?.querySelector('[data-testid="auth-tier-current"]')).not.toBeNull()
    // 复用 1094 的行形制与锚位（`bottom:calc(100%+8px)` 挂在 `.composer-bar` 之下）
    expect(menu.className).toContain('composer-add-menu')
    expect(menu.parentElement?.className).toContain('composer-bar')
    // 说明行：本批不落盘的诚实边界（L2-② 未授权）
    expect(menu.querySelector('[data-testid="auth-tier-unstored"]')?.textContent).toBe(
      tierCopy['menu.unstored'],
    )
  })

  test('注入一枚假档 → 菜单当场多一行，四处界面代码一行未改', async () => {
    const donor = defaultableRow()
    const probe: AuthTierDescriptor = {
      ...table[0],
      id: 'probe-tier' as AuthTierId,
      wireTier: 'probe-tier',
      order: 99,
      labelKey: donor.labelKey,
      descKey: donor.descKey,
      announceKey: donor.announceKey,
      policy: null,
      policyReason: undefined,
      tone: 'warning',
      suppresses: [],
      confirmOnSelect: false,
      selectable: true,
      defaultable: true,
    }
    expect(selectableAuthTiers()).toHaveLength(3)
    table.push(probe)
    const view = render(<WorkspaceComposer {...composerProps()} />)
    try {
      const menu = await openTierMenu()
      expect(tierRows(menu)).toHaveLength(4)
      expect(menu.getAttribute('data-tier-count')).toBe('4')
      const added = rowOf(menu, 'probe-tier')
      expect(added?.getAttribute('data-tone')).toBe('warning')
      expect(added?.querySelector('b')?.textContent).toBe(tierCopy[`${donor.id}.label`])
    } finally {
      table.splice(table.indexOf(probe), 1)
      view.unmount()
    }
    resetAuthTierMemory()
    // 复位后再挂载：行数回落到表长——菜单每次都读活函数，没有缓存派生态
    render(<WorkspaceComposer {...composerProps({ authTierSessionId: 'sess-auth-2' })} />)
    const menu = await openTierMenu()
    expect(rowOf(menu, 'probe-tier')).toBeUndefined()
    expect(tierRows(menu)).toHaveLength(3)
  })

  test('组件与设置页里零档位名字面量（改名只许动注册表与词条）', () => {
    const faces = [
      'components/workspace/AuthTierChip.tsx',
      'components/workspace/AuthTierMenu.tsx',
      'components/WorkspaceComposer.tsx',
      'components/settings/SettingsAuthTierSection.tsx',
    ]
    const names = [/每次询问/, /自动审批/, /完全访问/, /ask-every-time/, /full-access/]
    for (const face of faces) {
      const code = readFileSync(join(RENDERER, face), 'utf8')
      for (const needle of names) {
        expect(code, `${face} 里出现了档位名字面量 ${needle}`).not.toMatch(needle)
      }
    }
    const menu = readFileSync(join(RENDERER, 'components/workspace/AuthTierMenu.tsx'), 'utf8')
    expect(menu).toContain('selectableAuthTiers()')
  })

  test('色只取语义 token：新增样式块零硬编码色值', () => {
    const css = readFileSync(join(RENDERER, 'styles/desktop.css'), 'utf8')
    const start = css.indexOf('1097 授权档位 L1-3')
    expect(start).toBeGreaterThan(-1)
    const block = css.slice(start)
    expect(block).toContain('var(--ui-color-danger)')
    expect(block).toContain('var(--ui-color-warning)')
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(block).not.toMatch(/rgba?\(\s*[\d.]+\s*,/)
  })
})

describe('1097 L1-4 / L1-6 行内确认与在途运行', () => {
  test('第一次点高危行只展开行内确认，不写值、不叠模态；确认在场时再点同一行仍不落值', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const menu = await openTierMenu()
    const row = rowOf(menu, 'full-access') as HTMLElement
    expect(row.getAttribute('data-tone')).toBe('danger')
    await userEvent.click(row)
    const confirm = await screen.findByTestId('auth-tier-confirm')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirm.querySelector('span')?.textContent).toBe(tierCopy['confirmInline.title'])
    expect(resolveEffectiveTier(SESSION).tier).toBe(BUILTIN_DEFAULT_TIER)
    // 第 7 轮 F6（V5-03 旁路）：确认框在场时再点该行只切换确认——高危档的唯一写入口是行内确认钮（P2-3 后文案为「确认授予」）
    await userEvent.click(row)
    expect(screen.queryByTestId('auth-tier-confirm'), '第二次点同一行应把确认收起').toBeNull()
    expect(resolveEffectiveTier(SESSION).tier).toBe(BUILTIN_DEFAULT_TIER)
    await userEvent.click(row)
    expect(screen.getByTestId('auth-tier-confirm'), '第三次点同一行只重新展开确认').toBeInTheDocument()
    expect(resolveEffectiveTier(SESSION).tier).toBe(BUILTIN_DEFAULT_TIER)
    await userEvent.click(screen.getByTestId('auth-tier-confirm-cancel'))
    expect(screen.queryByTestId('auth-tier-confirm')).toBeNull()
    expect(resolveEffectiveTier(SESSION).tier).toBe(BUILTIN_DEFAULT_TIER)
    expect(screen.queryByTestId('auth-tier-announce')).toBeNull()
  })

  test('确认授予：会话层落值 + 一次 `role="status"` 播报（形制对齐 ToolApprovalOutcome）', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const menu = await openTierMenu()
    await userEvent.click(rowOf(menu, 'full-access') as HTMLElement)
    await userEvent.click(await screen.findByTestId('auth-tier-confirm-ok'))
    expect(resolveEffectiveTier(SESSION)).toEqual({
      tier: 'full-access',
      source: 'session',
      stale: false,
    })
    const announce = await screen.findByTestId('auth-tier-announce')
    expect(announce.getAttribute('role')).toBe('status')
    expect(announce.textContent).toBe(tierCopy['full-access.announce'])
    expect(screen.queryByTestId('auth-tier-menu')).toBeNull()
    expect(screen.getByTestId('auth-tier-chip').getAttribute('data-tone')).toBe('danger')
  })

  test('非高危档点一行即生效（不给无谓的第二击）', async () => {
    render(<WorkspaceComposer {...composerProps({ authTierSessionId: 'sess-ask' })} />)
    const menu = await openTierMenu()
    const ask = neutralRow()
    expect(ask.confirmOnSelect || false).toBe(false)
    await userEvent.click(rowOf(menu, ask.id) as HTMLElement)
    expect(screen.queryByTestId('auth-tier-confirm')).toBeNull()
    expect(resolveEffectiveTier('sess-ask').tier).toBe(ask.id)
  })

  test('智能体链在途：芯片仍可点，弹层多一行「自下一次工具调用起生效」（Q-01 已签 A）', async () => {
    // 第 7 轮 F5（V5-02）：判据换成智能体运行态——生产里 `WorkspaceView` 订阅同一枚 store，运行态一变即重渲染 composer
    seedAgentRun(agentRun('awaiting-confirmation'))
    render(<WorkspaceComposer {...composerProps({ running: false })} />)
    const menu = await openTierMenu()
    expect(menu.querySelector('[data-testid="auth-tier-run-hint"]')?.textContent).toContain(
      tierCopy['runScopedHint'],
    )
    expect(resolveEffectiveTier(SESSION).tier).toBe(BUILTIN_DEFAULT_TIER)
  })

  test('直调出图在途 + 智能体链只剩终态运行：不给这行（档位不接直调链，V5-02 的反证）', async () => {
    seedAgentRun(agentRun('succeeded'))
    render(<WorkspaceComposer {...composerProps({ running: true })} />)
    const menu = await openTierMenu()
    expect(menu.querySelector('[data-testid="auth-tier-run-hint"]')).toBeNull()
  })

  test('存着已退场的档位：只提示不改写，生效链降级到内置层并标 stale（F-13）', async () => {
    const retired: AuthTierDescriptor = {
      ...table[0],
      id: 'retired-tier' as AuthTierId,
      wireTier: 'retired-tier',
      order: 98,
      policy: null,
      policyReason: undefined,
      suppresses: [],
    }
    table.push(retired)
    writeSessionTier(SESSION, 'retired-tier' as AuthTierId)
    table.splice(table.indexOf(retired), 1)
    render(<WorkspaceComposer {...composerProps()} />)
    const resolution = resolveEffectiveTier(SESSION)
    expect(resolution.tier).toBe(BUILTIN_DEFAULT_TIER)
    expect(resolution.stale).toBe(true)
    expect(resolution.staleValue).toBe('retired-tier')
    expect(screen.getByTestId('auth-tier-chip').getAttribute('data-stale')).toBe('true')
    const menu = await openTierMenu()
    expect(menu.querySelector('[data-testid="auth-tier-stale"]')?.textContent).toContain('retired-tier')
  })
})

describe('1097 第 7 轮 F4 · 弹层键盘链', () => {
  const activeRow = () =>
    (document.activeElement as HTMLElement | null)?.getAttribute('data-tier') ?? null

  test('芯片方向键开层 → 焦点落当前行 → 方向键 / Home / End 漫游 → Enter 走行的原生语义', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const chip = screen.getByTestId('auth-tier-chip')
    chip.focus()
    const user = userEvent.setup()
    // 芯片上按方向键即开层（Enter/Space 由原生 `<button>` 天然触发 click，不需要组件补处理器）
    await user.keyboard('{ArrowDown}')
    const menu = await screen.findByTestId('auth-tier-menu')
    expect(chip.getAttribute('aria-expanded')).toBe('true')
    // 开层即把焦点交给当前生效档（内置默认档），不等用户再 Tab 一次
    expect(activeRow()).toBe(BUILTIN_DEFAULT_TIER)
    await user.keyboard('{ArrowDown}')
    expect(activeRow()).toBe('full-access')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(activeRow()).toBe('ask-every-time')
    await user.keyboard('{End}')
    expect(activeRow()).toBe('full-access')
    await user.keyboard('{Home}')
    expect(activeRow()).toBe('ask-every-time')
    // 非高危行：Enter 即生效（原生 click），菜单随选档收起
    await user.keyboard('{Enter}')
    expect(resolveEffectiveTier(SESSION).tier).toBe('ask-every-time')
    expect(screen.queryByTestId('auth-tier-menu')).toBeNull()
    expect(document.activeElement, '选档收起后焦点回芯片').toBe(chip)
    // 高危行：Enter 只展开行内确认，第二次 Enter 只收起——F6 的旁路在键盘路径上同样封死
    await user.click(chip)
    await user.keyboard('{End}')
    expect(activeRow()).toBe('full-access')
    await user.keyboard('{Enter}')
    expect(await screen.findByTestId('auth-tier-confirm')).toBeDefined()
    expect(resolveEffectiveTier(SESSION).tier).toBe('ask-every-time')
    await user.keyboard('{Enter}')
    expect(screen.queryByTestId('auth-tier-confirm')).toBeNull()
    expect(resolveEffectiveTier(SESSION).tier).toBe('ask-every-time')
    // Escape：收层并把焦点交回芯片，光标不掉到 body 上
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('auth-tier-menu')).toBeNull()
    expect(document.activeElement).toBe(chip)
  })
})

describe('1097 L1-7 设置页镜像段（F-12）', () => {
  test('选项来自 `defaultableAuthTiers()`，未配置时恢复键置灰、生效徽章读内置层', async () => {
    render(<SettingsAgentsPanel />)
    const section = screen.getByTestId('settings-default-tier')
    const trigger = section.querySelector('[data-testid="settings-default-tier-select"] [role="combobox"]') as HTMLElement
    expect(trigger).toBeDefined()
    await userEvent.click(trigger)
    const options = await screen.findAllByRole('option')
    const expected = defaultableAuthTiers()
    expect(options.length).toBeGreaterThanOrEqual(expected.length)
    const labels = options.map((node) => node.textContent ?? '')
    for (const row of expected) expect(labels.join(' ')).toContain(tierCopy[`${row.id}.label`])
    const reset = screen.getByTestId('settings-default-tier-reset')
    expect((reset as HTMLButtonElement).disabled).toBe(true)
    const effective = screen.getByTestId('settings-default-tier-effective')
    expect(effective.textContent).toContain(tierCopy[`${BUILTIN_DEFAULT_TIER}.label`])
    expect(effective.textContent).toContain(tierCopy['settings.effective'])
  })

  test('改默认值后即时复读生效链；恢复键解禁并回到内置层', async () => {
    render(<SettingsAgentsPanel />)
    const section = screen.getByTestId('settings-default-tier')
    const trigger = section.querySelector('[data-testid="settings-default-tier-select"] [role="combobox"]') as HTMLElement
    await userEvent.click(trigger)
    const target = (await screen.findAllByRole('option')).find(
      (node) => (node.textContent ?? '').includes(tierCopy['ask-every-time.label']),
    ) as HTMLElement
    await userEvent.click(target)
    expect(hasWorkspaceDefaultTier()).toBe(true)
    expect(resolveEffectiveTier(null)).toEqual({ tier: 'ask-every-time', source: 'workspace', stale: false })
    const reset = screen.getByTestId('settings-default-tier-reset') as HTMLButtonElement
    expect(reset.disabled).toBe(false)
    await userEvent.click(reset)
    expect(hasWorkspaceDefaultTier()).toBe(false)
    expect(resolveEffectiveTier(null).source).toBe('builtin')
  })
})

describe('1097 L1-3 两个弹层互斥', () => {
  test('开档位菜单后点「+」：档位菜单收；反向同理（bar 上同时只有一层）', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    await openTierMenu()
    await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
    expect(screen.queryByTestId('auth-tier-menu')).toBeNull()
    expect(document.querySelector('.composer-add-menu:not(.auth-tier-menu)')).not.toBeNull()
    await userEvent.click(screen.getByTestId('auth-tier-chip'))
    expect(await screen.findByTestId('auth-tier-menu')).toBeDefined()
    expect(document.querySelector('.composer-add-menu:not(.auth-tier-menu)')).toBeNull()
  })
})

/**
 * 1097 第 13 轮 V5-05 装配守卫：**芯片的作用域会话必须就是提交载荷的会话**。
 *
 * 档位是按会话记的（`auth-tier-prefs.ts` 的会话层），而 `authTierRunPolicy()` 只在
 * `services/agents.ts` 的 `startAgentRun` 里被消费一次 ⇒ 只要「选档时写的那枚 id」与
 * 「提交时送的那枚 id」不是同一枚，芯片就会显示一个判定核永远拿不到的档位（V5-05 的形状）。
 * 本条不测渲染，只锁三处源码事实——把任一环搬开即转红：
 * ① 芯片只以 `activeSessionId` 作用域挂载，且 `WorkspaceComposer` 在没有会话时**整枚不渲染**
 *    （⇒ 不存在「无会话选档」这条写不进去的路径）；
 * ② 提交走 `ensureActiveSession()`，而该函数**命中现有会话即原样返回**（不另 mint 一枚 ulid）；
 * ③ 提交的 `sessionId` 取自这枚会话，且 `startAgentRun` 用它解析档位。
 */
describe('1097 V5-05 装配守卫：芯片作用域会话与提交载荷会话同源', () => {
  const workspaceView = readFileSync(join(RENDERER, 'components/WorkspaceView.tsx'), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 第 36 轮 N-4：V5-05 三枚源码锁改走「代码面」（只剔 trimStart 后以 // 开头的整行，不剥「// 到行尾」——真源里有含 // 的串）。旧口径下把接线整行加 // 前缀，needle 仍是子串、计数仍是全文本 ⇒ 摘掉装配也全绿；口径同 auth-tier-storage.test.ts 读侧
  const composer = readFileSync(join(RENDERER, 'components/WorkspaceComposer.tsx'), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 同 :507 口径（本件无可复用的读侧助句，插一行即漂自身锚 ⇒ 三枚各自等行扩写）
  const agentsService = readFileSync(join(RENDERER, 'services/agents.ts'), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 同 :507 口径

  test('芯片挂在 `activeSessionId` 上，无会话时不渲染（无会话选档 = 写不进去的档位，本批不存在这条路径）', () => {
    expect(workspaceView).toContain('authTierSessionId={activeSessionId}')
    expect(composer).toContain('{authTierSessionId ? (')
    expect(composer).toContain('useAuthTierMenu(authTierSessionId ?? null)')
  })

  test('提交面的会话来自 `ensureActiveSession`，命中现有会话即原样返回；载荷与会话层读同一枚 id', () => {
    expect(workspaceView).toContain('const session = ensureActiveSession(')
    expect(workspaceView).toContain('sessionId: session.id,')
    // 命中即返回：`current` 来自 `activeSessionIdRef`，另 mint ulid 只发生在本就没有会话时
    const guard = workspaceView.slice(workspaceView.indexOf('function ensureActiveSession'))
    const body = guard.slice(0, guard.indexOf('setSessions('))
    expect(body).toContain('const current = activeSessionIdRef.current')
    expect(body).toMatch(/if \(current\) return current/)
    // 档位只在这枚消费点进载荷（生产消费者唯一 ⇒ 搬走即无人治理）
    expect(agentsService).toContain('...authTierRunPolicy(typeof input.sessionId === ')
    expect(agentsService.match(/authTierRunPolicy\(/g)).toHaveLength(1)
  })
})

/**
 * 1097 第 18c 轮 D-16-01：档位弹层说明行的两行折行与全文兜底。
 *
 * 第 16 轮真机实拍：三档 `desc` 六语 18 行**全部**被裁成半句——行内 `small` 继承了 1094「+」菜单的
 * `nowrap + ellipsis`，而档位说明是整句（de-DE 最长一句需 4 行）。本轮改的是**呈现**不是文案：
 * ① 只覆写 `.auth-tier-menu` 作用域（「+」菜单那枚共享规则必须原样保持单行，否则 1094 的形制被顺带改掉）；
 * ② 说明行折到两行为上限，超两行仍截断 ⇒ 全文另进 `title`（**零新键**：title 与行内文本同取 `descKey`）；
 * ③ 弹层宽度给上限而非定值，1024×700 不溢出也不撑成段落面板。
 * 布局量（真实折行数）不在 jsdom 里断言——那是验收复拍的活，这里只钉「代码已给两行预算 + 全文有兜底」。
 */
describe('1097 第 18c 轮 D-16-01 弹层说明行两行折行与 title 兜底', () => {
  function ruleBody(css: string, selector: string): string {
    const at = css.indexOf(selector)
    expect(at, `desktop.css 缺规则 ${selector}`).toBeGreaterThan(-1)
    const open = at + selector.length
    return css.slice(open, css.indexOf('}', open))
  }

  test('三行说明都带 `title`，且全文与行内文本同源（零新键 ⇒ 截断不吃语义）', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const menu = await openTierMenu()
    const rows = selectableAuthTiers()
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      // `descKey` 带 `authTier.` 前缀，而 `tierCopy` 是组内展平形（`ask-every-time.desc`）⇒ 取词前先剥前缀
      const copyKey = row.descKey.replace(/^authTier\./, '')
      const small = rowOf(menu, row.id)?.querySelector('small')
      expect(small, `缺 ${row.id} 的说明行`).toBeTruthy()
      expect(small?.getAttribute('title'), row.id).toBe(tierCopy[copyKey])
      expect(small?.textContent, row.id).toBe(tierCopy[copyKey])
    }
  })

  test('样式只覆写档位弹层：两行上限 + 宽度上限，而「+」菜单的共享规则仍保持单行', () => {
    const css = readFileSync(join(RENDERER, 'styles/desktop.css'), 'utf8')
    const shell = ruleBody(css, '.auth-tier-menu {')
    expect(shell).toContain('max-width')
    const desc = ruleBody(css, '.auth-tier-menu .auth-tier-row small {')
    expect(desc).toContain('white-space: normal')
    expect(desc).toMatch(/-webkit-line-clamp:\s*2/)
    expect(desc).toContain('overflow: hidden')
    // 反证：共享的单行形制没被顺手改掉（1094「+」菜单的行数与高度由它承担）
    const shared = ruleBody(css, '.composer-add-item small {')
    expect(shared).toContain('white-space: nowrap')
  })
})

/**
 * 1097 第 33 轮 · 落盘装配锁（硬约束「只测函数自身不算，必须证明写侧真的挂上调用点」的 dom 那一半）。
 *
 * 前三例走的是**真入口**：渲染 `WorkspaceComposer` / `SettingsAgentsPanel`，用 `userEvent` 点芯片行与
 * 设置页下拉，然后直接读 prefs 假件里 `spaceforge.authRunTier` 命名空间的键——不是先调
 * `writeSessionTier()` 再夸口「它会落盘」。反向注入：把 `storeSessionTier` / `storeWorkspaceTier` 的调用
 * 从 `writeSessionTier` / `writeWorkspaceDefaultTier` 里删掉，本组第一、二例当场红（P2 / P4 两条读数原记在
 * `docs/test-evidence/1097-accept-r33/e33-probes-storage.out`，该取证面 2026-12-11 清理出仓，`git log --oneline --stat -- docs/test-evidence/` 可回溯）。
 *
 * 本文件的 uid 是空串（没挂 `@/services/auth` 的替身），所以行里的 `owner` 记空串、`hydrateAuthTierMemory()`
 * 不载盘——会话层的「重启读回」那一条由 `tests/renderer/auth-tier-storage.test.ts` 用可控 uid 钉住。
 */
describe('1097 第 33 轮 · 芯片与设置页真的写进本机偏好', () => {
  const NS = 'spaceforge.authRunTier'

  test('点芯片一行 ⇒ 盘上出现 `session.<会话>` 行（带 tier 与 owner），恢复默认则删键', async () => {
    render(<WorkspaceComposer {...composerProps()} />)
    const menu = await openTierMenu()
    const row = rowOf(menu, 'ask-every-time') as HTMLElement
    await userEvent.click(row)
    const stored = prefsService.readPluginValue(NS, `session.${SESSION}`) as Record<string, unknown>
    expect(stored, '芯片那一下没落盘 ⇒ 写侧调用点没挂上').toMatchObject({ tier: 'ask-every-time' })
    expect(Object.keys(stored)).toContain('owner') // 归属位是回收把手，缺它等于「换账号还在生效」
    expect(prefsService.pluginValues(NS)[`ws.ws-auth-tier`], '会话档不该顺手写工作区层').toBeUndefined()
    writeSessionTier(SESSION, null)
    expect(prefsService.readPluginValue(NS, `session.${SESSION}`)).toBeUndefined()
  })

  test('点设置页下拉 ⇒ 盘上出现 `ws.<工作区>` 行；「恢复内置默认」删键而不是写 null', async () => {
    render(<SettingsAgentsPanel />)
    const trigger = screen
      .getByTestId('settings-default-tier')
      .querySelector('[data-testid="settings-default-tier-select"] [role="combobox"]') as HTMLElement
    await userEvent.click(trigger)
    const target = (await screen.findAllByRole('option')).find((node) =>
      (node.textContent ?? '').includes(tierCopy['ask-every-time.label']),
    ) as HTMLElement
    await userEvent.click(target)
    const stored = prefsService.readPluginValue(NS, 'ws.ws-auth-tier') as Record<string, unknown>
    expect(stored, '设置页那一下没落盘 ⇒ 档位用户层仍是内存替身').toMatchObject({
      defaultAuthTier: 'ask-every-time',
      owner: '',
    })
    await userEvent.click(screen.getByTestId('settings-default-tier-reset') as HTMLButtonElement)
    expect(prefsService.readPluginValue(NS, 'ws.ws-auth-tier')).toBeUndefined() // 删键：老版本读到缺键就是「未配置」
  })

  test('复位那条腿之后（挂载同步 / 同机换账号都会走）工作区档仍从盘上读回，界面与生效链一致', async () => {
    const first = render(<SettingsAgentsPanel />)
    const trigger = first.getByTestId('settings-default-tier').querySelector('[role="combobox"]') as HTMLElement
    await userEvent.click(trigger)
    const target = (await screen.findAllByRole('option')).find((node) =>
      (node.textContent ?? '').includes(tierCopy['ask-every-time.label']),
    ) as HTMLElement
    await userEvent.click(target)
    first.unmount()
    resetAuthTierMemory() // 内存工作集清空——旧口径下这里就回内置档了
    expect(resolveEffectiveTier(null)).toEqual({
      tier: 'ask-every-time',
      source: 'workspace',
      stale: false,
    })
    const again = render(<SettingsAgentsPanel />)
    expect(
      again.getByTestId('settings-default-tier-effective').textContent,
    ).toContain(tierCopy['ask-every-time.label'])
  })
})

/** 逐例清场：把本批命名空间整片抹掉（假件的 `values` 不在测试作用域里，只能经服务面删） */
function clearAuthTierRows(): void {
  for (const key of Object.keys(prefsService.pluginValues('spaceforge.authRunTier'))) {
    prefsService.writePluginValue('spaceforge.authRunTier', key, undefined)
  }
}

/**
 * 1097 第 34 轮 S-1 · 无工作区作用域时，设置页不再说「存本机」这句假话。
 *
 * 因果：`writeWorkspaceDefaultTier` 的 `:135` 在 `tierScopeId()` 取不到时走的是 `runtimeDefaultTier`
 * 那条**进程内标量**腿（`auth-tier-storage.test.ts:194-201` 钉的就是它，本组第一例另给一次正面读数），
 * 于是界面那句「按工作区存本机（重启仍生效）」在那个状态下不成立。工单给的二选一里选了**置灰下拉 +
 * 两句承诺条件渲染**（而不是分叉文案）：六语 `authTier.*` 各 25 枚键一枚未增删，闸门 C-09b 的 158 词条槽不受影响。
 * 作用域由 `:27` 的 `readLastWorkspace` 假件翻动，所以本组自带指针复位（写侧那两条腿都不动盘上指针，无副作用）。
 *
 * 反向注入（探针脚本原存 `docs/test-evidence/1097-accept-r34/`，已清理出仓，`git log --oneline --stat -- docs/test-evidence/` 回溯）：`disabled={!scoped}` 摘成 `disabled={false}`
 * ⇒ 第二例红；两句条件渲染还原成无条件 ⇒ 第二例红；`hasTierScope()` 恒 true ⇒ 第二例红。
 */
const DOM_SCOPE = 'ws-auth-tier'
let domScopeId: string | null = DOM_SCOPE

describe('1097 第 34 轮 S-1 · 无作用域态：落盘承诺与下拉可用性同闸', () => {
  const section = () => screen.getByTestId('settings-default-tier')
  const trigger = () =>
    section().querySelector('[data-testid="settings-default-tier-select"] [role="combobox"]') as HTMLButtonElement

  afterEach(() => {
    domScopeId = DOM_SCOPE
  })

  test('有作用域：下拉可用，「按工作区存本机」与行内「（存本机）」两句承诺都在位', () => {
    render(<SettingsAgentsPanel />)
    expect(trigger().disabled, '有作用域时不该置灰').toBe(false)
    expect(section().textContent ?? '').toContain(tierCopy['settings.scope'])
    expect(section().textContent ?? '').toContain(tierCopy['settings.desc'])
    expect(trigger().textContent).toContain(tierCopy[`${BUILTIN_DEFAULT_TIER}.label`])
  })

  test('无作用域：下拉置灰且两句落盘承诺都不出现，生效行仍可见（置灰不是把档位藏掉）', () => {
    domScopeId = null
    render(<SettingsAgentsPanel />)
    expect(trigger().disabled, 'S-1 反向注入靶：`disabled={!scoped}` 摘掉即红').toBe(true)
    const copy = section().textContent ?? ''
    expect(copy).not.toContain(tierCopy['settings.scope'])
    expect(copy).not.toContain(tierCopy['settings.desc'])
    expect(copy).toContain(tierCopy['settings.effective'])
    expect(copy).toContain(tierCopy['settings.title']) // 标题与生效链留着：用户看得见当前档，只是这一档此刻不承诺重启仍生效
    expect(screen.getByTestId('settings-default-tier-reset')).toBeTruthy() // 恢复键仍在位（它的置灰判据是 `!stored`，与本闸不同源，故只钉「没被一起藏掉」）
  })

  test('组件源码锁：判据来自 `hasTierScope()`，可用性判据与承诺句判据同一枚 `scoped`（不是各处硬编码）', () => {
    const source = readFileSync(join(RENDERER, 'components/settings/SettingsAuthTierSection.tsx'), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 同 :507 口径：本例五枚同形串锁 + 一枚反证计数都走代码面（`:702` 的注释已自陈「裸串锁会因注释里还在而假绿」，整行注释化是同一件事的另一形制）
    expect(source).toContain('  hasTierScope, hasWorkspaceDefaultTier,')
    expect(source).toContain('const stored = hasWorkspaceDefaultTier(); const scoped = hasTierScope()')
    expect(source).toContain('value={resolution.tier} disabled={!scoped}') // 取整句而非裸 `disabled={!scoped}`：后者在本文件 :54 的说明注释里也出现一次，裸串锁会「注释里还在」而假绿
    expect(source).toContain("{scoped ? <span>{t('authTier.settings.scope')}</span> : null}")
    expect(source).toContain("{scoped ? <small>{t('authTier.settings.desc')}</small> : null}")
    expect(source.match(/disabled=\{false\}/g), '置灰判据不该写死成常量').toBeNull()
  })
})
