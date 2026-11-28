import type { CancelToken } from './cancellation'

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface ApiRequestOptions {
  method?: ApiMethod
  body?: unknown
  signal?: CancelToken
  /** 跳过 401 刷新重试（刷新请求自身使用） */
  skipRefresh?: boolean
}

export interface ApiUploadFile {
  name: string
  type: string
  bytes: ArrayBuffer
}

/** 令牌注入、401 刷新与错误归一都在运行时实现；核心用例只依赖该接口 */
export interface ApiClient {
  request<T>(path: string, options?: ApiRequestOptions): Promise<T>
  upload<T>(path: string, file: ApiUploadFile, options?: Omit<ApiRequestOptions, 'method' | 'body'>): Promise<T>
}
