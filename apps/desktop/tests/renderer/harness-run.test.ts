import { describe, expect, it, vi } from 'vitest'
import { runSkillInvocation, type HarnessRunBridge } from '../../src/renderer/src/workspace/data/harnessRun'
import type { HarnessInvokeArguments, HarnessRunSnapshot } from '../../src/shared/ipc'

const args: HarnessInvokeArguments = { skillId: 't2i', prompt: 'p', count: 1, ratio: '1:1' }

function snapshot(overrides: Partial<HarnessRunSnapshot> = {}): HarnessRunSnapshot {
  return {
    runId: 'run-1',
    skillId: 't2i',
    status: 'running',
    progress: 0,
    step: 0,
    steps: 20,
    images: [],
    ...overrides,
  }
}

function bridge(sequence: HarnessRunSnapshot[], options: { cancel?: () => void } = {}) {
  let index = 0
  const calls = { invoke: 0, get: 0, cancel: 0 }
  const value: HarnessRunBridge = {
    async harnessInvoke() {
      calls.invoke += 1
      return { ok: true, data: sequence[0]! }
    },
    async harnessRunGet() {
      calls.get += 1
      index = Math.min(index + 1, sequence.length - 1)
      return { ok: true, data: sequence[index]! }
    },
    async harnessRunCancel() {
      calls.cancel += 1
      options.cancel?.()
      return { ok: true, data: snapshot({ status: 'cancelled' }) }
    },
  }
  return { bridge: value, calls }
}

describe('渲染层技能调用', () => {
  it('轮询到成功并回调每次快照', async () => {
    const { bridge: fake } = bridge([
      snapshot(),
      snapshot({ status: 'succeeded', progress: 100, promptId: 'p-1', images: [
        { index: 0, filename: 'a.png', subfolder: '', type: 'output', mimeType: 'image/png', url: '' },
      ] }),
    ])
    const seen: string[] = []
    const result = await runSkillInvocation(fake, args, {
      signal: new AbortController().signal,
      intervalMs: 1,
      onSnapshot: (item) => seen.push(item.status),
    })
    expect(result.status).toBe('succeeded')
    expect(result.images).toHaveLength(1)
    expect(seen).toEqual(['running', 'succeeded'])
  })

  it('失败终态抛出错误消息', async () => {
    const { bridge: fake } = bridge([
      snapshot(),
      snapshot({ status: 'failed', error: { code: 'engine_offline', message: '引擎离线' } }),
    ])
    await expect(
      runSkillInvocation(fake, args, { signal: new AbortController().signal, intervalMs: 1 }),
    ).rejects.toThrow('引擎离线')
  })

  it('取消终态按 AbortError 收敛', async () => {
    const { bridge: fake } = bridge([snapshot(), snapshot({ status: 'cancelled' })])
    await expect(
      runSkillInvocation(fake, args, { signal: new AbortController().signal, intervalMs: 1 }),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('调用期间中止会下发 runs.cancel', async () => {
    const { bridge: fake, calls } = bridge([
      snapshot({ status: 'running', progress: 10 }),
      snapshot({ status: 'running', progress: 20 }),
      snapshot({ status: 'running', progress: 30 }),
    ])
    const controller = new AbortController()
    const pending = runSkillInvocation(fake, args, {
      signal: controller.signal,
      intervalMs: 5,
      onSnapshot: () => controller.abort(),
    })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls.cancel).toBe(1)
  })
})
