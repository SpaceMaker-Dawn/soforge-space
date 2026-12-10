import { useEffect, useState } from 'react'
import { UiButton, UiModal } from '@soforge/react-ui'
import { planTitleOfBody, type WorkspacePlanMessageDoc } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'

export interface PlanReviewModalProps {
  plan: WorkspacePlanMessageDoc
  busy?: boolean
  onClose(): void
  onApprove(body: string): void
  onKeepPlanning(body: string): void
}

export function PlanReviewModal({
  plan,
  busy = false,
  onClose,
  onApprove,
  onKeepPlanning,
}: PlanReviewModalProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(plan.body)

  useEffect(() => {
    setDraft(plan.body)
  }, [plan.body])

  const missingTitle = !planTitleOfBody(draft)

  return (
    <UiModal
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
      title={t('workspace.plan.reviewTitle')}
      showFooter={false}
      // 1093 I-05 返修（Leader 复核#2 / FE-11）：去掉标题栏关闭图标，dialog 内可聚焦按钮
      // 恰好两枚决策（继续规划 / 批准）；Esc 与点遮罩仍经 `onOpenChange` 关闭，不映射成自动提交。
      showClose={false}
      footer={(
        <div className="ws-plan-review-actions">
          <UiButton
            variant="secondary"
            size="small"
            disabled={busy}
            data-testid="plan-review-keep"
            onClick={() => onKeepPlanning(draft)}
          >
            {t('workspace.plan.keepPlanning')}
          </UiButton>
          <UiButton
            variant="primary"
            size="small"
            disabled={busy || missingTitle}
            data-testid="plan-review-approve"
            onClick={() => onApprove(draft)}
          >
            {t('workspace.plan.approve')}
          </UiButton>
        </div>
      )}
      className="sf-site ws-plan-review"
    >
      <div className="ws-plan-review-body">
        <textarea
          className="ws-plan-review-editor"
          aria-label={t('workspace.plan.bodyAria')}
          value={draft}
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
        />
        {missingTitle ? (
          <p className="ws-plan-card-warning" role="alert" data-testid="plan-review-title-warning">
            {t('workspace.plan.titleMissing')}
          </p>
        ) : null}
      </div>
    </UiModal>
  )
}
