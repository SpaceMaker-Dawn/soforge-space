import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfirmOutcome, ConfirmationRequest } from '@soforge/harness-core'
import { IPC } from '@soforge/harness-protocol'

/**
 * 1097 第 8 轮 V5-04：智能体链的工具审批改投应用内 `ToolApprovalDialog`（宿主半段）。
 *
 * 钉住三件事：
 * ① `client === 'agent'` 与 `desktop` 同走 `requestDesktopApproval`，**不再落 OS 原生模态**
 *    （`dialog.showMessageBox` 零调用）——原生框把父窗 disable、无人应答即整条运行挂死；
 * ② 无人应答一律落闭集内的 `unavailable` / `cancelled`，既不静默放行也不永久悬挂：
 *    应用内等待表有界（`APPROVAL_WAIT_MS`）、原生兑底有界（`NATIVE_CONFIRM_DEADLINE_MS`）；
 * ③ 原生框文案不再直出发起方枚值与提示词全文（截图会入证，正文与凭据形状不得进框）。
 *
 * 断言一律写「全路径 + 符号名」：`host/src/main/bindings/confirm-native.ts` 的
 * `createNativeConfirmBinding` / `withinNativeConfirmDeadline`，与
 * `host/src/main/bindings/ipc/tool-ipc.ts` 的 `createToolApprovalBridge`。
 */
const fake = vi.hoisted(() => {
  const state: { windows: unknown[] } = { windows: [] }
  return {
    state,
    send: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
    showMessageBox: vi.fn(),
  }
})

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => fake.state.windows },
  dialog: { showMessageBox: fake.showMessageBox },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createNativeConfirmBinding, NATIVE_CONFIRM_DEADLINE_MS } from '@host/main/bindings/confirm-native'
import { setConfirmPrefs } from '@host/main/confirm-prefs'
import { APPROVAL_WAIT_MS, createToolApprovalBridge, registerToolIpc } from '@host/main/bindings/ipc/tool-ipc'
import type { IpcHandle } from '@host/main/bindings/ipc/transport'

const CLOSED_SET: readonly ConfirmOutcome[] = ['allowed-once', 'allowed-session', 'rejected', 'cancelled', 'unavailable']
const LONG_PROMPT = 'a red dragon '.repeat(40)

function request(overrides: Partial<ConfirmationRequest> = {}): ConfirmationRequest {
  return {
    requestId: 'approval-agent',
    toolId: 'image.t2i',
    client: 'agent',
    skillId: 't2i',
    skillName: '文生图',
    reason: 'policy.ask',
    prompt: LONG_PROMPT,
    count: 1,
    ratio: '1:1',
    seed: '1',
    steps: 20,
    cfg: '7',
    ...overrides,
  }
}

function fakeWindow() {
  return {
    isDestroyed: () => false,
    // 主窗可见性三判据（N1 的分支条件）：本文件的窗口一律按「前台」建模，唤回用例在 tool-approval-ipc.test.ts
    isVisible: () => true,
    isMinimized: () => false,
    isFocused: () => true,
    webContents: { isDestroyed: () => false, send: fake.send },
    once: fake.on,
    removeListener: fake.removeListener,
  }
}

/** 原生框的调用参数（`confirmHarnessInvocation` 组好的 `options`） */
function boxOptions(): { title: string; message: string; detail: string } {
  return fake.showMessageBox.mock.calls[0][1] as { title: string; message: string; detail: string }
}

