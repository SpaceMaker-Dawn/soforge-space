import { parsePlanMarkdown, type ParsedPlanMarkdown } from '@soforge/harness-agent'
import {
  sessionPlanPhaseOf as domainSessionPlanPhaseOf,
  type SessionEventInput,
  type SessionPlanPhase,
  type SessionPlanProjection,
  type SessionProjection,
} from '@soforge/harness-domain'
import type { SessionPlanSetInput } from '@soforge/harness-protocol'
import type { WorkspaceDb } from './workspace-db'

/**
 * 1093 I-05：规划态写路径。
 *
 * 所有动作只往 `session_events` 追加事件（一批 = 一个事务），投影每次从事件重折——
 * 本模块不落第二份计划真值，也不把计划写进 `sessions.messages_json`。
 * 状态判断统一走 `sessionPlanPhaseOf`：待评审 > 规划中 > 已锁定。
 */

export { type SessionPlanPhase }

/** 宿主侧相位包装：卡片、IPC 与智能体工具都从这里取相位，避免各自解释状态位。 */
export function sessionPlanPhaseOf(plan: SessionPlanProjection): SessionPlanPhase | null {
  return domainSessionPlanPhaseOf(plan)
}

export interface ApplySessionPlanOptions {
  /** 智能体触发的写入带上运行标识；手工写入沿用计划已有 runId */
  runId?: string
}

export function applySessionPlanAction(
  db: WorkspaceDb,
  userId: string,
  input: SessionPlanSetInput,
  options: ApplySessionPlanOptions = {},
): SessionProjection {
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
  if (!sessionId) throw new Error('会话标识不合法')
  const action = input.action
  const current = db.projectSession(userId, sessionId)
  const plan = current.plan
  const phase = sessionPlanPhaseOf(plan)
  const runId = options.runId ?? plan.runId ?? null

  const append = (events: SessionEventInput[]): void => {
    if (events.length) db.appendSessionEvents(userId, sessionId, events)
  }
  const mode = (active: boolean, review: 'none' | 'pending' | 'approved'): SessionEventInput => ({
    kind: 'plan/mode',
    payload: { active, review },
  })

  switch (action) {
    case 'enter': {
      if (phase === 'review') throw new Error('计划待评审，不能重新进入规划')
      if (phase === 'planning') return current
      append([mode(true, 'none')])
      break
    }

    case 'write': {
      if (phase === 'review') throw new Error('计划待评审，不能直接修改；请先继续规划或批准')
      if (phase === 'locked') throw new Error('计划已锁定，不能修改；请先重新进入规划')
      const draft = draftOf(input.body, true)
      const events = draftEvents(plan, current.todo, draft, runId)
      append(events)
      break
    }

    case 'submit': {
      if (phase === 'review') {
        const draft = draftOf(input.body, true)
        if (draft.body === plan.body) return current
        throw new Error('计划待评审，正文不可修改；如需修改请先继续规划')
      }
      if (phase === 'locked') throw new Error('计划已锁定，不能提交评审')
      const draft = draftOf(input.body, true)
      const events = draftEvents(plan, current.todo, draft, runId)
      events.push(mode(true, 'pending'))
      append(events)
      break
    }

    case 'approve': {
      if (phase === 'locked') return current
      if (phase !== 'review') throw new Error('只有待评审的计划可以批准')
      const events: SessionEventInput[] = []
      if (typeof input.body === 'string') {
        const draft = draftOf(input.body, true)
        events.push(...draftEvents(plan, current.todo, draft, runId))
      }
      events.push(mode(false, 'approved'))
      append(events)
      break
    }

    case 'keep-planning': {
      if (phase !== 'review') throw new Error('只有待评审的计划可以继续规划')
      const events: SessionEventInput[] = []
      if (typeof input.body === 'string') {
        const draft = draftOf(input.body, false)
        events.push(...draftEvents(plan, current.todo, draft, runId))
      }
      events.push(mode(true, 'none'))
      append(events)
      break
    }

    case 'exit': {
      if (phase === 'review' || phase === 'planning') append([mode(false, 'none')])
      // 已锁定或未记录计划：退出是幂等空操作。
      break
    }

    default:
      throw new Error('未知的计划操作')
  }

  return db.projectSession(userId, sessionId)
}

function draftOf(body: unknown, requireTitle: boolean): ParsedPlanMarkdown {
  if (typeof body !== 'string' || !body.trim()) throw new Error('缺少计划正文')
  return parsePlanMarkdown(body, { requireTitle })
}

/**
 * 正文/清单的增量事件：相同正文与相同清单不写事件（重复动作幂等）。
 * 计划骨架的标题随正文取；无标题草稿只在「继续规划」路径出现。
 */
function draftEvents(
  plan: SessionPlanProjection,
  todo: SessionProjection['todo'],
  draft: ParsedPlanMarkdown,
  runId: string | null,
): SessionEventInput[] {
  const events: SessionEventInput[] = []
  const samePlan = plan.body === draft.body && plan.title === draft.title
  if (!samePlan) {
    events.push({
      kind: 'plan/set',
      payload: {
        ...(runId ? { runId } : {}),
        title: draft.title,
        body: draft.body,
      },
    })
  }
  const sameTodos =
    todo.known &&
    todo.items.length === draft.todos.length &&
    todo.items.every(
      (item, index) =>
        item.key === draft.todos[index]!.key &&
        item.title === draft.todos[index]!.title &&
        item.done === draft.todos[index]!.done,
    )
  // 旧清单存在而新正文没有清单时写空清单（显式清空），避免旧清单挂在新正文旁；
  // 从未有过清单且新正文也没有时不必写。
  if (!sameTodos && (todo.known || draft.todos.length > 0)) {
    events.push({ kind: 'todo/write', payload: { todos: draft.todos } })
  }
  return events
}
