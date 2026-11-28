import type { CSSProperties } from 'react'
import type { AppInfo } from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import { openExternal } from '@/services/desktop'
import { sfSiteUrl } from '@/runtime/services/app-config'
import { showToast } from '@/services/toast'

export interface SettingsAboutPanelProps {
  info: AppInfo | null
  style?: CSSProperties
}

export function SettingsAboutPanel({ info, style }: SettingsAboutPanelProps) {
  const { t } = useI18n()
  const version = info?.version ?? '0.1.1'

  async function openSite(path: string, message: string) {
    try {
      await openExternal(`${sfSiteUrl()}${path}`)
      showToast(message)
    } catch {
      showToast(t('toasts.externalFailed'))
    }
  }

  return (
    <section className="settings-page" aria-label={t('settings.about.aria')} style={style}>
      <header className="settings-about-head">
        <span className="settings-about-mark" aria-hidden="true">
          SF
        </span>
        <div>
          <span className="settings-eyebrow">{t('settings.about.eyebrow')}</span>
          <h1 tabIndex={-1}>{t('settings.about.title')}</h1>
          <p>{t('settings.about.desc')}</p>
        </div>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.about.version')}</h2>
          <span>{t('settings.about.versionMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.about.appVersion')}</b>
              <small>{t('settings.about.appVersionDesc')}</small>
            </div>
            <span className="settings-row-value">v{version}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.about.runtime')}</b>
              <small>
                {t('settings.about.runtimeDesc', {
                  electron: info?.electron ?? '—',
                  chrome: info?.chrome ?? '—',
                  node: info?.node ?? '—',
                })}
              </small>
            </div>
            <span className="settings-row-value">{t('settings.about.runtimeValue')}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.about.update')}</b>
              <small>{t('settings.about.updateDesc')}</small>
            </div>
            <span className="settings-row-value">{t('settings.about.updateValue')}</span>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.about.links')}</h2>
          <span>{t('settings.about.linksMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.about.site')}</b>
              <small>{t('settings.about.siteDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void openSite('/home', t('settings.about.siteToast'))}
            >
              <svg className="icon">
                <use href="#i-external" />
              </svg>
              {t('settings.about.visit')}
            </button>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.about.help')}</b>
              <small>{t('settings.about.helpDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void openSite('/help', t('settings.about.helpToast'))}
            >
              <svg className="icon">
                <use href="#i-external" />
              </svg>
              {t('settings.about.helpLink')}
            </button>
          </div>
        </div>
      </div>

      <p className="settings-footnote">{t('settings.about.footnote', { version })}</p>
    </section>
  )
}