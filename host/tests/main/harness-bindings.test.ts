import { describe, expect, it, vi } from 'vitest'
import { createHarnessKernel, PROFILE_BUNDLES, type HarnessBundle } from '@soforge/harness-core'
import { createInfrastructurePlugins } from '@host/main/harness-bindings'

const INFRA = ['store-workspace-db', 'auth-bridge', 'audit-jsonl', 'confirm-native'] as const

function bundles(): HarnessBundle[] {
  return PROFILE_BUNDLES.desktop.map((id) => ({
    id,
    plugins: id === 'desktop-core' ? INFRA.map((pluginId) => ({ id: pluginId })) : [],
  }))
}

describe('基础设施插件（store/auth/audit/confirm）', () => {
  it('把宿主能力暴露为服务，并随内核卸载收敛', async () => {
    const audit = vi.fn()
    const auditRequired = vi.fn()
    const confirm = vi.fn(async () => 'allowed-once' as const)

    const db = {
      listSkills: () => [{ skillId: 't2i', enabled: true, updatedAt: 11 }],
      listCustomSkills: () => [
        {
          skillId: 'custom-a',
          name: '自定义 A',
          description: '描述',
          enabled: false,
          updatedAt: 12,
          analysis: {
            imageInputId: 'node-1',
            params: [
              { id: 'steps', kind: 'number', label: '步数', min: 1, max: 30 },
              { id: '参考图', kind: 'image', label: '参考图' },
            ],
          },
        },
      ],
    }

    const kernel = await createHarnessKernel({
      profile: 'desktop',
      bundles: bundles(),
      plugins: createInfrastructurePlugins({
        db: db as never,
        authStore: { currentUserId: () => 'user-1' },
        license: { requireAccess: (userId) => ({ userId }) },
        auditStore: { audit, auditRequired } as never,
        confirm,
      }),
      settleMs: 100,
    })

    expect(kernel.issues).toEqual([])
    expect([...kernel.fibers.values()].every((fiber) => fiber.state === 2)).toBe(true)

    const ctx = kernel.context
    // ctx.store 直接暴露宿主存储读取面：技能目录与 IPC handler 消费同一形状
    expect(ctx.store?.listSkills('user-1')).toEqual([
      { skillId: 't2i', enabled: true, updatedAt: 11 },
    ])
    expect(ctx.store?.listCustomSkills('user-1')[0]).toMatchObject({
      skillId: 'custom-a',
      enabled: false,
      analysis: { imageInputId: 'node-1' },
    })

    expect(ctx.auth?.currentUserId()).toBe('user-1')
    expect(ctx.auth?.requireAccess('user-1')).toEqual({ userId: 'user-1' })

    // 账号切换经 cordis 事件广播（B2）
    const observed: string[] = []
    ctx.on('auth/account-changed', (previousUserId: string) => observed.push(previousUserId))
    ctx.auth?.notifyAccountChanged('user-0')
    expect(observed).toEqual(['user-0'])

    ctx.audit?.writeRequired({
      time: '2026-11-28T00:00:00.000Z',
      client: 'cli',
      tool: 'skills.invoke',
      skillId: 't2i',
      confirmation: 'allowed',
      status: 'succeeded',
    })
    expect(auditRequired).toHaveBeenCalledWith({
      time: '2026-11-28T00:00:00.000Z',
      client: 'cli',
      tool: 'skills.invoke',
      skillId: 't2i',
      confirmation: 'allowed',
      status: 'succeeded',
    })

    const request = {
      requestId: 'approval-1',
      toolId: 'image.generate',
      client: 'cli',
      skillId: 't2i',
      skillName: '文生图',
      reason: 'policy.ask',
      prompt: 'p',
      count: 1,
      ratio: '1:1',
      seed: '1',
      steps: 20,
      cfg: '7',
    }
    await expect(ctx.confirm?.request(request)).resolves.toBe('allowed-once')
    expect(confirm).toHaveBeenCalledWith(request)

    await kernel.dispose()
    expect(kernel.states()).toEqual({})
    // 服务随插件卸载撤销；底层数据库仍归宿主所有
    expect(ctx.store).toBeUndefined()
  })
})
