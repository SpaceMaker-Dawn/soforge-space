import { useEffect, useState, type CSSProperties } from 'react'
import { UiSwitch } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'
import { prefsService, useStore } from '@/runtime'
import {
  exportArchive,
  hasDesktopBridge,
  importArchive,
  setTrayPrefs,
  tidyArchive,
  trayPrefs,
} from '@/services/desktop'
import { updatePrefs } from '@/services/prefs'
import { showToast } from '@/services/toast'
import { SlotHost } from '@/ui'

type DataBusy = 'export' | 'import' | 'tidy' | null

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export interface SettingsGeneralPanelProps {
  style?: CSSProperties
}

export function SettingsGeneralPanel({ style }: SettingsGeneralPanelProps) {
  const { t } = useI18n()
  const prefs = useStore(prefsService.store)
  const [dataBusy, setDataBusy] = useState<DataBusy>(null)
  const [closeToTray, setCloseToTray] = useState(true)
  const trayAvailable = hasDesktopBridge()

  function dataError(error: unknown): string {
    return error instanceof Error && error.message ? error.message : t('settings.general.dataFailed')
  }

  async function runExport() {
    if (!hasDesktopBridge()) {
      showToast(t('settings.general.desktopOnly'))
      return
    }
    if (dataBusy) return
    setDataBusy('export')
    try {
      const result = await exportArchive()
      if (!result.canceled) {
        showToast(t('settings.general.exportDone', { name: result.name, size: formatBytes(result.bytes) }))
      }
    } catch (error) {
      showToast(dataError(error))
    } finally {
      setDataBusy(null)
    }
  }

  async function runImport() {
    if (!hasDesktopBridge()) {
      showToast(t('settings.general.desktopOnly'))
      return
    }
    if (dataBusy) return
    setDataBusy('import')
    try {
      const result = await importArchive()
      if (!result.canceled) showToast(t('settings.general.importDone', { count: result.sessions }))
    } catch (error) {
      showToast(dataError(error))
    } finally {
      setDataBusy(null)
    }
  }

  async function runTidy() {
    if (!hasDesktopBridge()) {
      showToast(t('settings.general.desktopOnly'))
      return
    }
    if (dataBusy) return
    if (!window.confirm(t('settings.general.tidyConfirm'))) return
    setDataBusy('tidy')
    try {
      const result = await tidyArchive()
      showToast(
        t('settings.general.tidyDone', {
          updated: result.updated,
          files: result.filesRemoved,
          missing: result.missing,
          skipped: result.skipped,
          size: formatBytes(result.freed),
        }),
      )
    } catch (error) {
      showToast(dataError(error))
    } finally {
      setDataBusy(null)
    }
  }

  function togglePref(key: 'restoreLastSession' | 'autoProbe') {
    updatePrefs({ [key]: !prefs[key] })
  }

  async function toggleCloseToTray(next: boolean) {
    try {
      const saved = await setTrayPrefs({ closeToTray: next })
      setCloseToTray(saved.closeToTray)
      showToast(t('toasts.settingsSaved'))
    } catch {
      showToast(t('toasts.settingsSaveFailed'))
    }
  }

  useEffect(() => {
    if (!trayAvailable) return
    void trayPrefs()
      .then((value) => {
        setCloseToTray(value.closeToTray)
      })
      .catch(() => null)
  }, [trayAvailable])

  return (
    <section className="settings-page" aria-label={t('settings.general.aria')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.general.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.general.title')}</h1>
        <p>{t('settings.general.desc')}</p>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.general.startup')}</h2>
          <span>{t('settings.general.startupMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.restore')}</b>
              <small>{t('settings.general.restoreDesc')}</small>
            </div>
            <UiSwitch
              checked={prefs.restoreLastSession}
              onCheckedChange={() => togglePref('restoreLastSession')}
              label={t('settings.general.restore')}
            />
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.autoProbe')}</b>
              <small>{t('settings.general.autoProbeDesc')}</small>
            </div>
            <UiSwitch
              checked={prefs.autoProbe}
              onCheckedChange={() => togglePref('autoProbe')}
              label={t('settings.general.autoProbe')}
            />
          </div>
          {trayAvailable && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.general.closeToTray')}</b>
                <small>{t('settings.general.closeToTrayDesc')}</small>
              </div>
              <UiSwitch
                checked={closeToTray}
                onCheckedChange={(next) => void toggleCloseToTray(next)}
                label={t('settings.general.closeToTray')}
              />
            </div>
          )}
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.general.localData')}</h2>
          <span>{t('settings.general.localDataMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.store')}</b>
              <small>{t('settings.general.storeDesc')}</small>
            </div>
            <span className="settings-row-value">{t('settings.general.storeValue')}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.credentials')}</b>
              <small>{t('settings.general.credentialsDesc')}</small>
            </div>
            <span className="settings-row-value">{t('settings.general.credentialsValue')}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.backup')}</b>
              <small>{t('settings.general.backupDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={dataBusy !== null}
              onClick={() => void runExport()}
            >
              {t('settings.general.backupAction')}
            </button>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.archiveRestore')}</b>
              <small>{t('settings.general.archiveRestoreDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={dataBusy !== null}
              onClick={() => void runImport()}
            >
              {t('settings.general.archiveRestoreAction')}
            </button>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.tidy')}</b>
              <small>{t('settings.general.tidyDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={dataBusy !== null}
              onClick={() => void runTidy()}
            >
              {t('settings.general.tidyAction')}
            </button>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <SlotHost slot="settings.general.rows" context={{ prefs }} />
      </div>
    </section>
  )
}