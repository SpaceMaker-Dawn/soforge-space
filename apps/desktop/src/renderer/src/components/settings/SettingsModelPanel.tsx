import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { UiSelect } from '@spaceforge/react-ui'
import type { UiSelectOption, UiSelectValue } from '@spaceforge/react-ui'
import { normalizeModelBaseUrl } from '@desktop/shared/ipc'
import type {
  LlmProbeResult,
  ModelConnectionInput,
  ModelConnectionPublic,
} from '@desktop/shared/ipc'
import {
  CUSTOM_PROVIDER_ID,
  MODEL_PROVIDER_PRESETS,
  matchModelPreset,
} from '@desktop/shared/model-presets'
import {
  matchModelBrand,
  modelDisplayName,
  presetBrand,
} from '@desktop/shared/model-brand'
import { ModelBrandIcon } from '@/components/ModelBrandIcon'
import { useI18n } from '@/i18n'
import { showToast } from '@/services/toast'
import {
  activateModel,
  deleteModel,
  ensureModelsLoaded,
  probeModel,
  saveModel,
  useModels,
} from '@/services/models'

export interface SettingsModelPanelProps {
  style?: CSSProperties
}

interface ModelDraft {
  id?: string
  name: string
  provider: string
  baseUrl: string
  model: string
  apiKey: string
  clearKey: boolean
  hasKey: boolean
}

function emptyDraft(): ModelDraft {
  return {
    name: '',
    provider: CUSTOM_PROVIDER_ID,
    baseUrl: '',
    model: '',
    apiKey: '',
    clearKey: false,
    hasKey: false,
  }
}

