import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { WorkspaceView } from '@/components/WorkspaceView'
import type { WorkspaceSessionStore } from '@/workspace/data/sessionStore'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import { composerInstructionMode, selectableComposerModes } from '@/workspace/composerMode'

/**
 * 1095 D-01 / D-07 的**挂载态**判据：本文件是全仓第一个真挂载 `WorkspaceView` 的用例
 * （改前 `grep -rln "render(<WorkspaceView" apps/desktop/tests` = 0 命中）。
 *
 * 为什么必须挂到这一层：D-01 是「欢迎态 `agentRunStarting === activeSessionId` 两侧同为 `null`
 * → 恒真 → 首帧即锁座」，它跨 `WorkspaceView`（判锁）与 `WorkspaceComposer`（按锁渲染）两个组件，
 * 只在 composer 一层挂载永远看不到 `seatLocked` 的真实取值；而源码串断言（`minimal-mode-gate` 旧写法）
 * 恰恰把那条错误表达式原样锁死过一轮。
 *
 * 桥替身：`desktopBridge() → null` 是本仓既有的降级口径（组件内 15 处 `hasDesktopBridge()` 守卫），
 * 于是挂载即落在「无会话、无在途运行」的欢迎态——正是 D-01 的靶态；判锁、座位、投影条全是真代码。
 */

vi.mock('@/runtime/adapters/electron/bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime/adapters/electron/bridge')>()
  return { ...actual, desktopBridge: () => null }
})

// jsdom 没有 scrollTo：滚动同步是真代码，替身只补这个缺失的宿主 API，不改判定路径
Element.prototype.scrollTo = () => {}

/** 空存储：`list()` 返回零会话，等价于新用户首帧 */
function emptyStore(): WorkspaceSessionStore {
  return {
    persistent: true,
    userId: 'user-1',
    list: async () => [] as WorkspaceSessionDoc[],
    listAll: async () => [] as WorkspaceSessionDoc[],
    put: async () => {},
    remove: async () => {},
    listWorkspaces: async () => [],
    putWorkspace: async () => {},
    close: () => {},
  }
}

function mountView() {
  return render(
    <WorkspaceView
      store={emptyStore()}
      userId="user-1"
      memberActive
      onOpenSettings={vi.fn()}
      onLogout={vi.fn()}
      onTitle={vi.fn()}
      onStats={vi.fn()}
      onMembershipRequired={vi.fn()}
      onLoginRequired={vi.fn()}
      onSignIn={vi.fn()}
    />,
  )
}

afterEach(() => {
  vi.clearAllMocks()
})

test('D-01：欢迎态（无消息、无在途运行）座位不得判锁——智能体下拉可选、无锁定标记', async () => {
  mountView()
  // 恒真 bug 的症状就是「首帧只有 agent-seat-locked」，所以先断可选项在场
  const seat = await screen.findByTestId('agent-seat')
  expect(screen.queryByTestId('agent-seat-locked')).toBeNull()
  expect(seat.querySelector('button')).not.toBeNull()
  expect(seat.querySelector('button')!.hasAttribute('disabled')).toBe(false)
})

test('D-01/D-04：欢迎态敲入命中词后，自动分派投影行出现（锁态下它整块不渲染）', async () => {
  mountView()
  const box = await screen.findByRole('textbox')
  // 「少女」是 character 一级独占词（check-agent-keywords 的 93 条溯源之一）
  await userEvent.type(box, '画一个赛博少女')
  await waitFor(() => expect(screen.getByTestId('composer-routing')).toBeInTheDocument())
})

/**
 * D-04 的端到端半边：真入口点一次「+ → 会话态」，hero 徽章与占位都要改口。
 * 组件层用例只能证明「给定 agentMode 时长这样」，证明不了视图把落值接上了——
 * 而 D-04 的原始症状正是「点完菜单除了 aria-current 什么都不变」。
 */
