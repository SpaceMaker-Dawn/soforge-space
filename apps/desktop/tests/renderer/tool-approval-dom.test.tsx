import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ToolApprovalRequest } from '@desktop/shared/ipc'
import { ToolApprovalDialog, ToolApprovalOutcome } from '@/components/workspace/ToolApprovalDialog'
import { ToolApprovalOverlay, useToolApprovalState } from '@/components/WorkspaceView'
import { selectableAuthTiers } from '@/workspace/authTier'
import { resetAuthTierMemory, writeSessionTier } from '@/services/auth-tier-prefs'

/**
 * 1093 I-02（IX-02）：审批面的 DOM 契约。
 *
 * - 三枚内容宽度按钮与三值决策一一对应（计数 = 3，不多出「关闭」以外的第四枚）；
 * - 理由可见（本地化后的 `policy.ask` 文案，不裸露机器码）；
 * - Esc 与点「拒绝」同语义：可见终态 = 已拒绝，且不出现成功产物占位。
 *
 * 1097 第 7 轮 F3 追加一条：生效档把策略抬成 `ask` 时，判定核不读会话级放行 ⇒
 * 「本次会话允许」是枚无效钮。**只禁用不隐藏**：1093 IX-02 的验收写死了「动作按钮计数 = 3」。
 *
 * 1097 第 11 轮 P1-A 追加四条：遮罩本体改挂 App 顶层（导出的 `ToolApprovalOverlay`），于是
 * ① 工作台整棵不挂载（`view === 'signin'` / 未登录）时审批面不再出现挂载真空；
 * ② 不 portal 的「已拒绝」终态提示不再被 `<main>` 的 `display: none` 吃掉；
 * ③ 阶段头那一位改走模块级单槽，仍随请求翻转；④ 装配位置有源级守卫——搬回工作台子树即打红。
 *
 * 1097 第 18d 轮 D-16-02 追加两条：按钮态取自遮罩在**收到请求那一刻**算好的档位快照，
 * 弹框后改档不得重算已挂着的那张框（正反两向各一条，另带「新请求按新档」的反证）。
 */
const request: ToolApprovalRequest = {
  requestId: 'approval-1',
  toolId: 'image.generate',
  toolName: '文生图工作流',
  reason: 'policy.ask',
}

/** 替身宿主桥：P1-A 的两例要走「宿主推事件 → 决策回传」这条真链路，故在此记账 */
const bridgeStub = vi.hoisted(() => ({
  listener: null as ((next: ToolApprovalRequest) => void) | null,
  decisions: [] as [string, string][],
}))

vi.mock('@/runtime/adapters/electron/bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime/adapters/electron/bridge')>()
  return {
    ...actual,
    desktopBridge: () => ({ setExternalConfirmPolicy: async () => null, // 18a 桥面新增的外部链镜像位：fake 齐备即可，本例不断它
      onToolApprovalEvent: (cb: (next: ToolApprovalRequest) => void) => {
        bridgeStub.listener = cb
        return () => { bridgeStub.listener = null }
      },
      toolApprovalDecide: async (requestId: string, decision: string) => {
        bridgeStub.decisions.push([requestId, decision])
        return true
      },
    }),
  }
})

/** 与 WorkspaceView 的接线同形：决策后关弹窗，拒绝时展示可见终态 */
function ApprovalHarness() {
  const [pending, setPending] = useState<ToolApprovalRequest | null>(request)
  const [rejected, setRejected] = useState(false)
  return (
    <>
      {pending ? (
        <ToolApprovalDialog
          request={pending}
          onDecide={(decision) => {
            setPending(null)
            setRejected(decision === 'reject')
          }}
        />
      ) : null}
      {rejected ? <ToolApprovalOutcome /> : null}
    </>
  )
}

afterEach(() => {
  resetAuthTierMemory()
  bridgeStub.listener = null
  bridgeStub.decisions = []
})

