import { describe, expect, test } from 'vitest'
import type { GenerationPlan } from '@/core'
import { GenerationCoordinator } from '@/core'
import { FakeClock, FakeComfyGateway, FakeIds, flush } from './fakes'

const plan: GenerationPlan = {
  build: () => ({ 9: { class_type: 'SaveImage', inputs: {} } }),
  outputNodes: ['9'],
  progressNodes: { '1': [0, 100] },
  progressLabels: { '1': 'generate' },
  labels: [{ kind: 'mode', mode: 't2i', index: 0 }],
  ratios: ['1 / 1'],
  acceptsReference: false,
  initialStage: 'generate',
}

function setup() {
  const clock = new FakeClock()
  const gateway = new FakeComfyGateway()
  const coordinator = new GenerationCoordinator({ gateway, clock, ids: new FakeIds() })
  return { clock, gateway, coordinator }
}

function start(coordinator: GenerationCoordinator, sessionId: string, endpoint = 'http://comfy') {
  return coordinator.start({
    endpoint,
    sessionId,
    workspaceId: 'w1',
    mode: 't2i',
    prompt: 'a cat',
    plan,
  })
}

describe('生成协调器', () => {
  test('同一会话拒绝并发生成，跨会话最多两个', () => {
    const { coordinator } = setup()
    expect(start(coordinator, 's1')).toMatchObject({ ok: true })
    expect(start(coordinator, 's1')).toEqual({ ok: false, reason: 'session-running' })
    expect(start(coordinator, 's2')).toMatchObject({ ok: true })
    expect(start(coordinator, 's3')).toEqual({ ok: false, reason: 'limit' })
    expect(coordinator.activeCount()).toBe(2)

    coordinator.stop('s2')
    expect(start(coordinator, 's3')).toMatchObject({ ok: true })
  })

  test('进度、排队与图片按快照发布，完成后收敛为 done', async () => {
    const { coordinator, gateway } = setup()
    const before = coordinator.getState()
    expect(before.runs).toHaveLength(0)

    start(coordinator, 's1')
    const pending = gateway.pending()
    pending.handlers.onQueued?.('p1')
    pending.handlers.onProgress?.({ overall: 42, value: 2, max: 4 })
    pending.handlers.onImage?.({ filename: 'a.png' }, 0)

    const live = coordinator.getRun('s1')
    expect(live).toMatchObject({ promptId: 'p1', status: 'running' })
    expect(live?.progress).toMatchObject({ progress: 42, step: 2, steps: 4 })
    expect(live?.images).toEqual([{ index: 0, image: { filename: 'a.png' } }])

    pending.resolve({
      promptId: 'p1',
      images: [
        { filename: 'a.png' },
        { filename: 'b.png' },
      ],
    })
    await flush()
    const done = coordinator.getRun('s1')
    expect(done).toMatchObject({ status: 'done', promptId: 'p1', progress: { progress: 100 } })
    expect(done?.images.map((item) => item.image.filename)).toEqual(['a.png', 'b.png'])
    expect(done?.durationMs).toBe(0)
  })

  test('停止会取消运行、调用网关 stop，并忽略之后的结果', async () => {
    const { coordinator, gateway } = setup()
    start(coordinator, 's1')
    const pending = gateway.pending()
    pending.handlers.onQueued?.('p1')
    expect(coordinator.stop('s1')).toBe(true)

    const cancelled = coordinator.getRun('s1')
    expect(cancelled).toMatchObject({ status: 'cancelled', progress: { progress: 0 } })
    expect(gateway.stopped).toEqual(['p1'])

    pending.resolve({ promptId: 'p1', images: [{ filename: 'late.png' }] })
    await flush()
    expect(coordinator.getRun('s1')?.status).toBe('cancelled')
    expect(coordinator.stop('s1')).toBe(false)
  })

  test('网关失败进入 error，允许同会话重试并成功', async () => {
    const { coordinator, gateway } = setup()
    start(coordinator, 's1')
    gateway.pending().reject(new Error('boom'))
    await flush()
    const failed = coordinator.getRun('s1')
    expect(failed?.status).toBe('error')
    expect(failed?.error?.message).toBe('boom')

    expect(start(coordinator, 's1')).toMatchObject({ ok: true })
    gateway.pending(1).resolve({ promptId: 'p2', images: [] })
    await flush()
    expect(coordinator.getRun('s1')?.status).toBe('done')
  })

  test('参考图上传失败不进入排队，直接进入 error', async () => {
    const { coordinator, gateway } = setup()
    gateway.uploadFails = true
    coordinator.start({
      endpoint: 'http://comfy',
      sessionId: 's1',
      workspaceId: 'w1',
      mode: 'edit',
      prompt: 'edit',
      plan: { ...plan, acceptsReference: true },
      reference: { name: 'ref.png', type: 'image/png', arrayBuffer: async () => new ArrayBuffer(0) },
    })
    await flush()
    expect(gateway.runs).toHaveLength(0)
    expect(coordinator.getRun('s1')?.status).toBe('error')
  })

  test('参考图上传成功后把文件名交给构建函数', async () => {
    const { coordinator, gateway } = setup()
    const seen: Array<string | undefined> = []
    coordinator.start({
      endpoint: 'http://comfy',
      sessionId: 's1',
      workspaceId: 'w1',
      mode: 'edit',
      prompt: 'edit',
      plan: {
        ...plan,
        acceptsReference: true,
        build: (referenceName) => {
          seen.push(referenceName)
          return {}
        },
      },
      reference: { name: 'ref.png', type: 'image/png', arrayBuffer: async () => new ArrayBuffer(0) },
    })
    await flush()
    expect(seen).toEqual(['upload-ref.png'])
    expect(gateway.runs).toHaveLength(1)
  })

  test('reset 停止全部运行并清空状态', () => {
    const { coordinator, gateway } = setup()
    start(coordinator, 's1')
    start(coordinator, 's2')
    gateway.pending(0).handlers.onQueued?.('p1')
    gateway.pending(1).handlers.onQueued?.('p2')
    coordinator.reset()
    expect(coordinator.activeCount()).toBe(0)
    expect(coordinator.getState().runs).toHaveLength(0)
    expect(gateway.stopped).toEqual(['p1', 'p2'])
  })
})
