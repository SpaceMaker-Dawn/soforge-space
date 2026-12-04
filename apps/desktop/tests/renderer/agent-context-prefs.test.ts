import { beforeEach, describe, expect, test, vi } from 'vitest'

const fakes = vi.hoisted(() => {
  const values = new Map<string, Record<string, unknown>>()
  const writes: Array<[string, string]> = []
  return {
    writes,
    prefsService: {
      pluginValues(pluginId: string): Record<string, unknown> {
        return { ...(values.get(pluginId) ?? {}) }
      },
      readPluginValue(pluginId: string, key: string): unknown {
        return values.get(pluginId)?.[key]
      },
      writePluginValue(pluginId: string, key: string, value: unknown): void {
        writes.push([pluginId, key])
        const next = { ...(values.get(pluginId) ?? {}) }
        if (value === undefined) delete next[key]
        else next[key] = value
        values.set(pluginId, next)
      },
    },
    reset() {
      values.clear()
      writes.length = 0
    },
  }
})

vi.mock('@/services/prefs', () => ({ prefsService: fakes.prefsService }))

import {
  clearAgentContext,
  pruneAgentContext,
  readAgentContext,
  readPromptOrganizeEnabled,
  writeAgentContext,
  writePromptOrganizeEnabled,
} from '@/services/agent-context-prefs'

const NAMESPACE = 'spaceforge.agentRunContext'

beforeEach(() => {
  fakes.reset()
})

describe('输入框智能体上下文的按会话记忆', () => {
  test('写入后按会话读回，未记忆的会话返回空', () => {
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'analyze' })
    writeAgentContext('session-2', { presetId: 'agent-b', mode: 'create' })
    expect(readAgentContext('session-1')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    expect(readAgentContext('session-2')).toEqual({ presetId: 'agent-b', mode: 'create' })
    expect(readAgentContext('session-3')).toBeNull()
    expect(readAgentContext(null)).toBeNull()
    expect(readAgentContext(undefined)).toBeNull()
    expect(Object.keys(fakes.prefsService.pluginValues(NAMESPACE))).toEqual([
      'session.session-1',
      'session.session-2',
    ])
  })

  test('重复写同一选择不产生新写入', () => {
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'analyze' })
    const before = fakes.writes.length
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'analyze' })
    expect(fakes.writes).toHaveLength(before)
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'create' })
    expect(fakes.writes).toHaveLength(before + 1)
    expect(readAgentContext('session-1')).toEqual({ presetId: 'agent-a', mode: 'create' })
  })

  test('1089：历史 extract 记忆读回归一为 analyze，且不改写已存值、不产生新写入', () => {
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.old', { presetId: 'agent-a', mode: 'extract' })
    const before = fakes.writes.length
    expect(readAgentContext('old')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    // 写 analyze 与已存 extract 归一后等价 → 视为同一选择
    writeAgentContext('old', { presetId: 'agent-a', mode: 'analyze' })
    expect(fakes.writes).toHaveLength(before)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.old']).toEqual({ presetId: 'agent-a', mode: 'extract' })
  })

  test('极简态不落会话记忆（等价于本框无智能体）', () => {
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'minimal' })
    expect(fakes.writes).toHaveLength(0)
    expect(readAgentContext('session-1')).toBeNull()
  })

  test('缺 presetId 或非对象才按「未记忆」处理', () => {
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-1', { presetId: '', mode: 'extract' })
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-3', 'not-an-object')
    expect(readAgentContext('bad-1')).toBeNull()
    expect(readAgentContext('bad-3')).toBeNull()
  })

  test('1089 第三批（B6）：mode 坏值只降级形态，不得连带丢掉记着的 presetId', () => {
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-2', { presetId: 'agent-a', mode: 'other' })
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-4', { presetId: 'agent-a', mode: 'minimal' })
    // 与水合面 hydrateAgentMode 同口径：未知/越界形态按分析形态展示，智能体仍是用户记的那个
    expect(readAgentContext('bad-2')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    expect(readAgentContext('bad-4')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    // 读侧只归一内存态：不改写已存值，也不产生新写入
    const before = fakes.writes.length
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.bad-2']).toEqual({
      presetId: 'agent-a',
      mode: 'other',
    })
    readAgentContext('bad-2')
    expect(fakes.writes).toHaveLength(before)
  })

  test('删除会话只清该会话条目，空值不产生写入', () => {
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'analyze' })
    writeAgentContext('session-2', { presetId: 'agent-b', mode: 'create' })
    const before = fakes.writes.length
    clearAgentContext('session-1')
    clearAgentContext('session-1')
    expect(fakes.writes).toHaveLength(before + 1)
    expect(readAgentContext('session-1')).toBeNull()
    expect(readAgentContext('session-2')).toEqual({ presetId: 'agent-b', mode: 'create' })
  })

  test('裁剪只保留仍存在的会话，且不动其它键', () => {
    writeAgentContext('session-keep', { presetId: 'agent-a', mode: 'analyze' })
    writeAgentContext('session-gone', { presetId: 'agent-b', mode: 'create' })
    fakes.prefsService.writePluginValue(NAMESPACE, 'last-used', { presetId: 'agent-c' })
    writePromptOrganizeEnabled(true)
    pruneAgentContext(['session-keep'])
    expect(readAgentContext('session-gone')).toBeNull()
    expect(readAgentContext('session-keep')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    expect(fakes.prefsService.pluginValues(NAMESPACE)['last-used']).toEqual({ presetId: 'agent-c' })
    // 1089 Q-07：LLM 整理是全局本机偏好，会话裁剪不得带走它
    expect(readPromptOrganizeEnabled()).toBe(true)
  })
})

describe('1089 Q-07：极简态 LLM 整理开关是全局本机偏好', () => {
  test('默认关闭，写入后可读回，重复写不产生新写入', () => {
    expect(readPromptOrganizeEnabled()).toBe(false)
    writePromptOrganizeEnabled(true)
    expect(readPromptOrganizeEnabled()).toBe(true)
    const before = fakes.writes.length
    writePromptOrganizeEnabled(true)
    expect(fakes.writes).toHaveLength(before)
    writePromptOrganizeEnabled(false)
    expect(readPromptOrganizeEnabled()).toBe(false)
    expect(fakes.prefsService.pluginValues(NAMESPACE).promptOrganize).toBe(false)
  })

  test('与会话记忆互不影响：清会话不动开关，切开关不动会话', () => {
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'analyze' })
    writePromptOrganizeEnabled(true)
    clearAgentContext('session-1')
    expect(readAgentContext('session-1')).toBeNull()
    expect(readPromptOrganizeEnabled()).toBe(true)
    writeAgentContext('session-2', { presetId: 'agent-b', mode: 'create' })
    expect(readPromptOrganizeEnabled()).toBe(true)
    expect(readAgentContext('session-2')).toEqual({ presetId: 'agent-b', mode: 'create' })
  })
})

