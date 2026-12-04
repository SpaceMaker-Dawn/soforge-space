import { prefsService } from '@/services/prefs'
import { normalizeInputForm } from '@/workspace/composerMode'
import type { ComposerInputForm } from '@/workspace/composerMode'

/**
 * 1088：输入框当前选中的智能体与输入形态按会话记忆。
 *
 * 只写本机偏好（渲染层 prefs 的插件命名空间），不进 WorkspaceSessionDoc：
 * 会话文档会随云同步上行，而「这次想用哪个智能体」是本机 UI 状态，不属于账号数据。
 * 会话标识本身是 ULID，跨账号不会相撞；切账号后由 pruneAgentContext 清掉不属于当前账号的条目。
 *
 * 1089：三态模式里的「极简」等价于「本框无智能体」，因此记忆面仍只存
 * `智能体 + 智能体形态（analyze/create）`——无记录即极简，不需要新增字段值。
 * 历史 `extract` 读回归一为 `analyze`（不迁移、不改写已存值）。
 */

const NAMESPACE = 'spaceforge.agentRunContext'
const KEY_PREFIX = 'session.'
/** 1089 Q-07：极简态是否用 LLM 整理提示词——全局本机偏好，与按会话记忆的模式分开存 */
const ORGANIZE_KEY = 'promptOrganize'

export interface AgentContextChoice {
  presetId: string
  mode: ComposerInputForm
}

function keyOf(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}`
}

export function readAgentContext(sessionId: string | null | undefined): AgentContextChoice | null {
  if (!sessionId) return null
  const value = prefsService.readPluginValue(NAMESPACE, keyOf(sessionId))
  if (!value || typeof value !== 'object') return null
  const entry = value as { presetId?: unknown; mode?: unknown }
  if (typeof entry.presetId !== 'string' || !entry.presetId) return null
  // 1089：白名单只增不删——extract 归一为 analyze
  // 第三批（B6）：mode 非法只丢 mode（按分析形态降级，与水合面 hydrateAgentMode 同口径），
  // 不能把用户记的 presetId 一并丢掉——那会让「记得的智能体」因一个坏字段凭空消失。
  const mode = normalizeInputForm(entry.mode) ?? 'analyze'
  return { presetId: entry.presetId, mode }
}

export function writeAgentContext(sessionId: string, choice: AgentContextChoice): void {
  // 极简态没有智能体：清掉记忆即可回到默认，不写「无智能体」的行
  if (!sessionId || !choice.presetId) return
  const mode = normalizeInputForm(choice.mode)
  if (!mode) return
  const current = readAgentContext(sessionId)
  if (current && current.presetId === choice.presetId && current.mode === mode) return
  prefsService.writePluginValue(NAMESPACE, keyOf(sessionId), { presetId: choice.presetId, mode })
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

