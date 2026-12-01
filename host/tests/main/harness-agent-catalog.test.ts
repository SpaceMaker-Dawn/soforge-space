import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createAgentHostPlugins } from '@host/main/harness-agent-host'

const PRESET_PLUGIN_IDS = [
  'agent-ip-character',
  'agent-scene',
  'agent-monster',
  'agent-weapon',
  'agent-vehicle',
] as const

type ExecutorLike = {
  list(): { agents: Array<{ presetId: string; skillScope?: readonly string[]; plan?: readonly unknown[] }> }
}

function makeContext() {
  let executor: ExecutorLike | undefined
  const effects: Array<() => void> = []
  const context = {
    harness: { listSkills: vi.fn(async () => []), invoke: vi.fn() },
    llm: { complete: vi.fn() },
    auth: { currentUserId: () => 'user-1' },
    audit: { write: vi.fn() },
    provide(_name: string, value: ExecutorLike) {
      executor = value
    },
    on() {},
    effect(fn: () => () => void) {
      effects.push(fn())
    },
  }
  return { context, effects, executor: () => executor! }
}

describe('1078 智能体目录装配', () => {
  it('agent-runtime + 5 个预设插件装配后 agents 目录返回 5 个描述符（IP + 4 个视觉预设）', () => {
    const { context, executor } = makeContext()
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: () => [] } as never,
      license: { requireAccess: () => ({ userId: 'user-1' }) },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    for (const id of PRESET_PLUGIN_IDS) plugins[id]!.component.apply(context as never)

    const agents = executor().list().agents
    expect(agents.map((agent) => agent.presetId)).toEqual([
      'agent-ip-character',
      'agent-scene',
      'agent-monster',
      'agent-weapon',
      'agent-vehicle',
    ])
    for (const agent of agents.slice(1)) {
      expect(agent.plan).toHaveLength(5)
      expect(agent.skillScope).toEqual(['t2i', 'edit'])
    }
  })

  it('卸载预设插件后目录回退、重新装配后恢复（注册数回基线）', () => {
    const { context, effects, executor } = makeContext()
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: () => [] } as never,
      license: { requireAccess: () => ({ userId: 'user-1' }) },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    // effects[0] 是 agent-runtime 的 dispose；预设注册的 disposer 依次追加
    const presetDisposers: Array<() => void> = []
    for (const id of PRESET_PLUGIN_IDS) {
      plugins[id]!.component.apply(context as never)
      presetDisposers.push(effects[effects.length - 1]!)
    }
    expect(executor().list().agents).toHaveLength(5)

    for (const dispose of presetDisposers) dispose()
    expect(executor().list().agents).toHaveLength(0)

    plugins['agent-scene']!.component.apply(context as never)
    expect(executor().list().agents.map((agent) => agent.presetId)).toEqual(['agent-scene'])
  })
})
