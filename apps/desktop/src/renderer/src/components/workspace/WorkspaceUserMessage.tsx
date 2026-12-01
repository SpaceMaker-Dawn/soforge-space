import { useEffect, useState } from 'react'
import { showToast } from '@/services/toast'
import type { WorkspaceUserMessage as WorkspaceUserMessageModel } from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface WorkspaceUserMessageProps {
  message: WorkspaceUserMessageModel
  operator: string
  avatarUrl?: string
  onCopy: (text: string) => void
}

export function WorkspaceUserMessage({ message, operator, avatarUrl, onCopy }: WorkspaceUserMessageProps) {
  const { t } = useI18n()
  const [avatarBroken, setAvatarBroken] = useState(false)

  useEffect(() => {
    setAvatarBroken(false)
  }, [avatarUrl])

  const showAvatarImage = Boolean(avatarUrl) && !avatarBroken
  const avatarLetter = operator.charAt(0).toUpperCase() || 'S'
  const references = message.references?.length
    ? message.references
    : message.reference
      ? [message.reference]
      : []

  return (
    <article className="msg msg-user">
      <div className="msg-user-head">
        <div className="forge-id">
          <b>OPERATOR // {operator}</b>
          <span>{message.time}</span>
        </div>
        <span className="forge-avatar" aria-hidden="true">
          {showAvatarImage ? (
            <img src={avatarUrl} alt="" onError={() => setAvatarBroken(true)} />
          ) : (
            avatarLetter
          )}
        </span>
      </div>
      <div className="msg-bubble">
        <p>{message.text}</p>
        {references.length > 0 ? (
          <div className="msg-refs">
            {references.map((reference, index) => (
              <div className="msg-ref" key={`${reference.src}-${index}`}>
                <span className="msg-ref-thumb">
                  <img src={reference.src} alt={reference.alt} />
                </span>
                <span className="msg-ref-copy">
                  <b>{reference.label}</b>
                  <small>{reference.note}</small>
                </span>
              </div>
            ))}
          </div>
        ) : null}
        <div className="msg-actions">
          <button type="button" onClick={() => onCopy(message.text)}>
            <svg className="icon" aria-hidden="true">
              <use href="#i-copy" />
            </svg>
            {t('workspace.userMessage.copy')}
          </button>
          {references.length > 0 ? (
            <button type="button" onClick={() => showToast(t('workspace.userMessage.editToast'))}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-ws-sliders" />
              </svg>
              {t('workspace.userMessage.edit')}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  )
}