import { request } from '@client-core/api/request'
import type { ApiClient, ApiRequestOptions, ApiUploadFile, CancelToken } from '@client-core'
import { toDesktopError } from '@client-core'

function abortController(signal?: CancelToken): {
  controller?: AbortController
  cleanup: () => void
} {
  if (!signal) return { cleanup: () => undefined }
  const controller = new AbortController()
  if (signal.aborted) controller.abort()
  const off = signal.onAbort(() => controller.abort())
  return { controller, cleanup: off }
}

/** 账号 API 客户端：令牌与 401 刷新由根 auth 服务配置，这里只统一请求形状 */
export class HttpApiClient implements ApiClient {
  async request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const { controller, cleanup } = abortController(options.signal)
    try {
      return await request<T>(path, {
        method: options.method ?? 'GET',
        headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller?.signal,
      })
    } catch (error) {
      throw toDesktopError(error, 'unknown')
    } finally {
      cleanup()
    }
  }

  async upload<T>(
    path: string,
    file: ApiUploadFile,
    options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
  ): Promise<T> {
    const { controller, cleanup } = abortController(options.signal)
    const form = new FormData()
    form.append('file', new Blob([file.bytes], { type: file.type }), file.name)
    try {
      return await request<T>(path, {
        method: 'POST',
        body: form,
        signal: controller?.signal,
      })
    } catch (error) {
      throw toDesktopError(error, 'unknown')
    } finally {
      cleanup()
    }
  }
}