import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  agentsRun: vi.fn(),
  agentsRunGet: vi.fn(),
  agentsRunCancel: vi.fn(), setExternalConfirmPolicy: vi.fn(async () => null), // 18a 起桥面多一枚外部链镜像位：fake 跟着齐备，本例仍只断载荷
}))

vi.mock('@/services/auth', () => ({
  authService: { onSessionChange: () => () => undefined },
  authStore: { get: () => ({ session: { user: { id: 'user-a' } } }) },
}))
vi.mock('@/services/desktop', () => ({ hasDesktopBridge: () => true }))
vi.mock('@/runtime/adapters/electron/bridge', () => ({ desktopBridge: () => mocks }))

import { agentRunStore, startAgentRun } from '@/services/agents'
import {
  resetAuthTierMemory,
  writeWorkspaceDefaultTier,
  writeSessionTier,
} from '@/services/auth-tier-prefs'
import { AUTH_TIER_TABLE, BUILTIN_DEFAULT_TIER, authTierOf, type AuthTierId } from '@/workspace/authTier'

/**
 * 1097 L2-②（已授权 2026-12-09）：渲染层 → `agents:run` 载荷的**接线用证**。
 *
 * 判据一律从注册表读，测试里不手抄策略值（把表改成别的覆盖值，这些断言跟着变，不会先红在测试侧）：
 * ① 内置默认档 `auto-approve` 的产物是**空对象** ⇒ 载荷一个策略字段都不许出现（未选档 = 零变化）；
 * ② `full-access` ⇒ 载荷带 `allow`；`ask-every-time` ⇒ 带 `ask`；
 * ③ 载荷只增 `policyOverride` / `policyReason` 两枚键，档名不进结构字段（协议包源码的串锁见
 * `protocol-auth-tier-terms.test.ts`）；
 * ④ 生效链四层都算数：会话层 > 运行期用户层（设置页）> 内置层。
 */

const SESSION = 'sess-tier-payload'

interface RunParams {
  presetId: string
  input: Record<string, unknown>
  requestId: string
  policyOverride?: string
  policyReason?: string
}

function lastParams(): RunParams {
  const call = mocks.agentsRun.mock.calls.at(-1)
  return call?.[0] as RunParams
}

async function submit(sessionId: string | null = SESSION): Promise<RunParams> {
  mocks.agentsRun.mockResolvedValueOnce({
    ok: true,
    data: { agentRunId: `run-${Math.random()}`, presetId: 'agent-a', status: 'succeeded', steps: [] },
  })
  await startAgentRun('agent-a', {
    mode: 'create',
    instruction: '把主图换成冬季场景',
    ...(sessionId ? { sessionId } : {}),
  })
  return lastParams()
}

beforeEach(() => {
  resetAuthTierMemory()
  agentRunStore.set({ active: null, history: [], queue: [] })
  mocks.agentsRun.mockReset()
})

describe('1097 L2-② 运行载荷的策略面', () => {
  test('内置默认档：载荷零策略字段（表里 `policy:null` ⇒ 宿主不注入，判定核原链不动）', async () => {
    const params = await submit()
    expect(BUILTIN_DEFAULT_TIER).toBe('auto-approve')
    expect(authTierOf(BUILTIN_DEFAULT_TIER)?.policy).toBeNull()
    expect('policyOverride' in params).toBe(false)
    expect('policyReason' in params).toBe(false)
    // 既有三枚字段一字不少（append-only 的另一种说法）
    expect(params.presetId).toBe('agent-a')
    expect(params.input.sessionId).toBe(SESSION)
    expect(typeof params.requestId).toBe('string')
  })

  test('会话层选高危档 ⇒ 载荷 `allow`；选「每次都问」⇒ `ask`（值取自注册表，不手抄）', async () => {
    const danger = AUTH_TIER_TABLE.find((row) => row.confirmOnSelect)!.id
    writeSessionTier(SESSION, danger)
    expect(await submit()).toMatchObject({
      policyOverride: authTierOf(danger)!.policy,
      policyReason: authTierOf(danger)!.policyReason,
    })

    const ask = AUTH_TIER_TABLE.find((row) => row.policy === 'ask')!.id
    writeSessionTier(SESSION, ask)
    expect(await submit()).toMatchObject({ policyOverride: 'ask' })
  })

  test('运行期用户层（设置页默认值）也进载荷；会话层仍压过它', async () => {
    const ask = AUTH_TIER_TABLE.find((row) => row.policy === 'ask')!.id
    writeWorkspaceDefaultTier(ask)
    expect(await submit()).toMatchObject({ policyOverride: 'ask' })
    writeSessionTier(SESSION, BUILTIN_DEFAULT_TIER as AuthTierId)
    const params = await submit()
    expect('policyOverride' in params).toBe(false)
  })

  test('没有会话归属的提交：走会话层以下的生效链，不猜档', async () => {
    const full = AUTH_TIER_TABLE.find((row) => row.confirmOnSelect)!.id
    writeWorkspaceDefaultTier(full)
    expect(await submit(null)).toMatchObject({ policyOverride: authTierOf(full)!.policy })
  })

  test('载荷键集只增这两枚、值域是判定值：档名不进结构字段，只活在审计机器码里', async () => {
    const danger = AUTH_TIER_TABLE.find((row) => row.confirmOnSelect)!
    writeSessionTier(SESSION, danger.id)
    const params = await submit()
    expect(Object.keys(params).sort()).toEqual([
      'input',
      'policyOverride',
      'policyReason',
      'presetId',
      'requestId',
    ])
    expect(params.policyOverride).toBe(danger.policy)
    // 唯一允许带档名样子的位置：`policyReason` 是 L1-5 钉过的机器码（审计与界面各自本地化）
    expect(params.policyReason).toBe(`auth.tier.${danger.id}`)
    expect(JSON.stringify(params.input)).not.toContain(danger.id)
    expect(JSON.stringify(params.input)).not.toContain('authTier')
  })
})
