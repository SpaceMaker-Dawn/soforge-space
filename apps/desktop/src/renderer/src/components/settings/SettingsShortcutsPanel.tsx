import type { CSSProperties } from 'react'
import { useI18n } from '@/i18n'

export interface SettingsShortcutsPanelProps {
  style?: CSSProperties
}

export function SettingsShortcutsPanel({ style }: SettingsShortcutsPanelProps) {
  const { t } = useI18n()

  return (
    <section className="settings-page" aria-label={t('settings.shortcuts.aria')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.shortcuts.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.shortcuts.title')}</h1>
        <p>{t('settings.shortcuts.desc')}</p>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.shortcuts.workspace')}</h2>
          <span>{t('settings.shortcuts.workspaceMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.submit')}</b>
              <small>{t('settings.shortcuts.submitDesc')}</small>
            </div>
            <span className="settings-kbd">Enter</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.newline')}</b>
              <small>{t('settings.shortcuts.newlineDesc')}</small>
            </div>
            <span className="settings-kbd">Shift + Enter</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.search')}</b>
              <small>{t('settings.shortcuts.searchDesc')}</small>
            </div>
            <span className="settings-kbd">/</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.newSession')}</b>
              <small>{t('settings.shortcuts.newSessionDesc')}</small>
            </div>
            <span className="settings-kbd">N</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.settings')}</b>
              <small>{t('settings.shortcuts.settingsDesc')}</small>
            </div>
            <span className="settings-kbd">Ctrl + ,</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.close')}</b>
              <small>{t('settings.shortcuts.closeDesc')}</small>
            </div>
            <span className="settings-kbd">Esc</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.shortcuts.lightbox')}</b>
              <small>{t('settings.shortcuts.lightboxDesc')}</small>
            </div>
            <span className="settings-kbd">← / →</span>
          </div>
        </div>
      </div>
    </section>
  )
}