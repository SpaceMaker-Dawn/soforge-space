import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { IPC } from '@soforge/harness-protocol'
import { registerAgentIpc } from '@host/main/bindings/ipc/agent-ipc'

type Handler = (event: unknown, ...args: unknown[]) => unknown

const runs: Array<{ presetId: string; input: Record<string, unknown> }> = []

/** 只挂 agents 面：db/authStore 等按需懒解析，注册期不触碰 */
function mount() {
  const handlers = new Map<string, Handler>()
  const services = {
    db: {},
    agents: () => ({
      run: (params: { presetId: string; input: Record<string, unknown> }) => {
        runs.push({ presetId: params.presetId, input: { ...params.input } })
        return { agentRunId: 'run-1', status: 'queued' }
      },
    }),
  }
  registerAgentIpc(((channel: string, fn: Handler) => handlers.set(channel, fn)) as never, services as never)
  return (params: unknown): unknown => handlers.get(IPC.agentsRun)?.({} as never, params)
}

beforeEach(() => {
  runs.length = 0
})

describe('1089：agents:run 边界的输入形态归一', () => {
  test('历史 extract 归一为 analyze，其余字段原样透传', () => {
    const call = mount()
    call({ presetId: 'agent-x', input: { mode: 'extract', chapterText: '少年握刀' } })
    expect(runs).toHaveLength(1)
    expect(runs[0]).toEqual({
      presetId: 'agent-x',
      input: { mode: 'analyze', chapterText: '少年握刀' },
    })
  })

  test('analyze 与 create 原样进入执行器', () => {
    const call = mount()
    call({ presetId: 'agent-x', input: { mode: 'analyze', chapterText: '资料' } })
    call({ presetId: 'agent-x', input: { mode: 'create', instruction: '赛博少女' } })
    expect(runs.map((item) => item.input.mode)).toEqual(['analyze', 'create'])
  })

  test('未知形态仍然拒绝且不触达执行器', () => {
    const call = mount()
    // 1090 I-06（Q-12=A）后 minimal 已是合法形态（见下一条），未知值仍一律边界拒绝
    expect(() => call({ presetId: 'agent-x', input: { mode: 'turbo' } })).toThrow(
      '运行输入形态不合法',
    )
    expect(() => call({ presetId: 'agent-x', input: {} })).toThrow('运行输入形态不合法')
    expect(runs).toHaveLength(0)
  })

  test('缺少 presetId 时先报错，不猜形态', () => {
    const call = mount()
    expect(() => call({ input: { mode: 'extract' } })).toThrow('智能体标识不合法')
    expect(runs).toHaveLength(0)
  })

  // 1090 I-06（Q-12=A + N-08）：极简档同样经智能体，形态与出图工具字段都要能过边界
  test('minimal 形态进执行器且 toolId 原样透传', () => {
    const call = mount()
    call({ presetId: 'agent-x', input: { mode: 'minimal', instruction: '赛博少女', toolId: 'image.t2i' } })
    expect(runs).toEqual([
      { presetId: 'agent-x', input: { mode: 'minimal', instruction: '赛博少女', toolId: 'image.t2i' } },
    ])
  })
})
