import type { ReactNode } from 'react'
import type { ComfyLinkState } from '@/workspace/types'
import { WindowBar } from '@/components/WindowBar'
import { SlotHost } from '@/ui'
import { useI18n } from '@/i18n'

interface AppLayoutProps {
  crumb: string
  session: string
  engine: ComfyLinkState
  maximized: boolean
  safeMode: boolean
  view: string
  toastVisible: boolean
  toastMessage: string
  onMaximize: (maximized: boolean) => void
  onRelaunchNormal: () => void
  children: ReactNode
}

export function AppLayout({
  crumb,
  session,
  engine,
  maximized,
  safeMode,
  view,
  toastVisible,
  toastMessage,
  onMaximize,
  onRelaunchNormal,
  children,
}: AppLayoutProps) {
  const { t } = useI18n()

  return (
    <div className="app-window sf-site">
      <WindowBar
        crumb={crumb}
        session={session}
        engine={engine}
        maximized={maximized}
        onMaximize={onMaximize}
      />

      {safeMode && (
        <div className="desktop-safe-mode" role="status" aria-live="polite">
          <span>{t('settings.plugins.safeModeBanner')}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRelaunchNormal}>
            {t('settings.plugins.restartNormal')}
          </button>
        </div>
      )}

      <div className="window-body">
        {children}
        <div className={`proto-toast${toastVisible ? ' is-visible' : ''}`} role="status" aria-live="polite">
          <svg className="icon" aria-hidden="true">
            <use href="#i-check" />
          </svg>
          <span>{toastMessage}</span>
        </div>
      </div>

      <SlotHost slot="app.overlay" context={{ view }} />
    </div>
  )
}