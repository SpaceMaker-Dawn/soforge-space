import { describe, expect, it, vi } from 'vitest'
import { PROFILE_BUNDLES, resolveAssembly, type HarnessPluginId, type HarnessPluginTable } from '@spaceforge/harness-core'
import { createInfrastructurePlugins } from '@host/main/harness-bindings'
import { createHarnessKernelHost } from '@host/main/harness-kernel-host'
import { HARNESS_BUNDLES } from '@host/main/harness-bundles'

const INFRA_IDS: readonly HarnessPluginId[] = ['store-workspace-db', 'auth-bridge', 'audit-jsonl', 'confirm-native']

function infraHost(table: HarnessPluginTable) {
  return createHarnessKernelHost(table, {
    bundles: PROFILE_BUNDLES.desktop.map((id) => ({
      id,
      plugins: id === 'desktop-core' ? INFRA_IDS.map((pluginId) => ({ id: pluginId })) : [],
    })),
  })
}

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
  it('桌面 Profile 引用的每个 bundle 都有真实插件成员', () => {
    for (const id of PROFILE_BUNDLES.desktop) {
      const bundle = HARNESS_BUNDLES.find((candidate) => candidate.id === id)
      expect(bundle, id).toBeDefined()
      expect(bundle!.plugins.length, id).toBeGreaterThan(0)
    }
    const desktopIds = PROFILE_BUNDLES.desktop.flatMap((id) =>
      HARNESS_BUNDLES.find((bundle) => bundle.id === id)!.plugins.map((entry) => entry.id),
    )
    expect(desktopIds).toContain('transport-ipc')
    expect(desktopIds).toContain('transport-mcp')
    expect(desktopIds).toContain('agent-ip-character')
    expect(desktopIds).not.toContain('dev-hmr')
  })
  it('dev 与 mcp-only profile 只选择各自真实 bundle 成员', () => {
    const dev = resolveAssembly('dev', HARNESS_BUNDLES)
    const mcp = resolveAssembly('mcp-only', HARNESS_BUNDLES)
    expect(dev.issues).toEqual([])
    expect(dev.plugins.map((entry) => entry.id)).toContain('dev-hmr')
    expect(mcp.issues).toEqual([])
    expect(mcp.plugins.map((entry) => entry.id)).toEqual(expect.arrayContaining([
      'runtime-core', 'comfy-gateway', 'tool-comfy-image', 'transport-mcp',
    ]))
    expect(mcp.plugins.map((entry) => entry.id)).not.toContain('transport-ipc')
    expect(mcp.plugins.map((entry) => entry.id)).not.toContain('agent-runtime')
  })

  it('启动后四个基础设施插件 ACTIVE（服务位含 1070 agents），停止后收敛且可重复停止', async () => {
    const host = infraHost(bindings())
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
    const host = infraHost(bindings())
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
    const host = infraHost(bindings())
    const starting = host.start()
    const stopping = host.stop()
    await starting
    await stopping
    expect(host.status().state).toBe('stopped')
    expect(host.status().active).toBe(0)
  })

  it('卸载插件后状态动态重算，不保留启动快照', async () => {
    const host = infraHost(bindings())
    await host.start()

    await host.disposePlugin('store-workspace-db')

    expect(host.pluginStates()).not.toHaveProperty('store-workspace-db')
    expect(host.status().active).toBe(3)
    expect(host.status().services.store).toBe(false)
    await host.stop()
  })

  it('关键依赖 PENDING 时启动失败，不报告 running', async () => {
    const table = bindings()
    table['store-workspace-db'] = {
      component: {
        name: 'store-pending',
        inject: ['missing-service'],
        apply() {},
      },
    }
    const host = infraHost(table)

    const status = await host.start()

    expect(status.state).toBe('failed')
    expect(status.active).toBe(0)
    expect(status.issues.some((issue) => issue.code === 'plugin_pending')).toBe(true)
    await host.stop()
  })

  it('reloadPlugin 仅在运行中可用，重载后服务恢复且状态可见', async () => {
    const host = infraHost(bindings())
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
