import { useI18n } from '@/i18n'
import { skillTitle } from '@/services/skills'
import { matchModelBrand, modelDisplayName } from '@desktop/shared/model-brand'
import { ModelBrandIcon } from '@/components/ModelBrandIcon'
import type { PendingPromptDraft } from '@/workspace/promptDraft'

const INTENT_FIELDS = [
  ['subject', 'workspace.draft.intent.subject'],
  ['appearance', 'workspace.draft.intent.appearance'],
  ['scene', 'workspace.draft.intent.scene'],
  ['composition', 'workspace.draft.intent.composition'],
  ['lighting', 'workspace.draft.intent.lighting'],
  ['style', 'workspace.draft.intent.style'],
  ['quality', 'workspace.draft.intent.quality'],
] as const

export interface WorkspacePromptDraftCardProps {
  draft: PendingPromptDraft
  onConfirm: (draft: PendingPromptDraft) => void
  onCancel: (draft: PendingPromptDraft) => void
  onRetry: (draft: PendingPromptDraft) => void
  onDirect: (draft: PendingPromptDraft) => void
  onCopy: (draft: PendingPromptDraft) => void
  onCopyNegative: (draft: PendingPromptDraft) => void
}

export function WorkspacePromptDraftCard({
  draft,
  onConfirm,
  onCancel,
  onRetry,
  onDirect,
  onCopy,
  onCopyNegative,
}: WorkspacePromptDraftCardProps) {
  const { t } = useI18n()
  const organizing = draft.status === 'organizing'
  const ready = draft.status === 'ready'
  const failed = draft.status === 'failed'
  const statusLine = organizing
    ? t('workspace.draft.statusOrganizing')
    : ready
      ? t('workspace.draft.statusReady')
      : t('workspace.draft.statusFailed')
  const notConfigured = failed && draft.error?.code === 'not_configured'
  const intentEntries = INTENT_FIELDS.flatMap(([key, labelKey]) => {
    const value = draft.intent?.[key]?.trim()
    return value ? [{ key, label: t(labelKey), value }] : []
  })

  return (
    <article className={`msg msg-forge msg-draft is-${draft.status}`}>
      <div className="forge-head">
        <span className="forge-avatar" aria-hidden="true">
          <svg className="icon">
            <use href="#i-sparkles" />
          </svg>
        </span>
        <div className="forge-id">
          <b>
            {t('workspace.draft.title')} · {skillTitle(draft.request.mode)}
          </b>
          <span>{statusLine}</span>
        </div>
        <div className="forge-params">
          {draft.request.mode === 'archive' ? (
            <span>{t('workspace.generation.stageCount')}</span>
          ) : (
            <span>{t('workspace.generation.imageCount', draft.request.count)}</span>
          )}
          <span>{draft.request.ratio.ratio}</span>
          {Number(draft.request.steps) > 0 ? (
            <span>{t('workspace.generation.steps', Number(draft.request.steps))}</span>
          ) : null}
          {draft.request.seed ? <span>SEED {draft.request.seed}</span> : null}
        </div>
      </div>

      {organizing ? (
        <div className="draft-status" role="status">
          <span className="draft-dot" aria-hidden="true" />
          <div>
            <b>{t('workspace.draft.organizing')}</b>
            <p>{t('workspace.draft.organizingHint')}</p>
          </div>
        </div>
      ) : null}

      {ready ? (
        <>
          {intentEntries.length ? (
            <div className="draft-intent">
              <span className="draft-label">{t('workspace.draft.intentLabel')}</span>
              <dl>
                {intentEntries.map((entry) => (
                  <div className="draft-intent-row" key={entry.key}>
                    <dt>{entry.label}</dt>
                    <dd>{entry.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          <div className="draft-body">
            <span className="draft-label">{t('workspace.draft.positiveLabel')}</span>
            <p className="draft-prompt" data-draft-prompt>
              {draft.prompt}
            </p>
          </div>

          {draft.negative.trim() ? (
            <div className="draft-body">
              <span className="draft-label">{t('workspace.draft.negativeLabel')}</span>
              <p className="draft-prompt is-negative" data-draft-negative>
                {draft.negative}
              </p>
              <div className="draft-meta">
                <span>{t('workspace.draft.negativeHint')}</span>
              </div>
            </div>
          ) : null}

          <div className="draft-meta">
            {draft.model ? (
              <span className="draft-model" title={draft.model}>
                <ModelBrandIcon brand={matchModelBrand(draft.model)} />
                {t('workspace.draft.model', { model: modelDisplayName(draft.model) })}
              </span>
            ) : null}
            <span>{t('workspace.draft.textCommandHint')}</span>
          </div>
        </>
      ) : null}

      {failed ? (
        <div className="gen-error" role="alert">
          <b>{t('workspace.draft.titleFailed')}</b>
          <p>{draft.error?.message || t('workspace.draft.failedDefault')}</p>
          {notConfigured ? <p className="draft-note">{t('workspace.draft.notConfigured')}</p> : null}
        </div>
      ) : null}

      <div className="result-bar">
        <div className="result-note">{t('workspace.draft.pendingNote')}</div>
        <div className="result-actions">
          {organizing ? (
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => onCancel(draft)}>
              {t('workspace.draft.cancel')}
            </button>
          ) : null}
          {ready ? (
            <>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onCopy(draft)}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-copy" />
                </svg>
                {t('workspace.draft.copyPositive')}
              </button>
              {draft.negative.trim() ? (
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  onClick={() => onCopyNegative(draft)}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-copy" />
                  </svg>
                  {t('workspace.draft.copyNegative')}
                </button>
              ) : null}
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onCancel(draft)}>
                {t('workspace.draft.cancel')}
              </button>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => onConfirm(draft)}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-check" />
                </svg>
                {t('workspace.draft.start')}
              </button>
            </>
          ) : null}
          {failed ? (
            <>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onCancel(draft)}>
                {t('workspace.draft.cancel')}
              </button>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onRetry(draft)}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-refresh" />
                </svg>
                {t('workspace.draft.retry')}
              </button>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => onDirect(draft)}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-sparkles" />
                </svg>
                {t('workspace.draft.direct')}
              </button>
            </>
          ) : null}
        </div>
      </div>
    </article>
  )
}