describe('ToolApprovalDialog', () => {
  test('三枚按钮按决策通道一一对应，理由可见', () => {
    render(<ToolApprovalDialog request={request} onDecide={() => undefined} />)
    const buttons = ['tool-approval-allow-once', 'tool-approval-allow-session', 'tool-approval-reject']
      .flatMap((testId) => screen.getAllByTestId(testId))
    expect(buttons).toHaveLength(3)
    expect(screen.getByTestId('tool-approval-dialog')).toBeInTheDocument()
    const reason = screen.getByTestId('tool-approval-reason')
    expect(reason).toBeVisible()
    expect(reason.textContent).not.toBe('policy.ask')
    expect(reason).toHaveTextContent('确认')
  })

  test('三枚按钮分别回传 allow-once / allow-session / reject', async () => {
    const onDecide = vi.fn()
    render(<ToolApprovalDialog request={request} onDecide={onDecide} />)
    const user = userEvent.setup()
    await user.click(screen.getByTestId('tool-approval-allow-once'))
    await user.click(screen.getByTestId('tool-approval-allow-session'))
    await user.click(screen.getByTestId('tool-approval-reject'))
    expect(onDecide.mock.calls.map(([decision]) => decision)).toEqual([
      'allow-once',
      'allow-session',
      'reject',
    ])
  })

  test('Esc = 拒绝：弹窗关闭、已拒绝终态可见、无成功产物占位', async () => {
    render(<ApprovalHarness />)
    const user = userEvent.setup()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('tool-approval-dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('tool-approval-outcome')).toBeVisible()
    expect(screen.getByTestId('tool-approval-outcome')).toHaveTextContent('已拒绝')
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  test('F3：生效档把策略抬成 ask ⇒ 「本次会话允许」禁用并挂该档说明，另两枚不受影响', async () => {
    const ask = selectableAuthTiers().find((row) => row.policy === 'ask')
    expect(ask, '注册表里必须有把策略抬成 ask 的档位（F3 的判据源）').toBeDefined()
    const sessionRequest: ToolApprovalRequest = { ...request, sessionId: 'sess-ask-tier' }
    writeSessionTier(sessionRequest.sessionId, ask!.id)
    const onDecide = vi.fn()
    render(<ToolApprovalDialog request={sessionRequest} onDecide={onDecide} />)
    const session = screen.getByTestId('tool-approval-allow-session')
    const user = userEvent.setup()
    expect(session).toBeDisabled()
    expect(session.getAttribute('data-session-grant')).toBe('unread')
    // title 取自该档 descKey 词条（组件不拼串、不点名档位）——本用例的 i18n 落点是 zh-CN 母本
    expect(session.getAttribute('title')).toContain('工具调用')
    await user.click(session)
    expect(onDecide).not.toHaveBeenCalled()
    expect(screen.getByTestId('tool-approval-allow-once')).toBeEnabled()
    expect(screen.getByTestId('tool-approval-reject')).toBeEnabled()
    await user.click(screen.getByTestId('tool-approval-allow-once'))
    expect(onDecide.mock.calls.map(([decision]) => decision)).toEqual(['allow-once'])
  })

  test('F3 反证：内置默认档（无策略覆盖）照旧三枚全可用——禁用只由生效档驱动', async () => {
    const sessionRequest: ToolApprovalRequest = { ...request, sessionId: 'sess-default-tier' }
    const onDecide = vi.fn()
    render(<ToolApprovalDialog request={sessionRequest} onDecide={onDecide} />)
    const session = screen.getByTestId('tool-approval-allow-session')
    expect(session).toBeEnabled()
    expect(session.getAttribute('data-session-grant')).toBeNull()
    expect(session.getAttribute('title')).toBeNull()
    await userEvent.setup().click(session)
    expect(onDecide.mock.calls.map(([decision]) => decision)).toEqual(['allow-session'])
  })
})

/** 阶段头位的消费面（`WorkspaceView` 内部用它驱动 `awaitingApproval`） */
function PendingProbe() {
  const { active } = useToolApprovalState()
  return <span data-testid="approval-pending">{active ? 'awaiting' : 'idle'}</span>
}

/**
 * 复刻 App.tsx 的顶层装配：`view !== 'workspace'` 时 `WorkspaceView.tsx` 的 `styleVars` 会给
 * `WorkspaceLayout` 的 `<main className="ws-page">` 整棵打上 `display: none`，遮罩挂在它的兄弟位。
 *
 * 两条可见性事实分开取证（`UiModal` 经 `Portal` 落 `document.body`，故对话框本身不受 `<main>`
 * 隐藏影响；`ToolApprovalOutcome` 是普通节点、不 portal ⇒ 提层前它正是被这层 `display: none` 吃掉的）。
 */
function AppLevelHarness() {
  return (
    <>
      <main className="ws-page" style={{ display: 'none' }} aria-label="workspace">
        <PendingProbe />
        <button type="button">工作台内动作</button>
      </main>
      <ToolApprovalOverlay />
    </>
  )
}

const rendererRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

describe('ToolApprovalOverlay（1097 第 11 轮 P1-A：遮罩提到 App 顶层）', () => {
  test('工作台整棵不挂载（`view === \'signin\'` 的形状）时审批面仍挂载、三钮仍能把决策送回宿主', async () => {
    render(<ToolApprovalOverlay />)
    const user = userEvent.setup()
    act(() => { bridgeStub.listener?.(request) })
    expect(screen.getByTestId('tool-approval-dialog')).toBeVisible()
    expect(screen.getByTestId('tool-approval-reason')).toBeVisible()
    await user.click(screen.getByTestId('tool-approval-allow-once'))
    await waitFor(() => expect(bridgeStub.decisions).toEqual([['approval-1', 'allow-once']]))
    expect(screen.queryByTestId('tool-approval-dialog')).not.toBeInTheDocument()
  })

  test('工作台子树被 display:none 隐藏时，拒绝终态提示照旧可见（该节点不 portal，提层前正是被吃掉的）', async () => {
    render(<AppLevelHarness />)
    const user = userEvent.setup()
    act(() => { bridgeStub.listener?.(request) })
    const dialog = screen.getByTestId('tool-approval-dialog')
    expect(dialog).toBeVisible()
    // 遮罩不落进被隐藏的那棵子树（把挂载搬回工作台内 ⇒ 本条与守卫同时红）
    expect(document.querySelector('main.ws-page')?.querySelector('[data-testid="tool-approval-dialog"]')).toBeNull()
    // 同一工具第二次调用仍会弹：`allow-once` 不落持久授予
    await user.click(screen.getByTestId('tool-approval-allow-once'))
    await waitFor(() => expect(bridgeStub.decisions).toEqual([['approval-1', 'allow-once']]))
    act(() => { bridgeStub.listener?.(request) })
    await user.click(screen.getByTestId('tool-approval-reject'))
    await waitFor(() => expect(bridgeStub.decisions).toHaveLength(2))
    expect(bridgeStub.decisions[1]).toEqual(['approval-1', 'reject'])
    expect(screen.getByTestId('tool-approval-outcome')).toBeVisible()
    expect(screen.getByTestId('tool-approval-outcome')).toHaveTextContent('已拒绝')
  })

  test('提层后阶段头那一位仍随请求翻转：跨组件发布 idle → awaiting', () => {
    render(<AppLevelHarness />)
    expect(screen.getByTestId('approval-pending')).toHaveTextContent('idle')
    act(() => { bridgeStub.listener?.(request) })
    expect(screen.getByTestId('approval-pending')).toHaveTextContent('awaiting')
  })

  test('装配守卫：遮罩挂在 App 顶层无条件位，工作台子树不再渲染它', () => {
    const app = readFileSync(join(rendererRoot, 'src/renderer/src/App.tsx'), 'utf8')
    const workspaceView = readFileSync(join(rendererRoot, 'src/renderer/src/components/WorkspaceView.tsx'), 'utf8')
    // 前提仍在：工作台确实受 `visible` 闸控（闸控被拆掉 ⇒ 本用例前提消失，须一并复核）
    expect(app).toContain("visible={view === 'workspace'}")
    // 无条件、6 空格缩进（= AppLayout children 层级），且落在 `<WorkspaceView … />` 之后
    expect(app).toMatch(/\n {6}<ToolApprovalOverlay \/>\n/)
    const workspaceBlockEnd = app.indexOf('/>', app.indexOf('<WorkspaceView'))
    expect(app.indexOf('<ToolApprovalOverlay />')).toBeGreaterThan(workspaceBlockEnd)
    // 遮罩本体不再经工作台的 children 区（也就不再受壳是否声明 `overlay` 区域牵连）
    expect(workspaceView).not.toContain('toolApprovalOverlay.overlay')
    expect(workspaceView).toContain('export function ToolApprovalOverlay')
  })
})

/**
 * 1097 第 18d 轮 D-16-02：按钮态在**弹出时刻**冻结。
 *
 * 真机现场（`p675-freeze3.out`）：ask 期弹出的审批框挂着不动，用户约 40s 后把档位切到
 * `full-access`，同一张框的「本次会话允许」由禁用变回可用——可用性跟了当前档而不是提交时刻。
 * 宿主侧的决策（`tool-pipeline.ts` 是否消费会话放行）在请求发出那一刻已经定了，所以渲染面
 * 也只有按同一时刻说话才对得上；改档的生效点是下一次工具调用（下一张框），与
 * `authTier.runScopedHint` 的口径一致。
 */
describe('1097 第 18d 轮 D-16-02：已弹出框的档位判定冻结在弹出时刻', () => {
  test('ask 期弹出的框：切到免应答档后仍禁用、仍挂原说明；结算后的新请求才按新档判定', async () => {
    const ask = selectableAuthTiers().find((row) => row.policy === 'ask')
    const quiet = selectableAuthTiers().find((row) => row.policy !== 'ask')
    expect(ask, '注册表必须有把策略抬成 ask 的档位（F3 / D-16-02 的判据源）').toBeDefined()
    expect(quiet, '注册表必须有不动会话放行的档位（本例的改档目标）').toBeDefined()
    const { rerender } = render(<AppLevelHarness />)
    const sessionRequest: ToolApprovalRequest = { ...request, sessionId: 'sess-freeze-ask' }
    writeSessionTier(sessionRequest.sessionId, ask!.id)
    act(() => { bridgeStub.listener?.(sessionRequest) })
    const session = () => screen.getByTestId('tool-approval-allow-session')
    expect(session()).toBeDisabled()
    expect(session()).toHaveAttribute('data-session-grant', 'unread')
    const frozenTitle = session().getAttribute('title')
    expect(frozenTitle).toContain('工具调用')
    // 用户去切档（不改这张框的状态，只改生效链）
    writeSessionTier(sessionRequest.sessionId, quiet!.id)
    rerender(<AppLevelHarness />)
    // 撤掉遮罩里的快照 ⇒ 这三条一起红（禁用解除、`data-session-grant` 消失、title 变 null）
    expect(session()).toBeDisabled()
    expect(session()).toHaveAttribute('data-session-grant', 'unread')
    expect(session().getAttribute('title')).toBe(frozenTitle)
    // 另两枚与档位无关，任何时刻都可用
    expect(screen.getByTestId('tool-approval-allow-once')).toBeEnabled()
    expect(screen.getByTestId('tool-approval-reject')).toBeEnabled()
    // 反证：冻结只属这张框，不是把判据焊死在第一次弹框
    const user = userEvent.setup()
    await user.click(screen.getByTestId('tool-approval-allow-once'))
    await waitFor(() => expect(bridgeStub.decisions).toEqual([['approval-1', 'allow-once']]))
    await waitFor(() => expect(screen.queryByTestId('tool-approval-dialog')).not.toBeInTheDocument())
    act(() => { bridgeStub.listener?.(sessionRequest) })
    expect(session()).toBeEnabled()
    expect(session().hasAttribute('data-session-grant')).toBe(false)
    expect(session().hasAttribute('title')).toBe(false)
  })

  test('反方向同形：免应答期弹出的框不因随后切回 ask 档而被禁用', () => {
    const ask = selectableAuthTiers().find((row) => row.policy === 'ask')
    const quiet = selectableAuthTiers().find((row) => row.policy !== 'ask')
    expect(ask, '注册表必须有把策略抬成 ask 的档位').toBeDefined()
    expect(quiet, '注册表必须有不动会话放行的档位').toBeDefined()
    const { rerender } = render(<AppLevelHarness />)
    const sessionRequest: ToolApprovalRequest = { ...request, sessionId: 'sess-freeze-quiet' }
    writeSessionTier(sessionRequest.sessionId, quiet!.id)
    act(() => { bridgeStub.listener?.(sessionRequest) })
    const session = () => screen.getByTestId('tool-approval-allow-session')
    expect(session()).toBeEnabled()
    writeSessionTier(sessionRequest.sessionId, ask!.id)
    rerender(<AppLevelHarness />)
    expect(session()).toBeEnabled()
    expect(session().hasAttribute('data-session-grant')).toBe(false)
    expect(session().hasAttribute('title')).toBe(false)
  })
})
