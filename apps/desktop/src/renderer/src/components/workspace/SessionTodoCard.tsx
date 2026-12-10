import type { WorkspaceGoalPhase, WorkspaceTodoMessageDoc } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'

export interface SessionTodoCardProps {
  todo: WorkspaceTodoMessageDoc
  /** 与计划卡相同的流水位 */
  watermark: number
}

const GOAL_TONE: Record<WorkspaceGoalPhase, string> = {
  active: 'chip-cyan',
  paused: 'chip-gold',
  blocked: 'chip-await',
  complete: 'chip-green',
}

export function SessionTodoCard({ todo, watermark }: SessionTodoCardProps) {
  const { t } = useI18n()

  return (
    <article
      className="ws-todo-card"
      data-testid="todo-card"
      data-todo-id={todo.id}
      data-watermark={watermark}
    >
      <header className="ws-todo-card-head">
        <span className="ws-todo-card-title">{t('workspace.todo.title')}</span>
        <span className="ws-todo-card-count" data-testid="todo-count">
          {t('workspace.todo.count', { done: todo.done, total: todo.total })}
        </span>
        <span className={`chip ${todo.goalPhase ? GOAL_TONE[todo.goalPhase] : 'chip-gold'}`} data-testid="todo-goal">
          {t(`workspace.todo.goal.${todo.goalPhase ?? 'none'}`)}
        </span>
      </header>
      {todo.items.length ? (
        <ul className="ws-todo-card-items">
          {todo.items.map((item) => (
            <li key={item.key} className={item.done ? 'is-done' : undefined} data-testid="todo-item">
              <span className="ws-todo-card-box" aria-hidden="true">{item.done ? '✓' : ''}</span>
              <span>{item.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ws-todo-card-empty">{t('workspace.todo.empty')}</p>
      )}
    </article>
  )
}
