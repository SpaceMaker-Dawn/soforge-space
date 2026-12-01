import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { UiSelect, UiSwitch, type UiSelectOption, type UiSelectValue } from '@spaceforge/react-ui'
import { PROMPT_PRESET_CATEGORIES, type PromptPreset, type PromptPresetCategory } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'
import { authStore, useStore } from '@/runtime'
import {
  loadPromptPresets,
  removePromptPreset,
  resetPromptPresets,
  savePromptPreset,
  usePromptPresets,
} from '@/services/prompt-presets'
import { showToast } from '@/services/toast'

interface PresetDraft extends PromptPreset {
  triggersText: string
}

function toDraft(preset: PromptPreset): PresetDraft {
  return { ...preset, triggers: [...preset.triggers], triggersText: preset.triggers.join(', ') }
}

function parseTriggers(value: string): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const item of value.split(/[,，\n]/)) {
    const trigger = item.trim()
    const key = trigger.toLowerCase()
    if (!trigger || seen.has(key)) continue
    seen.add(key)
    next.push(trigger)
  }
  return next
}

function newPreset(): PresetDraft {
  return {
    id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    category: 'other',
    triggers: [],
    triggersText: '',
    prompt: '',
    negativePrompt: '',
    enabled: true,
    builtin: false,
    updatedAt: 0,
  }
}

export interface SettingsPromptPresetsPanelProps {
  style?: CSSProperties
}

