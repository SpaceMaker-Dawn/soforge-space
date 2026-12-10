import { useState } from 'react'
import { useI18n } from '@/i18n'
import { comfyViewUrl } from '@/workspace/data/comfyClient'
import type { WorkspaceAgentImageRefDoc, WorkspaceAgentMessage } from '@/workspace/types'

export interface WorkspaceAgentCardProps {
  message: WorkspaceAgentMessage
  /** 该运行是否为当前在途运行：仅当前运行可取消，历史卡片只读 */
  live: boolean
  onCancel: (agentRunId: string) => void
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
  onCancel,
  onZoomImage,
  onCopyInput,
}: WorkspaceAgentCardProps) {
  const { t } = useI18n()
  const [missing, setMissing] = useState<Set<string>>(() => new Set())

  const running = live && (message.status === 'queued' || message.status === 'running')
  // 1093 I-06：静态确认门与续跑入口已无生产者（自主循环不再产生 awaiting-confirmation），
  // 卡片只保留取消；协议态词条 `agents.status.awaiting-confirmation` 仍保留。
  const loop = loopProgressOf(message)
  const interruptedHint = message.status === 'interrupted'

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
        <span className="agent-card-mode">{t(`agents.form.${message.mode}`)}</span>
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

      {running && loop && (
        <p className="agent-card-progress" role="status">
          {t('agents.card.progress', { turn: loop.turn, calls: loop.calls })}
        </p>
      )}
      {interruptedHint && (
        <p className="agent-card-interrupted" role="status">{t('agents.card.interruptedHint')}</p>
      )}

      {message.steps.length > 0 && (
        <ol className="agent-card-steps" aria-label={t('agents.card.stepsTitle')}>
          {message.steps.map((step) => (
            <li key={step.key} className={`agent-card-step is-${step.status}`}>
              <span className="agent-card-step-kind">{t(`agents.kind.${step.callIndex == null && step.turnIndex != null ? 'turn' : step.kind}`)}</span>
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

      {running && (
        <div className="agent-card-actions">
          <button type="button" className="agent-card-btn" onClick={() => onCancel(message.agentRunId)}>
            {t('agents.action.cancel')}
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

/** 1093 I-04：当前轮次与本轮工具调用数（来自轮次/调用记录的只增字段）。 */
function loopProgressOf(message: WorkspaceAgentMessage): { turn: number; calls: number } | null {
  let turn = 0
  for (const step of message.steps) {
    if (typeof step.turnIndex === 'number' && step.turnIndex > turn) turn = step.turnIndex
  }
  if (!turn) return null
  const calls = message.steps.filter(
    (step) => step.turnIndex === turn && typeof step.callIndex === 'number',
  ).length
  return { turn, calls }
}
