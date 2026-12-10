import { prefsService } from '@/services/prefs'
import { BUILTIN_DEFAULT_MODE, composerCanonicalMode, composerModeOf, firstComposerMode } from '@/workspace/composerModes'
import type { AgentFormMode } from '@/workspace/composerModes'
import type { AgentSeatSource } from '@/workspace/agentRouting'

/**
 * 1088：输入框当前选中的智能体与输入形态按会话记忆。
 *
 * 只写本机偏好（渲染层 prefs 的插件命名空间），不进 WorkspaceSessionDoc：
 * 会话文档会随云同步上行，而「这次想用哪个智能体」是本机 UI 状态，不属于账号数据。
 * 会话标识本身是 ULID，跨账号不会相撞；切账号后由 pruneAgentContext 清掉不属于当前账号的条目。
 *
 * 1089：三态模式里的「极简」等价于「本框无智能体」，因此记忆面仍只存
 * `智能体 + 智能体形态（analyze/create）`——无记录即直调，不需要新增字段值。
 * 历史 `extract` 读回归一为 `analyze`（不迁移、不改写已存值）。
 *
 * 1094 Q-08（已授权的存储形状变更）：值再加一个 `source: 'auto' | 'manual'`，
 * 用来区分「关键词自动分派」与「用户在座位下拉手选」，锁定态据此显示徽章。
 * 只加不减：`readAgentContext` 的返回形状不变（老调用点不受影响），
 * 来源经 `readAgentSeatSource` 单独读；缺 `source` 字段的老记录按 `manual` 读，
 * 完全没有记录 = 从未手选过 = 自动座位。
 */

const NAMESPACE = 'spaceforge.agentRunContext'
const KEY_PREFIX = 'session.'
/**
 * 1094 会话态可扩展轮（Q-15/Q-16 已授权的存储形状变更）：默认会话态**按工作区存**。
 * 键布局 `ws.<workspaceId>`，与 `session.<sessionId>`、全局键 `promptOrganize` 同命名空间三前缀并列；
 * `PluginPrefs.values` 的内层键是自由 `Record<string, unknown>`（core/domain/prefs.ts 原样透传），
 * 故属「命名空间内键布局」变更而非接口变更——老版本读到 `ws.*` 只当普通键透传，可回退。
 */
const WS_PREFIX = 'ws.'
/** 工作区行里的默认形态字段 */
const DEFAULT_MODE_FIELD = 'defaultMode'
/** 1089 Q-07：无智能体直调时是否用 LLM 整理提示词——全局本机偏好，与按会话记忆的模式分开存 */
const ORGANIZE_KEY = 'promptOrganize'

/** 会话态轴的记账：auto = 生效默认值给的，manual = 用户显式改过（资料导入或「会话态」菜单点选） */
export type AgentModeSource = 'auto' | 'manual'

export interface AgentContextChoice {
  presetId: string
  /** 帧 16 注册表里的可发往 `agents:run` 的形态（历史别名读出即归一） */
  mode: AgentFormMode
  /** 1094 Q-08：座位来源；省略按 `manual` 记（既有调用点都是手选路径） */
  source?: AgentSeatSource
  /**
   * 1094 帧 19 ③：会话态来源。**只增**：缺字段 = `auto`（老记录不回填、不改写），
   * 只有用户显式改过形态才写 `manual`——座位动作因此不会连带清掉一条手选形态。
   */
  modeSource?: AgentModeSource
}


