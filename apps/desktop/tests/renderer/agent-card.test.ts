import { describe, expect, test } from 'vitest'
import type { AgentRunSnapshot, AgentStepSnapshot } from '@desktop/shared/ipc'
import {
  applyAgentSnapshot,
  beginAgentMessage,
  isActiveAgentRun,
  isTerminalAgentRun,
  type AgentCardSeed,
} from '@/workspace/agentCard'

function step(overrides: Partial<AgentStepSnapshot> = {}): AgentStepSnapshot {
  return {
    stepId: 'st-1',
    key: 'extract',
    kind: 'skill',
    status: 'running',
    attempt: 1,
    ...overrides,
  }
}

function snapshot(overrides: Partial<AgentRunSnapshot> = {}): AgentRunSnapshot {
  return { agentRunId: 'run-1', presetId: 'agent-a', status: 'running', steps: [], ...overrides }
}

const seed: AgentCardSeed = {
  id: 'msg-1',
  time: '12:00',
  presetId: 'agent-a',
  agentName: '角色智能体',
  mode: 'analyze',
  input: '章节正文',
}

describe('智能体卡片纯映射', () => {
  test('在途与终态口径互斥且覆盖全部状态', () => {
    expect(['queued', 'running', 'awaiting-confirmation'].every(isActiveAgentRun)).toBe(true)
    expect(['succeeded', 'partial', 'failed', 'cancelled', 'interrupted'].every(isTerminalAgentRun)).toBe(
      true,
    )
    expect(isTerminalAgentRun('awaiting-confirmation')).toBe(false)
    expect(isActiveAgentRun('interrupted')).toBe(false)
  })

  test('起始卡片按快照落定状态、步骤、产物图引用与确认门文案', () => {
    const card = beginAgentMessage({ ...seed, promptPresetIds: ['preset-hanfu'] }, snapshot({
      status: 'queued',
      steps: [
        step({
          key: 'forge',
          title: '主图生成',
          durationMs: 1_420,
          output: {
            images: [
              { index: 0, filename: 'a_0001.png', subfolder: '角色', type: 'png' },
              { index: 1, filename: 'a_0002.png' },
              { index: 0, filename: 'a_0001.png', subfolder: '角色', type: 'png' },
            ],
          },
        }),
        step({ key: 'gate', kind: 'gate', title: '设定确认', output: { confirmText: '确认按该设定出图？' } }),
      ],
      outputs: { structured: { name: '洛尘', appearance: '银发' } },
    }))

    expect(card.kind).toBe('agent')
    expect(card.status).toBe('queued')
    expect(card.agentRunId).toBe('run-1')
    expect(card.gateHint).toBe('确认按该设定出图？')
    expect(card.structured).toEqual({ name: '洛尘', appearance: '银发' })
    expect(card.promptPresetIds).toEqual(['preset-hanfu'])
    expect(card.steps.map((item) => item.title)).toEqual(['主图生成', '设定确认'])
    expect(card.steps[0]).toMatchObject({ durationMs: 1_420 })
    // 同名同序号只保留一份；无 subfolder 的条目不带上行字段
    expect(card.images).toEqual([
      { index: 0, filename: 'a_0001.png', subfolder: '角色', type: 'png' },
      { index: 1, filename: 'a_0002.png' },
    ])
  })

  test('缺文件名的输出条目忽略，无标题步骤回落 key，非对象结构化结果不落卡', () => {
    const card = beginAgentMessage(seed, snapshot({
      steps: [step({ key: 'persist', title: undefined, output: { images: [{ index: 0 }, null, { filename: '' }] } })],
      outputs: { structured: ['不是对象'] },
    }))
    expect(card.images).toEqual([])
    expect(card.steps[0]!.title).toBe('persist')
    expect(card.steps[0]!.durationMs).toBeUndefined()
    expect(card.structured).toBeUndefined()
    expect(card.gateHint).toBeUndefined()
  })

  test('快照无实质变化时复用原对象，避免会话流无谓重渲染', () => {
    const first = beginAgentMessage(seed, snapshot({
      steps: [step({ key: 'forge', status: 'running', output: { images: [{ index: 0, filename: 'a.png' }] } })],
    }))
    const same = applyAgentSnapshot(first, snapshot({
      steps: [step({ key: 'forge', status: 'running', output: { images: [{ index: 0, filename: 'a.png' }] } })],
    }))
    expect(same).toBe(first)
  })

  test('步骤推进或新增产物图时并入新对象并带上运行级错误', () => {
    const first = beginAgentMessage(seed, snapshot({
      steps: [step({ key: 'forge', status: 'running', output: { images: [{ index: 0, filename: 'a.png' }] } })],
    }))
    const next = applyAgentSnapshot(first, snapshot({
      status: 'partial',
      steps: [
        step({
          key: 'forge',
          status: 'succeeded',
          output: { images: [{ index: 0, filename: 'a.png' }, { index: 1, filename: 'b.png' }] },
        }),
      ],
      error: { code: 'engine_offline', message: 'ComfyUI 连接中断' },
    }))
    expect(next).not.toBe(first)
    expect(next.status).toBe('partial')
    expect(next.error).toBe('ComfyUI 连接中断')
    expect(next.images.map((item) => item.filename)).toEqual(['a.png', 'b.png'])
    // 原对象不被改写，会话流仍持有旧引用
    expect(first.status).toBe('running')
    expect(first.images).toHaveLength(1)
  })

  test('不属于该卡片的运行快照直接忽略', () => {
    const card = beginAgentMessage(seed, snapshot())
    expect(applyAgentSnapshot(card, snapshot({ agentRunId: 'run-other', status: 'succeeded' }))).toBe(card)
  })
})