function draftOf(connection: ModelConnectionPublic): ModelDraft {
  return {
    id: connection.id,
    name: connection.name,
    provider: matchModelPreset(connection.baseUrl),
    baseUrl: connection.baseUrl,
    model: connection.model,
    apiKey: '',
    clearKey: false,
    hasKey: connection.hasKey,
  }
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function SettingsModelPanel({ style }: SettingsModelPanelProps) {
  const { t } = useI18n()
  const snapshot = useModels()
  const bridgeReady = snapshot.status === 'ready'
  const effective = snapshot.state.effective

  const [draft, setDraft] = useState<ModelDraft | null>(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [probingEffective, setProbingEffective] = useState(false)
  const [effectiveProbe, setEffectiveProbe] = useState<LlmProbeResult | null>(null)
  const [probingId, setProbingId] = useState<string | null>(null)
  const [probes, setProbes] = useState<Record<string, LlmProbeResult>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    void ensureModelsLoaded()
  }, [])

  const providerOptions: UiSelectOption[] = useMemo(
    () => [
      ...MODEL_PROVIDER_PRESETS.map((preset) => ({
        value: preset.id,
        label: (
          <span className="model-option-label">
            <ModelBrandIcon brand={presetBrand(preset.id)} />
            <span>{preset.label}</span>
          </span>
        ),
        description: preset.baseUrl,
      })),
      {
        value: CUSTOM_PROVIDER_ID,
        label: (
          <span className="model-option-label">
            <ModelBrandIcon brand="generic" />
            <span>{t('settings.model.providerCustom')}</span>
          </span>
        ),
        description: t('settings.model.providerCustomHint'),
      },
    ],
    [t],
  )

  const sourceLabel =
    effective.source === 'user'
      ? effective.connectionName || t('settings.model.effectiveUser')
      : effective.source === 'config'
        ? t('settings.model.effectiveConfig')
        : t('settings.model.effectiveNone')

  async function probeEffective() {
    if (probingEffective) return
    setProbingEffective(true)
    try {
      setEffectiveProbe(await probeModel({}))
    } catch (error) {
      showToast(errorText(error, t('settings.model.probeFailed')))
    } finally {
      setProbingEffective(false)
    }
  }

  async function testConnection(id: string) {
    if (probingId) return
    setProbingId(id)
    try {
      const result = await probeModel({ id })
      setProbes((current) => ({ ...current, [id]: result }))
    } catch (error) {
      showToast(errorText(error, t('settings.model.testFailed')))
    } finally {
      setProbingId(null)
    }
  }

  async function activate(id: string) {
    if (busyId) return
    setBusyId(id)
    try {
      await activateModel(id)
      showToast(t('settings.model.activated'))
    } catch (error) {
      showToast(errorText(error, t('settings.model.activateFailed')))
    } finally {
      setBusyId(null)
    }
  }

  async function remove(connection: ModelConnectionPublic) {
    if (busyId) return
    if (!window.confirm(t('settings.model.deleteConfirm', { name: connection.name }))) return
    setBusyId(connection.id)
    try {
      await deleteModel(connection.id)
      if (draft?.id === connection.id) closeForm()
      showToast(t('settings.model.deleted'))
    } catch (error) {
      showToast(errorText(error, t('settings.model.deleteFailed')))
    } finally {
      setBusyId(null)
    }
  }

  function openAdd() {
    setFormError('')
    setDraft(emptyDraft())
  }

  function openEdit(connection: ModelConnectionPublic) {
    setFormError('')
    setDraft(draftOf(connection))
  }

  function closeForm() {
    setDraft(null)
    setFormError('')
  }

  function patchDraft(patch: Partial<ModelDraft>) {
    setFormError('')
    setDraft((current) => (current ? { ...current, ...patch } : current))
  }

  function chooseProvider(next: UiSelectValue) {
    if (typeof next !== 'string') return
    const preset = MODEL_PROVIDER_PRESETS.find((item) => item.id === next)
    if (!preset) {
      patchDraft({ provider: CUSTOM_PROVIDER_ID })
      return
    }
    patchDraft({ provider: preset.id, baseUrl: preset.baseUrl, model: preset.model })
  }

  function validate(current: ModelDraft): ModelConnectionInput | null {
    const name = current.name.trim()
    const model = current.model.trim()
    if (name.length > 60) {
      setFormError(t('settings.model.errorName'))
      return null
    }
    if (!model || model.length > 200) {
      setFormError(t('settings.model.errorModel'))
      return null
    }
    const baseUrl = normalizeModelBaseUrl(current.baseUrl)
    if (baseUrl === null) {
      setFormError(t('settings.model.errorBaseUrl'))
      return null
    }
    return {
      ...(current.id ? { id: current.id } : {}),
      name: name || model,
      protocol: 'openai-compatible',
      baseUrl,
      model,
      ...(current.apiKey.trim() ? { apiKey: current.apiKey.trim() } : {}),
      ...(current.clearKey ? { clearKey: true } : {}),
    }
  }

  async function saveDraft(andTest: boolean) {
    if (!draft || saving) return
    const input = validate(draft)
    if (!input) return
    setSaving(true)
    try {
      const state = await saveModel(input)
      const saved = state.connections.find((item) => item.id === input.id) ??
        state.connections[state.connections.length - 1]
      closeForm()
      showToast(t('settings.model.saved'))
      if (andTest && saved) void testConnection(saved.id)
    } catch (error) {
      const message = errorText(error, t('settings.model.saveFailed'))
      showToast(
        message.includes('最多') ? t('settings.model.maxReached') : message,
      )
    } finally {
      setSaving(false)
    }
  }

  const canAdd =
    bridgeReady && snapshot.state.connections.length < 20

  return (
    <section className="settings-page" aria-label={t('settings.model.aria')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.model.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.model.title')}</h1>
        <p>{t('settings.model.desc')}</p>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.model.effectiveTitle')}</h2>
          <span>{t('settings.model.effectiveMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>
                {effective.model ? (
                  <span className="model-inline">
                    <ModelBrandIcon brand={matchModelBrand(effective.model)} />
                    {modelDisplayName(effective.model)}
                  </span>
                ) : (
                  t('settings.model.unset')
                )}{' '}
                <span
                  className={`settings-badge ${effective.source === 'none' ? 'is-muted' : 'is-accent'}`}
                >
                  {sourceLabel}
                </span>
              </b>
              <small>{t('settings.model.effectiveHint')}</small>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={probingEffective}
              onClick={() => void probeEffective()}
            >
              <svg className="icon">
                <use href="#i-refresh" />
              </svg>
              {probingEffective ? t('settings.model.checking') : t('settings.model.probeEffective')}
            </button>
          </div>
          {effectiveProbe && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>
                  {effectiveProbe.ok
                    ? t('settings.model.online', { latency: effectiveProbe.latencyMs })
                    : effectiveProbe.error?.code === 'not_configured'
                      ? t('settings.model.unconfigured')
                      : t('settings.model.offline')}
                </b>
                <small>
                  {effectiveProbe.error
                    ? `${effectiveProbe.error.code} · ${effectiveProbe.error.message}`
                    : `${modelDisplayName(effectiveProbe.model) || '—'} · ${effectiveProbe.sample ?? ''}`}
                </small>
              </div>
              <span className={`settings-badge ${effectiveProbe.ok ? 'is-accent' : 'is-muted'}`}>
                {effectiveProbe.ok ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.model.connectionsTitle')}</h2>
          <span>{t('settings.model.connectionsMono')}</span>
        </div>
        <p className="settings-field-hint">{t('settings.model.connectionsDesc')}</p>
        <div className="settings-card">
          {snapshot.status === 'loading' && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.model.loading')}</b>
              </div>
            </div>
          )}
          {snapshot.status === 'error' && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.model.loadFailed')}</b>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void ensureModelsLoaded(true)}
              >
                {t('settings.model.retry')}
              </button>
            </div>
          )}
          {snapshot.status === 'unavailable' && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.model.emptyBridge')}</b>
              </div>
            </div>
          )}
          {bridgeReady && snapshot.state.connections.length === 0 && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.model.empty')}</b>
                <small>{t('settings.model.emptyHint')}</small>
              </div>
            </div>
          )}
          {snapshot.state.connections.map((connection) => {
            const active = snapshot.state.activeId === connection.id
            const probe = probes[connection.id]
            const testing = probingId === connection.id
            return (
              <div key={connection.id} className="settings-row">
                <div className="settings-row-copy">
                  <b>
                    <span className="model-inline">
                      <ModelBrandIcon
                        brand={matchModelBrand(connection.model, connection.baseUrl)}
                      />
                      <span title={connection.model}>{connection.name}</span>
                    </span>{' '}
                    {active && (
                      <span className="settings-badge is-accent">{t('settings.model.active')}</span>
                    )}
                    <span className="settings-badge is-muted">
                      {connection.hasKey ? t('settings.model.hasKey') : t('settings.model.noKey')}
                    </span>
                  </b>
                  <small>
                    <code>{connection.model}</code> · <code>{connection.baseUrl}</code>
                  </small>
                  {probe && (
                    <small>
                      {probe.ok
                        ? t('settings.model.online', { latency: probe.latencyMs })
                        : probe.error?.code === 'not_configured'
                          ? t('settings.model.unconfigured')
                          : `${t('settings.model.probeOffline')} · ${probe.error?.code ?? 'unknown'}`}
                    </small>
                  )}
                </div>
                <div className="settings-field-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={testing}
                    onClick={() => void testConnection(connection.id)}
                  >
                    {testing ? t('settings.model.testing') : t('settings.model.test')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={active || busyId === connection.id}
                    onClick={() => void activate(connection.id)}
                  >
                    {t('settings.model.activate')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === connection.id}
                    onClick={() => openEdit(connection)}
                  >
                    {t('settings.model.edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === connection.id}
                    onClick={() => void remove(connection)}
                  >
                    {t('settings.model.delete')}
                  </button>
                </div>
              </div>
            )
          })}
          {bridgeReady && !snapshot.state.persisted && (
            <div className="settings-row">
              <div className="settings-row-copy">
                <small>{t('settings.model.persistedOff')}</small>
              </div>
            </div>
          )}
          {bridgeReady && (
            <div className="settings-field-actions">
              <span className="settings-field-hint">
                {canAdd ? t('settings.model.addHint') : t('settings.model.maxReached')}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!canAdd || draft !== null}
                onClick={openAdd}
              >
                <svg className="icon">
                  <use href="#i-plus" />
                </svg>
                {t('settings.model.add')}
              </button>
            </div>
          )}
        </div>
      </div>

      {draft && (
        <div className="settings-section">
          <div className="settings-section-head">
            <h2>
              {draft.id ? t('settings.model.formEditTitle') : t('settings.model.formAddTitle')}
            </h2>
            <span>OPENAI COMPATIBLE</span>
          </div>
          <div className="settings-card">
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="modelProvider">
                {t('settings.model.provider')}
              </label>
              <UiSelect
                id="modelProvider"
                options={providerOptions}
                value={draft.provider}
                searchable
                onValueChange={chooseProvider}
              />
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="modelName">
                {t('settings.model.name')}
              </label>
              <div className="settings-input-shell ui-control">
                <input
                  id="modelName"
                  value={draft.name}
                  className="ui-control__input"
                  type="text"
                  maxLength={60}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('settings.model.namePlaceholder')}
                  onChange={(event) => patchDraft({ name: event.target.value })}
                />
              </div>
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="modelBaseUrl">
                {t('settings.model.baseUrl')}
              </label>
              <div className="settings-input-shell ui-control">
                <span className="ui-control__affix" aria-hidden="true">
                  <svg className="icon">
                    <use href="#i-link" />
                  </svg>
                </span>
                <input
                  id="modelBaseUrl"
                  value={draft.baseUrl}
                  className="ui-control__input"
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('settings.model.baseUrlPlaceholder')}
                  onChange={(event) => {
                    patchDraft({
                      baseUrl: event.target.value,
                      provider: matchModelPreset(event.target.value),
                    })
                  }}
                />
              </div>
              <p className="settings-field-hint">{t('settings.model.baseUrlHint')}</p>
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="modelId">
                {t('settings.model.modelId')}
              </label>
              <div className="settings-input-shell ui-control">
                <input
                  id="modelId"
                  value={draft.model}
                  className="ui-control__input"
                  type="text"
                  maxLength={200}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('settings.model.modelPlaceholder')}
                  onChange={(event) => patchDraft({ model: event.target.value })}
                />
              </div>
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="modelApiKey">
                {t('settings.model.apiKey')}
              </label>
              <div className="settings-input-shell ui-control">
                <input
                  id="modelApiKey"
                  value={draft.apiKey}
                  className="ui-control__input"
                  type="password"
                  spellCheck={false}
                  autoComplete="new-password"
                  placeholder={
                    draft.hasKey
                      ? t('settings.model.apiKeyKeep')
                      : t('settings.model.apiKeyNew')
                  }
                  onChange={(event) => patchDraft({ apiKey: event.target.value })}
                />
              </div>
              <p className="settings-field-hint">{t('settings.model.apiKeyHint')}</p>
              {draft.hasKey && (
                <label className="settings-field-hint">
                  <input
                    type="checkbox"
                    checked={draft.clearKey}
                    onChange={(event) =>
                      patchDraft({ clearKey: event.target.checked })
                    }
                  />{' '}
                  {t('settings.model.clearKey')}
                </label>
              )}
            </div>

            {formError && (
              <p className="settings-field-error" role="alert">
                {formError}
              </p>
            )}

            <div className="settings-field-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={closeForm}
              >
                {t('settings.model.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={() => void saveDraft(false)}
              >
                {t('settings.model.save')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => void saveDraft(true)}
              >
                <svg className="icon">
                  <use href="#i-refresh" />
                </svg>
                {saving ? t('settings.model.saving') : t('settings.model.saveAndTest')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
