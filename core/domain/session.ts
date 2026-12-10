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

/**
 * 1093 fix-01：存档回读的单会话处置。
 *
 * - `skip`：运行中且已有内存消息——内存是权威，存档不回读；
 * - `preserve`：启动之后的刷新且会话已装载——只更新会话元数据，不覆盖内存消息、
 *   不改判、不写回（启动孤儿改判只属于 `hydrate`）；
 * - `hydrate`：启动装载或首次出现——按存档水合，并执行孤儿改判。
 */
export type SessionDocApplyMode = 'skip' | 'preserve' | 'hydrate'

export function sessionDocApplyMode(state: {
  initial: boolean
  live: boolean
  loaded: boolean
}): SessionDocApplyMode {
  if (state.live && state.loaded) return 'skip'
  if (!state.initial && state.loaded) return 'preserve'
  return 'hydrate'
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
