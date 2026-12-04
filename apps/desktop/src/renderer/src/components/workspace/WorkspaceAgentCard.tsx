import { useState } from 'react'
import { useI18n } from '@/i18n'
import { comfyViewUrl } from '@/workspace/data/comfyClient'
import type { WorkspaceAgentImageRefDoc, WorkspaceAgentMessage } from '@/workspace/types'

export interface WorkspaceAgentCardProps {
  message: WorkspaceAgentMessage
  /** 该运行是否为当前在途运行：仅当前运行可取消/确认/续跑，历史卡片只读 */
  live: boolean
  onConfirm: (agentRunId: string) => void
  onReject: (agentRunId: string) => void
  onCancel: (agentRunId: string) => void
  onResume: (agentRunId: string) => void
  onZoomImage: (src: string) => void
  onCopyInput: (text: string) => void
}

function imageUrl(ref: WorkspaceAgentImageRefDoc): string {
  return comfyViewUrl({ filename: ref.filename, subfolder: ref.subfolder, type: ref.type })
}

/** 1088：会话流内的智能体运行卡片（替代原运行弹窗的进度、产物图与结构化结果） */
export function WorkspaceAgentCard({
  message,
  live,
  onConfirm,
  onReject,
  onCancel,
  onResume,
  onZoomImage,
  onCopyInput,
}: WorkspaceAgentCardProps) {
  const { t } = useI18n()
  const [missing, setMissing] = useState<Set<string>>(() => new Set())

  const running = live && (message.status === 'queued' || message.status === 'running')
  const awaiting = live && message.status === 'awaiting-confirmation'
  const resumable = live && (message.status === 'failed' || message.status === 'interrupted')

  function markMissing(filename: string): void {
    setMissing((current) => (current.has(filename) ? current : new Set([...current, filename])))
  }

  return (
    <article className={`msg agent-card is-${message.status}`} data-agent-run-id={message.agentRunId}>
      <header className="agent-card-head">
        <svg className="icon" aria-hidden="true">
          <use href="#i-sparkles" />
        </svg>
        <b className="agent-card-name">{message.agentName}</b>
        <span className="agent-card-mode">{t(`agents.mode.${message.mode}`)}</span>
        <span className={`agent-card-status is-${message.status}`}>
          {t(`agents.status.${message.status}`)}
        </span>
        <span className="agent-card-time">{message.time}</span>
        <button
          type="button"
          className="agent-card-copy"
          onClick={() => onCopyInput(message.input)}
          title={t('agents.card.copyInput')}
          aria-label={t('agents.card.copyInput')}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-copy" />
          </svg>
        </button>
      </header>

      {message.steps.length > 0 && (
        <ol className="agent-card-steps" aria-label={t('agents.card.stepsTitle')}>
          {message.steps.map((step) => (
            <li key={step.key} className={`agent-card-step is-${step.status}`}>
              <span className="agent-card-step-kind">{t(`agents.kind.${step.kind}`)}</span>
              <span className="agent-card-step-title">{step.title}</span>
              <span className="agent-card-step-state">{t(`agents.status.${step.status}`)}</span>
              {typeof step.durationMs === 'number' && step.durationMs > 0 && (
                <span className="agent-card-step-duration">{(step.durationMs / 1000).toFixed(1)}s</span>
              )}
              {step.error && <small className="agent-card-step-error">{step.error}</small>}
            </li>
          ))}
        </ol>
      )}

      {awaiting && (
        <div className="agent-card-gate" role="status">
          <p>{message.gateHint ?? t('agents.gate.hint')}</p>
          <div className="agent-card-actions">
            <button type="button" className="agent-card-btn" onClick={() => onReject(message.agentRunId)}>
              {t('agents.action.reject')}
            </button>
            <button
              type="button"
              className="agent-card-btn is-primary"
              onClick={() => onConfirm(message.agentRunId)}
            >
              {t('agents.action.confirm')}
            </button>
          </div>
        </div>
      )}

      {running && (
        <div className="agent-card-actions">
          <button type="button" className="agent-card-btn" onClick={() => onCancel(message.agentRunId)}>
            {t('agents.action.cancel')}
          </button>
        </div>
      )}

      {resumable && (
        <div className="agent-card-actions">
          <button type="button" className="agent-card-btn" onClick={() => onResume(message.agentRunId)}>
            {t('agents.action.resume')}
          </button>
        </div>
      )}

      {message.images.length > 0 && (
        <div className="agent-card-images">
          {message.images.map((ref) => {
            const src = imageUrl(ref)
            if (missing.has(ref.filename)) {
              return (
                <div className="agent-card-image-missing" key={`${ref.filename}-${ref.index}`} title={ref.filename}>
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-image" />
                  </svg>
                  <span>{t('agents.card.imageMissing', { filename: ref.filename })}</span>
                </div>
              )
            }
            return (
              <button
                type="button"
                className="agent-card-image"
                key={`${ref.filename}-${ref.index}`}
                onClick={() => onZoomImage(src)}
                title={ref.filename}
              >
                <img
                  src={src}
                  alt={t('agents.result.imageAlt')}
                  loading="lazy"
                  onError={() => markMissing(ref.filename)}
                />
              </button>
            )
          })}
        </div>
      )}

      {message.structured && (
        <dl className="agent-card-fields">
          <div className="agent-card-fields-title">{t('agents.result.structuredTitle')}</div>
          {Object.entries(message.structured).map(([key, value]) => {
            const fieldKey = `agents.fields.${key}`
            const label = t(fieldKey)
            return (
              <div className="agent-card-field" key={key}>
                <dt>{label === fieldKey ? key : label}</dt>
                <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
              </div>
            )
          })}
        </dl>
      )}

      {message.error && !running && <p className="agent-card-error" role="alert">{message.error}</p>}
    </article>
  )
}
