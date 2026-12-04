import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  let owner: string | null = 'user-a'
  const listeners = new Set<(userId: string | null) => void>()
  return {
    agentsList: vi.fn(),
    agentSettingsList: vi.fn(),
    agentSettingsPut: vi.fn(),
    agentRunsList: vi.fn(),
    setOwner(next: string | null) {
      owner = next
      for (const listener of listeners) listener(next)
    },
    getOwner: () => owner,
    subscribe(listener: (userId: string | null) => void) {
      listeners.add(listener)
      listener(owner)
      return () => listeners.delete(listener)
    },
  }
})

vi.mock('@/services/auth', () => ({
  authService: { onSessionChange: mocks.subscribe },
  authStore: { get: () => ({ session: mocks.getOwner() ? { user: { id: mocks.getOwner() } } : null }) },
}))
vi.mock('@/services/desktop', () => ({ hasDesktopBridge: () => true }))
vi.mock('@/runtime/adapters/electron/bridge', () => ({
  desktopBridge: () => ({
    agentsList: mocks.agentsList,
    agentSettingsList: mocks.agentSettingsList,
    agentSettingsPut: mocks.agentSettingsPut,
    agentRunsList: mocks.agentRunsList,
  }),
}))

import {
  AgentRequestError,
  agentRunStore,
  agentSettingsStore,
  loadAgentHistory,
  loadAgentSettings,
  setAgentEnabled,
  unwrap,
} from '@/services/agents'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  mocks.setOwner('user-a')
  agentRunStore.set({ active: null, history: [], queue: [] })
  agentSettingsStore.set({})
  vi.clearAllMocks()
})

describe('智能体服务账号隔离', () => {
  test('账号切换立即清空状态，旧设置响应不能回填', async () => {
    const pending = deferred<{ ok: true; data: { agentId: string; enabled: boolean }[] }>()
    mocks.agentSettingsList.mockReturnValueOnce(pending.promise)
    agentSettingsStore.set({ old: true })
    const loading = loadAgentSettings('user-a')
    mocks.setOwner('user-b')
    expect(agentSettingsStore.get()).toEqual({})
    pending.resolve({ ok: true, data: [{ agentId: 'old', enabled: true }] })
    await expect(loading).rejects.toThrow('账号已切换')
    expect(agentSettingsStore.get()).toEqual({})
  })

  test('旧账号历史响应不能覆盖新账号历史', async () => {
    const pending = deferred<{ ok: true; data: never[] }>()
    mocks.agentRunsList.mockReturnValueOnce(pending.promise)
    const loading = loadAgentHistory('user-a')
    mocks.setOwner('user-b')
    pending.resolve({ ok: true, data: [] })
    await expect(loading).rejects.toThrow('账号已切换')
    expect(agentRunStore.get().history).toEqual([])
  })

  test('旧账号启停操作不修改新账号设置', async () => {
    const pending = deferred<{ ok: true; data: null }>()
    mocks.agentSettingsPut.mockReturnValueOnce(pending.promise)
    const saving = setAgentEnabled('user-a', 'agent-a', true)
    mocks.setOwner('user-b')
    agentSettingsStore.set({ 'agent-a': false })
    pending.resolve({ ok: true, data: null })
    await expect(saving).rejects.toThrow('账号已切换')
    expect(agentSettingsStore.get()).toEqual({ 'agent-a': false })
  })

  test('解包保留宿主结构化错误码', () => {
    expect(() => unwrap({ ok: false, error: { code: 'forbidden', message: '已停用' } }))
      .toThrowError(expect.objectContaining({ code: 'forbidden', name: 'AgentRequestError' }))
    expect(AgentRequestError).toBeDefined()
  })
})
