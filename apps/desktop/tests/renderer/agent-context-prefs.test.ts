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
  pruneWorkspaceDefaults,
  readAgentContext,
  readAgentModeSource,
  readAgentSeatSource,
  readPromptOrganizeEnabled,
  resolveEffectiveMode,
  writeAgentContext,
  writePromptOrganizeEnabled,
  writeWorkspaceDefaultMode,
} from '@/services/agent-context-prefs'
import { BUILTIN_DEFAULT_MODE, agentFormOf, defaultableComposerModes } from '@/workspace/composerMode'
import { COMPOSER_MODES } from '@/workspace/composerModes'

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

  test('1089 第三批（B6）+ 1094 Q-18：mode 坏值只降级形态，不得连带丢掉记着的 presetId', () => {
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-2', { presetId: 'agent-a', mode: 'other' })
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad-4', { presetId: 'agent-a', mode: 'minimal' })
    // 与水合面 hydrateAgentMode 同口径：智能体仍是用户记的那个，坏形态按**生效默认值**展示。
    // 1094 Q-18 改判：降级目标原先恒为 `'analyze'`，与本批拍定的四层链（会话 > 工作区 > 内置 > 表首项）
    // 矛盾——同一坏值在水合面与记忆面会读出两种形态。现两例都走 `resolveEffectiveMode`，
    // 内置层未覆盖时即 `BUILTIN_DEFAULT_MODE`；判定对象是「presetId 未被连带丢弃 + 落点是链的结果」，
    // 不是点名 `create`（改内置默认值时这条应跟着动，动法见 composer-mode.test.ts 的同名改判）。
    expect(readAgentContext('bad-2')).toEqual({ presetId: 'agent-a', mode: 'create' })
    expect(readAgentContext('bad-4')).toEqual({ presetId: 'agent-a', mode: 'create' })
    // 工作区层有值时坏值落到工作区默认值（记忆面与水合面共用同一条链，不是两处各写一遍）
    writeWorkspaceDefaultMode('ws-b6', 'analyze')
    expect(readAgentContext('bad-2', 'ws-b6')).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    // 读侧只归一内存态：不改写已存值，也不产生新写入
    const before = fakes.writes.length
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.bad-2']).toEqual({
      presetId: 'agent-a',
      mode: 'other',
    })
    readAgentContext('bad-2', 'ws-b6')
    expect(fakes.writes).toHaveLength(before) // 读侧（含工作区层有值时）一个字节都不写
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

/**
 * 1094 Q-08 的三条**行为**断言（1095 B4 ②）。
 *
 * 改判理由：这三件事原先只由 minimal-mode-gate 里的源码 `toContain` 钉住——那类断言在措辞变动时
 * 假报警、在语义变动时（例如 `seatSourceOf` 的缺省方向反过来）却测不出。这里一律改成对
 * 「pref 实际落库行 + 读回值 + 写入次数」的断言，不读源码字符串。
 */
