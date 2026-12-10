import { useEffect, useState, type ReactNode } from 'react'
import { UiButton } from '@soforge/react-ui'
import { planTitleOfBody, type WorkspacePlanMessageDoc, type WorkspacePlanPhase } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'

export interface SessionPlanCardProps {
  plan: WorkspacePlanMessageDoc
  /** 整条事件流的水位；计划卡与清单卡展示同一个值 */
  watermark: number
  busy?: boolean
  onSave(body: string): void
  onSubmit(body: string): void
  onOpenReview(): void
}

const PHASE_CHIP: Record<WorkspacePlanPhase, string> = {
  planning: 'chip chip-cyan',
  review: 'chip chip-gold',
  locked: 'chip chip-green',
}

const PHASE_ICON: Record<WorkspacePlanPhase, string> = {
  planning: '#i-clock',
  review: '#i-clock',
  locked: '#i-check',
}

/** 极简 Markdown：标题、清单与段落；不引入渲染库，避免把用户计划当 HTML 注入。 */
function PlanMarkdown({ body }: { body: string }) {
  const rows: ReactNode[] = []
  body.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trimEnd()
    if (!line.trim()) return
    const heading = /^(#{1,3})\s+(.+)$/.exec(line.trim())
    if (heading) {
      const level = heading[1]!.length
      rows.push(
        <p key={index} className={`ws-plan-md-heading ws-plan-md-heading-${level}`}>
          {heading[2]}
        </p>,
      )
      return
    }
    const check = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line)
    if (check) {
      rows.push(
        <div key={index} className={`ws-plan-md-check${check[1]!.toLowerCase() === 'x' ? ' is-done' : ''}`}>
          <span className="ws-plan-md-box" aria-hidden="true">{check[1]!.toLowerCase() === 'x' ? '✓' : ''}</span>
          <span>{check[2]}</span>
        </div>,
      )
      return
    }
    if (/^\s*[-*]\s+/.test(line)) {
      rows.push(<p key={index} className="ws-plan-md-item">· {line.replace(/^\s*[-*]\s+/, '')}</p>)
      return
    }
    rows.push(<p key={index} className="ws-plan-md-line">{line}</p>)
  })
  return <div className="ws-plan-md" data-testid="plan-markdown">{rows}</div>
}

export function SessionPlanCard({
  plan,
  watermark,
  busy = false,
  onSave,
  onSubmit,
  onOpenReview,
}: SessionPlanCardProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(plan.body)

  // 保存/评审/智能体写入后都以投影回读为准（不在卡片里维护第二份计划）。
  useEffect(() => {
    setDraft(plan.body)
  }, [plan.body])

  const title = planTitleOfBody(draft) || planTitleOfBody(plan.body) || plan.title
  const missingTitle = !planTitleOfBody(draft)

  return (
    <article
      className={`ws-plan-card is-${plan.phase}`}
      data-testid="plan-card"
      data-plan-id={plan.id}
      data-watermark={watermark}
    >
      <header className="ws-plan-card-head">
        <span className={PHASE_CHIP[plan.phase]} data-testid="plan-phase-chip">
          <svg className="icon" aria-hidden="true">
            <use href={PHASE_ICON[plan.phase]} />
          </svg>
          {t(`workspace.plan.chip.${plan.phase}`)}
        </span>
        <span className="ws-plan-card-title" title={title}>
          {title || t('workspace.plan.untitled')}
        </span>
        <span className="ws-plan-card-time">{plan.time}</span>
      </header>

      {plan.phase === 'planning' ? (
        <>
          <textarea
            className="ws-plan-card-editor"
            aria-label={t('workspace.plan.bodyAria')}
            placeholder={t('workspace.plan.bodyPlaceholder')}
            value={draft}
            spellCheck={false}
            onChange={(event) => setDraft(event.target.value)}
          />
          {missingTitle ? (
            <p className="ws-plan-card-warning" role="alert" data-testid="plan-title-warning">
              {t('workspace.plan.titleMissing')}
            </p>
          ) : null}
          <div className="ws-plan-card-actions">
            <UiButton
              variant="secondary"
              size="small"
              disabled={busy || missingTitle}
              data-testid="plan-save"
              onClick={() => onSave(draft)}
            >
              {busy ? t('workspace.plan.saving') : t('workspace.plan.save')}
            </UiButton>
            <UiButton
              variant="primary"
              size="small"
              disabled={busy || missingTitle}
              data-testid="plan-submit"
              onClick={() => onSubmit(draft)}
            >
              {t('workspace.plan.submit')}
            </UiButton>
          </div>
        </>
      ) : (
        <>
          {missingTitle ? (
            <p className="ws-plan-card-warning" role="alert" data-testid="plan-title-warning">
              {t('workspace.plan.titleMissing')}
            </p>
          ) : null}
          <PlanMarkdown body={plan.body} />
          {plan.phase === 'review' ? (
            <div className="ws-plan-card-actions">
              <UiButton
                variant="primary"
                size="small"
                data-testid="plan-open-review"
                onClick={onOpenReview}
              >
                {t('workspace.plan.openReview')}
              </UiButton>
            </div>
          ) : null}
        </>
      )}
    </article>
  )
}
