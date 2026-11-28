import type { KeyValueStore } from '@client-core'
import { DesktopError } from '@client-core'

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** 字符串按原样存储以兼容旧键值；其余值以 JSON 落盘 */
export function createLocalStorageStore(): KeyValueStore {
  return {
    get<T>(key: string): T | null {
      const storage = browserStorage()
      if (!storage) return null
      try {
        const raw = storage.getItem(key)
        if (raw === null) return null
        try {
          return JSON.parse(raw) as T
        } catch {
          return raw as unknown as T
        }
      } catch {
        return null
      }
    },
    set<T>(key: string, value: T): void {
      const storage = browserStorage()
      if (!storage) throw new DesktopError('storage-unavailable', '本地存储不可用')
      try {
        storage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
      } catch (error) {
        throw new DesktopError('storage-unavailable', '本地存储写入失败', { cause: error })
      }
    },
    remove(key: string): void {
      const storage = browserStorage()
      if (!storage) throw new DesktopError('storage-unavailable', '本地存储不可用')
      try {
        storage.removeItem(key)
      } catch (error) {
        throw new DesktopError('storage-unavailable', '本地存储写入失败', { cause: error })
      }
    },
  }
}

export const desktopStorage = createLocalStorageStore()
