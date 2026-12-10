import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  agentsRun: vi.fn(),
  agentsRunGet: vi.fn(),
  agentsRunCancel: vi.fn(),
}))

vi.mock('@/services/auth', () => ({
  authService: { onSessionChange: () => () => undefined },
  authStore: { get: () => ({ session: { user: { id: 'user-a' } } }) },
}))
vi.mock('@/services/desktop', () => ({ hasDesktopBridge: () => true }))
vi.mock('@/runtime/adapters/electron/bridge', () => ({ desktopBridge: () => mocks }))

import {
  agentRunStore,
  agentRunSnapshotOf,
  promoteQueuedRun,
  startAgentRun,
} from '@/services/agents'
import type { AgentRunInput, AgentRunSnapshot, AgentRunStatus } from '@desktop/shared/ipc'

/**
 * fix-02（1093 验收 B1）：宿主对每次新提交都先回 `queued` 初始快照（执行器语义不改），
 * 渲染层的排队裁决必须以自身当前运行是否仍在途为准——终态运行不占槽。
 */

const INPUT: AgentRunInput = { mode: 'analyze', sessionId: 'session-1', chapterText: '文本' }

function run(agentRunId: string, status: AgentRunStatus, queuePosition?: number): AgentRunSnapshot {
  return {
    agentRunId,
    presetId: 'agent-a',
    status,
    steps: [],
    ...(queuePosition ? { queuePosition } : {}),
  }
}

function seed(active: AgentRunSnapshot | null, queue: AgentRunSnapshot[] = []): void {
  agentRunStore.set({ active, history: [], queue })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  seed(null)
  vi.clearAllMocks()
})

