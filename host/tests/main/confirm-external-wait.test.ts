import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ConfirmOutcome, ConfirmationRequest } from '@soforge/harness-core'
import { DEFAULT_EXTERNAL_CONFIRM_WAIT } from '@soforge/harness-protocol'

/**
 * 1097 第 14 轮：外部确认（MCP 等非应用内来源的原生确认框）的**等待形态改为用户可配置项**。
 *
 * 背景：HEAD 那版是 OS 原生框无上限永等；本批工作树先加了固定 2 分钟上限，两者都是替用户做决定。
 * 现按用户口径开三档 `never` / `5m`（默认）/ `2m`，落 `confirm-prefs.json`。钉住：
 * ① 三档解析出的预算：`never` ⇒ `null`（不挂计时器）、`2m` ⇒ `NATIVE_CONFIRM_DEADLINE_MS`、
 *    `5m` ⇒ 与 `tool-ipc.ts` 的 `APPROVAL_WAIT_MS` 同值（对齐但不共享常量）；
 * ② 非法/缺失/坏文件一律回落默认档 `5m`，表外档位进不了盘面；
 * ③ `never` 档用假时钟长时间推进仍不结算（**短时钟注入法：不改产品码，也不缩短产品常量**）；
 * ④ 结算值始终落在既有闭集内——本轮不新增第六种审批结果。
 *
 * 断言一律写「全路径 + 符号名」：`host/src/main/confirm-prefs.ts` 的 `normalizeConfirmPrefs` /
 * `setConfirmPrefs` / `externalConfirmDeadlineMs`，与
 * `host/src/main/bindings/confirm-native.ts` 的 `createNativeConfirmBinding`。
 */
const fake = vi.hoisted(() => {
  const state: { dir: string; windows: unknown[] } = { dir: '', windows: [] }
  return { state, send: vi.fn(), showMessageBox: vi.fn() }
})

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => fake.state.windows },
  dialog: { showMessageBox: fake.showMessageBox },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  app: { getPath: () => fake.state.dir },
}))

const CLOSED_SET: readonly ConfirmOutcome[] = ['allowed-once', 'allowed-session', 'rejected', 'cancelled', 'unavailable']
const roots: string[] = []

/** 每次重新求值模块：`confirm-prefs.ts` 是模块级单例，用例之间必须换一份盘面 */
async function load() {
  vi.resetModules()
  const prefs = await import('@host/main/confirm-prefs')
  const native = await import('@host/main/bindings/confirm-native')
  const toolIpc = await import('@host/main/bindings/ipc/tool-ipc')
  return {
    ...prefs,
    createNativeConfirmBinding: native.createNativeConfirmBinding,
    NATIVE_CONFIRM_DEADLINE_MS: native.NATIVE_CONFIRM_DEADLINE_MS,
    APPROVAL_WAIT_MS: toolIpc.APPROVAL_WAIT_MS,
  }
}

function request(overrides: Partial<ConfirmationRequest> = {}): ConfirmationRequest {
  return {
    requestId: 'approval-external',
    toolId: 'image.t2i',
    client: 'modern-mcp-client',
    skillId: 't2i',
    skillName: '文生图',
    reason: 'policy.ask',
    prompt: 'a red dragon',
    count: 1,
    ratio: '1:1',
    seed: '1',
    steps: 20,
    cfg: '7',
    ...overrides,
  }
}

function openWindow() {
  return {
    isDestroyed: () => false,
    isVisible: () => true,
    isMinimized: () => false,
    isFocused: () => true,
    webContents: { isDestroyed: () => false, send: fake.send },
    once: vi.fn(),
    removeListener: vi.fn(),
  }
}

/**
 * 手控的原生框应答：假时钟下需要「先挂着、再由用例点按钮」，故不能用 `mockResolvedValue`。
 * `respond` 用明确赋值声明，避免 Promise 执行器里的赋值被控制流分析读成 `null`。
 */
