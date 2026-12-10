// 1093 I-06：会话锁定的写门禁（载体迁到事件面）。
//
// 口径：会话一旦绑定智能体（preset），即**定格**，之后任何路径不得改写；要换智能体请新建会话。
// 权威载体是会话事件 `agent/select` 的折叠投影 `SessionSelectionProjection`
// （见 `./session-projection.ts`，首值权威、投影不落库）。
//
// 1090 I-07 的「首条用户消息内嵌 productMode / agentPresetId」已退役：
// - `productMode` 随档位轴取消（1093 I-06），不再读写；
// - `agentPresetId` 的历史内嵌值不回填、不迁移（旧存档仍可读，只是不再参与判定）。
// 本文件只保留一个纯判定函数；生产调用点 = 宿主 `WorkspaceDb.selectSessionAgent` 一处
// （AC-41：本符号的调用计数 = 定义 + 1）。

import type { SessionSelectionProjection } from './session-projection.ts'

/** 写门禁的拒绝原因；界面与审计按该码取词，不透传内部结构 */
export type SessionLockViolation = 'sessionLocked'

/**
 * 锁定断言：`locked` 是会话当前的事件投影，`incomingAgentPresetId` 是准备绑定的智能体。
 *
 * 规则（按可判定的失效面收窄）：
 * 1. 新值空/非字符串 → 放行（未携带选择，不是改写）；
 * 2. 会话未定格 → 放行（历史会话允许补齐）；
 * 3. 已定格且新值与首值不同 → 拒绝；
 * 4. 同值 → 放行（幂等，宿主不重复追加事件）。
 *
 * 返回原因码而不是抛错：宿主存档层据此拒写，调用方措辞各层自取。
 */
export function assertSessionLock(
  locked: SessionSelectionProjection,
  incomingAgentPresetId: string | null | undefined,
): SessionLockViolation | null {
  const next = typeof incomingAgentPresetId === 'string' ? incomingAgentPresetId.trim() : ''
  if (!next) return null
  if (!locked.known || locked.agentPresetId === null) return null
  return locked.agentPresetId === next ? null : 'sessionLocked'
}
