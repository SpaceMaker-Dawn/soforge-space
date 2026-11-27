import { SlotHost } from '@/ui'
import { useComfyEndpoint } from '@/workspace/data/config'
import { useI18n } from '@/i18n'

export interface WorkspaceWelcomeProps {
  canCreateSession?: boolean
  openSettings?: () => void
  createSession?: () => void
}

export function WorkspaceWelcome({ canCreateSession, openSettings, createSession }: WorkspaceWelcomeProps) {
  const { t } = useI18n()
  const endpoint = useComfyEndpoint()
  const localHost = endpoint.replace(/^https?:\/\//, '')

  return (
    <section className="welcome" aria-label={t('workspace.welcome.aria')}>
      <div className="welcome-orbit" aria-hidden="true">
        <span className="welcome-glyph">
          <svg className="icon">
            <use href="#i-sparkles" />
          </svg>
        </span>
      </div>
      <div className="welcome-kicker">SOFORGE HARNESS // COMFYUI WORKSPACE</div>
      <h1>
        {t('workspace.welcome.titleLead')}
        <span className="grad">{t('workspace.welcome.titleAccent')}</span>
      </h1>
      <p>{t('workspace.welcome.desc')}</p>

      <div className="welcome-tip">
        <svg className="icon" aria-hidden="true">
          <use href="#i-ws-pc" />
        </svg>
        <span>
          {t('workspace.welcome.tipLead')}
          <code>{localHost}</code>
          {t('workspace.welcome.tipTail')}
        </span>
      </div>

      <SlotHost
        slot="workspace.welcome.actions"
        context={{ canCreateSession: canCreateSession !== false, openSettings, createSession }}
      />
    </section>
  )
}