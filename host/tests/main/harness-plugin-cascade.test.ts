import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createHarnessKernel, PROFILE_BUNDLES, type HarnessBundle } from '@soforge/harness-core'
import { createHarnessPlugins } from '@host/main/harness-plugins'
import { ModelConnectionStore } from '@host/main/model-connection-store'
import { ModelConnectionService } from '@host/main/model-connection-service'

// 不含 transport-mcp：避免测试内核真的监听 MCP 端口；级联语义由 comfy/skills 两条缝证明。
const CASCADE_IDS = [
  'store-workspace-db',
  'auth-bridge',
  'audit-jsonl',
  'confirm-native',
  'llm-gateway',
  'comfy-gateway',
  'engine-comfyui',
  'tool-registry',
  'skill-registry',
  'skill-provider-builtin',
  'skill-provider-custom',
  'runtime-core',
  'tool-comfy-image',
] as const

function bundles(): HarnessBundle[] {
  return PROFILE_BUNDLES.desktop.map((id) => ({
    id,
    plugins: id === 'desktop-core' ? CASCADE_IDS.map((pluginId) => ({ id: pluginId })) : [],
  }))
}

function deps(db: { listSkills: () => unknown[]; listCustomSkills: () => unknown[] } = {
  listSkills: () => [],
  listCustomSkills: () => [],
}) {
  const comfy = {
    configure: vi.fn(),
    probe: vi.fn(),
    upload: vi.fn(),
    connect: vi.fn(),
    queue: vi.fn(),
    disconnect: vi.fn(),
    stop: vi.fn(),
    history: vi.fn(),
    readImage: vi.fn(),
    onEvent: vi.fn(() => () => {}),
  }
  const engine = {
    getConfig: () => ({ mode: 'attach', attachEndpoint: 'http://127.0.0.1:8188' }),
    getStatus: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    probe: vi.fn(),
    saveConfig: vi.fn(),
    isRunning: () => false,
  }
  return {
    db: db as never,
    models: new ModelConnectionService({
      store: new ModelConnectionStore(mkdtempSync(join(tmpdir(), 'sf-models-')), {
        available: () => false,
        seal: () => '',
        open: () => '',
      }),
      fallback: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
    }),
    authStore: { currentUserId: () => 'user-1' },
    license: { requireAccess: (userId: string) => ({ userId }) },
    auditStore: { audit: vi.fn(), auditRequired: vi.fn() } as never,
    confirm: async () => 'allowed-once' as const,
    comfy: comfy as never,
    engine: engine as never,
    transportStore: {} as never,
    serverVersion: 'test',
  }
}

async function waitForState(
  kernel: Awaited<ReturnType<typeof createHarnessKernel>>,
  id: string,
  expected: number,
  timeoutMs = 1500,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (kernel.states()[id] === expected) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  expect(kernel.states()[id], `插件 ${id} 未进入状态 ${expected}`).toBe(expected)
}

describe('插件级联（一切皆插件）', () => {
  it('卸载 comfy-gateway 后 runtime-core 与 tool-comfy-image 自动 PENDING，重载后恢复且工具回基线', async () => {
    const kernel = await createHarnessKernel({
      profile: 'desktop',
      bundles: bundles(),
      plugins: createHarnessPlugins(deps()),
      settleMs: 200,
    })

    expect(kernel.issues).toEqual([])
    expect(kernel.states()['runtime-core']).toBe(2)
    expect(kernel.states()['tool-comfy-image']).toBe(2)
    expect(kernel.context.tools?.list().map((tool) => tool.name)).toEqual([
      'comfy.probe',
      'comfy.upload',
      'comfy.queue',
      'comfy.history',
      'comfy.stop',
    ])

    await kernel.disposePlugin('comfy-gateway')
    await waitForState(kernel, 'runtime-core', 0, 'runtime-core 必须随 comfy 卸载级联 PENDING')
    await waitForState(kernel, 'tool-comfy-image', 0)
    expect(kernel.context.tools?.list()).toEqual([])

    await kernel.reloadPlugin('comfy-gateway')
    await waitForState(kernel, 'runtime-core', 2, '重新提供 comfy 后 runtime-core 必须自动重载')
    await waitForState(kernel, 'tool-comfy-image', 2)
    expect(kernel.context.tools?.list().map((tool) => tool.name)).toEqual([
      'comfy.probe',
      'comfy.upload',
      'comfy.queue',
      'comfy.history',
      'comfy.stop',
    ])

    await kernel.dispose()
  })

  it('卸载 skill-registry 后 runtime-core 级联 PENDING，重载后恢复', async () => {
    const kernel = await createHarnessKernel({
      profile: 'desktop',
      bundles: bundles(),
      plugins: createHarnessPlugins(deps()),
      settleMs: 200,
    })

    await kernel.disposePlugin('skill-registry')
    await waitForState(kernel, 'runtime-core', 0)

    await kernel.reloadPlugin('skill-registry')
    await waitForState(kernel, 'runtime-core', 2)
    expect(kernel.context.skills).toBeDefined()
    expect(kernel.context.harness).toBeDefined()

    await kernel.dispose()
  })

  it('卸载 skill-provider-custom 后自定义技能从注册表消失，重载后恢复', async () => {
    const customSkill = {
      skillId: 'custom-x',
      name: '自定义 X',
      description: '描述',
      enabled: true,
      updatedAt: 1,
      analysis: { imageInputId: undefined, params: [] },
      paramDefaults: {},
    }
    const kernel = await createHarnessKernel({
      profile: 'desktop',
      bundles: bundles(),
      plugins: createHarnessPlugins(deps({
        listSkills: () => [],
        listCustomSkills: () => [customSkill],
      })),
      settleMs: 200,
    })

    const skillIds = () => kernel.context.skills?.listSkills().map((skill) => skill.skillId) ?? []
    expect(skillIds()).toContain('custom-x')
    expect(skillIds()).toContain('t2i')

    await kernel.disposePlugin('skill-provider-custom')
    expect(skillIds()).not.toContain('custom-x')
    expect(skillIds()).toContain('t2i')

    await kernel.reloadPlugin('skill-provider-custom')
    expect(skillIds()).toContain('custom-x')

    await kernel.dispose()
  })
})
