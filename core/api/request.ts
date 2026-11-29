import type { ApiResponse } from '../types'

// 与 pkg/response 的 CodeUnauthorized 对齐：只有它代表「登录态失效」
const UNAUTHORIZED_CODE = 1001
import { mediaBase, rewriteMediaUrls } from './media'

/**
 * 请求层的可注入配置。
 *
 * 这个包被 admin 和 web 两个应用共用，但两者的**认证策略不同**：
 * - admin：401 必须清 token 并硬跳登录页
 * - web：允许匿名浏览，401 交给页面自己引导
 *
 * 所以这里不写死 window.location 和 storage key 的语义，
 * 只暴露钩子，由各应用在入口处 configureApi 一次。
 */
export interface ApiConfig {
  /** 接口前缀，默认 /api/v1 */
  baseURL?: string
  /** 取 token 的实现；不传则用内置的 localStorage 默认实现 */
  getToken?: () => string | null
  /** 收到 401 时的处理策略，参数为发起请求时使用的令牌 */
  onUnauthorized?: (token?: string | null) => void
  /**
   * 可选的续期策略：返回 true 表示令牌已更新，原请求会重放一次。
   * 未配置时完全沿用旧行为（直接走 onUnauthorized），admin/web 不受影响。
   */
  refreshToken?: (token: string | null) => Promise<boolean>
  /**
   * 可选的 CSRF 令牌来源（1024 门户 BFF）：非 GET 请求会带上 X-CSRF-Token。
   * 未配置时不加该头，三站与移动端行为不变。
   */
  getCsrfToken?: () => string | null
}

const TOKEN_KEY = 'spaceforge_token'
const REFRESH_KEY = 'spaceforge_refresh_token'
const USER_KEY = 'spaceforge_user'

let config: ApiConfig = {
  // 生产形态下面板与接口不同源（Pages + api 子域），由构建参数注入完整前缀。
  baseURL: (import.meta.env?.VITE_API_BASE_URL as string | undefined) || '/api/v1',
}

/** 在应用入口调用一次，注册本应用的请求策略 */
export function configureApi(next: ApiConfig) {
  config = { ...config, ...next }
}

/** 读取当前生效配置（调试用） */
export function getApiConfig(): Readonly<ApiConfig> {
  return config
}

/* ============ 登录态的存取（两个应用共用同一 key，同域即共享登录态） ============ */

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // 忽略存储失败
  }
}

/** 刷新令牌与访问令牌分开存：登出、轮换、换账号都要成对更新。 */
export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY)
  } catch {
    return null
  }
}

export function setRefreshToken(token: string) {
  try {
    localStorage.setItem(REFRESH_KEY, token)
  } catch {
    // 忽略存储失败
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REFRESH_KEY)
    localStorage.removeItem(USER_KEY)
  } catch {
    // 忽略存储失败
  }
}

export function setUserInfo(user: unknown) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  } catch {
    // 忽略存储失败
  }
}

/** 只清展示信息，不动令牌；供「不记住终端」的会话使用。 */
export function clearUserInfo() {
  try {
    localStorage.removeItem(USER_KEY)
  } catch {
    // 忽略存储失败
  }
}

export function getUserInfo<T = unknown>(): T | null {
  try {
    const data = localStorage.getItem(USER_KEY)
    return data ? (JSON.parse(data) as T) : null
  } catch {
    return null
  }
}

/* ============ 基础请求 ============ */

function resolveToken(): string | null {
  // 应用注入的优先，未注入时退回默认实现
  return config.getToken ? config.getToken() : getToken()
}

// 单飞续期：同一令牌的并发 401 共用刷新，账号切换后的不同令牌不可互相复用结果。
let refreshPromise: { token: string | null; promise: Promise<boolean> } | null = null

async function tryRefreshToken(token: string | null): Promise<boolean> {
  if (!config.refreshToken) return false
  if (!refreshPromise || refreshPromise.token !== token) {
    const promise = Promise.resolve()
      .then(() => config.refreshToken!(token))
      .catch(() => false)
    refreshPromise = { token, promise }
  }
  const current = refreshPromise
  try {
    return await current.promise
  } finally {
    if (refreshPromise === current) refreshPromise = null
  }
}

export type RequestError<T = unknown> = Error & { code?: number; status?: number; data?: T }

