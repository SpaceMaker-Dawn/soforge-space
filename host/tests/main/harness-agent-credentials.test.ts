import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
}))

import { createAgentGateway } from '@host/main/harness-agent-host'

/**
 * 1093 AC-56 / DEF-13：凭据面断言必须跑在**生产网关构造面**（`createAgentGateway`），
 * 而不是测试桩。网关成员集封闭为 9 项（含可选 `onStep` 与 1093 I-02b 的 `callTool`），
 * 且不得出现把宿主能力整包漏给智能体的键。
 */
describe('生产网关凭据面（AC-56 / DEF-13）', () => {
  it('键集等于声明的 9 成员，黑名单 store/secrets/comfy/llm/ctx 零命中', () => {
    const gateway = createAgentGateway(
      {} as never,
      {} as never,
      {} as never,
      { write: vi.fn() },
      {} as never,
    )
    expect(Object.keys(gateway).sort()).toEqual([
      'audit',
      'callTool',
      'completeText',
      'currentUser',
      'invokeSkill',
      'onStep',
      'persistRun',
      'persistStep',
      'readArtifact',
    ])
    for (const forbidden of ['store', 'secrets', 'comfy', 'llm', 'ctx']) {
      expect(gateway).not.toHaveProperty(forbidden)
    }
  })
})
