import { useEffect, useState, type CSSProperties } from 'react'
import { UiSwitch } from '@spaceforge/react-ui'
import {
  createDefaultComfyEngineConfig,
  normalizeComfyEngineConfig,
  type ComfyEngineConfig,
  type ComfyEngineManagedConfig,
  type ComfyEnginePickKind,
} from '@desktop/shared/engine'
import { useI18n } from '@/i18n'
import { engineConfigStore, engineStateStore, loadEngineConfig, probeEngine, saveEngine, startEngine, stopEngine, useEngineState } from '@/services/engine'
import { pickEnginePath, testLlmConnection } from '@/services/desktop'
import { showToast } from '@/services/toast'
import { sfEngineDefaults } from '@/runtime/services/app-config'
import { normalizeComfyEndpoint } from '@/workspace/data/config'
import type { LlmProbeResult } from '@desktop/shared/ipc'

const pathFields = ['userDir', 'inputDir', 'outputDir', 'tempDir'] as const

export interface SettingsConnectionPanelProps {
  style?: CSSProperties
}

export function SettingsConnectionPanel({ style }: SettingsConnectionPanelProps) {
  const { t } = useI18n()
  const engine = useEngineState()

  const [draft, setDraft] = useState<ComfyEngineConfig>(() => createDefaultComfyEngineConfig(sfEngineDefaults()))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [starting, setStarting] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [probing, setProbing] = useState(false)
  const [pathBusy, setPathBusy] = useState<ComfyEnginePickKind | null>(null)
  const [endpointError, setEndpointError] = useState('')
  const [llmProbing, setLlmProbing] = useState(false)
  const [llmProbe, setLlmProbe] = useState<LlmProbeResult | null>(null)

  const errorText = (error: unknown, fallback: string) =>
    error instanceof Error && error.message ? error.message : fallback

  async function probeLlm() {
    setLlmProbing(true)
    try {
      setLlmProbe(await testLlmConnection())
    } catch (error) {
      showToast(errorText(error, t('settings.connection.llmProbeFailed')))
    } finally {
      setLlmProbing(false)
    }
  }

  function updateManagedPath(field: 'userDir' | 'inputDir' | 'outputDir' | 'tempDir', value: string) {
    setDraft((current) => {
      const managed: ComfyEngineManagedConfig = { ...current.managed }
      managed[field] = value
      return { ...current, managed }
    })
  }

  function cloneConfig(config: ComfyEngineConfig): ComfyEngineConfig {
    return normalizeComfyEngineConfig(config)
  }

  function updateDraft(patch: Partial<ComfyEngineConfig>) {
    setDraft((current) => ({ ...current, ...patch }))
  }

  function updateManaged(patch: Partial<ComfyEngineConfig['managed']>) {
    setDraft((current) => ({ ...current, managed: { ...current.managed, ...patch } }))
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const config = engineConfigStore.get() ?? (await loadEngineConfig())
        if (cancelled) return
        setDraft(cloneConfig(config))
        setEndpointError('')
      } catch (error) {
        if (!cancelled) showToast(errorText(error, t('settings.connection.loadFailed')))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  function chooseMode(mode: ComfyEngineConfig['mode']) {
    updateDraft({ mode })
    setEndpointError('')
  }

  function validate(config: ComfyEngineConfig): ComfyEngineConfig | null {
    if (config.mode === 'attach') {
      const normalized = normalizeComfyEndpoint(config.attachEndpoint)
      if (normalized === null) {
        setEndpointError(t('settings.connection.error'))
        return null
      }
      setEndpointError('')
      return { ...config, attachEndpoint: normalized || '' }
    }
    return config
  }

  async function saveConfig(notify = true): Promise<ComfyEngineConfig | null> {
    const validated = validate(draft)
    if (!validated) return null
    setDraft(validated)
    setSaving(true)
    try {
      const result = await saveEngine(validated)
      setDraft(cloneConfig(result.config))
      if (notify) {
        showToast(
          result.restartRequired
            ? t('settings.connection.restartRequired')
            : t('settings.connection.saved'),
        )
      }
      return result.config
    } catch (error) {
      showToast(errorText(error, t('settings.connection.saveFailed')))
      return null
    } finally {
      setSaving(false)
    }
  }

  async function saveOnly() {
    await saveConfig()
  }

  async function start() {
    if (isManaged && !draft.managed.installPath.trim()) {
      showToast(t('settings.connection.installRequired'))
      return
    }
    setStarting(true)
    try {
      const saved = await saveConfig(false)
      if (!saved) return
      const current = engineStateStore.get()
      if (current.owner === 'managed' && current.phase === 'online') {
        showToast(t('settings.connection.restartRequired'))
        return
      }
      await startEngine()
      showToast(t('settings.connection.started'))
    } catch (error) {
      showToast(errorText(error, t('settings.connection.startFailed')))
    } finally {
      setStarting(false)
    }
  }

  async function stop() {
    setStopping(true)
    try {
      await stopEngine()
      showToast(t('settings.connection.stopped'))
    } catch (error) {
      showToast(errorText(error, t('settings.connection.stopFailed')))
    } finally {
      setStopping(false)
    }
  }

  async function probeNow() {
    if (probing) return
    setProbing(true)
    try {
      const online = await probeEngine()
      showToast(
        online
          ? t('workspace.toasts.linkOnline', {
              endpoint: engineStateStore.get().endpoint.replace(/^https?:\/\//, ''),
            })
          : t('workspace.toasts.linkOffline'),
      )
    } finally {
      setProbing(false)
    }
  }

  async function browse(kind: ComfyEnginePickKind, apply: (path: string) => void) {
    if (pathBusy) return
    setPathBusy(kind)
    try {
      const picked = await pickEnginePath(kind)
      if (picked) apply(picked)
    } catch (error) {
      showToast(errorText(error, t('settings.connection.pickFailed')))
    } finally {
      setPathBusy(null)
    }
  }

  function browseInstall() {
    void browse('directory', (path) => updateManaged({ installPath: path }))
  }

  function browsePython() {
    void browse('python', (path) => updateManaged({ pythonPath: path }))
  }

  function browseMain() {
    void browse('main', (path) => updateManaged({ mainPath: path }))
  }

  function browseDir(field: 'userDir' | 'inputDir' | 'outputDir' | 'tempDir') {
    void browse('directory', (path) => updateManaged({ [field]: path }))
  }

  async function addModelDir() {
    if (pathBusy) return
    setPathBusy('directory')
    try {
      const picked = await pickEnginePath('directory')
      if (!picked) return
      setDraft((current) => {
        const exists = current.managed.modelDirs.some(
          (item) => item.toLowerCase() === picked.toLowerCase(),
        )
        if (exists) return current
        return {
          ...current,
          managed: { ...current.managed, modelDirs: [...current.managed.modelDirs, picked] },
        }
      })
    } catch (error) {
      showToast(errorText(error, t('settings.connection.pickFailed')))
    } finally {
      setPathBusy(null)
    }
  }

  function removeModelDir(index: number) {
    setDraft((current) => ({
      ...current,
      managed: {
        ...current.managed,
        modelDirs: current.managed.modelDirs.filter((_, itemIndex) => itemIndex !== index),
      },
    }))
  }

  function toggleAutoStart() {
    setDraft((current) => ({
      ...current,
      managed: { ...current.managed, autoStart: !current.managed.autoStart },
    }))
  }

  const isManaged = draft.mode === 'managed'
  const phase = engine.phase
  const isBusy = starting || stopping || phase === 'starting' || phase === 'stopping'
  const canStop = engine.owner === 'managed' && (phase === 'online' || phase === 'starting')
  const phaseLabel = t(`settings.connection.phase.${phase}`)
  const phaseTone = phase === 'online' ? 'is-online' : phase === 'error' ? 'is-error' : ''

  return (
    <section
      className="settings-page"
      aria-label={t('settings.connection.aria')}
      aria-busy={loading}
      style={style}
    >
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.connection.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.connection.title')}</h1>
        <p>{t('settings.connection.desc')}</p>
      </header>

      <div className="settings-card settings-engine">
        <span className="settings-engine-icon" aria-hidden="true">
          <svg className="icon">
            <use href="#i-cpu" />
          </svg>
        </span>
        <div className="settings-engine-copy">
          <b>
            {t('settings.connection.local')}{' '}
            <em className={phaseTone || undefined}>{phaseLabel}</em>
          </b>
          <small>
            <code>{engine.endpoint}</code> · {engine.message || t('settings.connection.directHint')}
          </small>
        </div>
        <span className="settings-engine-latency">
          <b>{engine.latencyMs > 0 ? engine.latencyMs : '—'}</b>
          <small>{t('settings.connection.latency')}</small>
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={probing || isBusy}
          onClick={() => void probeNow()}
        >
          <svg className="icon">
            <use href="#i-refresh" />
          </svg>
          {t('settings.connection.probe')}
        </button>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.connection.mode')}</h2>
          <span>{t('settings.connection.modeMono')}</span>
        </div>
        <div className="settings-card engine-mode-cards">
          <button
            type="button"
            className={`engine-mode-option${draft.mode === 'attach' ? ' is-active' : ''}`}
            aria-pressed={draft.mode === 'attach'}
            onClick={() => chooseMode('attach')}
          >
            <b>{t('settings.connection.modeAttach')}</b>
            <small>{t('settings.connection.modeAttachDesc')}</small>
          </button>
          <button
            type="button"
            className={`engine-mode-option${draft.mode === 'managed' ? ' is-active' : ''}`}
            aria-pressed={draft.mode === 'managed'}
            onClick={() => chooseMode('managed')}
          >
            <b>{t('settings.connection.modeManaged')}</b>
            <small>{t('settings.connection.modeManagedDesc')}</small>
          </button>
        </div>
      </div>

      {!isManaged && (
        <div className="settings-section">
          <div className="settings-section-head">
            <h2>{t('settings.connection.endpoint')}</h2>
            <span>{t('settings.connection.endpointMono')}</span>
          </div>
          <div className="settings-card">
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="settingsEndpoint">
                {t('settings.connection.endpointLabel')}
              </label>
              <div className="settings-input-shell ui-control">
                <span className="ui-control__affix" aria-hidden="true">
                  <svg className="icon">
                    <use href="#i-link" />
                  </svg>
                </span>
                <input
                  id="settingsEndpoint"
                  value={draft.attachEndpoint}
                  className="ui-control__input"
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('settings.connection.endpointPlaceholder')}
                  onChange={(event) => updateDraft({ attachEndpoint: event.target.value })}
                />
                <button
                  type="button"
                  className="settings-inline"
                  onClick={() => updateDraft({ attachEndpoint: '' })}
                >
                  {t('settings.connection.reset')}
                </button>
              </div>
              <p className="settings-field-hint">{t('settings.connection.hint')}</p>
              {endpointError && (
                <p className="settings-field-error" role="alert">
                  {endpointError}
                </p>
              )}
              <div className="settings-field-actions">
                <span className="settings-default">
                  {t('settings.connection.default')} <code>http://127.0.0.1:8188</code>
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={saving || isBusy}
                  onClick={() => void start()}
                >
                  <svg className="icon">
                    <use href="#i-refresh" />
                  </svg>
                  {t('settings.connection.saveAndProbe')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isManaged && (
        <>
          <div className="settings-section">
            <div className="settings-section-head">
              <h2>{t('settings.connection.managedTitle')}</h2>
              <span>{t('settings.connection.managedMono')}</span>
            </div>
            <div className="settings-card">
              <div className="settings-field">
                <label className="settings-field-label" htmlFor="engineInstallPath">
                  {t('settings.connection.installPath')}
                </label>
                <div className="settings-input-shell ui-control">
                  <span className="ui-control__affix" aria-hidden="true">
                    <svg className="icon">
                      <use href="#i-folder" />
                    </svg>
                  </span>
                  <input
                    id="engineInstallPath"
                    value={draft.managed.installPath}
                    className="ui-control__input"
                    type="text"
                    spellCheck={false}
                    placeholder={t('settings.connection.installPathPlaceholder')}
                    onChange={(event) => updateManaged({ installPath: event.target.value })}
                  />
                  <button
                    type="button"
                    className="settings-inline"
                    disabled={pathBusy !== null}
                    onClick={browseInstall}
                  >
                    {t('settings.connection.choose')}
                  </button>
                </div>
                <p className="settings-field-hint">{t('settings.connection.installPathHint')}</p>
              </div>

              <div className="settings-field">
                <label className="settings-field-label" htmlFor="enginePythonPath">
                  {t('settings.connection.pythonPath')}
                </label>
                <div className="settings-input-shell ui-control">
                  <span className="ui-control__affix" aria-hidden="true">
                    <svg className="icon">
                      <use href="#i-cpu" />
                    </svg>
                  </span>
                  <input
                    id="enginePythonPath"
                    value={draft.managed.pythonPath}
                    className="ui-control__input"
                    type="text"
                    spellCheck={false}
                    placeholder={t('settings.connection.auto')}
                    onChange={(event) => updateManaged({ pythonPath: event.target.value })}
                  />
                  <button
                    type="button"
                    className="settings-inline"
                    disabled={pathBusy !== null}
                    onClick={browsePython}
                  >
                    {t('settings.connection.choose')}
                  </button>
                </div>
                <p className="settings-field-hint">{t('settings.connection.pythonPathHint')}</p>
              </div>

              <div className="settings-field">
                <label className="settings-field-label" htmlFor="engineMainPath">
                  {t('settings.connection.mainPath')}
                </label>
                <div className="settings-input-shell ui-control">
                  <span className="ui-control__affix" aria-hidden="true">
                    <svg className="icon">
                      <use href="#i-file" />
                    </svg>
                  </span>
                  <input
                    id="engineMainPath"
                    value={draft.managed.mainPath}
                    className="ui-control__input"
                    type="text"
                    spellCheck={false}
                    placeholder={t('settings.connection.auto')}
                    onChange={(event) => updateManaged({ mainPath: event.target.value })}
                  />
                  <button
                    type="button"
                    className="settings-inline"
                    disabled={pathBusy !== null}
                    onClick={browseMain}
                  >
                    {t('settings.connection.choose')}
                  </button>
                </div>
                <p className="settings-field-hint">{t('settings.connection.mainPathHint')}</p>
              </div>

              <div className="settings-field">
                <label className="settings-field-label" htmlFor="enginePort">
                  {t('settings.connection.port')}
                </label>
                <div className="settings-input-shell ui-control">
                  <span className="ui-control__affix" aria-hidden="true">
                    <svg className="icon">
                      <use href="#i-link" />
                    </svg>
                  </span>
                  <input
                    id="enginePort"
                    value={draft.managed.port === 0 ? '' : draft.managed.port}
                    className="ui-control__input"
                    type="number"
                    min={1}
                    max={65535}
                    inputMode="numeric"
                    onChange={(event) =>
                      updateManaged({ port: event.target.value === '' ? 0 : Number(event.target.value) })
                    }
                  />
                </div>
                <p className="settings-field-hint">{t('settings.connection.portHint')}</p>
              </div>

              <div className="settings-row">
                <div className="settings-row-copy">
                  <b>{t('settings.connection.autoStart')}</b>
                  <small>{t('settings.connection.autoStartDesc')}</small>
                </div>
                <UiSwitch
                  checked={draft.managed.autoStart}
                  onCheckedChange={() => toggleAutoStart()}
                  label={t('settings.connection.autoStart')}
                />
              </div>
            </div>
          </div>

          <div className="settings-section">
            <div className="settings-section-head">
              <h2>{t('settings.connection.modelDirs')}</h2>
              <span>{t('settings.connection.modelDirsMono')}</span>
            </div>
            <div className="settings-card settings-model-dirs">
              {draft.managed.modelDirs.length === 0 && (
                <div className="settings-row">
                  <div className="settings-row-copy">
                    <b>{t('settings.connection.noModelDirs')}</b>
                  </div>
                </div>
              )}
              {draft.managed.modelDirs.map((dir, index) => (
                <div key={dir + index} className="engine-dir-row">
                  <code title={dir}>{dir}</code>
                  <button
                    type="button"
                    className="settings-inline"
                    onClick={() => removeModelDir(index)}
                  >
                    {t('settings.connection.remove')}
                  </button>
                </div>
              ))}
              <div className="settings-field-actions">
                <span className="settings-field-hint">{t('settings.connection.modelDirsHint')}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={pathBusy !== null}
                  onClick={() => void addModelDir()}
                >
                  <svg className="icon">
                    <use href="#i-plus" />
                  </svg>
                  {t('settings.connection.addModelDir')}
                </button>
              </div>
            </div>
          </div>

          <div className="settings-section">
            <details className="settings-advanced">
              <summary>{t('settings.connection.advanced')}</summary>
              <div className="settings-card">
                {pathFields.map((field) => (
                  <div key={field} className="settings-field">
                    <label className="settings-field-label" htmlFor={`engine-${field}`}>
                      {t(`settings.connection.${field}`)}
                    </label>
                    <div className="settings-input-shell ui-control">
                      <span className="ui-control__affix" aria-hidden="true">
                        <svg className="icon">
                          <use href="#i-folder" />
                        </svg>
                      </span>
                      <input
                        id={`engine-${field}`}
                        value={draft.managed[field]}
                        className="ui-control__input"
                        type="text"
                        spellCheck={false}
                        placeholder={t('settings.connection.auto')}
                        onChange={(event) => updateManagedPath(field, event.target.value)}
                      />
                      <button
                        type="button"
                        className="settings-inline"
                        disabled={pathBusy !== null}
                        onClick={() => browseDir(field)}
                      >
                        {t('settings.connection.choose')}
                      </button>
                    </div>
                  </div>
                ))}
                <div className="settings-field">
                  <label className="settings-field-label" htmlFor="engineCors">
                    {t('settings.connection.corsOrigin')}
                  </label>
                  <div className="settings-input-shell ui-control">
                    <span className="ui-control__affix" aria-hidden="true">
                      <svg className="icon">
                        <use href="#i-link" />
                      </svg>
                    </span>
                    <input
                      id="engineCors"
                      value={draft.managed.corsOrigin}
                      className="ui-control__input"
                      type="text"
                      spellCheck={false}
                      placeholder={t('settings.connection.corsPlaceholder')}
                      onChange={(event) => updateManaged({ corsOrigin: event.target.value })}
                    />
                  </div>
                  <p className="settings-field-hint">{t('settings.connection.corsHint')}</p>
                </div>
                <div className="settings-field">
                  <label className="settings-field-label" htmlFor="engineExtraArgs">
                    {t('settings.connection.extraArgs')}
                  </label>
                  <textarea
                    id="engineExtraArgs"
                    value={draft.managed.extraArgs}
                    className="ui-control engine-extra-args"
                    rows={3}
                    spellCheck={false}
                    placeholder={t('settings.connection.extraArgsPlaceholder')}
                    onChange={(event) => updateManaged({ extraArgs: event.target.value })}
                  ></textarea>
                  <p className="settings-field-hint">{t('settings.connection.extraArgsHint')}</p>
                </div>
              </div>
            </details>
          </div>

          <div className="settings-section">
            <div className="settings-card settings-engine-actions">
              <div className="settings-row-copy">
                <b>{t('settings.connection.managedStatus')}</b>
                <small>
                  {phaseLabel}
                  {engine.pid ? <> · PID {engine.pid}</> : null}
                </small>
              </div>
              <div className="settings-field-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={saving || isBusy}
                  onClick={() => void saveOnly()}
                >
                  {t('settings.connection.saveConfig')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={starting || saving || phase === 'starting' || phase === 'online'}
                  onClick={() => void start()}
                >
                  <svg className="icon">
                    <use href="#i-play" />
                  </svg>
                  {starting ? t('settings.connection.starting') : t('settings.connection.start')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={stopping || !canStop}
                  onClick={() => void stop()}
                >
                  {stopping ? t('settings.connection.stopping') : t('settings.connection.stop')}
                </button>
              </div>
            </div>
            {engine.logTail && (
              <details className="settings-advanced engine-log-details">
                <summary>{t('settings.connection.logTail')}</summary>
                <pre className="engine-log">{engine.logTail}</pre>
              </details>
            )}
          </div>
        </>
      )}


      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.connection.llmTitle')}</h2>
          <span>{t('settings.connection.llmMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.connection.llmModel')}</b>
              <small>{t('settings.connection.llmDesc')}</small>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={llmProbing}
              onClick={() => void probeLlm()}
            >
              <svg className="icon">
                <use href="#i-refresh" />
              </svg>
              {llmProbing ? t('settings.connection.checking') : t('settings.connection.llmProbe')}
            </button>
          </div>
          {llmProbe && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>
                  {llmProbe.ok
                    ? t('settings.connection.llmOnline', { latency: llmProbe.latencyMs })
                    : llmProbe.error?.code === 'not_configured'
                      ? t('settings.connection.llmUnconfigured')
                      : t('settings.connection.llmOffline')}
                </b>
                <small>
                  {llmProbe.error
                    ? `${llmProbe.error.code} · ${llmProbe.error.message}`
                    : `${llmProbe.model ?? '—'} · ${llmProbe.sample ?? ''}`}
                </small>
              </div>
              <span className={`settings-badge ${llmProbe.ok ? 'is-accent' : 'is-muted'}`}>
                {llmProbe.ok ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.connection.channels')}</h2>
          <span>{t('settings.connection.channelsMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.connection.local')}</b>
              <small>{t('settings.connection.localDesc')}</small>
            </div>
            <span className="settings-badge is-accent">{t('settings.connection.current')}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.connection.cloud')}</b>
              <small>{t('settings.connection.cloudDesc')}</small>
            </div>
            <button
              type="button"
              className="settings-badge is-muted"
              onClick={() => showToast(t('settings.connection.cloudToast'))}
            >
              {t('settings.connection.cloudMuted')}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}