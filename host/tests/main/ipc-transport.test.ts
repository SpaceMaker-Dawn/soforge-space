import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { AgentError } from '@spaceforge/harness-agent'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  removeHandler: vi.fn((channel: string) => mocks.handlers.delete(channel)),
  handle: vi.fn((channel: string, handler: (event: unknown, ...args: unknown[]) => Promise<unknown>) => {
    if (mocks.handlers.has(channel)) throw new Error(`duplicate ${channel}`)
    mocks.handlers.set(channel, handler)
  }),
}))

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: mocks.handle, removeHandler: mocks.removeHandler },
}))

import { createIpcTransportPlugin } from '@host/main/bindings/ipc/transport'

function mount(modules: Parameters<typeof createIpcTransportPlugin>[1]) {
  let cleanup: (() => void) | undefined
  const plugin = createIpcTransportPlugin({} as never, modules)
  plugin.component.apply({
    effect: (fn: () => () => void) => { cleanup = fn() },
  } as never)
  return () => cleanup?.()
}

function sender() {
  const emitter = new EventEmitter() as EventEmitter & { isDestroyed: () => boolean; destroyed: boolean }
  emitter.destroyed = false
  emitter.isDestroyed = () => emitter.destroyed
  return emitter
}

afterEach(() => {
  mocks.handlers.clear()
  vi.clearAllMocks()
})

describe('IPC 传输不变量', () => {
  test('保留智能体结构化错误码', async () => {
    const cleanup = mount([(handle) => {
      handle('test:error', () => { throw new AgentError('forbidden', '智能体已停用') })
    }])
    const result = await mocks.handlers.get('test:error')!({ sender: sender() })
    expect(result).toEqual({ ok: false, error: { code: 'forbidden', message: '智能体已停用' } })
    cleanup()
  })

  test('模块注册失败时回滚本轮已注册 handler', () => {
    expect(() => mount([
      (handle) => handle('test:first', () => null),
      () => { throw new Error('registration failed') },
    ])).toThrow('registration failed')
    expect(mocks.handlers.size).toBe(0)
    expect(mocks.removeHandler).toHaveBeenCalledWith('test:first')
  })

  test('重复 channel 不覆盖旧 handler，并回滚新注册项', () => {
    const cleanup = mount([(handle) => handle('test:same', () => 'original')])
    expect(() => mount([(handle) => {
      handle('test:new', () => null)
      handle('test:same', () => 'replacement')
    }])).toThrow('已注册')
    expect(mocks.handlers.has('test:same')).toBe(true)
    expect(mocks.handlers.has('test:new')).toBe(false)
    cleanup()
  })

  test('请求结束后移除 sender 销毁监听，避免随 IPC 调用累积', async () => {
    const source = sender()
    const cleanup = mount([(handle) => handle('test:done', () => 'ok')])
    await mocks.handlers.get('test:done')!({ sender: source })
    expect(source.listenerCount('destroyed')).toBe(0)
    cleanup()
  })

  test('sender 销毁后中止在途请求信号', async () => {
    const source = sender()
    let signal: AbortSignal | undefined
    const cleanup = mount([(handle) => {
      handle('test:wait', (event) => {
        signal = event.signal
        return new Promise(() => {})
      })
    }])
    void mocks.handlers.get('test:wait')!({ sender: source })
    expect(signal?.aborted).toBe(false)
    source.destroyed = true
    source.emit('destroyed')
    expect(signal?.aborted).toBe(true)
    cleanup()
  })
})
