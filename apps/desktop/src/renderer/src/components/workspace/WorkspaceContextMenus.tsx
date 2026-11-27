import { SlotHost } from '@/ui'
import { useI18n } from '@/i18n'
import type { WorkspaceRecord, WorkspaceSession } from '@/workspace/types'

export interface WorkspaceMenuState {
  open: boolean
  x: number
  y: number
  workspace: WorkspaceRecord | null
}

export interface SessionMenuState {
  open: boolean
  x: number
  y: number
  session: WorkspaceSession | null
}

export interface WorkspaceContextMenusProps {
  workspaceMenu: WorkspaceMenuState
  sessionMenu: SessionMenuState
  syncing: boolean
  canUploadArchive: boolean
  closeSessionMenu: () => void
  onRestoreWorkspace: () => void
  onTogglePin: () => void
  onEditWorkspace: () => void
  onArchiveWorkspace: () => void
  onSync: () => void
  onUploadArchive: () => void
  onDeleteSession: (session: WorkspaceSession) => void
}

export function WorkspaceContextMenus({
  workspaceMenu,
  sessionMenu,
  syncing,
  canUploadArchive,
  closeSessionMenu,
  onRestoreWorkspace,
  onTogglePin,
  onEditWorkspace,
  onArchiveWorkspace,
  onSync,
  onUploadArchive,
  onDeleteSession,
}: WorkspaceContextMenusProps) {
  const { t } = useI18n()

  const session = sessionMenu.session

  return (
    <>
      {workspaceMenu.open && workspaceMenu.workspace ? (
        <div
          className="proto-session-menu sf-site sf-portal ws-workspace-menu"
          role="menu"
          aria-label={t('rail.workspaceMenu.aria')}
          style={{ left: `${workspaceMenu.x}px`, top: `${workspaceMenu.y}px` }}
        >
          {workspaceMenu.workspace.archived ? (
            <button type="button" className="ws-session-menu-item" role="menuitem" onClick={onRestoreWorkspace}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-archive" />
              </svg>
              <span>{t('rail.workspaceMenu.restore')}</span>
            </button>
          ) : (
            <>
              <button type="button" className="ws-session-menu-item" role="menuitem" onClick={onTogglePin}>
                <svg className="icon" aria-hidden="true">
                  <use href={workspaceMenu.workspace.pinned ? '#i-pin-off' : '#i-pin'} />
                </svg>
                <span>{t(workspaceMenu.workspace.pinned ? 'rail.workspaceMenu.unpin' : 'rail.workspaceMenu.pin')}</span>
              </button>
              <button type="button" className="ws-session-menu-item" role="menuitem" onClick={onEditWorkspace}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-pencil" />
                </svg>
                <span>{t('rail.workspaceMenu.edit')}</span>
              </button>
              {!workspaceMenu.workspace.isDefault ? (
                <>
                  <div className="ws-menu-divider"></div>
                  <button
                    type="button"
                    className="ws-session-menu-item danger"
                    role="menuitem"
                    onClick={onArchiveWorkspace}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-archive" />
                    </svg>
                    <span>{t('rail.workspaceMenu.archive')}</span>
                  </button>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {sessionMenu.open && session ? (
        <div
          className="proto-session-menu sf-site sf-portal ws-session-menu"
          role="menu"
          aria-label={t('rail.menu.aria')}
          style={{ left: `${sessionMenu.x}px`, top: `${sessionMenu.y}px` }}
        >
          <button type="button" className="ws-session-menu-item" role="menuitem" disabled={syncing} onClick={onSync}>
            {t(syncing ? 'rail.menu.syncing' : 'rail.menu.sync')}
          </button>
          {session.mode === 'archive' && canUploadArchive ? (
            <button type="button" className="ws-session-menu-item" role="menuitem" onClick={onUploadArchive}>
              {t('rail.menu.uploadArchive')}
            </button>
          ) : null}
          <button
            type="button"
            className="ws-session-menu-item danger"
            role="menuitem"
            onClick={() => {
              onDeleteSession(session)
              closeSessionMenu()
            }}
          >
            {t('rail.menu.delete')}
          </button>
          <SlotHost slot="workspace.sessionMenu.items" context={{ session, close: closeSessionMenu }} />
        </div>
      ) : null}
    </>
  )
}