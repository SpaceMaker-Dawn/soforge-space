import { useEffect, useState, type ChangeEvent } from 'react'
import { UiModal, UiSelect } from '@spaceforge/react-ui'
import type { UiSelectValue } from '@spaceforge/react-ui'
import { submitWork, type SubmitWorkDto } from '@client-core/api/website'
import { showToast } from '@/services/toast'
import { useI18n } from '@/i18n'

interface SourceImage {
  src: string
  name?: string
  mimeType?: string
}

export interface ArchiveUploadModalProps {
  open: boolean
  sourceImages?: SourceImage[]
  onClose: () => void
  onSubmitted: () => void
}

interface UploadForm {
  name: string
  nameEn: string
  tagline: string
  categoryCode: string
  styleCode: string
  accessTier: 'free' | 'vip' | 'svip'
  tags: string
  description: string
}

const emptyForm = (): UploadForm => ({
  name: '',
  nameEn: '',
  tagline: '',
  categoryCode: 'character',
  styleCode: '',
  accessTier: 'free',
  tags: '',
  description: '',
})

export function ArchiveUploadModal({ open, sourceImages, onClose, onSubmitted }: ArchiveUploadModalProps) {
  const { t } = useI18n()

  const [form, setForm] = useState<UploadForm>(emptyForm)
  const [mainFile, setMainFile] = useState<File | null>(null)
  const [mainPreview, setMainPreview] = useState('')
  const [turnaroundFile, setTurnaroundFile] = useState<File | null>(null)
  const [turnaroundPreview, setTurnaroundPreview] = useState('')
  const [breakdownFile, setBreakdownFile] = useState<File | null>(null)
  const [breakdownPreview, setBreakdownPreview] = useState('')
  const [workflowFile, setWorkflowFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [prefilling, setPrefilling] = useState(false)

  const categoryOptions = ['character', 'weapon', 'monster'].map((code) => ({
    value: code,
    label: t(`upload.categories.${code}`),
  }))
  const styleOptions = [
    { value: '', label: t('upload.styles.any') },
    ...['cyber-oriental', 'biomech', 'hard-surface', 'fantasy'].map((code) => ({
      value: code,
      label: t(`upload.styles.${code}`),
    })),
  ]
  const accessOptions = [
    { value: 'free', label: t('upload.tiers.free') },
    { value: 'vip', label: t('upload.tiers.vip') },
    { value: 'svip', label: t('upload.tiers.svip') },
  ]

  // 下拉统一走 UiSelect；它只回报 string | number | null，这里按字段类型收口。
  function setCategory(value: UiSelectValue) {
    if (typeof value === 'string') updateForm({ categoryCode: value })
  }

  function setStyle(value: UiSelectValue) {
    if (typeof value === 'string') updateForm({ styleCode: value })
  }

  function setAccessTier(value: UiSelectValue) {
    if (value === 'free' || value === 'vip' || value === 'svip') updateForm({ accessTier: value })
  }

  function updateForm(patch: Partial<UploadForm>) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  function revokePreviews() {
    for (const url of [mainPreview, turnaroundPreview, breakdownPreview]) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  }

  function resetForm() {
    revokePreviews()
    setForm(emptyForm())
    setMainFile(null)
    setMainPreview('')
    setTurnaroundFile(null)
    setTurnaroundPreview('')
    setBreakdownFile(null)
    setBreakdownPreview('')
    setWorkflowFile(null)
    setSaving(false)
    setError('')
  }

  async function sourceToFile(image: SourceImage, fallback: string): Promise<File | null> {
    try {
      const response = await fetch(image.src, { cache: 'no-store' })
      if (!response.ok) return null
      const bytes = await response.arrayBuffer()
      const name = image.name || fallback
      return new File([bytes], name, { type: image.mimeType || 'image/png' })
    } catch {
      return null
    }
  }

  async function prefillFromSources() {
    const sources = sourceImages ?? []
    if (!sources.length) return
    setPrefilling(true)
    try {
      const [main, turnaround, breakdown] = sources.slice(0, 3)
      const mainResult = main ? await sourceToFile(main, 'main.png') : null
      if (mainResult) {
        setMainFile(mainResult)
        setMainPreview(URL.createObjectURL(mainResult))
      }
      const turnResult = turnaround ? await sourceToFile(turnaround, 'turnaround.png') : null
      if (turnResult) {
        setTurnaroundFile(turnResult)
        setTurnaroundPreview(URL.createObjectURL(turnResult))
      }
      const breakResult = breakdown ? await sourceToFile(breakdown, 'breakdown.png') : null
      if (breakResult) {
        setBreakdownFile(breakResult)
        setBreakdownPreview(URL.createObjectURL(breakResult))
      }
    } finally {
      setPrefilling(false)
    }
  }

  useEffect(() => {
    if (!open) return
    resetForm()
    void prefillFromSources()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function setFile(kind: 'main' | 'turnaround' | 'breakdown', file: File | undefined) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast(t('upload.dropHint'))
      return
    }
    if (kind === 'main') {
      if (mainPreview.startsWith('blob:')) URL.revokeObjectURL(mainPreview)
      setMainFile(file)
      setMainPreview(URL.createObjectURL(file))
    } else if (kind === 'turnaround') {
      if (turnaroundPreview.startsWith('blob:')) URL.revokeObjectURL(turnaroundPreview)
      setTurnaroundFile(file)
      setTurnaroundPreview(URL.createObjectURL(file))
    } else {
      if (breakdownPreview.startsWith('blob:')) URL.revokeObjectURL(breakdownPreview)
      setBreakdownFile(file)
      setBreakdownPreview(URL.createObjectURL(file))
    }
  }

  function onPick(kind: 'main' | 'turnaround' | 'breakdown', event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    setFile(kind, input.files?.[0])
    input.value = ''
  }

  function onWorkflowPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    setWorkflowFile(input.files?.[0] ?? null)
    input.value = ''
  }

  function close() {
    if (saving) return
    onClose()
  }

  async function submitForm() {
    if (saving) return
    if (!form.name.trim()) {
      setError(t('upload.needName'))
      return
    }
    if (!mainFile) {
      setError(t('upload.needMain'))
      return
    }
    if (workflowFile && !workflowFile.name.toLowerCase().endsWith('.json')) {
      setError(t('upload.workflowJsonError'))
      return
    }
    setError('')
    setSaving(true)
    try {
      const dto: SubmitWorkDto = {
        name: form.name.trim(),
        category_code: form.categoryCode,
        access_tier: form.accessTier,
        main: mainFile,
      }
      if (form.nameEn.trim()) dto.name_en = form.nameEn.trim()
      if (form.styleCode) dto.style_code = form.styleCode
      if (form.tagline.trim()) dto.tagline = form.tagline.trim()
      if (form.description.trim()) dto.description = form.description.trim()
      const tags = form.tags.split(',').map((tag) => tag.trim()).filter(Boolean)
      if (tags.length) dto.tags = tags
      if (turnaroundFile) dto.turnaround = turnaroundFile
      if (breakdownFile) dto.breakdown = breakdownFile
      if (workflowFile) dto.workflow = workflowFile

      await submitWork(dto)
      showToast(t('upload.success'))
      onSubmitted()
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('upload.failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <UiModal
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={null}
      showClose={false}
      showFooter={false}
      className="sf-site session-modal upload-modal"
    >
      <div className="ui-modal__header">
        <div className="me-modal-title">
          <p className="mono">{t('upload.mono')}</p>
          <h2 id="uploadTitle">{t('upload.title')}</h2>
        </div>
        <button
          className="ui-modal__close"
          type="button"
          aria-label={t('window.close')}
          disabled={saving}
          onClick={close}
        >
          <svg className="icon">
            <use href="#i-close" />
          </svg>
        </button>
      </div>
      <div className="ui-modal__body upload-body">
        <form
          className="upload-form"
          onSubmit={(event) => {
            event.preventDefault()
            void submitForm()
          }}
        >
          <div className="upload-top">
            <div className="upload-main-field">
              <label className="field-label">
                {t('upload.main')} <em>{t('upload.mainRequired')}</em>
              </label>
              <label className={`upload-drop${mainPreview ? '' : ' is-empty'}`}>
                {mainPreview ? <img src={mainPreview} alt="" /> : null}
                {mainPreview ? (
                  <div className="upload-drop-overlay">
                    <span>MAIN VISUAL</span>
                    <b>{mainFile?.name}</b>
                    <small>{Math.round((mainFile?.size ?? 0) / 1024)} KB</small>
                  </div>
                ) : (
                  <div className="upload-drop-empty">
                    <svg className="icon">
                      <use href="#i-upload" />
                    </svg>
                    <b>{prefilling ? t('upload.preloading') : t('upload.dropMain')}</b>
                    <small>{t('upload.dropHint')}</small>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => onPick('main', event)}
                />
              </label>
            </div>
            <div className="upload-fields">
              <div className="upload-grid-2">
                <label className="upload-field">
                  <span>
                    {t('upload.name')} <em>{t('upload.nameRequired')}</em>
                  </span>
                  <input
                    value={form.name}
                    type="text"
                    placeholder={t('upload.namePh')}
                    onChange={(event) => updateForm({ name: event.target.value })}
                  />
                </label>
                <label className="upload-field">
                  <span>{t('upload.nameEn')}</span>
                  <input
                    value={form.nameEn}
                    type="text"
                    placeholder={t('upload.nameEnPh')}
                    onChange={(event) => updateForm({ nameEn: event.target.value })}
                  />
                </label>
              </div>
              <label className="upload-field">
                <span>{t('upload.tagline')}</span>
                <input
                  value={form.tagline}
                  type="text"
                  placeholder={t('upload.taglinePh')}
                  onChange={(event) => updateForm({ tagline: event.target.value })}
                />
              </label>
              <div className="upload-grid-3">
                <div className="upload-field">
                  <span>{t('upload.category')}</span>
                  <UiSelect
                    size="small"
                    options={categoryOptions}
                    value={form.categoryCode}
                    onValueChange={setCategory}
                  />
                </div>
                <div className="upload-field">
                  <span>{t('upload.style')}</span>
                  <UiSelect
                    size="small"
                    options={styleOptions}
                    value={form.styleCode}
                    onValueChange={setStyle}
                  />
                </div>
                <div className="upload-field">
                  <span>{t('upload.access')}</span>
                  <UiSelect
                    size="small"
                    options={accessOptions}
                    value={form.accessTier}
                    onValueChange={setAccessTier}
                  />
                </div>
              </div>
            </div>
          </div>
          <p className="upload-note">{t('upload.note')}</p>
          <div className="upload-grid-2">
            <label className="upload-field">
              <span>
                {t('upload.tags')} <em>{t('upload.tagsHint')}</em>
              </span>
              <input
                value={form.tags}
                type="text"
                placeholder={t('upload.tagsPh')}
                onChange={(event) => updateForm({ tags: event.target.value })}
              />
            </label>
            <label className="upload-field">
              <span>{t('upload.workflow')}</span>
              <span className="upload-select upload-file">
                <svg className="icon">
                  <use href="#i-file" />
                </svg>
                <span className="upload-file-name">{workflowFile?.name ?? t('upload.workflowPick')}</span>
                {workflowFile ? <small>{Math.max(1, Math.round(workflowFile.size / 1024))} KB</small> : null}
                <input type="file" accept=".json,application/json" hidden onChange={onWorkflowPick} />
              </span>
            </label>
          </div>
          <label className="upload-field">
            <span>{t('upload.description')}</span>
            <textarea
              value={form.description}
              rows={2}
              placeholder={t('upload.descriptionPh')}
              onChange={(event) => updateForm({ description: event.target.value })}
            ></textarea>
          </label>
          <div className="upload-sheet-row">
            <label className="upload-sheet">
              {turnaroundPreview ? <img src={turnaroundPreview} alt="" /> : null}
              {turnaroundPreview ? null : (
                <span className="upload-sheet-empty">
                  <svg className="icon">
                    <use href="#i-layers" />
                  </svg>
                </span>
              )}
              <span>
                <b>{t('upload.turnaround')}</b>
                <small>{t('upload.turnaroundMono')}</small>
              </span>
              {turnaroundFile ? <em>{t('upload.ready')}</em> : null}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(event) => onPick('turnaround', event)}
              />
            </label>
            <label className="upload-sheet">
              {breakdownPreview ? <img src={breakdownPreview} alt="" /> : null}
              {breakdownPreview ? null : (
                <span className="upload-sheet-empty">
                  <svg className="icon">
                    <use href="#i-box" />
                  </svg>
                </span>
              )}
              <span>
                <b>{t('upload.breakdown')}</b>
                <small>{t('upload.breakdownMono')}</small>
              </span>
              {breakdownFile ? <em>{t('upload.ready')}</em> : null}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(event) => onPick('breakdown', event)}
              />
            </label>
          </div>
          {error ? (
            <p className="upload-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </div>
      <footer className="ui-modal__footer">
        <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={close}>
          {t('upload.cancel')}
        </button>
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled={saving}
          onClick={() => void submitForm()}
        >
          {saving ? t('upload.submitting') : t('upload.submit')}
        </button>
      </footer>
    </UiModal>
  )
}