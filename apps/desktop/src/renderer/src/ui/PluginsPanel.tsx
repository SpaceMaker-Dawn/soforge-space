import { useState } from 'react'
import { UiSelect, UiSwitch, type UiSelectOption, type UiSelectValue } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'
import {
  notifyService,
  platformService,
  pluginService,
  prefsService,
  shellsService,
  useStore,
} from '@/runtime'
import './PluginsPanel.css'

export function PluginsPanel() {
  const { t } = useI18n()
  const summaries = useStore(pluginService.summariesStore)
  const safeMode = useStore(pluginService.safeModeStore)
  const prefs = useStore(prefsService.store)
  const shells = useStore(shellsService.store)

  const [busy, setBusy] = useState('')
  const activeShell = prefs.plugins.activeShell
  const shellUnavailable =
    activeShell !== 'default' && !shells.some((item) => item.id === activeShell)

  const statusLabel: Record<string, string> = {
    disabled: t('settings.plugins.status.disabled'),
    loading: t('settings.plugins.status.loading'),
    active: t('settings.plugins.status.active'),
    degraded: t('settings.plugins.status.degraded'),
    failed: t('settings.plugins.status.failed'),
    invalid: t('settings.plugins.status.invalid'),
  }

  function errorText(error: unknown): string {
    return error instanceof Error && error.message ? error.message : String(error ?? '')
  }

  async function run(action: string, work: () => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(action)
    try {
      await work()
    } catch (error) {
      notifyService.notify(errorText(error))
    } finally {
      setBusy('')
    }
  }

  function toggle(id: string): void {
    const summary = summaries.find((item) => item.descriptor.id === id)
    if (!summary || summary.status === 'invalid' || summary.status === 'loading') return
    const enabled = summary.status === 'active' || summary.status === 'degraded'
    void run(`toggle:${id}`, () => (enabled ? pluginService.disable(id) : pluginService.enable(id)))
  }

  const shellOptions: UiSelectOption[] = [
    { label: t('settings.plugins.shellDefault'), value: 'default' },
    ...shells.map((shell) => ({ label: shell.name, value: shell.id })),
  ]

  const shellValue: UiSelectValue = shellUnavailable ? 'default' : activeShell

  function selectShell(value: UiSelectValue): void {
    if (typeof value !== 'string') return
    try {
      pluginService.setActiveShell(value)
      notifyService.notify(t('settings.plugins.shellSaved'))
    } catch (error) {
      notifyService.notify(errorText(error))
    }
  }

  function relaunch(safe: boolean): void {
    void run(safe ? 'safe' : 'normal', () =>
      safe ? pluginService.relaunchSafeMode() : pluginService.relaunchNormal(),
    )
  }

  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h2>{t('settings.plugins.title')}</h2>
        <span>{t('settings.plugins.count', { n: summaries.length })}</span>
      </div>

      {safeMode && (
        <div className="settings-card settings-plugins-safe">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.plugins.safeMode')}</b>
              <small>{t('settings.plugins.safeModeDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy === 'normal'}
              onClick={() => relaunch(false)}
            >
              {t('settings.plugins.restartNormal')}
            </button>
          </div>
        </div>
      )}

      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-row-copy">
            <b>{t('settings.plugins.folder')}</b>
            <small>{t('settings.plugins.folderDesc')}</small>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!platformService.available || busy === 'folder'}
            onClick={() => void run('folder', () => pluginService.openFolder())}
          >
            {t('settings.plugins.openFolder')}
          </button>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy">
            <b>{t('settings.plugins.shell')}</b>
            <small>
              {shellUnavailable
                ? t('settings.plugins.shellFallback')
                : t('settings.plugins.shellDesc')}
            </small>
          </div>
          <UiSelect
            className="settings-row-select"
            size="small"
            options={shellOptions}
            value={shellValue}
            onChange={selectShell}
          />
        </div>
        <div className="settings-row">
          <div className="settings-row-copy">
            <b>{t('settings.plugins.scan')}</b>
            <small>{t('settings.plugins.scanDesc')}</small>
          </div>
          <div className="settings-plugins-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy === 'reload'}
              onClick={() => void run('reload', () => pluginService.reloadAll())}
            >
              {t('settings.plugins.reload')}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy === 'rescan'}
              onClick={() => void run('rescan', () => pluginService.rescan())}
            >
              {t('settings.plugins.rescan')}
            </button>
          </div>
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="settings-card settings-plugins-empty">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.plugins.empty')}</b>
              <small>{t('settings.plugins.emptyDesc')}</small>
            </div>
          </div>
        </div>
      ) : (
        <div className="settings-card">
          {summaries.map((summary) => (
            <div key={summary.descriptor.id} className="settings-row settings-plugins-row">
              <div className="settings-row-copy">
                <b>{summary.descriptor.name}</b>
                <small>
                  {summary.descriptor.description || t('settings.plugins.noDescription')}
                  {' · v'}
                  {summary.descriptor.version}
                </small>
                {summary.error && (
                  <small className="settings-plugins-error">{summary.error.message}</small>
                )}
              </div>
              <div className="settings-plugins-actions">
                <span className={`settings-chip is-${summary.status}`}>
                  {statusLabel[summary.status]}
                </span>
                <UiSwitch
                  checked={summary.status === 'active' || summary.status === 'degraded'}
                  disabled={
                    summary.status === 'invalid' ||
                    summary.status === 'loading' ||
                    busy === `toggle:${summary.descriptor.id}`
                  }
                  onCheckedChange={() => toggle(summary.descriptor.id)}
                  label={summary.descriptor.name}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="settings-note">{t('settings.plugins.securityNote')}</p>
    </section>
  )
}