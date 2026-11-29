import { describe, expect, test } from 'vitest'
import type { DesktopPrefs, KeyValueStore } from '@core'
import {
  PREFS_KEY,
  PrefsService,
  lastSessionKey,
  lastWorkspaceKey,
} from '@/runtime/services/prefs'

function memoryStore(): KeyValueStore {
  const values = new Map<string, unknown>()
  return {
    get<T>(key: string): T | null {
      return (values.has(key) ? values.get(key) : null) as T | null
    },
    set<T>(key: string, value: T): void {
      values.set(key, value)
    },
    remove(key: string): void {
      values.delete(key)
    },
  }
}

describe('PrefsService 持久化', () => {
  test('根偏好与插件命名空间可由新实例恢复', () => {
    const storage = memoryStore()
    const prefs = new PrefsService(storage)
    const next: DesktopPrefs = {
      restoreLastSession: false,
      autoProbe: false,
      fontSize: 'large',
      uiFontSize: 'small',
      plugins: { enabled: ['plugin-a'], activeShell: 'plugin-a', values: { 'plugin-a': { density: 'compact' } } },
    }
    prefs.update(next)
    prefs.writePluginValue('plugin-b', 'color', 'blue')

    expect(new PrefsService(storage).state).toEqual({
      ...next,
      plugins: {
        ...next.plugins,
        values: { ...next.plugins.values, 'plugin-b': { color: 'blue' } },
      },
    })
    expect(storage.get(PREFS_KEY)).toBeDefined()
  })

  test('最近会话与工作区按账号命名空间隔离', () => {
    const storage = memoryStore()
    const prefs = new PrefsService(storage)
    prefs.writeLastSession('user-a', 'session-a')
    prefs.writeLastSession('user-b', 'session-b')
    prefs.writeLastWorkspace('user-a', 'workspace-a')

    expect(prefs.readLastSession('user-a')).toBe('session-a')
    expect(prefs.readLastSession('user-b')).toBe('session-b')
    expect(prefs.readLastWorkspace('user-a')).toBe('workspace-a')
    expect(prefs.readLastWorkspace('user-b')).toBeNull()
    expect(storage.get(lastSessionKey('user-a'))).toBe('session-a')
    expect(storage.get(lastWorkspaceKey('user-a'))).toBe('workspace-a')

    prefs.writeLastSession('user-a', null)
    expect(prefs.readLastSession('user-a')).toBeNull()
  })

  test('语言、ComfyUI 端点与侧栏宽度可恢复', () => {
    const storage = memoryStore()
    const prefs = new PrefsService(storage)
    prefs.writeLocale('zh-CN')
    prefs.writeComfyEndpoint('http://127.0.0.1:8188')
    prefs.writeRailWidth(9999)

    const restored = new PrefsService(storage)
    expect(restored.readLocale()).toBe('zh-CN')
    expect(restored.readComfyEndpoint()).toBe('http://127.0.0.1:8188')
    expect(restored.readRailWidth()).toBe(460)

    prefs.writeComfyEndpoint(null)
    expect(prefs.readComfyEndpoint()).toBe('')
    expect(new PrefsService(storage).readComfyEndpoint()).toBe('')
  })

  test('旧偏好缺字段时归一为默认值', () => {
    const storage = memoryStore()
    storage.set(PREFS_KEY, { restoreLastSession: false })
    expect(new PrefsService(storage).state).toEqual({
      restoreLastSession: false,
      autoProbe: true,
      fontSize: 'small',
      uiFontSize: 'medium',
      plugins: { enabled: [], activeShell: 'default', values: {} },
    })
  })

  test('写入失败保留当前内存值且不向调用方抛出', () => {
    const storage: KeyValueStore = {
      get: () => null,
      set: () => { throw new Error('storage denied') },
      remove: () => { throw new Error('storage denied') },
    }
    const prefs = new PrefsService(storage)
    expect(() => prefs.update({ fontSize: 'medium', autoProbe: false })).not.toThrow()
    expect(prefs.state.fontSize).toBe('medium')
    expect(prefs.state.autoProbe).toBe(false)
    expect(() => prefs.writeLastSession('user-a', 'session-a')).not.toThrow()
    expect(() => prefs.writeLocale('en-US')).not.toThrow()
    expect(() => prefs.writeComfyEndpoint('http://127.0.0.1:8188')).not.toThrow()
    expect(() => prefs.writeRailWidth(320)).not.toThrow()
  })
})
