import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  UiSelect,
  UiSwitch,
  type UiSelectOption,
  type UiSelectValue,
} from '@soforge/react-ui'
import {
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_TRAY_PREFS,
  type NotificationCapabilities,
  type NotificationDelivery,
  type NotificationPrefs,
  type TrayCloseBehavior,
  type TrayPrefs, DEFAULT_CONFIRM_PREFS, type ConfirmPrefs, // 1097 第 14 轮：同行书写，免得把本文件 :55 的文档行锚往下搬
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
  trayPrefs, confirmPrefs, setConfirmPrefs, // 1097 第 14 轮：外部确认等待形态（同行书写，理由见上方 import）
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
  // 1097 第 14 轮：外部确认（MCP 等来源的原生确认框）的等待形态，落宿主的 `confirm-prefs.json`
  const [externalConfirm, setExternalConfirm] = useState<ConfirmPrefs>({ ...DEFAULT_CONFIRM_PREFS })
  const [confirmSaving, setConfirmSaving] = useState(false)
  const [traySaving, setTraySaving] = useState(false)
  const notificationSaveVersion = useRef(0)
  // 1097 第 18d 轮 P2-6：外部确认的乐观写占号。挂载期那次复读只在「本面板还没发起过本地写」时采纳，
  // 否则慢 IPC 的旧快照会把用户刚选好的档位盖回去（失败分支再回滚到 `previous`，表现是闪回一次）。
  const externalWriteVersion = useRef(0)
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
  const externalWaitOptions: UiSelectOption[] = [
    { label: t('externalConfirm.wait2m'), value: '2m' },
    { label: t('externalConfirm.wait5m'), value: '5m' },
    { label: t('externalConfirm.waitNever'), value: 'never' },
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

  /** 与关闭行为同形：乐观落 UI、失败回滚；宿主侧还会再 normalize 一次，表外档位进不了盘面 */
  async function changeExternalWait(value: UiSelectValue) {
    if (!isExternalWait(value) || value === externalConfirm.externalConfirmWait || confirmSaving) return
    const previous = externalConfirm
    // 本地写一经发生就把号加上去：挂载期那次复读据此作废（`confirmSaving` 已把并发写串行化，无需比序号）
    externalWriteVersion.current += 1
    setExternalConfirm({ externalConfirmWait: value })
    setConfirmSaving(true)
    try {
      const saved = await setConfirmPrefs({ externalConfirmWait: value })
      setExternalConfirm(saved)
      showToast(t('toasts.settingsSaved'))
    } catch {
      setExternalConfirm(previous)
      showToast(t('toasts.settingsSaveFailed'))
    } finally {
      setConfirmSaving(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      trayPrefs().catch(() => ({ ...DEFAULT_TRAY_PREFS })),
      notificationPrefs().catch(() => ({ ...DEFAULT_NOTIFICATION_PREFS })),
      confirmPrefs().catch(() => ({ ...DEFAULT_CONFIRM_PREFS })),
      notificationCapabilities().catch(
        (): NotificationCapabilities => ({ supported: false, systemSettings: false }),
      ),
    ]).then(([savedTray, savedNotifications, savedConfirm, capabilities]) => {
      if (cancelled) return
      setTray(savedTray)
      setNotifications(savedNotifications)
      // P2-6：本地已改过档位 ⇒ 这批发起于挂载的读数是旧快照，丢掉，别把它盖到用户刚选的值上
      if (externalWriteVersion.current === 0) setExternalConfirm(savedConfirm)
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
          <h2>{t('externalConfirm.title')}</h2>
          <span>{t('externalConfirm.mono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('externalConfirm.waitTitle')}</b>
              <small>{t('externalConfirm.waitDesc')}</small>
            </div>
            <UiSelect
              className="settings-row-select"
              options={externalWaitOptions}
              value={externalConfirm.externalConfirmWait}
              disabled={confirmSaving}
              onValueChange={(value) => void changeExternalWait(value)}
            />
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

/**
 * 1097 第 14 轮：外部确认档位的形状闸（与上方 `isNotificationDelivery` 同族）。
 * 写在组件之后、而不是插进 47–53 行那一族里，是为了不把 `:55` 的文档行锚往下搬；
 * 函数声明提升，组件内的调用照常可用。档位集合的事实源仍是 `EXTERNAL_CONFIRM_WAITS`。
 */
function isExternalWait(value: UiSelectValue): value is ConfirmPrefs['externalConfirmWait'] {
  return value === 'never' || value === '5m' || value === '2m'
}