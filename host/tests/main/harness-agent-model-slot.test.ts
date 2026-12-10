import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { AgentError } from '@soforge/harness-agent'
import { createAgentGateway, createAgentHostPlugins } from '@host/main/harness-agent-host'

/**
 * 1093 I-06：模型槽位与宿主生效链的宿主面证据。
 *
 * 档位轴退场后执行面不再按「档位 + 预设」解析槽位（`resolveLlmSlot` 已删除）：
 * 自主循环默认不传 `options`，模型走宿主既有生效链（`user.active → config.fallback → none`）；
 * 宿主保留 `resolveSlotModel` 作为显式槽位调用的解析位——只把引用名翻成生效模型名，
 * 不内联端点与密钥（D-06），未知槽位就地失败、绝不静默换模型。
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
  const complete = vi.fn(async () => ({ text: '{"calls":[]}' }))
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

function gatewayOf(llmModel: string | undefined) {
  const complete = vi.fn(async () => ({ text: 'ok' }))
  const gateway = createAgentGateway(
    { invokeSkill: vi.fn() } as never,
    { complete, ...(llmModel === undefined ? {} : { model: llmModel }) } as never,
    { currentUserId: () => 'user-1' } as never,
    { write: vi.fn() },
    { db: {} as never, license: { requireAccess: () => ({ userId: 'user-1' }) }, broadcastStep: vi.fn() },
  )
  return { gateway, complete }
}

const MESSAGES = [{ role: 'user' as const, content: '你好' }]

describe('1093 I-06：自主循环默认不注入槽位，模型走宿主生效链', () => {
  it('内置智能体的 LLM 调用不写 model 覆盖位（即使宿主有生效模型名）', async () => {
    const harness = mountHost('active-connection-model')
    harness.executor.run({ presetId: 'agent-character', input: { mode: 'create', instruction: '赛博少女' } }, 'desktop')
    await settle(harness)
    expect(harness.complete).toHaveBeenCalled()
    const args = harness.complete.mock.calls[0]![0] as Record<string, unknown>
    expect('model' in args).toBe(false)
    expect(Array.isArray(args.messages)).toBe(true)
  })

  it('宿主没有生效模型名时同样不写 model 覆盖位', async () => {
    const harness = mountHost(undefined)
    harness.executor.run({ presetId: 'agent-character', input: { mode: 'create', instruction: '赛博少女' } }, 'desktop')
    await settle(harness)
    expect(harness.complete).toHaveBeenCalled()
    expect('model' in (harness.complete.mock.calls[0]![0] as Record<string, unknown>)).toBe(false)
  })
})

describe('1093 I-06：显式槽位调用仍按引用名解析（不出现第二份档位词表）', () => {
  it('user.active 翻成宿主当前生效模型名', async () => {
    const { gateway, complete } = gatewayOf('active-connection-model')
    await gateway.completeText(MESSAGES, new AbortController().signal, { slot: 'user.active' })
    expect(complete.mock.calls[0]![0]).toMatchObject({ model: 'active-connection-model' })
  })

  it('不传槽位不写 model；未知槽位就地失败，不静默换模型', async () => {
    const first = gatewayOf('active-connection-model')
    await first.gateway.completeText(MESSAGES, new AbortController().signal)
    expect('model' in (first.complete.mock.calls[0]![0] as Record<string, unknown>)).toBe(false)

    const second = gatewayOf('active-connection-model')
    await expect(
      second.gateway.completeText(MESSAGES, new AbortController().signal, { slot: 'config.fallback' }),
    ).rejects.toSatisfy(
      (error: unknown) => error instanceof AgentError && error.code === 'service_unavailable',
    )
    expect(second.complete).not.toHaveBeenCalled()
  })
})
