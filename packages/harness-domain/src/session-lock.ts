// 1090 I-07（R-07 / N-01）：会话锁定的读路径与写门禁。
//
// 口径：会话一旦有首条用户消息，档位与智能体即**定格**，之后任何路径不得改写。
// 权威载体是**首条用户消息的内嵌只增字段**（`WorkspaceUserMessageDoc.productMode` /
// `agentPresetId`）——`host/src/main/workspace-db.ts` 的 `putSession` 只落白名单列
// （`id/user_id/workspace_id/skill/title/cover_json/image_count/messages_json/created_at/
// updated_at/revision/deleted_at`，实测 `:1144-1157`），顶层 `mode` 根本不入列，
// 因此消息面天然就是唯一能跨读写存活的载体（AC-29 的往返断言据此成立）。
// 会话级 `mode` 派生缓存曾在本文件按 N-01 保留，I-07c（评审 M1）已删声明与写点：判定只看消息内嵌值。
//
// 与 I-06 定档点的关系（不留第二处换算真值）：
// - 换算表在 `@soforge/harness-mode` 的 `INPUT_FORM_TIERS` / `tierOfInputForm`（形态轴 → 档位轴）；
// - `resolveRunTier(运行入参)` 是**每次调用**的定档（执行面至今唯一可读的载体）；
// - `deriveSessionTier(会话文档)` 是**整个会话**的定档（本批新增，锁定后不随入参变）。
// 两者取数点不同是 B-19 两条轴的必然，换算只有一张表。

import type { ProductModeId } from '@soforge/harness-mode'
import { isProductModeId } from '@soforge/harness-mode'
import type { WorkspaceSessionDoc, WorkspaceUserMessageDoc } from './types/workspace.ts'

/** 写门禁的拒绝原因；界面与审计按该码取词，不透传内部结构 */
export type SessionLockViolation = 'sessionLocked'

/** 会话锁定载体：档位 + 智能体，`null` 表示该字段尚未定格（历史会话或空会话） */
export interface SessionLockCarrier {
  productMode: ProductModeId | null
  agentPresetId: string | null
  /** 会话内同一字段出现多个非空取值——锁定被打破，首值仍按顺序返回供展示 */
  inconsistent: boolean
}

/** 只读消息面即可判定，故接受消息级视图；`messages` 缺失或脏值按空会话处理 */
export type SessionLockView = Pick<WorkspaceSessionDoc, 'messages'>

function userMessages(view: SessionLockView | null | undefined): readonly WorkspaceUserMessageDoc[] {
  const messages = view && Array.isArray(view.messages) ? view.messages : []
  return messages.filter((message): message is WorkspaceUserMessageDoc => message.kind === 'user')
}

/** 运行期脏值（空串、非字符串、形态轴的 `extract`）一律视为未定格，不让它进锁定比较 */
function tierValueOf(message: WorkspaceUserMessageDoc): ProductModeId | null {
  return isProductModeId(message.productMode) ? message.productMode : null
}

function presetValueOf(message: WorkspaceUserMessageDoc): string | null {
  const raw = message.agentPresetId
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed ? trimmed : null
}

/**
 * 从会话文档的消息面算出锁定载体（唯一载体读路径）。
 *
 * 逐字段取**首个**合法值：历史会话没有内嵌字段时返回 `null`，由调用方走回退显示（AC-13），
 * 不抛错、不猜测档位。同一字段出现两个不同取值即标记 `inconsistent`（写门禁据此拒绝）。
 */
export function sessionLockCarrier(view: SessionLockView | null | undefined): SessionLockCarrier {
  const messages = userMessages(view)
  let productMode: ProductModeId | null = null
  let agentPresetId: string | null = null
  let inconsistent = false
  for (const message of messages) {
    const tier = tierValueOf(message)
    if (tier !== null) {
      if (productMode === null) productMode = tier
      else if (productMode !== tier) inconsistent = true
    }
    const preset = presetValueOf(message)
    if (preset !== null) {
      if (agentPresetId === null) agentPresetId = preset
      else if (agentPresetId !== preset) inconsistent = true
    }
  }
  return { productMode, agentPresetId, inconsistent }
}

/**
 * 会话档位（读路径单源，AC-29）。
 *
 * 只读消息内嵌权威值——服务端按字段重建文档、宿主按列落库都会把它丢掉或留在旧值上，
 * 以缓存作判定就会出现第二处定档真值（会话级 `mode` 缓存已在 I-07c 评审 M1 删净，此处按 N-01 收口）。
 * 历史会话返回 `null`（界面走回退名，不抛错）。
 */
export function deriveSessionTier(view: SessionLockView | null | undefined): ProductModeId | null {
  return sessionLockCarrier(view).productMode
}

/**
 * 锁定断言：`stored` 是已存在的会话（本机当前存档），`incoming` 是准备写入的新版本。
 *
 * 规则（R-07，按可判定的失效面收窄，避免把兼容文档误判成改写）：
 * 1. 新版本自身多值 → 拒绝：同一条链里塞进了两个档位/智能体，只会来自原地改写；
 * 2. 已定格且新版本**带值且不同** → 拒绝；
 * 3. 未定格（历史会话）允许补齐；新版本不带该字段也放行——旧客户端与 Web C 端的文档没有
 *    内嵌字段，与「主动抹掉锁定值」在数据上不可区分，按兼容放行、不按改写拦（代价写在这里，
 *    不留第二处猜测性判定）。
 *
 * 返回原因码而不是抛错：宿主存档层据此拒写，同步引擎与用例据此计数，措辞各层自取。
 */
export function assertSessionLock(
  stored: SessionLockView | null | undefined,
  incoming: SessionLockView,
): SessionLockViolation | null {
  const next = sessionLockCarrier(incoming)
  if (next.inconsistent) return 'sessionLocked'
  const locked = sessionLockCarrier(stored)
  if (locked.productMode !== null && next.productMode !== null && next.productMode !== locked.productMode) {
    return 'sessionLocked'
  }
  if (locked.agentPresetId !== null && next.agentPresetId !== null && next.agentPresetId !== locked.agentPresetId) {
    return 'sessionLocked'
  }
  return null
}
