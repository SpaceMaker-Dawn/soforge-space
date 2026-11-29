import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  UiSelect,
  UiSwitch,
  type UiSelectOption,
  type UiSelectValue,
} from '@spaceforge/react-ui'
import {
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_TRAY_PREFS,
  type NotificationCapabilities,
  type NotificationDelivery,
  type NotificationPrefs,
  type TrayCloseBehavior,
  type TrayPrefs,
} from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import { prefsService, useStore } from '@/runtime'
import {
  exportArchive,
  hasDesktopBridge,
  importArchive,
  notificationCapabilities,
  notificationPrefs,
  openNotificationSettings,
  setNotificationPrefs,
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

function isNotificationDelivery(value: UiSelectValue): value is NotificationDelivery {
  return value === 'always' || value === 'unfocused' || value === 'never'
}

function isTrayCloseBehavior(value: UiSelectValue): value is TrayCloseBehavior {
  return value === 'ask' || value === 'minimize-to-tray' || value === 'quit'
}

export function SettingsGeneralPanel({ style }: SettingsGeneralPanelProps) {
  const { t } = useI18n()
  const prefs = useStore(prefsService.store)
  const [dataBusy, setDataBusy] = useState<DataBusy>(null)
  const [tray, setTray] = useState<TrayPrefs>({ ...DEFAULT_TRAY_PREFS })
  const [notifications, setNotifications] = useState<NotificationPrefs>({ ...DEFAULT_NOTIFICATION_PREFS })
  const [notificationCaps, setNotificationCaps] = useState<NotificationCapabilities>({
    supported: false,
    systemSettings: false,
  })
  const [traySaving, setTraySaving] = useState(false)
  const notificationSaveVersion = useRef(0)
  const trayAvailable = hasDesktopBridge()

  const deliveryOptions: UiSelectOption[] = [
    { label: t('settings.general.deliveryAlways'), value: 'always' },
    { label: t('settings.general.deliveryUnfocused'), value: 'unfocused' },
    { label: t('settings.general.deliveryNever'), value: 'never' },
  ]
  const closeBehaviorOptions: UiSelectOption[] = [
    { label: t('settings.general.closeBehaviorAsk'), value: 'ask' },
    { label: t('settings.general.closeBehaviorMinimize'), value: 'minimize-to-tray' },
    { label: t('settings.general.closeBehaviorQuit'), value: 'quit' },
  ]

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

  async function saveNotificationPrefs(patch: Partial<NotificationPrefs>) {
    const previous = notifications
    const version = notificationSaveVersion.current + 1
    notificationSaveVersion.current = version
    setNotifications({ ...notifications, ...patch })
    try {
      const saved = await setNotificationPrefs(patch)
      if (notificationSaveVersion.current === version) setNotifications(saved)
    } catch {
      if (notificationSaveVersion.current === version) {
        setNotifications(previous)
        showToast(t('settings.general.notificationSaveFailed'))
      }
    }
  }

  async function changeCloseBehavior(value: UiSelectValue) {
    if (!isTrayCloseBehavior(value) || value === tray.closeBehavior || traySaving) return
    const previous = tray
    setTray({ closeBehavior: value, closeToTray: value === 'minimize-to-tray' })
    setTraySaving(true)
    try {
      const saved = await setTrayPrefs({ closeBehavior: value })
      setTray(saved)
      showToast(t('toasts.settingsSaved'))
    } catch {
      setTray(previous)
      showToast(t('toasts.settingsSaveFailed'))
    } finally {
      setTraySaving(false)
    }
  }

  async function openSystemNotificationSettings() {
    try {
      const opened = await openNotificationSettings()
      if (!opened) showToast(t('settings.general.openSystemSettingsFailed'))
    } catch {
      showToast(t('settings.general.openSystemSettingsFailed'))
    }
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      trayPrefs().catch(() => ({ ...DEFAULT_TRAY_PREFS })),
      notificationPrefs().catch(() => ({ ...DEFAULT_NOTIFICATION_PREFS })),
      notificationCapabilities().catch(
        (): NotificationCapabilities => ({ supported: false, systemSettings: false }),
      ),
    ]).then(([savedTray, savedNotifications, capabilities]) => {
      if (cancelled) return
      setTray(savedTray)
      setNotifications(savedNotifications)
      setNotificationCaps(capabilities)
    })
    return () => {
      cancelled = true
    }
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
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.general.notifications')}</h2>
          <span>{t('settings.general.notificationsMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.turnComplete')}</b>
              <small>{t('settings.general.turnCompleteDesc')}</small>
            </div>
            <UiSelect
              className="settings-row-select"
              options={deliveryOptions}
              value={notifications.turnComplete}
              onValueChange={(value) => {
                if (isNotificationDelivery(value)) void saveNotificationPrefs({ turnComplete: value })
              }}
            />
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.permissionRequest')}</b>
              <small>{t('settings.general.permissionRequestDesc')}</small>
            </div>
            <UiSwitch
              checked={notifications.permissionRequest}
              onCheckedChange={(next) => void saveNotificationPrefs({ permissionRequest: next })}
              label={t('settings.general.permissionRequest')}
            />
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.waitingAnswer')}</b>
              <small>{t('settings.general.waitingAnswerDesc')}</small>
            </div>
            <UiSwitch
              checked={notifications.waitingAnswer}
              onCheckedChange={(next) => void saveNotificationPrefs({ waitingAnswer: next })}
              label={t('settings.general.waitingAnswer')}
            />
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.systemNotification')}</b>
              <small>
                {notificationCaps.supported
                  ? t('settings.general.systemNotificationAllowed', { app: 'SoForge Harness' })
                  : t('settings.general.systemNotificationUnsupported')}
              </small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void openSystemNotificationSettings()}
            >
              {t('settings.general.openSystemSettings')}
            </button>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.general.trayMenuBar')}</h2>
          <span>{t('settings.general.trayMenuBarMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.general.closeBehavior')}</b>
              <small>
                {t('settings.general.closeBehaviorDesc', { app: 'SoForge Harness' })}
              </small>
            </div>
            <UiSelect
              className="settings-row-select"
              options={closeBehaviorOptions}
              value={tray.closeBehavior}
              disabled={traySaving}
              onValueChange={(value) => void changeCloseBehavior(value)}
            />
          </div>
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