test('D-04：欢迎态点「+ → 会话态」切档，hero 徽章与输入框占位随之改口', async () => {
  mountView()
  const badge = (await screen.findByTestId('composer-mode-badge')) as HTMLElement
  const box = screen.getByRole('textbox') as HTMLTextAreaElement
  const beforeBadge = badge.textContent
  const beforePlaceholder = box.placeholder
  await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
  const menu = await screen.findByRole('menu')
  // 挑一枚文案与当前徽章不同的行（不点名形态 id：注入第三态时本条照样成立）
  const target = Array.from(menu.querySelectorAll<HTMLElement>('[data-composer-mode]')).find(
    (row) => (row.querySelector('b')?.textContent ?? '') !== beforeBadge,
  ) as HTMLElement
  expect(target).toBeTruthy()
  await userEvent.click(target)
  await waitFor(() => expect(screen.getByTestId('composer-mode-badge').textContent).not.toBe(beforeBadge))
  expect(screen.getByRole('textbox').placeholder).not.toBe(beforePlaceholder)
})

/**
 * 1095 验收第 2 轮 N1（P2）的挂载态回归：`clearChapter`（「+」→「改用创作指令」）曾先
 * `setPrompt('')` 再切形态，实测把 341 字正文清成 0，而撤销条六语无条件播报「正文仍保留」，
 * 点撤销只回形态不回正文——文案与行为互相矛盾，用户按文案撤销后拿到空框。
 * 修法取注册表既有的「切档不碰正文」语义（C-20 ②：带不带正文只由 `payloadField === 'chapterText'` 决定），回切只换形态与载荷字段位。
 * 本用例走真入口（挂载 `WorkspaceView` + 真「+」菜单）钉住三条：
 * ① 进资料位不销毁正文；② 回切不销毁正文；③ 撤销对称回到切前形态（回切入口重新在场）且正文在场。
 * 形态的可观察代理取「撤销条播报的档位名」与「回切入口是否在场」：本夹具无桥、目录为空，
 * `composer-mode-badge` 与占位符都不随形态变（占位符被智能体提示词覆盖），不能当代理。
 */
test('N1：资料位回切保留正文，撤销对称回到切前形态与正文（原缺陷是清空）', async () => {
  mountView()
  // 靶形态取注册表里吃资料文本位的那一行（不点名形态 id：注入第三态时本条照样成立）
  const payloadRow = selectableComposerModes().find((row) => row.payloadField === 'chapterText')
  expect(payloadRow, '注册表里得有一枚吃资料文本位的形态').toBeTruthy()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, '第一章 暮色下的废弃工厂，看台空无一人')
  const typed = box.value
  const text = () => (screen.getByRole('textbox') as HTMLTextAreaElement).value
  const openAddMenu = async () => {
    await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
    await screen.findByRole('menu')
  }
  const modeRow = (id: string) => document.querySelector(`[data-composer-mode="${id}"]`) as HTMLElement
  const modeLabel = (id: string) => (modeRow(id).querySelector('b') as HTMLElement).textContent
  const undoText = () => screen.getByTestId('composer-mode-undo').textContent
  // ① 进资料位：切档本身不得碰正文
  await openAddMenu()
  const payloadLabel = modeLabel(payloadRow!.id)
  await userEvent.click(modeRow(payloadRow!.id))
  await waitFor(() => expect(undoText()).toContain(payloadLabel!))
  expect(text()).toBe(typed)
  // ② 资料位回切（N1 病根，改前实测 `textLen=0`；菜单说明与实际一致由组件层用例判）
  await openAddMenu()
  const clearItem = (await screen.findByRole('menuitem', { name: /^改用创作指令/ })) as HTMLElement
  const plainLabel = modeLabel(composerInstructionMode()!)
  await userEvent.click(clearItem)
  await waitFor(() => expect(undoText()).toContain(plainLabel!))
  expect(text()).toBe(typed)
  // ③ 撤销一次 = 对称回切：回到切前形态（回切入口重新在场）且正文原样在场
  const undoBar = screen.getByTestId('composer-mode-undo')
  expect(undoBar.textContent).toContain('正文仍保留')
  await userEvent.click(within(undoBar).getByRole('button', { name: '撤销' }))
  await waitFor(() => expect(screen.queryByTestId('composer-mode-undo')).toBeNull())
  expect(text()).toBe(typed)
  await openAddMenu()
  expect(screen.getByRole('menuitem', { name: /^改用创作指令/ })).toBeInTheDocument()
})