describe('fix-02 B1：终态运行不占槽', () => {
  test.each(['succeeded', 'failed', 'cancelled', 'partial', 'interrupted'] as AgentRunStatus[])(
    'active=%s 且宿主回 queued：新快照成为当前运行，不进入队列',
    async (status) => {
      seed(run('run-old', status))
      mocks.agentsRun.mockResolvedValueOnce({ ok: true, data: run('run-new', 'queued') })

      const snapshot = await startAgentRun('agent-a', INPUT)

      expect(snapshot.agentRunId).toBe('run-new')
      expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-new', status: 'queued' })
      expect(agentRunStore.get().queue).toEqual([])
    },
  )

  test.each(['queued', 'running', 'awaiting-confirmation'] as AgentRunStatus[])(
    'active=%s 且宿主回 queued：新快照进入队列，当前运行保留',
    async (status) => {
      const active = run('run-old', status)
      seed(active)
      mocks.agentsRun.mockResolvedValueOnce({ ok: true, data: run('run-new', 'queued', 1) })

      await startAgentRun('agent-a', INPUT)

      const state = agentRunStore.get()
      expect(state.active).toBe(active)
      expect(state.queue.map((item) => item.agentRunId)).toEqual(['run-new'])
    },
  )

  test('当前运行终态时推进队列：只推进一个，取回的最新快照成为当前运行', async () => {
    seed(run('run-old', 'succeeded'), [run('run-q1', 'queued'), run('run-q2', 'queued')])
    mocks.agentsRunGet.mockResolvedValueOnce({ ok: true, data: run('run-q1', 'succeeded') })

    const promoted = await promoteQueuedRun()

    expect(promoted).toMatchObject({ agentRunId: 'run-q1', status: 'succeeded' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-q1' })
    expect(agentRunStore.get().queue.map((item) => item.agentRunId)).toEqual(['run-q2'])
    expect(agentRunSnapshotOf('run-q2')?.agentRunId).toBe('run-q2')
  })
})

describe('fix-03 FIFO 与推进护栏', () => {
  test('推进在途时提交新运行：新快照排到队尾，不越过已取回的队首（评审阻断路径）', async () => {
    seed(run('run-old', 'succeeded'), [run('run-q1', 'queued')])
    const pending = deferred<unknown>()
    mocks.agentsRunGet.mockReturnValueOnce(pending.promise)
    const promotion = promoteQueuedRun()

    mocks.agentsRun.mockResolvedValueOnce({ ok: true, data: run('run-new', 'queued', 2) })
    await startAgentRun('agent-a', INPUT)
    // 提交侧的补推进命中在途去重：不重复取快照，也不覆盖 active
    expect(mocks.agentsRunGet).toHaveBeenCalledTimes(1)
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-old' })
    expect(agentRunStore.get().queue.map((item) => item.agentRunId)).toEqual(['run-q1', 'run-new'])

    pending.resolve({ ok: true, data: run('run-q1', 'running') })
    await expect(promotion).resolves.toMatchObject({ agentRunId: 'run-q1' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-q1', status: 'running' })
    expect(agentRunStore.get().queue.map((item) => item.agentRunId)).toEqual(['run-new'])
  })

  test('active 终态且队列非空：新提交不越队首，队首被安全推进为当前运行', async () => {
    seed(run('run-old', 'succeeded'), [run('run-q1', 'queued')])
    mocks.agentsRun.mockResolvedValueOnce({ ok: true, data: run('run-new', 'queued', 2) })
    mocks.agentsRunGet.mockResolvedValueOnce({ ok: true, data: run('run-q1', 'running') })

    const snapshot = await startAgentRun('agent-a', INPUT)

    expect(snapshot).toMatchObject({ agentRunId: 'run-new', status: 'queued' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-q1', status: 'running' })
    expect(agentRunStore.get().queue.map((item) => item.agentRunId)).toEqual(['run-new'])
  })

  test('guard 命中：队首最新快照写回队列不丢失，后续仍能推进收敛', async () => {
    seed(run('run-old', 'succeeded'), [run('run-q1', 'queued')])
    const pending = deferred<unknown>()
    mocks.agentsRunGet.mockReturnValueOnce(pending.promise)
    const promotion = promoteQueuedRun()

    // 推进期间槽被其他在途运行占用
    agentRunStore.set({ active: run('run-c', 'running'), queue: [run('run-q1', 'queued')] })

    pending.resolve({ ok: true, data: run('run-q1', 'succeeded') })
    await expect(promotion).resolves.toBeNull()
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-c' })
    // 快照写回队列：卡片仍能按真实终态收敛，不会停在 queued
    expect(agentRunSnapshotOf('run-q1')).toMatchObject({ status: 'succeeded' })

    // 占用槽的运行终态后，队首继续被推进
    agentRunStore.set({ ...agentRunStore.get(), active: run('run-c', 'succeeded') })
    mocks.agentsRunGet.mockResolvedValueOnce({ ok: true, data: run('run-q1', 'succeeded') })
    await expect(promoteQueuedRun()).resolves.toMatchObject({ agentRunId: 'run-q1' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-q1', status: 'succeeded' })
    expect(agentRunStore.get().queue).toEqual([])
  })

  test('同一队首的并发推进只取一次快照', async () => {
    seed(run('run-old', 'succeeded'), [run('run-q1', 'queued')])
    const pending = deferred<unknown>()
    mocks.agentsRunGet.mockReturnValueOnce(pending.promise)
    const first = promoteQueuedRun()

    await expect(promoteQueuedRun()).resolves.toBeNull()
    expect(mocks.agentsRunGet).toHaveBeenCalledTimes(1)

    pending.resolve({ ok: true, data: run('run-q1', 'running') })
    await expect(first).resolves.toMatchObject({ agentRunId: 'run-q1' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-q1' })
    expect(agentRunStore.get().queue).toEqual([])
  })

  test('在途运行结束后队列推进：排队的运行成为当前运行', async () => {
    seed(run('run-a', 'running'))
    mocks.agentsRun.mockResolvedValueOnce({ ok: true, data: run('run-b', 'queued', 1) })
    await startAgentRun('agent-a', INPUT)
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-a' })
    expect(agentRunStore.get().queue.map((item) => item.agentRunId)).toEqual(['run-b'])

    agentRunStore.set({ ...agentRunStore.get(), active: run('run-a', 'succeeded') })
    mocks.agentsRunGet.mockResolvedValueOnce({ ok: true, data: run('run-b', 'running') })
    await expect(promoteQueuedRun()).resolves.toMatchObject({ agentRunId: 'run-b' })
    expect(agentRunStore.get().active).toMatchObject({ agentRunId: 'run-b', status: 'running' })
    expect(agentRunStore.get().queue).toEqual([])
  })
})