export async function request<T = unknown>(url: string, options: RequestInit = {}, retried = false): Promise<T> {
  const base = config.baseURL ?? ''
  const fullUrl = url.startsWith('http') ? url : `${base}${url}`

  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  }

  // FormData 上传时交给浏览器自动设置 multipart boundary，不强制 JSON Content-Type
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  const token = resolveToken()
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  // 门户 BFF：非 GET 请求带 CSRF 头，服务端与 KV 会话比对。
  const method = (options.method ?? 'GET').toUpperCase()
  if (config.getCsrfToken && method !== 'GET' && method !== 'HEAD') {
    const csrf = config.getCsrfToken()
    if (csrf) headers['X-CSRF-Token'] = csrf
  }

  const response = await fetch(fullUrl, {
    ...options,
    headers,
  })

  // 网关/代理可能返回非 JSON 错误页：解析失败时按状态码走兜底文案，不能让 SyntaxError 冒到页面
  let result: ApiResponse<T> | null = null
  try {
    result = (await response.json()) as ApiResponse<T>
  } catch {
    result = null
  }
  if (!result) {
    // 非 JSON 响应拿不到业务码，不能断定是登录态失效：按服务端异常处理，不清登录态。
    const error = new Error('请求失败，请稍后重试') as RequestError
    error.status = response.status
    throw error
  }

  // 401 同时承载「会话失效(1001)」与登录类业务错误（密码错误 3003、邮箱未验证 3001 等）：
  // 只有前者才提示重新登录并清理本地登录态，后者要把后端文案交给调用方处理。
  if (response.status === 401 && result.code === UNAUTHORIZED_CODE) {
    // 续期请求自身返回 401 时不能再触发续期：config.refreshToken 正在执行，
    // 再次进入会等待自己造成死锁，页面会停在空白壳而不跳登录页。
    const isRefreshCall = url.includes('/auth/refresh-token')
    if (!retried && config.refreshToken && !isRefreshCall) {
      const refreshed = await tryRefreshToken(token)
      if (refreshed) {
        return request<T>(url, options, true)
      }
    }
    config.onUnauthorized?.(token)
    const error = new Error(result.message || '登录已过期，请重新登录') as RequestError
    error.status = response.status
    throw error
  }

  if (result.code !== 0) {
    // 业务码与信封 data 挂到错误对象上：调用方需要区分「邮箱未验证(3001)」与同步冲突等状态
    const error = new Error(result.message || '请求失败') as RequestError
    error.code = result.code
    error.status = response.status
    error.data = result.data
    throw error
  }

  // 媒体地址收口：/files/... 是库与接口里的稳定形态，生产构建时统一拼到 api 子域。
  // 基址优先取形态入口注入值（桌面统一配置下发），未注入回落构建期变量。
  return rewriteMediaUrls(result.data, mediaBase()) as T
}

/**
 * 鉴权读取二进制响应（下载等场景）：与 request 共享 401 单飞续期，
 * 但保留原始 Response 供调用方读取 Blob 与响应头。
 */
export async function requestBlob(url: string, options: RequestInit = {}, retried = false): Promise<Response> {
  const base = config.baseURL ?? ''
  const fullUrl = url.startsWith('http') ? url : `${base}${url}`
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  }
  const token = resolveToken()
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(fullUrl, { ...options, headers })

  if (response.status === 401) {
    let result: ApiResponse<unknown> | null = null
    try {
      result = (await response.clone().json()) as ApiResponse<unknown>
    } catch {
      result = null
    }
    if (result?.code === UNAUTHORIZED_CODE) {
      const isRefreshCall = url.includes('/auth/refresh-token')
      if (!retried && config.refreshToken && !isRefreshCall) {
        const refreshed = await tryRefreshToken(token)
        if (refreshed) {
          return requestBlob(url, options, true)
        }
      }
      config.onUnauthorized?.(token)
      throw new Error(result.message || '登录已过期，请重新登录')
    }
  }

  if (!response.ok) {
    let message = '请求失败，请稍后重试'
    try {
      const body = (await response.clone().json()) as { message?: string }
      if (body?.message) message = body.message
    } catch {
      // 非 JSON 响应沿用兜底文案
    }
    throw new Error(message)
  }
  return response
}

// 查询参数用宽松类型：各领域接口的 Query 是 interface（无 index signature），
// 写成 Record<string, unknown> 会让调用方全部报错。
export function get<T = unknown>(url: string, params?: Record<string, any>, signal?: AbortSignal): Promise<T> {
  let fullUrl = url
  if (params) {
    const searchParams = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, String(value))
      }
    })
    const query = searchParams.toString()
    if (query) {
      fullUrl += `?${query}`
    }
  }
  return request<T>(fullUrl, { method: 'GET', signal })
}

export function post<T = unknown>(url: string, data?: unknown): Promise<T> {
  return request<T>(url, {
    method: 'POST',
    body: data ? JSON.stringify(data) : undefined,
  })
}

export function put<T = unknown>(url: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>(url, {
    method: 'PUT',
    body: data ? JSON.stringify(data) : undefined,
    signal,
  })
}

export function patch<T = unknown>(url: string, data?: unknown): Promise<T> {
  return request<T>(url, {
    method: 'PATCH',
    body: data ? JSON.stringify(data) : undefined,
  })
}

export function del<T = unknown>(url: string): Promise<T> {
  return request<T>(url, { method: 'DELETE' })
}