function deferredBox() {
  let respond!: (value: { response: number }) => void
  const promise = new Promise<{ response: number }>((resolve) => {
    respond = resolve
  })
  return { promise, respond }
}

let dir = ''

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sf-confirm-prefs-'))
  roots.push(dir)
  fake.state.dir = dir
  fake.state.windows = [openWindow()]
  fake.showMessageBox.mockReset()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('1097 第 14 轮 externalConfirmWait 三档解析', () => {
  it('三档各解出自己的预算：never ⇒ null（不挂计时器）、2m ⇒ 原生框常量、5m ⇒ 与审批表同值', async () => {
    const m = await load()
    expect(m.EXTERNAL_CONFIRM_DEADLINE_MS['2m']).toBe(m.NATIVE_CONFIRM_DEADLINE_MS)
    expect(m.externalConfirmDeadlineMs('2m')).toBe(2 * 60 * 1000)
    // 对齐但不合并：`5m` 与工具审批表的 `APPROVAL_WAIT_MS` 同量级，常量各归各面
    expect(m.externalConfirmDeadlineMs('5m')).toBe(m.APPROVAL_WAIT_MS)
    expect(m.externalConfirmDeadlineMs('never')).toBeNull()
  })

  it('默认档就是 `5m`：无盘面、无配置时外部确认按 5 分钟收口', async () => {
    const m = await load()
    expect(DEFAULT_EXTERNAL_CONFIRM_WAIT).toBe('5m')
    expect(m.defaultConfirmPrefs()).toEqual({ externalConfirmWait: '5m' })
    expect(m.confirmPrefsSnapshot()).toEqual({ externalConfirmWait: '5m' })
    expect(m.externalConfirmDeadlineMs()).toBe(5 * 60 * 1000)
  })

  it('非法值与缺失字段一律回落默认档：表外档位既进不了偏好，也进不了盘面', async () => {
    const m = await load()
    for (const value of [null, undefined, {}, [], '5m', 5, { externalConfirmWait: '10m' },
      { externalConfirmWait: null }, { externalConfirmWait: 0 }, { externalConfirmWait: 'NEVER' }]) {
      expect(m.normalizeConfirmPrefs(value)).toEqual({ externalConfirmWait: '5m' })
    }
    expect(m.setConfirmPrefs({ externalConfirmWait: '99m' as never })).toEqual({ externalConfirmWait: '5m' })
    expect(JSON.parse(readFileSync(join(dir, 'confirm-prefs.json'), 'utf8'))).toEqual({ externalConfirmWait: '5m' })
    expect(m.externalConfirmDeadlineMs()).toBe(5 * 60 * 1000)
  })

  it('读盘三态：表内值原样采纳、坏 JSON 回落默认、缺文件回落默认', async () => {
    writeFileSync(join(dir, 'confirm-prefs.json'), JSON.stringify({ externalConfirmWait: '2m' }))
    expect((await load()).externalConfirmDeadlineMs()).toBe(2 * 60 * 1000)

    writeFileSync(join(dir, 'confirm-prefs.json'), '{"externalConfirmWait": ')
    expect((await load()).confirmPrefsSnapshot()).toEqual({ externalConfirmWait: '5m' })

    rmSync(join(dir, 'confirm-prefs.json'))
    expect((await load()).confirmPrefsSnapshot()).toEqual({ externalConfirmWait: '5m' })
  })

  it('盘面只此一枚键、不抬任何存储形状：确认偏好是独立小 JSON，与会话库无关', async () => {
    const m = await load()
    m.setConfirmPrefs({ externalConfirmWait: 'never' })
    expect(Object.keys(JSON.parse(readFileSync(join(dir, 'confirm-prefs.json'), 'utf8')))).toEqual([
      'externalConfirmWait',
    ])
    expect(readFileSync(join(dir, 'confirm-prefs.json'), 'utf8')).toBe('{"externalConfirmWait":"never"}')
  })
})