/** 预设提示词管理：内置片段可编辑/停用，自定义片段可新增删除；智能体按触发词自动注入。 */
export function SettingsPromptPresetsPanel({ style }: SettingsPromptPresetsPanelProps) {
  const { t } = useI18n()
  const auth = useStore(authStore)
  const presets = usePromptPresets()
  const userId = auth.session?.user.id ?? ''
  const [selectedId, setSelectedId] = useState('')
  const [draft, setDraft] = useState<PresetDraft | null>(null)
  const [query, setQuery] = useState('')

  const categoryOptions = useMemo<UiSelectOption[]>(
    () =>
      PROMPT_PRESET_CATEGORIES.map((category) => ({
        value: category,
        label: t(`settings.promptPresets.categories.${category}`),
      })),
    [t],
  )

  useEffect(() => {
    if (!userId) {
      setSelectedId('')
      setDraft(null)
      return
    }
    const loaded = loadPromptPresets(userId)
    const next = loaded[0] ?? null
    setSelectedId(next?.id ?? '')
    setDraft(next ? toDraft(next) : null)
  }, [userId])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return presets
    return presets.filter((preset) =>
      `${preset.name} ${preset.id} ${preset.triggers.join(' ')} ${preset.prompt} ${preset.negativePrompt}`
        .toLowerCase()
        .includes(needle),
    )
  }, [presets, query])

  const savedPreset = useMemo(
    () => presets.find((preset) => preset.id === draft?.id) ?? null,
    [presets, draft?.id],
  )

  const dirty = useMemo(() => {
    if (!draft) return false
    const candidate = {
      ...draft,
      triggers: parseTriggers(draft.triggersText),
      name: draft.name.trim(),
      prompt: draft.prompt.trim(),
      negativePrompt: draft.negativePrompt.trim(),
    }
    if (!savedPreset) return true
    return JSON.stringify(candidate) !== JSON.stringify({ ...savedPreset, triggersText: savedPreset.triggers.join(', ') })
  }, [draft, savedPreset])

  function selectPreset(preset: PromptPreset) {
    setSelectedId(preset.id)
    setDraft(toDraft(preset))
  }

  function updateDraft(patch: Partial<PresetDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current))
  }

  function addPreset() {
    const next = newPreset()
    setSelectedId(next.id)
    setDraft(next)
  }

  function save() {
    if (!userId || !draft) return
    const triggers = parseTriggers(draft.triggersText)
    const name = draft.name.trim()
    const prompt = draft.prompt.trim()
    if (!name) {
      showToast(t('settings.promptPresets.nameRequired'))
      return
    }
    if (!triggers.length) {
      showToast(t('settings.promptPresets.triggersRequired'))
      return
    }
    if (!prompt) {
      showToast(t('settings.promptPresets.promptRequired'))
      return
    }
    try {
      const next = savePromptPreset(userId, {
        ...draft,
        name,
        prompt,
        negativePrompt: draft.negativePrompt.trim(),
        triggers,
      })
      const saved = next.find((preset) => preset.id === draft.id)
      if (saved) {
        setSelectedId(saved.id)
        setDraft(toDraft(saved))
      }
      showToast(t('settings.promptPresets.saved'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : t('settings.promptPresets.saveFailed'))
    }
  }

  function remove() {
    if (!userId || !draft || draft.builtin) return
    if (!window.confirm(t('settings.promptPresets.deleteConfirm', { name: draft.name || draft.id }))) return
    try {
      const next = removePromptPreset(userId, draft.id)
      const first = next[0] ?? null
      setSelectedId(first?.id ?? '')
      setDraft(first ? toDraft(first) : null)
      showToast(t('settings.promptPresets.deleted'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : t('settings.promptPresets.deleteFailed'))
    }
  }

  function reset() {
    if (!userId || !window.confirm(t('settings.promptPresets.resetConfirm'))) return
    const next = resetPromptPresets(userId)
    const first = next[0] ?? null
    setSelectedId(first?.id ?? '')
    setDraft(first ? toDraft(first) : null)
    showToast(t('settings.promptPresets.resetDone'))
  }

  function categoryLabel(category: PromptPresetCategory): string {
    return t(`settings.promptPresets.categories.${category}`)
  }

  return (
    <section className="settings-page settings-page-skills" aria-label={t('settings.promptPresets.aria')} style={style}>
      <div className="skills-layout">
        <aside className="skills-rail">
          <header className="skills-rail-head">
            <span className="settings-eyebrow">{t('settings.promptPresets.eyebrow')}</span>
            <div className="skills-rail-title">
              <h1 tabIndex={-1}>{t('settings.promptPresets.title')}</h1>
              <button type="button" className="btn btn-primary btn-sm" disabled={!userId} onClick={addPreset}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-plus" />
                </svg>
                {t('settings.promptPresets.add')}
              </button>
            </div>
            <p className="skills-rail-desc">{t('settings.promptPresets.desc')}</p>
            <div className="settings-input-shell ui-control skills-search">
              <span className="ui-control__affix" aria-hidden="true">
                <svg className="icon">
                  <use href="#i-search" />
                </svg>
              </span>
              <input
                value={query}
                className="ui-control__input"
                type="search"
                spellCheck={false}
                aria-label={t('settings.promptPresets.searchAria')}
                placeholder={t('settings.promptPresets.searchPlaceholder')}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </header>

          <div className="skills-groups">
            <div className="skills-group">
              <span className="skills-group-label">
                {t('settings.promptPresets.listGroup')}
                <em>{filtered.length}</em>
              </span>
              {filtered.map((preset) => (
                <div
                  key={preset.id}
                  className={`skills-item${selectedId === preset.id ? ' is-active' : ''}${preset.enabled ? '' : ' is-off'}`}
                >
                  <button type="button" className="skills-item-main" onClick={() => selectPreset(preset)}>
                    <span className="skills-item-icon" aria-hidden="true">
                      <svg className="icon">
                        <use href="#i-bookmark" />
                      </svg>
                    </span>
                    <span className="skills-item-copy">
                      <b>{preset.name}</b>
                      <small>
                        {categoryLabel(preset.category)} · {preset.triggers.join(' / ')}
                      </small>
                    </span>
                  </button>
                </div>
              ))}
              {filtered.length === 0 && <p className="skills-empty">{t('settings.promptPresets.empty')}</p>}
            </div>
          </div>

          <div className="prompt-presets-rail-actions">
            <button type="button" className="btn btn-ghost btn-sm" disabled={!userId} onClick={reset}>
              {t('settings.promptPresets.reset')}
            </button>
          </div>
          <p className="skills-rail-foot">{t('settings.promptPresets.listNote')}</p>
        </aside>

        {!userId ? (
          <div className="skills-detail skills-detail-empty">
            <svg className="icon" aria-hidden="true">
              <use href="#i-bookmark" />
            </svg>
            <b>{t('settings.promptPresets.loginRequired')}</b>
          </div>
        ) : draft ? (
          <div className="skills-detail">
            <header className="skills-detail-head">
              <span className="skills-detail-icon" aria-hidden="true">
                <svg className="icon">
                  <use href="#i-bookmark" />
                </svg>
              </span>
              <div className="skills-detail-copy">
                <div className="skills-detail-titleline">
                  <input
                    value={draft.name}
                    className="skills-name-input"
                    type="text"
                    maxLength={60}
                    spellCheck={false}
                    aria-label={t('settings.promptPresets.name')}
                    placeholder={t('settings.promptPresets.namePlaceholder')}
                    onChange={(event) => updateDraft({ name: event.target.value })}
                  />
                  <span className="settings-chip is-quiet">
                    {draft.builtin ? t('settings.promptPresets.builtin') : t('settings.promptPresets.custom')}
                  </span>
                </div>
                <p className="skills-detail-desc">{t('settings.promptPresets.editorDesc')}</p>
              </div>
              <div className="skills-detail-actions">
                <UiSwitch
                  checked={draft.enabled}
                  onCheckedChange={(enabled) => updateDraft({ enabled })}
                  label={t('settings.promptPresets.enabled')}
                />
                {!draft.builtin && (
                  <button
                    type="button"
                    className="icon-btn skills-delete"
                    aria-label={t('settings.promptPresets.delete')}
                    onClick={remove}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-trash" />
                    </svg>
                  </button>
                )}
              </div>
            </header>

            <div className="skills-detail-body">
              <div className="settings-section">
                <div className="settings-section-head">
                  <h2>{t('settings.promptPresets.rulesTitle')}</h2>
                  <span>{t('settings.promptPresets.rulesMono')}</span>
                </div>
                <div className="settings-card">
                  <div className="settings-field">
                    <label className="settings-field-label" htmlFor="prompt-preset-category">
                      {t('settings.promptPresets.category')}
                    </label>
                    <UiSelect
                      options={categoryOptions}
                      value={draft.category}
                      onValueChange={(value: UiSelectValue) => {
                        if (typeof value === 'string') updateDraft({ category: value as PromptPresetCategory })
                      }}
                    />
                  </div>
                  <div className="settings-field">
                    <label className="settings-field-label" htmlFor="prompt-preset-triggers">
                      {t('settings.promptPresets.triggers')}
                    </label>
                    <textarea
                      id="prompt-preset-triggers"
                      value={draft.triggersText}
                      className="settings-textarea"
                      rows={2}
                      spellCheck={false}
                      placeholder={t('settings.promptPresets.triggersPlaceholder')}
                      onChange={(event) => updateDraft({ triggersText: event.target.value })}
                    ></textarea>
                    <p className="settings-field-hint">{t('settings.promptPresets.triggersHint')}</p>
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-head">
                  <h2>{t('settings.promptPresets.promptTitle')}</h2>
                  <span>{t('settings.promptPresets.promptMono')}</span>
                </div>
                <div className="settings-card">
                  <div className="settings-field">
                    <label className="settings-field-label" htmlFor="prompt-preset-positive">
                      {t('settings.promptPresets.positive')}
                    </label>
                    <textarea
                      id="prompt-preset-positive"
                      value={draft.prompt}
                      className="settings-textarea"
                      rows={7}
                      spellCheck={false}
                      placeholder={t('settings.promptPresets.positivePlaceholder')}
                      onChange={(event) => updateDraft({ prompt: event.target.value })}
                    ></textarea>
                  </div>
                  <div className="settings-field">
                    <label className="settings-field-label" htmlFor="prompt-preset-negative">
                      {t('settings.promptPresets.negative')}
                    </label>
                    <textarea
                      id="prompt-preset-negative"
                      value={draft.negativePrompt}
                      className="settings-textarea"
                      rows={3}
                      spellCheck={false}
                      placeholder={t('settings.promptPresets.negativePlaceholder')}
                      onChange={(event) => updateDraft({ negativePrompt: event.target.value })}
                    ></textarea>
                  </div>
                </div>
                <p className="settings-note">{t('settings.promptPresets.promptHint')}</p>
              </div>
            </div>

            <footer className="skills-detail-foot">
              <span className="settings-default">
                {dirty ? t('settings.promptPresets.unsaved') : t('settings.promptPresets.savedHint')}
              </span>
              <div className="settings-skill-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!dirty}
                  onClick={() => {
                    if (savedPreset) selectPreset(savedPreset)
                    else {
                      const first = presets[0] ?? null
                      setSelectedId(first?.id ?? '')
                      setDraft(first ? toDraft(first) : null)
                    }
                  }}
                >
                  {t('settings.promptPresets.discard')}
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!dirty} onClick={save}>
                  {t('settings.promptPresets.save')}
                </button>
              </div>
            </footer>
          </div>
        ) : (
          <div className="skills-detail skills-detail-empty">
            <svg className="icon" aria-hidden="true">
              <use href="#i-bookmark" />
            </svg>
            <b>{t('settings.promptPresets.empty')}</b>
            <button type="button" className="btn btn-primary btn-sm" onClick={addPreset}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-plus" />
              </svg>
              {t('settings.promptPresets.add')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
