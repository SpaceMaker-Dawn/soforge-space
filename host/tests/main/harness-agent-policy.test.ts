import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createAgentHostPlugins } from '@host/main/harness-agent-host'

describe('智能体宿主策略', () => {
  it('工作台许可校验失败时在创建运行前拒绝，不调用 LLM 或技能', async () => {
    const invokeSkill = vi.fn()
    const completeText = vi.fn()
    let executor: {
      run(params: unknown): Promise<unknown>
      list(): { agents: Array<{ presetId: string }> }
    } | undefined
    const context = {
      harness: { invokeSkill },
      llm: { completeText },
      auth: { currentUserId: () => 'user-1' },
      audit: { write: vi.fn() },
      provide(_name: string, value: typeof executor) { executor = value },
      on() {},
      effect: (fn: () => () => void) => { fn() },
    }
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: vi.fn(() => []) } as never,
      license: { requireAccess: () => { throw new Error('工作台许可无效') } },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    plugins['agent-ip-character']!.component.apply(context as never)
    const preset = executor!.list().agents[0]!

    expect(() => executor!.run({
      userId: 'user-1',
      presetId: preset.presetId,
      input: { mode: 'create', instruction: 'test' },
    })).toThrow(expect.objectContaining({ code: 'access_denied', message: '工作台许可无效' }))
    expect(invokeSkill).not.toHaveBeenCalled()
    expect(completeText).not.toHaveBeenCalled()
  })
})
