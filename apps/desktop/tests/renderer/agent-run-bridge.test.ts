import { beforeEach, describe, expect, test, vi } from 'vitest'

const fakes = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  const applied: Array<[string, unknown]> = []
  let bindCount = 0
  let releaseCount = 0
  let promoted = 0
  let refreshed: string[] = []
  let state: { active: Record<string, unknown> | null; queue: unknown[] } = { active: null, queue: [] }
  let onStep: ((agentRunId: string, step: unknown) => void) | null = null
  return {
    applied,
    bindAgentStepEvents: vi.fn((callback: (agentRunId: string, step: unknown) => void) => {
      bindCount += 1
      onStep = callback
      return () => {
        releaseCount += 1
        onStep = null
      }
    }),
    applyAgentStep: (agentRunId: string, step: unknown) => {
      applied.push([agentRunId, step])
    },
    promoteQueuedRun: vi.fn(async () => {
      promoted += 1
    }),
    refreshAgentRun: vi.fn(async (agentRunId: string) => {
      refreshed.push(agentRunId)
      return state.active
    }),
    agentRunStore: {
      get: () => state,
      subscribe(listener: () => void) {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    },
    counters: () => ({ bindCount, releaseCount, promoted, refreshed: [...refreshed] }),
    resetCounters() {
      bindCount = 0
      releaseCount = 0
      promoted = 0
      refreshed = []
      applied.length = 0
      onStep = null
    },
    fireStep(agentRunId: string, step: unknown) {
      onStep?.(agentRunId, step)
      return onStep !== null
    },
    setActive(active: Record<string, unknown> | null) {
      state = { ...state, active }
      for (const listener of listeners) listener()
    },
  }
})

vi.mock('@/services/agents', () => fakes)

import {
  agentRunBridgeState,
  startAgentRunBridge,
  stopAgentRunBridge,
} from '@/services/agent-run-bridge'

function run(agentRunId: string, status: string): Record<string, unknown> {
  return { agentRunId, presetId: 'agent-a', status, steps: [] }
}

beforeEach(() => {
  vi.useFakeTimers()
  fakes.resetCounters()
  fakes.setActive(null)
  stopAgentRunBridge()
})

describe('智能体运行生命周期桥', () => {
  test('重复启动只订阅一次，最后持有者停止才释放', () => {
    startAgentRunBridge()
    startAgentRunBridge()
    expect(fakes.counters().bindCount).toBe(1)
    expect(agentRunBridgeState().started).toBe(true)

    stopAgentRunBridge()
    expect(fakes.counters().releaseCount).toBe(0)
    expect(agentRunBridgeState().started).toBe(true)

    stopAgentRunBridge()
    expect(fakes.counters().releaseCount).toBe(1)
    expect(agentRunBridgeState().started).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('在途运行按轮询兜底刷新，无在途运行不建定时器', () => {
    fakes.setActive(run('run-1', 'running'))
    startAgentRunBridge()
    expect(agentRunBridgeState().polling).toBe(true)

    vi.advanceTimersByTime(1_200)
    expect(fakes.counters().refreshed).toEqual(['run-1'])

    stopAgentRunBridge()
    fakes.setActive(run('run-2', 'queued'))
    startAgentRunBridge()
    expect(agentRunBridgeState().polling).toBe(true)
    stopAgentRunBridge()
    expect(agentRunBridgeState().polling).toBe(false)

    fakes.setActive(null)
    startAgentRunBridge()
    expect(agentRunBridgeState().polling).toBe(false)
    stopAgentRunBridge()
  })

  test('进入终态停止轮询并只推进一次队列', async () => {
    fakes.setActive(run('run-1', 'running'))
    startAgentRunBridge()
    vi.advanceTimersByTime(1_200)

    fakes.setActive(run('run-1', 'succeeded'))
    await Promise.resolve()
    expect(agentRunBridgeState().polling).toBe(false)
    expect(fakes.counters().promoted).toBe(1)

    // 同一终态再次广播（重渲染、重复事件）不应重复推进
    fakes.setActive(run('run-1', 'succeeded'))
    expect(fakes.counters().promoted).toBe(1)

    fakes.setActive(run('run-2', 'failed'))
    expect(fakes.counters().promoted).toBe(2)
    stopAgentRunBridge()
  })

  test('等待确认每轮只通知一次，换新运行后重新通知', () => {
    const onNeedsAttention = vi.fn()
    fakes.setActive(run('run-1', 'awaiting-confirmation'))
    startAgentRunBridge({ onNeedsAttention })
    expect(onNeedsAttention).toHaveBeenCalledTimes(1)

    fakes.setActive(run('run-1', 'awaiting-confirmation'))
    expect(onNeedsAttention).toHaveBeenCalledTimes(1)

    fakes.setActive(run('run-1', 'running'))
    fakes.setActive(run('run-1', 'awaiting-confirmation'))
    expect(onNeedsAttention).toHaveBeenCalledTimes(1)

    fakes.setActive(run('run-2', 'awaiting-confirmation'))
    expect(onNeedsAttention).toHaveBeenCalledTimes(2)
    stopAgentRunBridge()
  })

  test('步骤事件并入 store，停止后事件入口被撤销', () => {
    startAgentRunBridge()
    const step = { stepId: 'st-1', key: 'forge', status: 'succeeded' }
    expect(fakes.fireStep('run-1', step)).toBe(true)
    expect(fakes.applied).toEqual([['run-1', step]])

    stopAgentRunBridge()
    expect(fakes.fireStep('run-1', step)).toBe(false)
    expect(fakes.applied).toHaveLength(1)
  })
})
