import type { StageState } from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface WorkspaceStageHeaderProps {
  title: string
  crumb: string
  state: StageState | null
}

export function WorkspaceStageHeader({ title, crumb, state }: WorkspaceStageHeaderProps) {
  const { t } = useI18n()

  return (
    <header className="stage-head">
      <div className="stage-title">
        <div className="stage-crumb">
          <span>{crumb}</span>
          {state ? (
            <span className={`chip ${state.tone === 'run' ? 'chip-cyan' : 'chip-green'}`}>
              <svg className="icon" aria-hidden="true">
                <use href={state.tone === 'run' ? '#i-refresh' : '#i-check'} />
              </svg>
              {t(state.labelKey)}
            </span>
          ) : null}
        </div>
        <h1>{title}</h1>
      </div>
    </header>
  )
}