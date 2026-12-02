import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { AuthSession, SecureStore } from '@core'
import type { LoginResult } from '@core/api/auth'
import { sessionFromLogin } from '@core'
import { get, getApiConfig } from '@core/api/request'
import { AuthService } from '@/runtime/services/auth'

const mocks = vi.hoisted(() => ({
  secureStore: {
    load: vi.fn<SecureStore['load']>(),
    save: vi.fn<SecureStore['save']>(),
    clear: vi.fn<SecureStore['clear']>(),
  },
}))

const secureStore = mocks.secureStore

vi.mock('@/runtime/adapters/electron/auth-store', () => ({
  createAuthStore: () => mocks.secureStore,
}))

const fetchMock = vi.fn<typeof fetch>()

function login(userId = 'user-a'): LoginResult {
  return {
    token: `test-token-${userId}`,
    refreshToken: `test-refresh-${userId}`,
    expiresIn: 3600,
    userId,
    email: `${userId}@example.test`,
    nickname: userId,
    role: 'member',
  } as LoginResult
}

function savedSession(userId = 'user-a', expiresAt = Date.now() + 60_000): AuthSession {
  return { ...sessionFromLogin(login(userId)), expiresAt }
}

function envelope(data: unknown): Response {
  return new Response(JSON.stringify({ code: 0, message: 'ok', data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function profile(userId: string) {
  return { id: userId, email: `${userId}@example.test`, nickname: `name-${userId}`, role: 'member' }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  secureStore.load.mockReset().mockResolvedValue({ session: null, persisted: false })
  secureStore.save.mockReset().mockResolvedValue(true)
  secureStore.clear.mockReset().mockResolvedValue(undefined)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('AuthService 持久化与生产资料', () => {
  test('登录先保存会话，再获取生产 profile 与权限', async () => {
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/user/profile')) return envelope(profile('user-a'))
      if (String(url).endsWith('/user/permissions')) return envelope({ permissions: ['read'], role: 'member' })
      throw new Error(`unexpected url: ${url}`)
    })
    const service = new AuthService(secureStore)
    await service.signIn(login(), true)

    expect(secureStore.save).toHaveBeenCalledWith(expect.objectContaining({ token: 'test-token-user-a' }), true)
    expect(service.state.persisted).toBe(true)
    expect(service.state.profile).toMatchObject({ id: 'user-a', nickname: 'name-user-a' })
    expect(service.state.permissions).toEqual(['read'])
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://api.krado.cn/api/v1/user/profile',
      'https://api.krado.cn/api/v1/user/permissions',
    ])
  })

  test('不保持登录只保存内存会话', async () => {
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/user/profile')
      ? envelope(profile('user-a'))
      : envelope({ permissions: [] }))
    const service = new AuthService(secureStore)
    await service.signIn(login(), false)

    expect(secureStore.clear).toHaveBeenCalledOnce()
    expect(secureStore.save).toHaveBeenCalledTimes(2)
    expect(secureStore.save).toHaveBeenNthCalledWith(1, expect.objectContaining({ token: 'test-token-user-a' }), false)
    expect(service.state.persisted).toBe(false)
    expect(service.state.session?.user.id).toBe('user-a')
  })

  test('启动恢复已保存会话并单独刷新生产资料', async () => {
    secureStore.load.mockResolvedValue({ session: savedSession(), persisted: true })
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/user/profile')
      ? envelope(profile('user-a'))
      : envelope({ permissions: ['read'] }))
    const service = new AuthService(secureStore)

    expect(await service.loadPersistedSession()).toMatchObject({ user: { id: 'user-a' } })
    await service.restoreIdentity()
    expect(service.state.persisted).toBe(true)
    expect(service.state.profile).toMatchObject({ id: 'user-a' })
  })

  test('资料请求期间切号，旧账号响应不能覆盖或落盘', async () => {
    secureStore.load.mockResolvedValue({ session: savedSession('user-old'), persisted: true })
    const pending = deferred<Response>()
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/user/profile')) return pending.promise
      return envelope({ permissions: [] })
    })
    const service = new AuthService(secureStore)
    await service.loadPersistedSession()
    const restoring = service.restoreIdentity()

    const next = savedSession('user-new')
    service.store.set({ session: next, profile: profile('user-new'), permissions: [], persisted: false })
    pending.resolve(envelope(profile('user-old')))

    await expect(restoring).rejects.toThrow('账号已切换')
    expect(service.state.session).toEqual(next)
    expect(service.state.profile).toEqual(profile('user-new'))
    expect(secureStore.save).not.toHaveBeenCalled()
  })

  test('续期期间切号，旧刷新结果不能覆盖新会话', async () => {
    secureStore.load.mockResolvedValue({
      session: savedSession('user-old', Date.now() - 1000),
      persisted: true,
    })
    const pending = deferred<Response>()
    fetchMock.mockReturnValue(pending.promise)
    const service = new AuthService(secureStore)
    const loading = service.loadPersistedSession()

    const next = savedSession('user-new')
    service.store.set({ session: next, profile: null, permissions: [], persisted: false })
    pending.resolve(envelope({ token: 'rotated-old', refreshToken: 'rotated-refresh', expiresIn: 3600 }))

    expect(await loading).toBeNull()
    expect(service.state.session).toEqual(next)
    expect(secureStore.save).not.toHaveBeenCalled()
  })

  test('生产资料请求触发续期后，轮换令牌不会误判为切号', async () => {
    const current = savedSession('user-a', Date.now() - 1000)
    let profileCalls = 0
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/refresh-token')) {
        return envelope({ token: 'rotated-token', refreshToken: 'rotated-refresh', expiresIn: 3600 })
      }
      if (String(url).endsWith('/user/profile')) {
        profileCalls += 1
        return profileCalls === 1
          ? new Response(JSON.stringify({ code: 1001, message: 'expired', data: null }), {
              status: 401,
              headers: { 'content-type': 'application/json' },
            })
          : envelope(profile('user-a'))
      }
      return envelope({ permissions: ['read'] })
    })
    const service = new AuthService(secureStore)
    service.store.set({ session: current, profile: null, permissions: [], persisted: true })
    service.initApi()

    await service.restoreIdentity()

    expect(service.state.session?.token).toBe('rotated-token')
    expect(service.state.profile).toMatchObject({ id: 'user-a' })
    expect(secureStore.save).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'rotated-token' }),
      true,
    )
  })

  test('旧账号迟到 401 不会续期或清除新账号', async () => {
    const pending = deferred<Response>()
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/user/profile')) return pending.promise
      return envelope({ permissions: [] })
    })
    const service = new AuthService(secureStore)
    service.store.set({ session: savedSession('user-old'), profile: null, permissions: [], persisted: true })
    service.initApi()
    const restoring = service.restoreIdentity()

    const next = savedSession('user-new')
    service.store.set({ session: next, profile: null, permissions: [], persisted: false })
    pending.resolve(new Response(JSON.stringify({ code: 1001, message: 'expired', data: null }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    }))

    await expect(restoring).rejects.toThrow('expired')
    expect(service.state.session).toEqual(next)
    expect(secureStore.clear).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh-token'))).toBe(false)
  })

  test('同一令牌的并发 401 只续期一次，不同账号互不等待', async () => {
    const refreshPending = deferred<Response>()
    let refreshCalls = 0
    let profileCalls = 0
    fetchMock.mockImplementation(async (url) => {
      const path = String(url)
      if (path.endsWith('/auth/refresh-token')) {
        refreshCalls += 1
        return refreshPending.promise
      }
      profileCalls += 1
      return profileCalls <= 2
        ? new Response(JSON.stringify({ code: 1001, message: 'expired', data: null }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          })
        : envelope(profile('user-a'))
    })
    const service = new AuthService(secureStore)
    service.store.set({
      session: savedSession('user-a', Date.now() - 1000),
      profile: null,
      permissions: [],
      persisted: true,
    })
    service.initApi()

    const first = get('/user/profile')
    const second = get('/user/profile')
    await vi.waitFor(() => expect(refreshCalls).toBe(1))
    refreshPending.resolve(envelope({ token: 'rotated-token', refreshToken: 'rotated-refresh', expiresIn: 3600 }))

    await expect(Promise.all([first, second])).resolves.toEqual([
      profile('user-a'),
      profile('user-a'),
    ])
    expect(refreshCalls).toBe(1)
  })

  test('旧账号续期在途时，新账号可以独立续期', async () => {
    const oldPending = deferred<Response>()
    let refreshCalls = 0
    fetchMock.mockImplementation(async (url) => {
      const path = String(url)
      if (path.endsWith('/auth/refresh-token')) {
        refreshCalls += 1
        return refreshCalls === 1
          ? oldPending.promise
          : envelope({ token: 'new-token', refreshToken: 'new-refresh', expiresIn: 3600 })
      }
      return envelope(profile('user-a'))
    })
    const service = new AuthService(secureStore)
    service.store.set({
      session: savedSession('user-old', Date.now() - 1000),
      profile: null,
      permissions: [],
      persisted: true,
    })
    const oldRefresh = service.refreshSession()

    const next = savedSession('user-new', Date.now() - 1000)
    service.store.set({ session: next, profile: null, permissions: [], persisted: false })
    const newRefresh = service.refreshSession()

    expect(await newRefresh).toBe(true)
    expect(service.state.session?.token).toBe('new-token')
    oldPending.resolve(envelope({ token: 'old-rotated', refreshToken: 'old-refresh', expiresIn: 3600 }))
    expect(await oldRefresh).toBe(false)
    expect(service.state.session?.token).toBe('new-token')
    expect(refreshCalls).toBe(2)
  })

  test('续期凭证写入期间切号，旧请求不得返回续期成功', async () => {
    const savePending = deferred<boolean>()
    fetchMock.mockResolvedValue(envelope({ token: 'old-rotated', refreshToken: 'old-refresh', expiresIn: 3600 }))
    secureStore.save.mockReturnValue(savePending.promise)
    const service = new AuthService(secureStore)
    service.store.set({
      session: savedSession('user-old', Date.now() - 1000),
      profile: null,
      permissions: [],
      persisted: true,
    })

    const refreshing = service.refreshSession()
    await vi.waitFor(() => expect(secureStore.save).toHaveBeenCalledOnce())
    const next = savedSession('user-new')
    service.store.set({ session: next, profile: null, permissions: [], persisted: false })
    savePending.resolve(true)

    await expect(refreshing).resolves.toBe(false)
    expect(service.state.session).toEqual(next)
    expect(service.state.persisted).toBe(false)
  })

  test('生产资料网络失败不会误清有效会话', async () => {
    secureStore.load.mockResolvedValue({ session: savedSession(), persisted: true })
    fetchMock.mockRejectedValue(new Error('network unavailable'))
    const service = new AuthService(secureStore)
    const restored = await service.loadPersistedSession()

    await expect(service.restoreIdentity()).rejects.toThrow('network unavailable')
    expect(service.state.session).toEqual(restored)
    expect(secureStore.clear).not.toHaveBeenCalled()
  })

  test('启动恢复期间登出，晚到凭证不能复活旧会话', async () => {
    const pending = deferred<{ session: AuthSession; persisted: boolean }>()
    secureStore.load.mockReturnValue(pending.promise)
    const service = new AuthService(secureStore)
    const loading = service.loadPersistedSession()

    await service.logout()
    pending.resolve({ session: savedSession(), persisted: true })

    expect(await loading).toBeNull()
    expect(service.state.session).toBeNull()
    expect(service.state.persisted).toBe(false)
  })

  test('退出请求在途后登录新账号，旧退出响应不清除新会话', async () => {
    const logoutPending = deferred<Response>()
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/logout')) return logoutPending.promise
      if (String(url).endsWith('/user/profile')) return envelope(profile('user-new'))
      return envelope({ permissions: [] })
    })
    const service = new AuthService(secureStore)
    service.store.set({ session: savedSession('user-old'), profile: null, permissions: [], persisted: true })
    const loggingOut = service.logout()

    await service.signIn(login('user-new'), true)
    logoutPending.resolve(envelope({}))
    await loggingOut

    expect(service.state.session?.user.id).toBe('user-new')
    expect(service.state.profile?.id).toBe('user-new')
  })

  test('业务 API 基址仍由统一配置决定', () => {
    const service = new AuthService(secureStore)
    service.initApi()
    expect(getApiConfig().baseURL).toBe('/api/v1')
  })

  test('开发态注入配置时业务 API 基址采用注入值', () => {
    vi.stubGlobal('window', {
      sfConfig: { backend: { apiBase: 'https://api.krado.cn/api/v1' } },
    })
    const service = new AuthService(secureStore)
    service.initApi()
    expect(getApiConfig().baseURL).toBe('https://api.krado.cn/api/v1')
    vi.unstubAllGlobals()
  })
})
