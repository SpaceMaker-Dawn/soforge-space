/**
 * 媒体地址工具：接口里的文件地址恒为 /files/<bucket>/<key>，
 * 生产形态下由 api 子域提供，构建期用 VITE_MEDIA_BASE_URL 拼成绝对地址。
 *
 * 形态入口可在启动时注入基址（桌面宿主经统一配置下发）；注入值优先于构建期变量。
 */

let injectedBase = ''
let injected = false

/** 形态入口在启动时调用一次；注入后 `mediaBase()` 以该值为准（含空串=同源）。 */
export function setMediaBase(base: string): void {
  injectedBase = base.replace(/\/+$/, '')
  injected = true
}

/** 读取生效的媒体基址；未注入时回落构建期变量，仍无则空串（本地同源）。 */
export function mediaBase(): string {
  if (injected) return injectedBase
  return ((import.meta.env?.VITE_MEDIA_BASE_URL as string | undefined) || '').replace(/\/+$/, '')
}

/** 把单个 /files/... 地址拼到基址上；绝对地址与其他路径原样返回。 */
export function resolveMediaUrl(url: string, base: string): string {
  if (!base) return url
  return url.startsWith('/files/') ? base + url : url
}

/** 递归重写响应体里的 /files/... 字符串；不改动其他字段。 */
export function rewriteMediaUrls<T>(value: T, base: string): T {
  if (!base) return value
  return walk(value, base) as T
}

function walk(value: unknown, base: string): unknown {
  if (typeof value === 'string') {
    return resolveMediaUrl(value, base)
  }
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, base))
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of Object.keys(record)) {
      record[key] = walk(record[key], base)
    }
    return record
  }
  return value
}
