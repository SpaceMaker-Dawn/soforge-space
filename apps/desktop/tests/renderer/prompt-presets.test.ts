import { describe, expect, test } from 'vitest'
import type { KeyValueStore } from '@core'
import {
  defaultPromptPresets,
  resolvePromptPresets,
  type PromptPreset,
} from '@desktop/shared/workspace'
import {
  PROMPT_PRESETS_KEY_PREFIX,
  PromptPresetService,
} from '@/services/prompt-presets'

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

describe('预设提示词管理与触发', () => {
  test('示例标签命中角色与汉服片段，并保持管理页顺序', () => {
    const presets = defaultPromptPresets()
    const body = resolvePromptPresets('[ 成年女性角色,国漫身材 ]', presets)
    expect(body.presetIds).toEqual(['preset-adult-female'])
    expect(body.prompt).toContain('一位清丽出尘的成熟女性')

    const hanfu = resolvePromptPresets('角色穿古风汉服，站在庭院里', presets)
    expect(hanfu.presetIds).toEqual(['preset-ancient-hanfu'])
    expect(hanfu.prompt).toContain('交领右衽')
  })

  test('停用的预设不会命中，无触发词时不填充', () => {
    const presets = defaultPromptPresets().map((preset) =>
      preset.id === 'preset-adult-female' ? { ...preset, enabled: false } : preset,
    )
    expect(resolvePromptPresets('成年女性角色', presets).prompt).toBe('')
    expect(resolvePromptPresets('一只猫在窗台', presets).prompt).toBe('')
  })

  test('预设按账号持久化：编辑、新增后可恢复，账号之间隔离', () => {
    const storage = memoryStore()
    const service = new PromptPresetService(storage)
    const defaults = service.load('user-a')
    const edited: PromptPreset = { ...defaults[0]!, name: '自定义女性角色' }
    service.save('user-a', edited)
    const custom: PromptPreset = {
      id: 'preset-custom',
      name: '自定义服饰',
      category: 'clothing',
      triggers: ['红裙'],
      prompt: '红色长裙',
      negativePrompt: '',
      enabled: true,
      builtin: false,
      updatedAt: 0,
    }
    service.save('user-a', custom)

    const reopened = new PromptPresetService(storage)
    const persisted = reopened.load('user-a')
    expect(persisted.find((item) => item.id === 'preset-adult-female')?.name).toBe('自定义女性角色')
    expect(persisted.some((item) => item.id === 'preset-custom')).toBe(true)
    expect(storage.get(`${PROMPT_PRESETS_KEY_PREFIX}.user-a`)).toBeDefined()

    expect(reopened.load('user-b').some((item) => item.id === 'preset-custom')).toBe(false)
    expect(reopened.load('user-b')).toHaveLength(defaultPromptPresets().length)
  })
})
