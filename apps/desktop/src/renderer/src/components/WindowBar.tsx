import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@/i18n'
import type { ComfyLinkState } from '@/workspace/types'
import {
  closeWindow,
  minimizeWindow,
  onWindowState,
  toggleMaximizeWindow,
} from '@/services/desktop'
import { Icon } from '@/ui'
import forgeIcon from '../../../../resources/icon.png'

interface WindowBarProps {
  crumb: string
  session: string
  engine: ComfyLinkState
  maximized: boolean
  onMaximize: (maximized: boolean) => void
}

export function WindowBar({ crumb, session, engine, maximized, onMaximize }: WindowBarProps) {
  const { t } = useI18n()
  const [isMaximized, setIsMaximized] = useState(maximized)

  useEffect(() => {
    setIsMaximized(maximized)
  }, [maximized])

  useEffect(() => {
    return onWindowState((state) => {
      setIsMaximized(state.maximized)
      onMaximize(state.maximized)
    })
  }, [onMaximize])

  const engineLabel = useMemo(() => {
    if (engine === 'online') return t('window.engine')
    if (engine === 'checking') return t('window.engineProbe')
    if (engine === 'offline') return t('window.engineOffline')
    return t('window.engineStandby')
  }, [engine, t])

  async function toggleMaximize() {
    const state = await toggleMaximizeWindow()
    setIsMaximized(state.maximized)
    onMaximize(state.maximized)
  }

  return (
    <header className="window-bar">
      <div className="window-brand">
        <img className="window-sigil" src={forgeIcon} alt="" aria-hidden="true" draggable={false} />
        <b>SOFORGE</b>
        <span>HARNESS</span>
      </div>
      <div className="window-crumb">
        <span>{crumb}</span>
        <i aria-hidden="true"></i>
        <span>{session}</span>
      </div>
      <div className="window-meta">
        <span className={`engine-status${engine === 'online' ? ' is-online' : ''}`}>
          <i></i>
          {engineLabel}
        </span>
      </div>
      <div className="window-controls" aria-label={t('window.workspace')}>
        <button
          type="button"
          className="window-control"
          aria-label={t('window.minimize')}
          onClick={() => void minimizeWindow()}
        >
          <Icon name="window-min" />
        </button>
        <button
          type="button"
          className="window-control"
          aria-label={isMaximized ? t('window.restore') : t('window.maximize')}
          onClick={() => void toggleMaximize()}
        >
          <Icon name="window-max" />
        </button>
        <button
          type="button"
          className="window-control window-control--close"
          aria-label={t('window.close')}
          onClick={() => void closeWindow()}
        >
          <Icon name="window-close" />
        </button>
      </div>
    </header>
  )
}