describe('1094 Q-08：座位来源的存储行为（缺省认领 / 空 presetId 分叉 / 会话键隔离）', () => {
  test('缺 source 的老记录认领 manual，完全无记录才是 auto；读侧不迁移', () => {
    expect(readAgentSeatSource('never-written')).toBe('auto')
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.legacy', { presetId: 'agent-a', mode: 'create' })
    expect(readAgentSeatSource('legacy')).toBe('manual')
    // 越界值（含大小写）按缺省口径归 manual，与 seatSourceOf 的「只认 auto」一致
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.junk', { presetId: 'agent-a', source: 'Auto' })
    expect(readAgentSeatSource('junk')).toBe('manual')
    const before = fakes.writes.length
    expect(readAgentSeatSource('legacy')).toBe('manual')
    expect(readAgentSeatSource('junk')).toBe('manual')
    // 读一次不改写已存值（无桥老数据永不被 UI 悄悄升级）
    expect(fakes.writes).toHaveLength(before)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.legacy']).toEqual({
      presetId: 'agent-a',
      mode: 'create',
    })
    // 显式 auto 原样落库并读回
    writeAgentContext('session-auto', { presetId: 'agent-a', mode: 'create', source: 'auto' })
    expect(readAgentSeatSource('session-auto')).toBe('auto')
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.session-auto']).toMatchObject({ source: 'auto' })
  })

  test('presetId 为空：手动纯生成留行，自动未判定清行（后者生产不可达，按登记覆盖）', () => {
    const row = () => fakes.prefsService.pluginValues(NAMESPACE)['session.seat-empty']
    writeAgentContext('seat-empty', { presetId: '', mode: 'create', source: 'manual' })
    // 留行的意义：readAgentContext 仍返回 null（本框无归属），但来源能把「手选纯生成」
    // 与「从未判定」区分开——徽章据此显「未分派」而不是「自动分派」
    expect(row()).toEqual({ presetId: '', mode: 'create', source: 'manual' })
    expect(readAgentContext('seat-empty')).toBeNull()
    expect(readAgentSeatSource('seat-empty')).toBe('manual')
    const before = fakes.writes.length
    writeAgentContext('seat-empty', { presetId: '', mode: 'create', source: 'manual' })
    expect(fakes.writes).toHaveLength(before)
    // 同一会话改回自动 → 走 clearAgentContext 撤行，不留 presetId:'' 的假账
    writeAgentContext('seat-empty', { presetId: '', mode: 'create', source: 'auto' })
    expect(row()).toBeUndefined()
    expect(readAgentSeatSource('seat-empty')).toBe('auto')
    expect(fakes.writes).toHaveLength(before + 1)
    // 1095 B4 ④ 登记：`auto + 空 presetId` 在生产链路不可达（pickSeat(AUTO) 直接 clearAgentContext、
    // selectAgent(null) 记 manual），此断言只是把这条「不留下无意义行」的契约钉住，不代表有入口
    writeAgentContext('auto-empty-cold', { presetId: '', mode: 'create', source: 'auto' })
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.auto-empty-cold']).toBeUndefined()
    expect(fakes.writes).toHaveLength(before + 1)
  })

  test('会话键按完整 id 精确隔离：相邻前缀、大小写、非 session.* 全局键都不得串台', () => {
    const a = '01JB0ZK3HGYZQ7VWQ0M6K2A8C4'
    const b = '01JB0ZK3HGYZQ7VWQ0M6K2A8C4A'
    writeAgentContext(a, { presetId: 'agent-a', mode: 'analyze', source: 'manual' })
    writeAgentContext(b, { presetId: 'agent-b', mode: 'create', source: 'auto' })
    fakes.prefsService.writePluginValue(NAMESPACE, 'last-used', { presetId: 'agent-c' })
    expect(readAgentContext(a)).toEqual({ presetId: 'agent-a', mode: 'analyze' })
    expect(readAgentContext(b)).toEqual({ presetId: 'agent-b', mode: 'create' })
    expect(readAgentSeatSource(a)).toBe('manual')
    expect(readAgentSeatSource(b)).toBe('auto')
    // Q-08 只增不减：source 进存储但不进 readAgentContext 的返回形状（老调用点不受影响）
    expect(Object.keys(readAgentContext(a) ?? {}).sort()).toEqual(['mode', 'presetId'])
    // ULID 大小写不同即不同键（不做归一，避免与「会话不存在」混为一谈）
    expect(readAgentContext(a.toLowerCase())).toBeNull()
    clearAgentContext(a)
    expect(readAgentContext(b)).toEqual({ presetId: 'agent-b', mode: 'create' })
    expect(readAgentSeatSource(b)).toBe('auto')
    pruneAgentContext([b])
    expect(Object.keys(fakes.prefsService.pluginValues(NAMESPACE)).sort()).toEqual([
      'last-used',
      `session.${b}`,
    ])
  })
})

/**
 * 1094 C-19（帧 12 判定 / 帧 13 锁定表）：默认会话态的四层链与按工作区存储形状。
 *
 * 判定对象是**落库键形状 + 链的取数结果**，不是源码字符串：`resolveEffectiveMode(sessionId, workspaceId)`
 * 是本批唯一的取数入口（帧 17 硬伤①：原先 8/9 个调用点各自拼链）。所有期望值按注册表复算
 * （`BUILTIN_DEFAULT_MODE` / `defaultableComposerModes()`），加会话态行时本节自动跟随。
 */
