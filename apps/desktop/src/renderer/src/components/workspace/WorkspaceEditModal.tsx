import { useMemo, useState, type CSSProperties } from 'react'
import { UiModal } from '@spaceforge/react-ui'
import { WORKSPACE_COLORS, WORKSPACE_ICONS, type WorkspaceRecord } from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface WorkspaceEditPatch {
  name: string
  icon: string
  color: string
}

export interface WorkspaceEditModalProps {
  workspace: WorkspaceRecord
  saving: boolean
  onClose: () => void
  onSave: (patch: WorkspaceEditPatch) => void
  onArchive: () => void
}

export function WorkspaceEditModal({ workspace, saving, onClose, onSave, onArchive }: WorkspaceEditModalProps) {
  const { t } = useI18n()

  const [name, setName] = useState(workspace.name)
  const [icon, setIcon] = useState(workspace.icon)
  const [color, setColor] = useState(workspace.color)

  const iconOptions = useMemo<readonly string[]>(() => {
    const icons: readonly string[] = WORKSPACE_ICONS
    return icons.includes(workspace.icon) ? WORKSPACE_ICONS : [workspace.icon, ...WORKSPACE_ICONS]
  }, [workspace.icon])
  const colorOptions = useMemo<readonly string[]>(() => {
    const colors: readonly string[] = WORKSPACE_COLORS
    return colors.includes(workspace.color) ? WORKSPACE_COLORS : [workspace.color, ...WORKSPACE_COLORS]
  }, [workspace.color])
  const folderName = useMemo(() => {
    const parts = workspace.path.split(/[\\/]/).filter(Boolean)
    return parts[parts.length - 1] ?? workspace.path
  }, [workspace.path])
  const trimmedName = name.trim()
  const dirty =
    trimmedName !== workspace.name || icon !== workspace.icon || color !== workspace.color
  const canSave = dirty && trimmedName.length > 0 && !saving

  function submit() {
    if (!canSave) return
    onSave({ name: trimmedName, icon, color })
  }

  function requestClose() {
    if (saving) return
    onClose()
  }

  return (
    <UiModal
      open
      onOpenChange={(next) => {
        if (!next) requestClose()
      }}
      title={null}
      showClose={false}
      showFooter={false}
      className="sf-site edit-modal"
    >
      <div className="ui-modal__header">
        <div className="me-modal-title">
          <p className="mono">{t('workspace.workspaceEdit.eyebrow')}</p>
          <h2 id="workspaceEditTitle">{t('workspace.workspaceEdit.title')}</h2>
        </div>
        <button
          className="ui-modal__close"
          type="button"
          aria-label={t('window.close')}
          disabled={saving}
          onClick={onClose}
        >
          <svg className="icon">
            <use href="#i-close" />
          </svg>
        </button>
      </div>

      <div className="ui-modal__body ws-edit">
        <section className="ws-edit-section">
          <p className="ws-edit-label">{t('workspace.workspaceEdit.folders')}</p>
          <div className="ws-edit-folder">
            <span className="ws-edit-preview" style={{ '--ws-color': color } as CSSProperties}>
              <svg className="icon" aria-hidden="true">
                <use href={`#${icon}`} />
              </svg>
            </span>
            <span className="ws-edit-folder-name" title={workspace.path}>
              {folderName}
            </span>
            <em className="ws-edit-badge">{t('workspace.workspaceEdit.primary')}</em>
          </div>
        </section>

        <section className="ws-edit-section">
          <label className="ws-edit-label" htmlFor="wsEditName">
            {t('workspace.workspaceEdit.name')}
          </label>
          <label className="ui-control ws-edit-input">
            <input
              id="wsEditName"
              value={name}
              className="ui-control__input"
              type="text"
              maxLength={40}
              autoComplete="off"
              placeholder={t('workspace.workspaceEdit.namePlaceholder')}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  submit()
                }
              }}
            />
          </label>
        </section>

        <section className="ws-edit-section">
          <p className="ws-edit-label">{t('workspace.workspaceEdit.icon')}</p>
          <div className="ws-edit-icons" role="radiogroup" aria-label={t('workspace.workspaceEdit.icon')}>
            {iconOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`ws-edit-icon${option === icon ? ' is-active' : ''}`}
                role="radio"
                aria-checked={option === icon}
                aria-label={option}
                disabled={saving}
                onClick={() => setIcon(option)}
              >
                <svg className="icon" aria-hidden="true">
                  <use href={`#${option}`} />
                </svg>
              </button>
            ))}
          </div>
        </section>

        <section className="ws-edit-section">
          <p className="ws-edit-label">{t('workspace.workspaceEdit.color')}</p>
          <div className="ws-edit-colors" role="radiogroup" aria-label={t('workspace.workspaceEdit.color')}>
            {colorOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`ws-edit-swatch${option === color ? ' is-active' : ''}`}
                style={{ '--swatch': option } as CSSProperties}
                role="radio"
                aria-checked={option === color}
                aria-label={option}
                disabled={saving}
                onClick={() => setColor(option)}
              />
            ))}
          </div>
        </section>
      </div>

      <footer className="ui-modal__footer ws-edit-footer">
        {!workspace.isDefault ? (
          <button className="btn btn-sm ws-btn-danger" type="button" disabled={saving} onClick={onArchive}>
            {t('workspace.workspaceEdit.archive')}
          </button>
        ) : null}
        <div className="ws-edit-footer-actions">
          <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={onClose}>
            {t('workspace.workspaceEdit.cancel')}
          </button>
          <button className="btn btn-primary btn-sm" type="button" disabled={!canSave} onClick={submit}>
            {saving ? t('workspace.workspaceEdit.saving') : t('workspace.workspaceEdit.save')}
          </button>
        </div>
      </footer>
    </UiModal>
  )
}