beforeEach(() => {
  fake.state.windows = [fakeWindow()]
  fake.send.mockClear()
  fake.on.mockClear()
  fake.removeListener.mockClear()
  fake.showMessageBox.mockReset()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('1097 V5-04 审批载体改造（confirm-native 路由 + 有界兑底）', () => {
  it('createNativeConfirmBinding：agent 与 desktop 同走应用内应答面，原生框零调用', async () => {
    const bridge = vi.fn(async () => 'allowed-session' as ConfirmOutcome)
    const confirm = createNativeConfirmBinding({ requestDesktopApproval: bridge })
    await expect(confirm(request())).resolves.toBe('allowed-session')
    expect(bridge).toHaveBeenCalledTimes(1)
    expect(fake.showMessageBox).not.toHaveBeenCalled()
    await expect(confirm(request({ client: 'desktop', requestId: 'approval-desktop' }))).resolves.toBe('allowed-session')
    expect(fake.showMessageBox).not.toHaveBeenCalled()
  })

  it('应用内面缺失或无应答：原样落 unavailable，既不补开原生框也不静默放行', async () => {
    const withoutBridge = createNativeConfirmBinding({})
    await expect(withoutBridge(request())).resolves.toBe('unavailable')
    expect(fake.showMessageBox).not.toHaveBeenCalled()

    const silent = vi.fn(async () => 'unavailable' as ConfirmOutcome)
    const confirm = createNativeConfirmBinding({ requestDesktopApproval: silent })
    await expect(confirm(request({ requestId: 'approval-silent' }))).resolves.toBe('unavailable')
    expect(fake.showMessageBox).not.toHaveBeenCalled()
  })

  it('agent 走应用内仍不抬审批结果闭集：五值原样透传', async () => {
    for (const outcome of CLOSED_SET) {
      const confirm = createNativeConfirmBinding({ requestDesktopApproval: vi.fn(async () => outcome) })
      await expect(confirm(request({ requestId: `approval-${outcome}` }))).resolves.toBe(outcome)
    }
    expect(fake.showMessageBox).not.toHaveBeenCalled()
  })

  it('非应用内来源仍落原生框，但 withinNativeConfirmDeadline 到点即 cancelled（有界，不悬挂）', async () => {
    // 1097 第 14 轮：预算改由 `externalConfirmWait` 偏好决定（默认 `5m`）。本例刻意选 `2m` 档，
    // 与同文件的 `NATIVE_CONFIRM_DEADLINE_MS` 常量对齐，证明「到点结算」这条收口仍按当前档位走。
    setConfirmPrefs({ externalConfirmWait: '2m' })
    fake.showMessageBox.mockReturnValue(new Promise<never>(() => {}))
    const permission = vi.fn()
    const confirm = createNativeConfirmBinding({ onPermissionRequest: permission })
    const pending = confirm(request({ client: 'legacy-mcp-client', requestId: 'approval-mcp' }))
    let settled: ConfirmOutcome | 'pending' = 'pending'
    void pending.then((outcome) => {
      settled = outcome
    })
    await vi.advanceTimersByTimeAsync(NATIVE_CONFIRM_DEADLINE_MS - 1000)
    expect(settled).toBe('pending')
    expect(permission).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe('cancelled')
  })

  it('原生框文案只给技能名与关键入参：发起方枚值与提示词全文不整段进框', async () => {
    fake.showMessageBox.mockResolvedValue({ response: 0 } as never)
    const confirm = createNativeConfirmBinding({})
    await expect(confirm(request({ client: 'legacy-mcp-client', requestId: 'approval-mcp-copy' }))).resolves.toBe('allowed-once')
    const options = boxOptions()
    expect(options.message).not.toContain('legacy-mcp-client')
    expect(options.message).not.toContain('agent')
    expect(options.message).toContain('文生图')
    expect(options.detail).not.toContain(LONG_PROMPT)
    expect(options.detail).toContain('a red dragon')
    expect(options.detail.length).toBeLessThan(LONG_PROMPT.length + 120)
  })

  it('原生框抛错按 cancelled 结算（不产生放行）', async () => {
    fake.showMessageBox.mockRejectedValue(new Error('window destroyed'))
    const confirm = createNativeConfirmBinding({})
    await expect(confirm(request({ client: 'modern-mcp-client', requestId: 'approval-mcp-throw' }))).resolves.toBe('cancelled')
  })

  it('createToolApprovalBridge：渲染层不应答到 APPROVAL_WAIT_MS 按 unavailable 收口，且 requestId 不再可消费', async () => {
    const map = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
    registerToolIpc(((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
      map.set(channel, fn)
    }) as IpcHandle)
    const decide = map.get(IPC.toolApprovalDecide)!
    const bridge = createToolApprovalBridge()
    const pending = bridge(request({ client: 'agent', requestId: 'approval-timeout' }))
    expect(fake.send).toHaveBeenCalledWith(IPC.toolApprovalEvent, expect.objectContaining({
      requestId: 'approval-timeout',
      toolId: 'image.t2i',
    }))
    let settled: ConfirmOutcome | 'pending' = 'pending'
    void pending.then((outcome) => {
      settled = outcome
    })
    await vi.advanceTimersByTimeAsync(APPROVAL_WAIT_MS - 1000)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe('unavailable')
    expect(decide({} as never, 'approval-timeout', 'allow-once')).toBe(false)
  })
})
