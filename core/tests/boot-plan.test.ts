import { describe, expect, test } from 'vitest'
import { BootPlan } from '@client-core'
import { FakeClock } from './fakes'

const landing = { hasSession: true, hasSessionStore: true, restored: true }

describe('启动计划', () => {
  test('五个阶段顺序完成并落到工作台', async () => {
    const clock = new FakeClock()
    const plan = new BootPlan(clock)
    const order: string[] = []
    const result = await plan.run(
      {
        shell: async () => {
          order.push('shell')
        },
        secure: async () => {
          order.push('secure')
        },
        auth: async () => {
          order.push('auth')
        },
        sessions: async () => {
          order.push('sessions')
        },
        engine: async () => {
          order.push('engine')
        },
      },
      { resolveLanding: () => landing },
    )
    expect(order).toEqual(['shell', 'secure', 'auth', 'sessions', 'engine'])
    expect(result).toEqual({ landing: 'workspace', error: null })
    expect(plan.getState()).toMatchObject({ progress: 100, failed: false, landing: 'workspace' })
    expect(plan.getState().steps.every((step) => step.state === 'done')).toBe(true)
    expect(clock.sleeps).toContain(140)
  })

  test('会话缺失时落到登录门', async () => {
    const plan = new BootPlan(new FakeClock())
    const result = await plan.run(
      { shell: async () => undefined },
      {
        resolveLanding: () => ({ hasSession: false, hasSessionStore: false, restored: false }),
      },
    )
    expect(result.landing).toBe('signin')
  })

  test('外壳失败是致命错误，其余步骤保持等待', async () => {
    const clock = new FakeClock()
    const plan = new BootPlan(clock)
    const result = await plan.run(
      {
        shell: async () => {
          throw new Error('no bridge')
        },
        secure: async () => undefined,
      },
      { resolveLanding: () => landing },
    )
    expect(result.landing).toBeNull()
    expect(result.error?.message).toBe('no bridge')
    const state = plan.getState()
    expect(state.failed).toBe(true)
    expect(state.steps[0]).toMatchObject({ key: 'shell', state: 'failed' })
    expect(state.steps.slice(1).every((step) => step.state === 'waiting')).toBe(true)
    expect(clock.sleeps.some((ms) => ms > 0)).toBe(true)
  })

  test('外壳超时按致命错误处理', async () => {
    const plan = new BootPlan(new FakeClock())
    const result = await plan.run(
      { shell: () => new Promise<void>(() => undefined) },
      { resolveLanding: () => landing, shellTimeoutMessage: '壳层超时' },
    )
    expect(result.error?.message).toBe('壳层超时')
    expect(plan.getState().steps[0]?.state).toBe('failed')
  })

  test('后续阶段失败或挂起都会降级继续', async () => {
    const plan = new BootPlan(new FakeClock())
    const result = await plan.run(
      {
        shell: async () => undefined,
        secure: async () => {
          throw new Error('persisted store down')
        },
        auth: () => new Promise<void>(() => undefined),
        sessions: async () => undefined,
        engine: async () => undefined,
      },
      { resolveLanding: () => landing },
    )
    expect(result).toEqual({ landing: 'workspace', error: null })
    expect(plan.getState().steps.every((step) => step.state === 'done')).toBe(true)
  })

  test('新的启动会作废旧启动的状态写入', async () => {
    const clock = new FakeClock()
    const plan = new BootPlan(clock)
    const first = plan.run(
      { shell: async () => undefined },
      { resolveLanding: () => landing },
    )
    const second = await plan.run(
      { shell: async () => undefined },
      { resolveLanding: () => landing },
    )
    const stale = await first
    expect(second.landing).toBe('workspace')
    expect(stale).toEqual({ landing: null, error: null })
    expect(plan.getState().landing).toBe('workspace')
  })
})
