import type { WorkspaceRecord } from '@spaceforge/harness-domain'

/**
 * 工作区侧栏的可见工作区（纯规则，供视图与选择逻辑共用）。
 *
 * 背景：系统默认工作区（`isDefault`，remoteId=`cloud`）由宿主在首次装载时自动创建，
 * 用于云端会话与历史兼容；当用户已经开始使用自己的目录工作区、而默认工作区又没有会话时，
 * 它是空壳噪声（不可归档、不可删除），不应继续占据侧栏。
 *
 * 规则：
 * 1. 只返回未封存工作区；
 * 2. 至少存在一个其他可见工作区、且默认工作区没有任何会话时，隐藏默认工作区；
 * 3. 默认工作区有会话、或它是唯一剩余工作区时保留（保证会话可被看到、升级兼容）。
 *
 * @param records 宿主登记的全部工作区
 * @param sessionWorkspaceIds 当前账号已有会话所属的工作区（UI 工作区 id，即 record.id）
 */
export function visibleWorkspaceRecords(
  records: readonly WorkspaceRecord[],
  sessionWorkspaceIds: Iterable<string>,
): WorkspaceRecord[] {
  const active = records.filter((record) => !record.archived)
  if (active.length <= 1) return active
  if (!active.some((record) => record.isDefault)) return active
  const withSessions = new Set(sessionWorkspaceIds)
  return active.filter((record) => !record.isDefault || withSessions.has(record.id))
}
