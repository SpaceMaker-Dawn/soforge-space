import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmationRequest } from '@soforge/harness-core'
import { IPC } from '@soforge/harness-protocol'

/**
 * 1093 I-02（IX-02 宿主半段）：`tools:approval-event` → 渲染层 → `tool:approval-decide`
 * 的等待表必须一发一收、恰一次消费；窗口关闭/缺失不悬挂。
 * 1097 第 9 轮 N1：主窗在后台时桥要多投一条 `waiting-answer` 唤回，且同 `requestId` 只发一次。
 */
const fake = vi.hoisted(() => {
  const state: { windows: unknown[] } = { windows: [] }
  return {
    state,
    send: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
  }
})

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => fake.state.windows },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createToolApprovalBridge, registerToolIpc } from '@host/main/bindings/ipc/tool-ipc'
import type { IpcHandle } from '@host/main/bindings/ipc/transport'

function request(overrides: Partial<ConfirmationRequest> = {}): ConfirmationRequest {
  return {
    requestId: 'approval-1',
    toolId: 'image.t2i',
    client: 'desktop',
    skillId: 't2i',
    skillName: '文生图',
    reason: 'policy.ask',
    prompt: 'a hero',
    count: 1,
    ratio: '1:1',
    seed: '1',
    steps: 20,
    cfg: '7',
    ...overrides,
  }
}

/** 窗口可见性三判据由用例给（N1 的分支条件）：默认「可见且聚焦」= 前台，不该打扰 */
function fakeWindow(visibility: { visible?: boolean; minimized?: boolean; focused?: boolean } = {}) {
  return {
    isDestroyed: () => false,
    isVisible: () => visibility.visible ?? true,
    isMinimized: () => visibility.minimized ?? false,
    isFocused: () => visibility.focused ?? true,
    webContents: { isDestroyed: () => false, send: fake.send },
    once: fake.on,
    removeListener: fake.removeListener,
  }
}

function handlers() {
  const map = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const handle = ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
    map.set(channel, fn)
  }) as IpcHandle
  registerToolIpc(handle)
  return map
}

beforeEach(() => {
  fake.state.windows = [fakeWindow()]
  fake.send.mockClear()
  fake.on.mockClear()
  fake.removeListener.mockClear()
})

describe('1093 I-02 工具审批 IPC', () => {
  it('推 events → decide 回传三值，requestId 只消费一次', async () => {
    const map = handlers()
    const decide = map.get(IPC.toolApprovalDecide)!
    const bridge = createToolApprovalBridge()
    const pending = bridge(request())
    expect(fake.send).toHaveBeenCalledWith(IPC.toolApprovalEvent, expect.objectContaining({
      requestId: 'approval-1',
      toolId: 'image.t2i',
      toolName: '文生图工作流',
      reason: 'policy.ask',
    }))
    expect(decide({} as never, 'approval-1', 'allow-once')).toBe(true)
    await expect(pending).resolves.toBe('allowed-once')
    // 同 requestId 不能二次消费
    expect(decide({} as never, 'approval-1', 'reject')).toBe(false)
  })

  it('reject / allow-session 映射到管道闭集', async () => {
    const decide = handlers().get(IPC.toolApprovalDecide)!
    const bridge = createToolApprovalBridge()
    const rejected = bridge(request({ requestId: 'r-reject' }))
    decide({} as never, 'r-reject', 'reject')
    await expect(rejected).resolves.toBe('rejected')
    const session = bridge(request({ requestId: 'r-session' }))
    decide({} as never, 'r-session', 'allow-session')
    await expect(session).resolves.toBe('allowed-session')
  })

  it('窗口关闭按 cancelled 收口；无窗口按 unavailable；非法决策拒收', async () => {
    const decide = handlers().get(IPC.toolApprovalDecide)!
    const bridge = createToolApprovalBridge()
    const pending = bridge(request({ requestId: 'r-close' }))
    const closed = fake.on.mock.calls.find(([name]) => name === 'closed')?.[1] as () => void
    closed()
    await expect(pending).resolves.toBe('cancelled')

    fake.state.windows = []
    await expect(bridge(request({ requestId: 'r-none' }))).resolves.toBe('unavailable')

    expect(() => decide({} as never, 'r-x', 'approve')).toThrow('审批决策不合法')
    expect(() => decide({} as never, '', 'reject')).toThrow('审批请求标识不合法')
  })
})

describe('1097 第 9 轮 N1 后台待审批唤回', () => {
  it('事件已推出且主窗隐藏 ⇒ 通知恰 1 次；结算后同 requestId 的重复事件不叠发', async () => {
    const onApprovalPending = vi.fn()
    const decide = handlers().get(IPC.toolApprovalDecide)!
    fake.state.windows = [fakeWindow({ visible: false })]
    const bridge = createToolApprovalBridge({ onApprovalPending })
    const pending = bridge(request({ requestId: 'r-nudge-hidden' }))
    expect(fake.send).toHaveBeenCalledWith(IPC.toolApprovalEvent, expect.objectContaining({ requestId: 'r-nudge-hidden' }))
    expect(onApprovalPending).toHaveBeenCalledTimes(1)
    decide({} as never, 'r-nudge-hidden', 'reject')
    await expect(pending).resolves.toBe('rejected')
    // 已结算的请求再来一次事件：不得把用户拉回陈旧的待审批态
    const restale = bridge(request({ requestId: 'r-nudge-hidden' }))
    expect(onApprovalPending).toHaveBeenCalledTimes(1)
    decide({} as never, 'r-nudge-hidden', 'reject')
    await restale
  })

  it('主窗可见且聚焦 ⇒ 零通知；失焦与最小化各唤回一条（不同 requestId）', async () => {
    const onApprovalPending = vi.fn()
    const decide = handlers().get(IPC.toolApprovalDecide)!
    const bridge = createToolApprovalBridge({ onApprovalPending })
    const foreground = bridge(request({ requestId: 'r-nudge-front' }))
    expect(onApprovalPending).not.toHaveBeenCalled()
    decide({} as never, 'r-nudge-front', 'reject')
    await expect(foreground).resolves.toBe('rejected')

    fake.state.windows = [fakeWindow({ focused: false })]
    const blurred = bridge(request({ requestId: 'r-nudge-blur' }))
    expect(onApprovalPending).toHaveBeenCalledTimes(1)

    fake.state.windows = [fakeWindow({ minimized: true })]
    const minimized = bridge(request({ requestId: 'r-nudge-min' }))
    expect(onApprovalPending).toHaveBeenCalledTimes(2)

    decide({} as never, 'r-nudge-blur', 'reject')
    decide({} as never, 'r-nudge-min', 'reject')
    await Promise.all([blurred, minimized])
  })

  it('事件推不出去 ⇒ 不唤回，等待表按 unavailable 收口（唤回只在真有待审批时发生）', async () => {
    const onApprovalPending = vi.fn()
    fake.send.mockImplementationOnce(() => {
      throw new Error('webContents destroyed')
    })
    fake.state.windows = [fakeWindow({ visible: false })]
    const bridge = createToolApprovalBridge({ onApprovalPending })
    await expect(bridge(request({ requestId: 'r-nudge-sendfail' }))).resolves.toBe('unavailable')
    expect(onApprovalPending).not.toHaveBeenCalled()
  })
})
