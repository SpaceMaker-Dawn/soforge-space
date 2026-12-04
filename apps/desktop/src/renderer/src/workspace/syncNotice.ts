import type { WorkspaceSyncSummary } from '@core/workspace/data/workspaceSync'

/**
 * 1090 I-07b（AC-30 ③「覆盖可见」）：一轮同步里「本机覆盖了谁」这句话该由哪个出口说。
 *
 * 工作台有两个同步入口共用同一条链路：用户点「立即同步」（手动轮）与首屏 / 定时轮询（后台轮）。
 * 只有手动轮会走到 `reportSync` 的结果播报，后台轮的 summary 只回到 `onComplete`——
 * 冲突提示若只挂在一处，另一处就会「本机把对端换成副本」而用户毫无察觉（护栏要求不得静默）；
 * 若两处都无条件提示，一次冲突会叠出两条 toast。所以出口分配集中在这里判定。
 */

export type SyncRound = 'manual' | 'auto'
export type SyncNoticeExit = 'report' | 'complete'

export interface SyncConflictNotice {
  /** 该由哪个出口说出这句话：手动轮走 `reportSync`，后台轮走 `onComplete` */
  exit: SyncNoticeExit
  /** 词条键（六语均已写明「本机保留」+「对端改动另存为副本」两半语义） */
  key: 'workspace.toasts.syncConflict'
  params: { count: number }
}

export function resolveSyncConflictNotice(
  summary: Pick<WorkspaceSyncSummary, 'conflicts'>,
  round: SyncRound,
): SyncConflictNotice | null {
  const count = summary.conflicts > 0 ? summary.conflicts : 0
  if (count === 0) return null
  return {
    exit: round === 'manual' ? 'report' : 'complete',
    key: 'workspace.toasts.syncConflict',
    params: { count },
  }
}