describe('1094 C-19：默认会话态链（会话 > 工作区 > 内置 > 表首项）与 ws.<id> 存储形状', () => {
  const OTHER = 'ws-other'

  test('①工作区默认值只影响该工作区之后新建的会话，另一工作区不受影响', () => {
    const nonDefault = defaultableComposerModes().find((row) => row.id !== BUILTIN_DEFAULT_MODE)
    expect(nonDefault, '注册表需要至少一枚与内置默认不同的可默认形态').toBeDefined()
    const alt = agentFormOf(nonDefault!.id)
    writeWorkspaceDefaultMode('ws-a', alt)
    // 形状按帧 17 落盘：`ws.<id> = { defaultMode }`，不是裸串（L2 加字段时仍属「只增」）
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.ws-a']).toEqual({ defaultMode: nonDefault!.id })
    const a = resolveEffectiveMode(null, 'ws-a')
    expect(a.mode).toBe(alt)
    expect(a.source).toBe('workspace')
    expect(a.stale).toBe(false)
    // 未配置的工作区照旧落内置层——「按工作区存」是真的按工作区隔离，不是伪装成全局
    const b = resolveEffectiveMode(null, OTHER)
    expect(b.mode).toBe(BUILTIN_DEFAULT_MODE)
    expect(b.source).toBe('builtin')
    expect(resolveEffectiveMode(null, null).source).toBe('builtin')
  })

  test('②已存会话记忆优先于工作区默认值，且改默认值不动任何 session.* 行', () => {
    const nonDefault = defaultableComposerModes().find((row) => row.id !== BUILTIN_DEFAULT_MODE)
    const alt = agentFormOf(nonDefault!.id)
    writeAgentContext('session-keep', { presetId: 'agent-a', mode: alt, source: 'manual', modeSource: 'manual' })
    writeWorkspaceDefaultMode('ws-a', agentFormOf(BUILTIN_DEFAULT_MODE))
    // 会话层压过工作区层：新建会话才吃默认值，已开的会话不变（帧 17「只影响之后新建的会话」的存储面证据）
    expect(resolveEffectiveMode('session-keep', 'ws-a')).toMatchObject({
      mode: alt,
      source: 'session',
      stale: false,
    })
    // 锁定语义（会话已绑定后改默认值）同样不得回写会话行：此后一切读侧与剪枝都零写入
    const before = fakes.writes.length
    pruneAgentContext(['session-keep'])
    resolveEffectiveMode('session-keep', 'ws-a')
    readAgentContext('session-keep', 'ws-a')
    expect(fakes.writes).toHaveLength(before)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.session-keep']).toEqual({
      presetId: 'agent-a',
      mode: alt,
      source: 'manual',
      modeSource: 'manual',
    })
  })

  test('③存值失效只降级并提示，别名归一不算失效，任何一支都不改写已存值', () => {
    // 键布局是 `ws.<workspaceId>`：这里直接写盘，故工作区标识本身不带 `ws.` 前缀
    // 别名（extract）是设计内归一：命中 analyze，stale=false，不打扰用户
    fakes.prefsService.writePluginValue(NAMESPACE, 'ws.alias', { defaultMode: 'extract' })
    expect(resolveEffectiveMode(null, 'alias')).toEqual({ mode: 'analyze', source: 'workspace', stale: false })
    // 表里没有的串 = 这一层不生效：降到内置层并带出原始值供文案复述
    fakes.prefsService.writePluginValue(NAMESPACE, 'ws.junk', { defaultMode: 'retired-mode' })
    expect(resolveEffectiveMode(null, 'junk')).toEqual({
      mode: BUILTIN_DEFAULT_MODE,
      source: 'builtin',
      stale: true,
      staleValue: 'retired-mode',
    })
    // 认得出但不可作默认（`defaultable: false` 且非别名——表里的内部直调标记）同样按未配置降级。
    // 别名行（extract）不算这里：它的 `defaultable:false` 只是「不给用户选」，归一目标可默认即生效，
    // 已由上面 `ws.alias` 那一支覆盖。
    const nonDefaultable = COMPOSER_MODES.find((row) => !row.defaultable && !row.normalizesTo)
    if (nonDefaultable) {
      fakes.prefsService.writePluginValue(NAMESPACE, 'ws.locked', { defaultMode: nonDefaultable.id })
      const got = resolveEffectiveMode(null, 'locked')
      expect(got.source).toBe('builtin')
      expect(got.stale, `${nonDefaultable.id} 不可作默认，应报失效`).toBe(true)
      expect(got.staleValue).toBe(nonDefaultable.id)
    }
    // 会话层的坏值走同一口径（帧 17 末段：水合面与记忆面不得读出两种结果）。
    // 写盘用裸键名 `session.bad`，取数即传会话标识 `bad`（键布局 = 前缀 + 标识）。
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.bad', { presetId: 'agent-a', mode: 'nope' })
    expect(resolveEffectiveMode('bad', 'junk')).toMatchObject({
      mode: BUILTIN_DEFAULT_MODE,
      source: 'builtin',
      stale: true,
      staleValue: 'nope',
    })
    // 全链只读：四支都不产生写入、不回填
    const before = fakes.writes.length
    for (const ws of ['alias', 'junk', 'locked', 'missing']) resolveEffectiveMode('bad', ws)
    expect(fakes.writes).toHaveLength(before)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.junk']).toEqual({ defaultMode: 'retired-mode' })
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.bad']).toEqual({
      presetId: 'agent-a',
      mode: 'nope',
    })
  })

  test('④写侧只接受 defaultable 形态，非法写入零副作用；恢复内置是删键不是写 null', () => {
    const nonDefault = defaultableComposerModes().find((row) => row.id !== BUILTIN_DEFAULT_MODE)
    expect(nonDefault, '注册表需要至少一枚与内置默认不同的可默认形态').toBeDefined()
    expect(resolveEffectiveMode(null, 'ws-c19').mode).toBe(BUILTIN_DEFAULT_MODE)
    writeWorkspaceDefaultMode('ws-c19', agentFormOf(nonDefault!.id))
    expect(resolveEffectiveMode(null, 'ws-c19').source).toBe('workspace')
    // 幂等：同值再写不追加写入（面板每次改选都复读同一条链）
    const before = fakes.writes.length
    writeWorkspaceDefaultMode('ws-c19', agentFormOf(nonDefault!.id))
    expect(fakes.writes).toHaveLength(before)
    // 别名写侧归一后落规范 id（盘上不留 extract 这种历史名）
    writeWorkspaceDefaultMode('ws-alias-write', 'extract')
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.ws-alias-write']).toEqual({ defaultMode: 'analyze' })
    // 不可默认 / 表里没有的值：整次调用无副作用（既不写键也不删键）。取非别名的不可默认行，
    // 别名会被写侧归一成合法值（那是设计内行为，见 ④ 上一支的 `ws-alias-write`）。
    const locked = COMPOSER_MODES.find((row) => !row.defaultable && !row.normalizesTo)
    writeWorkspaceDefaultMode('ws-c19', locked ? (locked.id as never) : ('nope' as never))
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.ws-c19']).toEqual({ defaultMode: nonDefault!.id })
    writeWorkspaceDefaultMode('ws-c19', null)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.ws-c19']).toBeUndefined()
    expect(resolveEffectiveMode(null, 'ws-c19').source).toBe('builtin')
    // 未配置时「恢复内置」也不写（撤销条因此置灰，见 settings-default-mode-dom）
    const idle = fakes.writes.length
    writeWorkspaceDefaultMode('ws-never', null)
    expect(fakes.writes).toHaveLength(idle)
  })

  test('⑤删工作区只清自己的 ws.* 行：不动他区、不动 session.*、不动全局键', () => {
    writeWorkspaceDefaultMode('ws-gone', 'analyze')
    writeWorkspaceDefaultMode('ws-keep', 'analyze')
    writeAgentContext('session-1', { presetId: 'agent-a', mode: 'create', source: 'manual' })
    writePromptOrganizeEnabled(true)
    fakes.prefsService.writePluginValue(NAMESPACE, 'last-used', 'ws-gone')
    const before = fakes.writes.length
    pruneWorkspaceDefaults(['ws-keep'])
    expect(fakes.writes.length).toBeGreaterThan(before)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['ws.ws-gone']).toBeUndefined()
    expect(resolveEffectiveMode(null, 'ws-keep').source).toBe('workspace')
    // 前缀隔离：`ws.` 的清理扫不到 `session.`，也扫不到没有前缀的全局键
    expect(fakes.prefsService.pluginValues(NAMESPACE)['session.session-1']).toMatchObject({ presetId: 'agent-a' })
    expect(readPromptOrganizeEnabled()).toBe(true)
    expect(fakes.prefsService.pluginValues(NAMESPACE)['last-used']).toBe('ws-gone')
    // 幂等：再剪一次（被删区已不在）不追加写入
    const after = fakes.writes.length
    pruneWorkspaceDefaults(['ws-keep'])
    expect(fakes.writes).toHaveLength(after)
    // 会话剪枝不越界到工作区层（两条前缀各扫各的）
    pruneAgentContext([])
    expect(resolveEffectiveMode(null, 'ws-keep').source).toBe('workspace')
    expect(fakes.prefsService.pluginValues(NAMESPACE).promptOrganize).toBe(true)
  })
})

