import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createAgentHostPlugins } from '@host/main/harness-agent-host'

/**
 * 1090 I-06：模型槽位注入的宿主面证据。
 *
 * 执行器把 `resolveLlmSlot(档位, 预设)` 的结果作为 `{ slot }` 交给 `completeText`，
 * 宿主 `resolveSlotModel` 把它翻成 `llm.complete` 的 model 覆盖位——档位表只存引用名，
 * 具体模型名仍来自账号生效链（D-06 / AGENTS.md §2）。
 */

interface HostHarness {
  executor: {
    run(params: { presetId: string; input: Record<string, unknown> }, client: string): { agentRunId: string }
    getRun(agentRunId: string): { status: string }
  }
  complete: ReturnType<typeof vi.fn>
}

function mountHost(llmModel: string | undefined): HostHarness {
  let executor: HostHarness['executor'] | undefined
  const complete = vi.fn(async () => ({ text: '{"portraitPrompt":"p"}' }))
  const context = {
    harness: { invokeSkill: vi.fn() },
    // LlmService 的生效模型名（宿主侧唯一读法），fake 只给这一位
    llm: { complete, ...(llmModel === undefined ? {} : { model: llmModel }) },
    auth: { currentUserId: () => 'user-1' },
    audit: { write: vi.fn() },
    provide(_name: string, value: HostHarness['executor']) {
      executor = value
    },
    on() {},
    effect: (fn: () => () => void) => {
      fn()
    },
  }
  const plugins = createAgentHostPlugins({
    db: { listAgentSettings: vi.fn(() => []) } as never,
    license: { requireAccess: () => {} },
    broadcastStep: vi.fn(),
  })
  plugins['agent-runtime']!.component.apply(context as never)
  plugins['agent-character']!.component.apply(context as never)
  return { executor: executor!, complete }
}

const settle = async (harness: HostHarness): Promise<void> => {
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10))
    if (harness.complete.mock.calls.length > 0) return
  }
}

describe('1090 I-06：档位模型槽位进宿主 LLM 调用', () => {
  it('内置智能体的 LLM 步带上 user.active 解析出的模型名', async () => {
    const harness = mountHost('active-connection-model')
    harness.executor.run({ presetId: 'agent-character', input: { mode: 'create', instruction: '赛博少女' } }, 'desktop')
    await settle(harness)
    expect(harness.complete).toHaveBeenCalled()
    const args = harness.complete.mock.calls[0]![0] as { model?: string; messages: unknown }
    expect(args.model).toBe('active-connection-model')
    expect(Array.isArray(args.messages)).toBe(true)
  })

  it('宿主没有生效模型名时不写 model 覆盖位，沿用既有生效链', async () => {
    const harness = mountHost(undefined)
    harness.executor.run({ presetId: 'agent-character', input: { mode: 'create', instruction: '赛博少女' } }, 'desktop')
    await settle(harness)
    expect(harness.complete).toHaveBeenCalled()
    const args = harness.complete.mock.calls[0]![0] as Record<string, unknown>
    expect('model' in args).toBe(false)
  })
})