function keyOf(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}`
}

/** 原始存储行（只认对象形状）：来源与「手动纯生成」的空 presetId 都要从原始行读 */
function rawEntry(sessionId: string | null | undefined): Record<string, unknown> | null {
  if (!sessionId) return null
  const value = prefsService.readPluginValue(NAMESPACE, keyOf(sessionId))
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/** Q-08 读缺省：有记录但没写过 `source` 的老数据按「手动改选」认领 */
function seatSourceOf(entry: Record<string, unknown>): AgentSeatSource {
  return entry.source === 'auto' ? 'auto' : 'manual'
}

/** 帧 19 ③ 读缺省：只认显式 `manual`，其余（含老数据缺字段）都是「默认值给的」 */
function modeSourceOf(entry: Record<string, unknown>): AgentModeSource {
  return entry.modeSource === 'manual' ? 'manual' : 'auto'
}

export function readAgentContext(
  sessionId: string | null | undefined,
  workspaceId?: string | null,
): AgentContextChoice | null {
  if (!sessionId) return null
  const value = prefsService.readPluginValue(NAMESPACE, keyOf(sessionId))
  if (!value || typeof value !== 'object') return null
  const entry = value as { presetId?: unknown; mode?: unknown }
  if (typeof entry.presetId !== 'string' || !entry.presetId) return null
  // 1089：白名单只增不删——extract 归一为 analyze
  // 第三批（B6）：mode 非法只丢 mode（与水合面 hydrateAgentMode 同口径），
  // 不能把用户记的 presetId 一并丢掉——那会让「记得的智能体」因一个坏字段凭空消失。
  // 1094 Q-18：降级目标由「恒为 analyze」改为**生效默认值**（会话层此刻无值 → 工作区层 > 内置层 > 注册表首项），
  // 否则同一坏值在水合面与记忆面会读出两种形态（帧 17 末段点名的现存不一致）。
  const mode = composerCanonicalMode(entry.mode) ?? resolveEffectiveMode(null, workspaceId ?? null).mode
  return { presetId: entry.presetId, mode }
}

export function writeAgentContext(sessionId: string, choice: AgentContextChoice): void {
  if (!sessionId) return
  const source: AgentSeatSource = choice.source === 'auto' ? 'auto' : 'manual'
  // 帧 19 ③：只把 `manual` 写进盘（缺字段 = auto），既有的 `{ presetId, mode, source }` 行字节不变
  const modeSource: AgentModeSource = choice.modeSource === 'manual' ? 'manual' : 'auto'
  const presetId = choice.presetId || ''
  // 自动分派却没判出智能体 = 尚未判定：清掉记忆回到默认座位，不留无意义行。1095 B4 登记：本分支生产不可达（`pickSeat(AUTO)` 直接 `clearAgentContext`、`selectAgent(null)` 记 manual），现仅由单测覆盖，暂不删除。
  // 帧 19 ③ 的例外：会话态若是用户手选过（`modeSource: 'manual'`）就必须留行，否则座位回到自动时形态记忆被连带清掉。
  if (!presetId && source === 'auto' && modeSource !== 'manual') {
    clearAgentContext(sessionId)
    return
  }
  const mode = composerCanonicalMode(choice.mode)
  if (!mode) return
  const stored = rawEntry(sessionId)
  // 手动选「纯生成」要留行（presetId 空 + source manual）：复原后才能与「未判定」区分
  if (
    stored &&
    typeof stored.presetId === 'string' &&
    stored.presetId === presetId &&
    (composerCanonicalMode(stored.mode) ?? null) === mode &&
    seatSourceOf(stored) === source &&
    modeSourceOf(stored) === modeSource
  )
    return
  prefsService.writePluginValue(NAMESPACE, keyOf(sessionId), {
    presetId,
    mode,
    source,
    ...(modeSource === 'manual' ? { modeSource } : {}),
  })
}

/**
 * 1094 Q-08：会话座位来源。
 * 完全没有记录 = 从未手选过 = 自动；有记录但缺 `source`（老数据）= 手动改选。
 */
export function readAgentSeatSource(sessionId: string | null | undefined): AgentSeatSource {
  const entry = rawEntry(sessionId)
  return entry ? seatSourceOf(entry) : 'auto'
}

export function clearAgentContext(sessionId: string): void {
  if (!sessionId) return
  if (prefsService.readPluginValue(NAMESPACE, keyOf(sessionId)) === undefined) return
  prefsService.writePluginValue(NAMESPACE, keyOf(sessionId), undefined)
}

/** 会话删除或换账号后收敛：偏好里只保留仍存在的会话；全局键不受影响 */
export function pruneAgentContext(validSessionIds: Iterable<string>): void {
  const valid = new Set(validSessionIds)
  for (const key of Object.keys(prefsService.pluginValues(NAMESPACE))) {
    if (!key.startsWith(KEY_PREFIX)) continue
    const sessionId = key.slice(KEY_PREFIX.length)
    if (!sessionId || valid.has(sessionId)) continue
    prefsService.writePluginValue(NAMESPACE, key, undefined)
  }
}

/** 1089 Q-07 = A（全局偏好键）／C-06：整理开关默认关闭，未开启时草稿由用户原文 + 现成预设构成 */
export function readPromptOrganizeEnabled(): boolean {
  return prefsService.readPluginValue(NAMESPACE, ORGANIZE_KEY) === true
}

export function writePromptOrganizeEnabled(enabled: boolean): void {
  if (readPromptOrganizeEnabled() === enabled) return
  prefsService.writePluginValue(NAMESPACE, ORGANIZE_KEY, enabled)
}

/**
 * 1094 会话态可扩展轮 · 第 3 步（帧 17 Q-15/Q-16/Q-18 已签字）：默认会话态的**用户层**。
 *
 * 形状：`ws.<workspaceId>` = `{ defaultMode: string }`（值取注册表 id，别名读出即归一）。
 * 之所以是对象而不是裸串：帧 17 的 L2（preset 建议形态）以后要在同一行再加字段，届时仍属「只增」。
 * 兜底链**不抛错、不改写已存值**（与 1089 B6 同一条口径）：坏值只是「这一层不生效」，
 * 越界值（如退役的 `minimal`、表里没有的串）降级到内置层并带 `stale` 提示，绝不落 `no-default` 异常。
 */

/** 生效默认值的落点层（帧 17 的四层链；`registry` 只在注册表把内置项删光时才走得到） */
export type EffectiveModeSource = 'session' | 'workspace' | 'builtin' | 'registry'

export interface EffectiveModeResolution {
  mode: AgentFormMode
  /** 命中的层——设置页的「当前生效」徽章与撤销条文案都读这一枚 */
  source: EffectiveModeSource
  /** 存着的值被归一或被降级读过（`=true` 时 `staleValue` 有原始串）：只提示，不回填 */
  stale: boolean
  staleValue?: string
}

function wsKeyOf(workspaceId: string): string {
  return `${WS_PREFIX}${workspaceId}`
}

function rawWorkspaceDefault(workspaceId: string | null | undefined): unknown {
  if (!workspaceId) return undefined
  const value = prefsService.readPluginValue(NAMESPACE, wsKeyOf(workspaceId))
  if (!value || typeof value !== 'object') return undefined
  return (value as Record<string, unknown>)[DEFAULT_MODE_FIELD]
}

/** 工作区层读侧：非可选/非可默认的形态（含退役别名之外的值）按「未配置」读 */
export function readWorkspaceDefaultMode(workspaceId: string | null | undefined): AgentFormMode | null {
  const raw = rawWorkspaceDefault(workspaceId)
  const mode = composerCanonicalMode(raw)
  if (!mode) return null
  return composerModeOf(mode)?.defaultable ? mode : null
}

/** 传 null = 「恢复内置」：删键而非写 `null`，读侧与老版本一致（老版本压根不认这个前缀） */
export function writeWorkspaceDefaultMode(workspaceId: string, mode: AgentFormMode | null): void {
  if (!workspaceId) return
  if (mode === null) {
    if (rawWorkspaceDefault(workspaceId) === undefined) return
    prefsService.writePluginValue(NAMESPACE, wsKeyOf(workspaceId), undefined)
    return
  }
  const next = composerCanonicalMode(mode)
  if (!next || !composerModeOf(next)?.defaultable) return
  if (readWorkspaceDefaultMode(workspaceId) === next) return
  prefsService.writePluginValue(NAMESPACE, wsKeyOf(workspaceId), { defaultMode: next })
}

/**
 * 换账号 / 工作区删除后收敛（帧 17 的「诚实面」：靠 prune，不靠「ULID 不相撞」搪塞）。
 * 与 `pruneAgentContext` 各扫各的前缀，互不越界。
 */
export function pruneWorkspaceDefaults(validWorkspaceIds: Iterable<string>): void {
  const valid = new Set(validWorkspaceIds)
  for (const key of Object.keys(prefsService.pluginValues(NAMESPACE))) {
    if (!key.startsWith(WS_PREFIX)) continue
    const workspaceId = key.slice(WS_PREFIX.length)
    if (!workspaceId || valid.has(workspaceId)) continue
    prefsService.writePluginValue(NAMESPACE, key, undefined)
  }
}

/**
 * 默认会话态的唯一取数入口（帧 17：会话记忆 > 用户层 > 内置层 > 注册表首项）。
 * 纯读、无副作用；调用点（含 `defaultComposerMode` / 水合面）一律经它，不各自拼链。
 *
 * `stale` 的口径是「**存着值但这一层认不出来**」（未知串、退役且无 `normalizesTo` 的 id、
 * 或不可作默认的形态），命中即降级到下一层并让调用方能提示一次；
 * 别名归一（`extract → analyze`）是设计内行为，**不记 stale**——否则每次水合都要打扰用户。
 */
export function resolveEffectiveMode(
  sessionId: string | null | undefined,
  workspaceId: string | null | undefined,
): EffectiveModeResolution {
  const sessionRaw = rawEntry(sessionId)?.mode
  if (typeof sessionRaw === 'string' && sessionRaw) {
    const mode = composerCanonicalMode(sessionRaw)
    if (mode) return { mode, source: 'session', stale: false }
    return { ...lowerModeLayers(workspaceId), stale: true, staleValue: sessionRaw }
  }
  return lowerModeLayers(workspaceId)
}

/** 会话层以下三层（工作区用户层 > 内置层 > 注册表首项） */
function lowerModeLayers(workspaceId: string | null | undefined): EffectiveModeResolution {
  const wsRaw = rawWorkspaceDefault(workspaceId)
  if (typeof wsRaw === 'string' && wsRaw) {
    const mode = composerCanonicalMode(wsRaw)
    if (mode && composerModeOf(mode)?.defaultable) return { mode, source: 'workspace', stale: false }
    return { ...builtinLayer(), stale: true, staleValue: wsRaw }
  }
  return builtinLayer()
}

function builtinLayer(): EffectiveModeResolution {
  const builtin = composerCanonicalMode(BUILTIN_DEFAULT_MODE)
  if (builtin && composerModeOf(builtin)?.defaultable) return { mode: builtin, source: 'builtin', stale: false }
  const first = firstComposerMode()
  if (first) return { mode: first, source: 'registry', stale: false }
  return { mode: BUILTIN_DEFAULT_MODE, source: 'builtin', stale: true }
}

/**
 * 帧 19 ③ / C-20 ①：会话态来源。无记录 = 从未显式改过 = `auto`（默认值给的）。
 * 座位动作（自动分派命中 / 手选 preset / 改回自动）不得连带改写它——由交互面保证，本函数只读。
 */
export function readAgentModeSource(sessionId: string | null | undefined): AgentModeSource {
  const entry = rawEntry(sessionId)
  return entry ? modeSourceOf(entry) : 'auto'
}

