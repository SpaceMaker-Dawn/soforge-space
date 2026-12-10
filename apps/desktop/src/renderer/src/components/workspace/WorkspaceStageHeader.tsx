import type { WorkspacePlanPhase } from '@desktop/shared/workspace'
import type { StageState } from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface WorkspaceStageHeaderPlan {
  /** `null` = 本会话还没有计划事件（未知态） */
  phase: WorkspacePlanPhase | null
  onEnter(): void
  onExit(): void
  onReview(): void
  onReplan(): void
}

export interface WorkspaceStageHeaderProps {
  title: string
  crumb: string
  state: StageState | null
  plan?: WorkspaceStageHeaderPlan
}

// 1093 I-06：相位徽标加 `chip-plan` 标识（与输入框规划态开关同一个类名），色调仍按相位取变体
const PLAN_CHIP: Record<WorkspacePlanPhase, string> = {
  planning: 'chip chip-plan chip-cyan',
  review: 'chip chip-plan chip-gold',
  locked: 'chip chip-plan chip-green',
}

export function WorkspaceStageHeader({ title, crumb, state, plan }: WorkspaceStageHeaderProps) {
  const { t } = useI18n()
  const phase = plan?.phase ?? null

  return (
    <header className="stage-head">
      <div className="stage-title">
        <div className="stage-crumb">
          <span>{crumb}</span>
          {state ? (
            <span className={`chip ${state.tone === 'run' ? 'chip-cyan' : state.tone === 'await' ? 'chip-await' : 'chip-green'}`}>
              <svg className="icon" aria-hidden="true">
                <use href={state.tone === 'run' ? '#i-refresh' : state.tone === 'await' ? '#i-clock' : '#i-check'} />
              </svg>
              {t(state.labelKey)}
            </span>
          ) : null}
        </div>
        <h1>{title}</h1>
      </div>

      {plan ? (
        <div className="stage-plan-actions" data-testid="stage-plan-actions">
          {phase ? (
            <span className={PLAN_CHIP[phase]} data-testid="stage-plan-chip">
              <svg className="icon" aria-hidden="true">
                <use href={phase === 'locked' ? '#i-check' : '#i-clock'} />
              </svg>
              {t(`workspace.plan.chip.${phase}`)}
            </span>
          ) : null}
          {phase === null ? (
            <button type="button" className="stage-plan-btn" data-testid="stage-plan-enter" onClick={plan.onEnter}>
              {t('workspace.plan.enter')}
            </button>
          ) : null}
          {phase === 'planning' ? (
            <button type="button" className="stage-plan-btn" data-testid="stage-plan-exit" onClick={plan.onExit}>
              {t('workspace.plan.exit')}
            </button>
          ) : null}
          {phase === 'review' ? (
            <>
              <button type="button" className="stage-plan-btn" data-testid="stage-plan-review" onClick={plan.onReview}>
                {t('workspace.plan.viewReview')}
              </button>
              <button type="button" className="stage-plan-btn" data-testid="stage-plan-exit" onClick={plan.onExit}>
                {t('workspace.plan.exit')}
              </button>
            </>
          ) : null}
          {phase === 'locked' ? (
            <button type="button" className="stage-plan-btn" data-testid="stage-plan-replan" onClick={plan.onReplan}>
              {t('workspace.plan.replan')}
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  )
}
