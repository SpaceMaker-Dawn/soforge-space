import { describe, expect, test } from 'vitest'
import type { AgentPresetDescriptor } from '@desktop/shared/ipc'
import { enabledAgentEntries } from '@desktop/shared/agents'

function agent(presetId: string, overrides: Partial<AgentPresetDescriptor> = {}): AgentPresetDescriptor {
  return {
    presetId,
    name: presetId,
    version: '1.0.0',
    capabilities: [],
    available: true,
    ...overrides,
  }
}

describe('斜杠面板智能体筛选', () => {
  const catalog = [agent('agent-a'), agent('agent-b'), agent('agent-c')]

  test('未记录启停时默认启用，保持目录顺序', () => {
    expect(enabledAgentEntries(catalog, {}).map((item) => item.presetId)).toEqual([
      'agent-a',
      'agent-b',
      'agent-c',
    ])
  })

  test('停用的智能体从面板移除，启用保持', () => {
    expect(
      enabledAgentEntries(catalog, { 'agent-b': false }).map((item) => item.presetId),
    ).toEqual(['agent-a', 'agent-c'])
  })

  test('不可用智能体保留在结果中（由 UI 置为禁用态）', () => {
    const list = enabledAgentEntries([agent('agent-x', { available: false })], {})
    expect(list).toHaveLength(1)
    expect(list[0]!.available).toBe(false)
  })
})
