import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { configureApi, getApiConfig } from '@core/api/request'
import { IDENTITY_API_BASE, identityApi } from '@core/api/identity'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  configureApi({
    baseURL: 'http://127.0.0.1:8080/api/v1',
    getToken: () => 'test-access-token',
  })
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ code: 0, message: 'ok', data: {} }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('桌面生产身份客户端', () => {
  test('登录、MFA、绑定、续期与退出忽略业务基址', async () => {
    await identityApi.loginByEmail('user@example.test', 'test-password')
    await identityApi.loginMfa('challenge', '123456')
    await identityApi.enrollmentSetup('enrollment')
    await identityApi.enrollmentComplete('enrollment', '123456')
    await identityApi.refreshAccessToken('test-refresh-token')
    await identityApi.logout('test-refresh-token')

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${IDENTITY_API_BASE}/auth/login`,
      `${IDENTITY_API_BASE}/auth/login/mfa`,
      `${IDENTITY_API_BASE}/auth/mfa/enroll/setup`,
      `${IDENTITY_API_BASE}/auth/mfa/enroll/complete`,
      `${IDENTITY_API_BASE}/auth/refresh-token`,
      `${IDENTITY_API_BASE}/auth/logout`,
    ])
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      email: 'user@example.test',
      password: 'test-password',
      rememberMe: true,
    })
    expect(JSON.parse(String(fetchMock.mock.calls[4]![1]?.body))).toEqual({
      refreshToken: 'test-refresh-token',
      rememberMe: true,
    })
    expect(getApiConfig().baseURL).toBe('http://127.0.0.1:8080/api/v1')
  })

  test('profile、权限与扫码登录使用生产地址并携带既有令牌策略', async () => {
    await identityApi.getProfile()
    await identityApi.getPermissions()
    await identityApi.issueLoginQrcode()
    await identityApi.fetchQrcodeStatus('qr-code')

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${IDENTITY_API_BASE}/user/profile`,
      `${IDENTITY_API_BASE}/user/permissions`,
      `${IDENTITY_API_BASE}/auth/qrcode/issue`,
      `${IDENTITY_API_BASE}/auth/qrcode/status?code=qr-code`,
    ])
    expect(fetchMock.mock.calls[0]![1]?.headers).toMatchObject({
      Authorization: 'Bearer test-access-token',
    })
    expect(fetchMock.mock.calls[2]![1]?.headers).toMatchObject({
      Authorization: 'Bearer test-access-token',
    })
    expect(getApiConfig().baseURL).toBe('http://127.0.0.1:8080/api/v1')
  })
})
