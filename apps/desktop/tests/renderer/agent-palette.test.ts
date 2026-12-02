import { describe, expect, test } from 'vitest'
import type { AgentPresetDescriptor } from '@desktop/shared/ipc'
import { enabledAgentEntries, pickInitialAgentId } from '@desktop/shared/agents'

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

describe('运行弹窗预选', () => {
  const catalog = [agent('agent-a'), agent('agent-b')]

  test('指定智能体在目录中时优先', () => {
    expect(pickInitialAgentId(catalog, 'agent-b')).toBe('agent-b')
  })

  test('指定智能体不存在或为空时回落首个', () => {
    expect(pickInitialAgentId(catalog, 'agent-missing')).toBe('agent-a')
    expect(pickInitialAgentId(catalog, null)).toBe('agent-a')
    expect(pickInitialAgentId(catalog, '')).toBe('agent-a')
  })

  test('空目录返回空串', () => {
    expect(pickInitialAgentId([], 'agent-a')).toBe('')
  })
})
