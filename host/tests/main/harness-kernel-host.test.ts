import { describe, expect, it, vi } from 'vitest'
import { createInfrastructurePlugins } from '@host/main/harness-bindings'
import { createHarnessKernelHost } from '@host/main/harness-kernel-host'

function bindings() {
  const db = {
    listSkills: () => [],
    listCustomSkills: () => [],
  }
  return createInfrastructurePlugins({
    db: db as never,
    authStore: { currentUserId: () => 'user-1' },
    license: { requireAccess: (userId) => ({ userId }) },
    auditStore: { audit: vi.fn(), auditRequired: vi.fn() } as never,
    confirm: async () => true,
  })
}

describe('内核宿主生命周期', () => {
  it('启动后四个基础设施插件 ACTIVE（服务位含 1070 agents），停止后收敛且可重复停止', async () => {
    const host = createHarnessKernelHost(bindings())
    expect(host.status().state).toBe('idle')

    const running = await host.start()
    expect(running.state).toBe('running')
    expect(running.plugins).toBe(4)
    expect(running.active).toBe(4)
    expect(running.services).toEqual({
      store: true,
      auth: true,
      audit: true,
      confirm: true,
      skills: false,
      harness: false,
      tools: false,
      llm: false,
      comfy: false,
      engine: false,
      mcp: false,
      agents: false,
    })
    expect(running.issues).toEqual([])

    await host.stop()
    expect(host.status().state).toBe('stopped')
    expect(host.status().active).toBe(0)
    await expect(host.stop()).resolves.toBeUndefined()
  })

  it('停止后可重新启动', async () => {
    const host = createHarnessKernelHost(bindings())
    await host.start()
    await host.stop()
    const again = await host.start()
    expect(again.state).toBe('running')
    expect(again.services.store).toBe(true)
    await host.stop()
  })

  it('缺少关键插件时整体失败，不留下半装配内核', async () => {
    const host = createHarnessKernelHost({})
    const status = await host.start()
    expect(status.state).toBe('failed')
    expect(status.active).toBe(0)
    expect(status.issues.some((issue) => issue.code === 'plugin_missing')).toBe(true)
    expect(status.services).toEqual({
      store: false,
      auth: false,
      audit: false,
      confirm: false,
      skills: false,
      harness: false,
      tools: false,
      llm: false,
      comfy: false,
      engine: false,
      mcp: false,
      agents: false,
    })
    await host.stop()
  })

  it('启动过程中停止不会留下运行中的内核', async () => {
    const host = createHarnessKernelHost(bindings())
    const starting = host.start()
    const stopping = host.stop()
    await starting
    await stopping
    expect(host.status().state).toBe('stopped')
    expect(host.status().active).toBe(0)
  })

  it('reloadPlugin 仅在运行中可用，重载后服务恢复且状态可见', async () => {
    const host = createHarnessKernelHost(bindings())
    await expect(host.reloadPlugin('store-workspace-db')).rejects.toThrow(/未运行/)

    await host.start()
    const state = await host.reloadPlugin('store-workspace-db')
    expect(state).toBe(2)
    expect(host.pluginStates()).toMatchObject({ 'store-workspace-db': 2 })
    expect(host.status().services.store).toBe(true)

    await host.stop()
    expect(host.pluginStates()).toBeNull()
    await expect(host.reloadPlugin('store-workspace-db')).rejects.toThrow(/未运行/)
  })
})
