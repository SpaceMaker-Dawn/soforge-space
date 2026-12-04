import type {
  WorkspaceRecord,
  WorkspaceSessionDoc,
  WorkspaceSessionGroup,
} from '@soforge/harness-domain'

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

/** 1088：读档时仍处非终态的智能体运行——宿主已不在，改判为 interrupted */
const AGENT_ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  'queued',
  'running',
  'awaiting-confirmation',
])

function isAgentMessage(message: WorkspaceSessionDoc['messages'][number]): message is Extract<
  WorkspaceSessionDoc['messages'][number],
  { kind: 'agent' }
> {
  return message.kind === 'agent'
}

/** 读取存档时把上次异常退出未收敛的运行改判：生成→cancelled、智能体→interrupted，并按需递增 revision */
export function reconcileInterruptedMessages(doc: WorkspaceSessionDoc): ReconciledSessionMessages {
  const interrupted = doc.messages.some(
    (message) =>
      (message.kind === 'generation' && message.status === 'running') ||
      (isAgentMessage(message) && AGENT_ACTIVE_STATUSES.has(message.status)),
  )
  if (!interrupted) return { messages: doc.messages, revision: doc.revision, interrupted: false }
  return {
    messages: doc.messages.map((message) => {
      if (message.kind === 'generation' && message.status === 'running') {
        return { ...message, status: 'cancelled' as const }
      }
      if (isAgentMessage(message) && AGENT_ACTIVE_STATUSES.has(message.status)) {
        return { ...message, status: 'interrupted' as const }
      }
      return message
    }),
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
