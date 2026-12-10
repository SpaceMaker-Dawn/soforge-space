import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { IPC } from '@soforge/harness-protocol'
import { registerAgentIpc } from '@host/main/bindings/ipc/agent-ipc'

/**
 * 1097 L2-②：`agents:run` 边界的**策略面收口**（宿主不信渲染层）。
 *
 * 三件事：① 载荷没带字段时执行器收到的第三参就是 `undefined`——管道因此走
 * `run.policyOverride ?? resolveToolPolicy(...)` 的原路（「未接线行为零变化」的反证）；
 * ② 闭集三值原样透传（不抬枚举、不做二次映射）；
 * ③ 表外值整对丢弃、`policyReason` 只认机器码形状——这两枚值会直接进管道事件与审计行，
 * 绝对路径 / 中文自由文本 / 凭据形状都不许借协议面混进去。
 *
 * 另证「协议只传策略、不传档名」：本文件的桩载荷里出现的字面量全是判定值。
 */

type Handler = (event: unknown, ...args: unknown[]) => unknown

interface Captured {
  params: { presetId: string; input: Record<string, unknown> }
  client: string
  policy: unknown
}

const calls: Captured[] = []

function mount() {
  const handlers = new Map<string, Handler>()
  const services = {
    db: {},
    agents: () => ({
      run: (
        params: { presetId: string; input: Record<string, unknown> },
        client: string,
        policy?: unknown,
      ) => {
        calls.push({ params: { ...params, input: { ...params.input } }, client, policy })
        return { agentRunId: 'run-1', status: 'queued' }
      },
    }),
  }
  registerAgentIpc(((channel: string, fn: Handler) => handlers.set(channel, fn)) as never, services as never)
  return (params: unknown): unknown => handlers.get(IPC.agentsRun)?.({} as never, params)
}

const BASE = { presetId: 'agent-x', input: { mode: 'create', instruction: '雪夜街景' } }

beforeEach(() => {
  calls.length = 0
})

describe('1097 L2-② agents:run 策略面', () => {
  test('载荷零字段：执行器第三参 `undefined`，且既有参数逐字不变（未接线 = 行为零变化）', () => {
    const call = mount()
    call({ ...BASE })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.policy).toBeUndefined()
    expect(calls[0]?.params).toEqual(BASE)
    expect(calls[0]?.client).toBe('desktop')
  })

  test.each([
    ['allow', 'auth.tier.full-access'],
    ['ask', 'auth.tier.ask-every-time'],
    ['deny', 'workspace.plan.readonly'],
  ] as const)('覆盖值 %s 与机器码 reason 一并透传（宿主不再映射）', (policyOverride, policyReason) => {
    const call = mount()
    call({ ...BASE, policyOverride, policyReason })
    expect(calls[0]?.policy).toEqual({ policyOverride, policyReason })
  })

  test.each(['yolo', 'ALLOW', '', 'null', 'undefined'])(
    '表外策略值 %p：整对丢弃，不产生半个覆盖',
    (policyOverride) => {
      const call = mount()
      call({ ...BASE, policyOverride, policyReason: 'auth.tier.full-access' })
      expect(calls[0]?.policy).toBeUndefined()
    },
  )

  test('非字符串策略值同样丢弃（载荷被塞对象时不猜）', () => {
    const call = mount()
    call({ ...BASE, policyOverride: { value: 'allow' } })
    expect(calls[0]?.policy).toBeUndefined()
  })

  test.each([
    'D:\\workspace\\prompt.txt',
    '/Users/dev/.ssh/id_rsa',
    '/home/u/.ssh/id',
    'C:\\Users\\dev\\secrets.json',
    '规划态只读：只允许读取技能',
    'auth.tier.full-access?token=abcdef',
    'a'.repeat(65),
  ])('reason 形状不合（%p）→ 只丢 reason，策略值仍生效（第 7 轮 F2：安全降级按实现写）', (policyReason) => {
    const call = mount()
    call({ ...BASE, policyOverride: 'allow', policyReason })
    expect(calls[0]?.policy).toEqual({ policyOverride: 'allow' })
  })

  test('缺 reason 只留策略值：形状是 `{policyOverride}` 单键对象', () => {
    const call = mount()
    call({ ...BASE, policyOverride: 'ask' })
    expect(Object.keys(calls[0]?.policy as object)).toEqual(['policyOverride'])
  })

  test('形态非法仍然先拒绝：策略字段不能绕过形态白名单造运行', () => {
    const call = mount()
    expect(() => call({ presetId: 'agent-x', input: { mode: 'turbo' }, policyOverride: 'allow' })).toThrow(
      '运行输入形态不合法',
    )
    expect(calls).toHaveLength(0)
  })
})