describe('1097 第 14 轮 外部确认框按当前档位收口', () => {
  it('`never` 档：假时钟推进一年也不结算（永等 = HEAD 旧行为），应答后照常返回', async () => {
    const m = await load()
    m.setConfirmPrefs({ externalConfirmWait: 'never' })
    const box = deferredBox()
    fake.showMessageBox.mockReturnValue(box.promise)
    const confirm = m.createNativeConfirmBinding({})
    let settled: ConfirmOutcome | 'pending' = 'pending'
    const asked = confirm(request())
    void asked.then((outcome) => {
      settled = outcome
    })
    await vi.advanceTimersByTimeAsync(365 * 24 * 60 * 60 * 1000)
    expect(settled).toBe('pending')
    expect(fake.showMessageBox).toHaveBeenCalledTimes(1)
    box.respond({ response: 0 })
    await expect(asked).resolves.toBe('allowed-once')
    expect(settled).toBe('allowed-once')
  })

  it('默认 `5m` 档：到点按闭集内的 `cancelled` 结算；同一进程内改档即刻生效，不必重启', async () => {
    const m = await load()
    fake.showMessageBox.mockReturnValue(new Promise<never>(() => {}))
    const confirm = m.createNativeConfirmBinding({})
    const first = confirm(request({ requestId: 'approval-default-5m' }))
    let settled: ConfirmOutcome | 'pending' = 'pending'
    void first.then((outcome) => {
      settled = outcome
    })
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000 - 1000)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(first).resolves.toBe('cancelled')

    m.setConfirmPrefs({ externalConfirmWait: '2m' })
    const second = confirm(request({ requestId: 'approval-switched-2m' }))
    settled = 'pending'
    void second.then((outcome) => {
      settled = outcome
    })
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000 - 1000)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(second).resolves.toBe('cancelled')
    expect(fake.showMessageBox).toHaveBeenCalledTimes(2)
  })

  it('结算值仍在这五枚之内：到点档落 `cancelled`、永等档由应答收口，本轮不新增第六值', async () => {
    const m = await load()
    expect(CLOSED_SET).toHaveLength(5)
    const confirm = m.createNativeConfirmBinding({})
    const outcomes: ConfirmOutcome[] = []
    for (const wait of ['never', '5m', '2m'] as const) {
      m.setConfirmPrefs({ externalConfirmWait: wait })
      const box = deferredBox()
      fake.showMessageBox.mockReturnValue(box.promise)
      const asked = confirm(request({ requestId: `approval-set-${wait}` }))
      if (wait === 'never') {
        // 无预算档不挂计时器：预算耗尽也不会结算，只能由用户应答收口（这里点「拒绝」）
        await vi.advanceTimersByTimeAsync(365 * 24 * 60 * 60 * 1000)
        box.respond({ response: 1 })
      } else {
        await vi.advanceTimersByTimeAsync(m.EXTERNAL_CONFIRM_DEADLINE_MS[wait])
      }
      outcomes.push(await asked)
    }
    expect(outcomes).toEqual(['rejected', 'cancelled', 'cancelled'])
    for (const outcome of outcomes) expect(CLOSED_SET).toContain(outcome)
    expect(fake.showMessageBox).toHaveBeenCalledTimes(3)
  })

  it('应用内两轨不受影响：`desktop` / `agent` 仍走应用内应答面，原生框零调用', async () => {
    const m = await load()
    m.setConfirmPrefs({ externalConfirmWait: 'never' })
    const bridge = vi.fn(async () => 'allowed-once' as ConfirmOutcome)
    const confirm = m.createNativeConfirmBinding({ requestDesktopApproval: bridge })
    await expect(confirm(request({ client: 'desktop' }))).resolves.toBe('allowed-once')
    await expect(confirm(request({ client: 'agent', requestId: 'approval-agent' }))).resolves.toBe('allowed-once')
    expect(fake.showMessageBox).not.toHaveBeenCalled()
  })
})