/**
 * 1094 帧 19 ③ / C-20 ② 的**存储面**证据（设计侧点名的取证缺口：本批之前 `modeSource` 在
 * `apps/desktop/tests` 里零命中——「只增字段」写了却没测，等于没有回退保证）。
 * 交互面的两轴正交另见 `session-lock-view.test.ts` 的源码锁与 `composer-mode-menu-dom.test.tsx` 的点击面。
 */
describe('1094 C-20 ②：modeSource 的存储形状（只增、缺字段读作 auto）', () => {
  const row = (id: string) => fakes.prefsService.pluginValues(NAMESPACE)[`session.${id}`] as
    | Record<string, unknown>
    | undefined

  test('省略 modeSource 的老写法落库字节不变；只有显式 manual 才加字段', () => {
    writeAgentContext('legacy-shape', { presetId: 'agent-a', mode: 'analyze', source: 'manual' })
    // 与 1089/1093 时期的行完全一致——老版本读到这一行行为不变（回退保证的可测形式）
    expect(row('legacy-shape')).toEqual({ presetId: 'agent-a', mode: 'analyze', source: 'manual' })
    expect(Object.keys(row('legacy-shape') ?? {})).not.toContain('modeSource')
    expect(readAgentModeSource('legacy-shape')).toBe('auto')
    writeAgentContext('hand-picked', { presetId: 'agent-a', mode: 'analyze', source: 'manual', modeSource: 'manual' })
    expect(row('hand-picked')).toMatchObject({ modeSource: 'manual' })
    expect(readAgentModeSource('hand-picked')).toBe('manual')
    // 越界值只认显式 manual（方向与 seatSource 的「只认显式 auto」相反，各自缺省都是安全侧）
    fakes.prefsService.writePluginValue(NAMESPACE, 'session.junk', { presetId: 'agent-c', mode: 'create', modeSource: 'Manual' })
    expect(readAgentModeSource('junk')).toBe('auto')
    // 完全无记录 = 从未改过形态
    expect(readAgentModeSource('never-written')).toBe('auto')
  })

  test('座位轴改选/回自动都只透传形态来源，不得把 manual 抹成 auto', () => {
    writeAgentContext('seat', { presetId: 'agent-a', mode: 'analyze', source: 'manual', modeSource: 'manual' })
    // ① 换智能体（归属变、形态不变）：来源原样带走
    writeAgentContext('seat', {
      presetId: 'agent-b',
      mode: 'analyze',
      source: 'manual',
      modeSource: readAgentModeSource('seat'),
    })
    expect(row('seat')).toMatchObject({ presetId: 'agent-b', modeSource: 'manual' })
    // ② 改回自动座位 + 空 presetId：帧 19 ③ 修的正是这里——手选过的形态不得被连带清行
    writeAgentContext('seat', {
      presetId: '',
      mode: 'analyze',
      source: 'auto',
      modeSource: readAgentModeSource('seat'),
    })
    expect(row('seat')).toEqual({ presetId: '', mode: 'analyze', source: 'auto', modeSource: 'manual' })
    expect(readAgentSeatSource('seat')).toBe('auto')
    expect(readAgentModeSource('seat')).toBe('manual')
    // ③ 从未手选形态的会话改回自动才真的清行（不留 presetId:'' 的无意义行）
    writeAgentContext('untouched', { presetId: 'agent-a', mode: 'create', source: 'manual' })
    writeAgentContext('untouched', {
      presetId: '',
      mode: 'create',
      source: 'auto',
      modeSource: readAgentModeSource('untouched'),
    })
    expect(row('untouched')).toBeUndefined()
    expect(readAgentSeatSource('untouched')).toBe('auto')
    // 会话轴与工作区轴互不牵连：清会话不动默认值行
    writeWorkspaceDefaultMode('ws-seat', 'analyze')
    clearAgentContext('seat')
    expect(readAgentContext('seat')).toBeNull()
    expect(resolveEffectiveMode(null, 'ws-seat').source).toBe('workspace')
  })
})
