import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HarnessContext } from '@spaceforge/harness-core'
import { createDevHmrPlugin } from '@host/main/bindings/dev-hmr'
import type { HarnessKernelHost } from '@host/main/harness-kernel-host'

const registered = new Map<string, (...args: unknown[]) => unknown>()
const removed: string[] = []

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => {
      registered.set(channel, fn)
    }),
    removeHandler: vi.fn((channel: string) => {
      registered.delete(channel)
      removed.push(channel)
    }),
  },
}))

function fakeHost(overrides: Partial<HarnessKernelHost> = {}): HarnessKernelHost {
  return {
    start: vi.fn(),
    stop: vi.fn(),
    status: () =>
      ({ state: 'running', plugins: 1, active: 1, services: {}, issues: [] }) as never,
    pluginStates: () => ({ 'store-workspace-db': 2 }),
    reloadPlugin: vi.fn(async () => 2),
    disposePlugin: vi.fn(async () => undefined),
    getService: vi.fn(),
    ...overrides,
  } as never
}

function apply(plugin: ReturnType<typeof createDevHmrPlugin>): () => void {
  let disposer: (() => void) | undefined
  const ctx = {
    effect: (fn: () => () => void) => {
      disposer = fn()
    },
  } as unknown as HarnessContext
  plugin.component.apply(ctx)
  return () => disposer?.()
}

describe('dev-hmr 插件', () => {
  beforeEach(() => {
    registered.clear()
    removed.length = 0
  })

  it('注册 dump/重载/卸载三个诊断通道，dump 汇总宿主状态', () => {
    const host = fakeHost()
    const dispose = apply(createDevHmrPlugin({ kernelHost: () => host }))

    expect([...registered.keys()].sort()).toEqual([
      'harness:debug-dump',
      'harness:dispose-plugin',
      'harness:reload-plugin',
    ])
    expect(registered.get('harness:debug-dump')!()).toEqual({
      status: { state: 'running', plugins: 1, active: 1, services: {}, issues: [] },
      plugins: { 'store-workspace-db': 2 },
    })
    dispose()
    expect(registered.size).toBe(0)
    // 注册期预清理 3 次 + 卸载撤销 3 次
    expect(removed).toHaveLength(6)
    expect(removed.filter((channel) => channel === 'harness:debug-dump')).toHaveLength(2)
  })

  it('reload/dispose 通道委托内核宿主；宿主未就绪时给出可读错误', async () => {
    const host = fakeHost()
    const first = apply(createDevHmrPlugin({ kernelHost: () => host }))
    const reloadHandler = registered.get('harness:reload-plugin')!
    const disposeHandler = registered.get('harness:dispose-plugin')!

    await expect(reloadHandler(undefined, 'store-workspace-db')).resolves.toBe(2)
    expect(host.reloadPlugin).toHaveBeenCalledWith('store-workspace-db')

    await expect(disposeHandler(undefined, 'tool-comfy-image')).resolves.toBeNull()
    expect(host.disposePlugin).toHaveBeenCalledWith('tool-comfy-image')
    first()

    // 未知插件 id 同步抛错（红线：只动编译期插件表内的插件）
    const second = apply(createDevHmrPlugin({ kernelHost: () => host }))
    const secondReload = registered.get('harness:reload-plugin')!
    await expect(async () => secondReload(undefined, 'not-a-plugin')).rejects.toThrow('未知插件 id')
    second()

    const idle = apply(createDevHmrPlugin({ kernelHost: () => null }))
    const idleReload = registered.get('harness:reload-plugin')!
    await expect(async () => idleReload(undefined, 'store-workspace-db')).rejects.toThrow('内核宿主尚未就绪')
    idle()
  })
})
