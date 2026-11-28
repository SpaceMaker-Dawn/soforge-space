import type {
  WorkspaceRecord,
  WorkspaceSessionDoc,
  WorkspaceSessionGroup,
} from '@spaceforge/harness-domain'

export const DAY_MS = 86_400_000

export function sessionGroup(updatedAt: number, now = Date.now()): WorkspaceSessionGroup {
  const current = new Date(now)
  const startOfToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime()
  if (updatedAt >= startOfToday) return 'today'
  if (updatedAt >= startOfToday - 6 * DAY_MS) return 'week'
  return 'earlier'
}

/** 会话列表按最近更新时间倒序；墓碑由调用方先行过滤 */
export function sortSessionDocs<T extends { updatedAt: number }>(docs: T[]): T[] {
  return [...docs].sort((left, right) => right.updatedAt - left.updatedAt)
}

export function isLiveSessionDoc(doc: Pick<WorkspaceSessionDoc, 'deletedAt'>): boolean {
  return doc.deletedAt === null
}

export function sortWorkspaces(records: WorkspaceRecord[]): WorkspaceRecord[] {
  return [...records].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt),
  )
}

export interface ReconciledSessionMessages {
  messages: WorkspaceSessionDoc['messages']
  revision: number
  interrupted: boolean
}

/** 读取存档时把上次异常退出的 running 生成改判为 cancelled，并按需递增 revision */
export function reconcileInterruptedMessages(doc: WorkspaceSessionDoc): ReconciledSessionMessages {
  const interrupted = doc.messages.some(
    (message) => message.kind === 'generation' && message.status === 'running',
  )
  if (!interrupted) return { messages: doc.messages, revision: doc.revision, interrupted: false }
  return {
    messages: doc.messages.map((message) =>
      message.kind === 'generation' && message.status === 'running'
        ? { ...message, status: 'cancelled' as const }
        : message,
    ),
    revision: doc.revision + 1,
    interrupted: true,
  }
}

export function promptSummary(text: string, untitled: string, maxLength = 24): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return untitled
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}…` : normalized
}

export interface SessionStats {
  sessions: number
  archived: number
}

export function countSessionStats(docs: WorkspaceSessionDoc[]): SessionStats {
  let archived = 0
  for (const doc of docs) {
    for (const message of doc.messages) {
      if (message.kind === 'generation') {
        archived += message.images.filter((image) => image.archived).length
      }
    }
  }
  return { sessions: docs.length, archived }
}
