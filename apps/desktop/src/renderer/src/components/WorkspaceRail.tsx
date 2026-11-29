import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import {
  RAIL_WIDTH_DEFAULT,
  RAIL_WIDTH_MAX,
  RAIL_WIDTH_MIN,
  clampRailWidth,
} from '@/services/prefs'
import type { WorkspaceRecord, WorkspaceSession } from '@/workspace/types'
import { RailAccountCard } from '@/components/workspace/RailAccountCard'
import { useI18n } from '@/i18n'

export interface WorkspaceRailHandle {
  focusSearch: () => void
}

interface WorkspaceRailProps {
  workspaces: WorkspaceRecord[]
  activeWorkspaceId: string | null
  sessions: WorkspaceSession[]
  activeId: string | null
  runningIds: string[]
  searchIndex: Record<string, string>
  accountName: string
  accountEmail: string
  accountRole: string
  railWidth: number
  onNewSession: () => void
  onAddWorkspace: () => void
  onSelectWorkspace: (workspace: WorkspaceRecord) => void
  onWorkspaceMenu: (workspace: WorkspaceRecord, anchor: HTMLElement) => void
  onSelect: (session: WorkspaceSession) => void
  onSessionMenu: (session: WorkspaceSession, anchor: HTMLElement) => void
  onSettings: (section: 'profile' | 'general' | 'appearance' | 'connection' | 'model') => void
  onLogout: () => void
  onSignIn: () => void
  onResizeRail: (width: number) => void
  onCommitRail: (width: number) => void
}

export const WorkspaceRail = forwardRef<WorkspaceRailHandle, WorkspaceRailProps>(function WorkspaceRail(
  {
    workspaces,
    activeWorkspaceId,
    sessions,
    activeId,
    runningIds,
    searchIndex,
    accountName,
    accountEmail,
    accountRole,
    railWidth,
    onNewSession,
    onAddWorkspace,
    onSelectWorkspace,
    onWorkspaceMenu,
    onSelect,
    onSessionMenu,
    onSettings,
    onLogout,
    onSignIn,
    onResizeRail,
    onCommitRail,
  },
  ref,
) {
  const { t } = useI18n()
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [expandedIds, setExpandedIds] = useState<string[]>([])
  const [resizing, setResizing] = useState(false)
  const searchInput = useRef<HTMLInputElement | null>(null)
  const railEl = useRef<HTMLElement | null>(null)

  const resizeStartX = useRef(0)
  const resizeStartWidth = useRef(0)
  const resizePointer = useRef<number | null>(null)
  const liveWidth = useRef(0)

  const archivedCount = workspaces.filter((workspace) => workspace.archived).length
  const visibleWorkspaces = useMemo(
    () => (showArchived ? workspaces : workspaces.filter((workspace) => !workspace.archived)),
    [showArchived, workspaces],
  )

  useEffect(() => {
    if (activeWorkspaceId && !expandedIds.includes(activeWorkspaceId)) {
      setExpandedIds((current) => [...current, activeWorkspaceId])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceId])

  const workspaceSignature = workspaces
    .map((workspace) => `${workspace.id}:${workspace.archived ? 1 : 0}`)
    .join('|')

  useEffect(() => {
    const alive = new Set(
      workspaces.filter((workspace) => !workspace.archived).map((workspace) => workspace.id),
    )
    setExpandedIds((current) => {
      const kept = current.filter((id) => alive.has(id))
      return kept.length === current.length ? current : kept
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceSignature])

  useEffect(() => {
    return () => {
      document.body.classList.remove('rail-resizing')
    }
  }, [])

  useImperativeHandle(ref, () => ({
    focusSearch() {
      searchInput.current?.focus()
      searchInput.current?.select()
    },
  }))

  function sessionsFor(workspaceId: string) {
    const query = search.trim().toLowerCase()
    const list = sessions.filter((session) => session.workspaceId === workspaceId)
    return query
      ? list.filter((session) =>
          `${session.title} ${searchIndex[session.id] ?? ''}`.toLowerCase().includes(query),
        )
      : list
  }

  function isExpanded(workspace: WorkspaceRecord) {
    return expandedIds.includes(workspace.id)
  }

  function toggleWorkspace(workspace: WorkspaceRecord) {
    if (workspace.archived) {
      onSelectWorkspace(workspace)
      return
    }
    if (workspace.id === activeWorkspaceId) {
      setExpandedIds((current) =>
        current.includes(workspace.id)
          ? current.filter((id) => id !== workspace.id)
          : [...current, workspace.id],
      )
      return
    }
    if (!isExpanded(workspace)) setExpandedIds((current) => [...current, workspace.id])
    onSelectWorkspace(workspace)
  }

  function isSessionRunning(session: WorkspaceSession) {
    return runningIds.includes(session.id)
  }

  function workspaceRunningCount(workspace: WorkspaceRecord) {
    let count = 0
    for (const session of sessions) {
      if (session.workspaceId === workspace.id && runningIds.includes(session.id)) count += 1
    }
    return count
  }

  function openSessionMenu(session: WorkspaceSession, event: ReactMouseEvent<HTMLElement>) {
    const anchor = event.currentTarget
    if (anchor) onSessionMenu(session, anchor)
  }

  function openWorkspaceMenu(workspace: WorkspaceRecord, event: ReactMouseEvent<HTMLElement>) {
    const anchor = event.currentTarget
    if (anchor) onWorkspaceMenu(workspace, anchor)
  }

  function applyRailWidth(width: number, commit = false) {
    const next = clampRailWidth(width)
    if (next === liveWidth.current) return
    liveWidth.current = next
    onResizeRail(next)
    if (commit) onCommitRail(next)
  }

  function onResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !railEl.current) return
    event.preventDefault()
    resizeStartX.current = event.clientX
    resizeStartWidth.current = railEl.current.getBoundingClientRect().width
    liveWidth.current = Math.round(resizeStartWidth.current)
    resizePointer.current = event.pointerId
    setResizing(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
    document.body.classList.add('rail-resizing')
  }

  function onResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!resizing || event.pointerId !== resizePointer.current) return
    applyRailWidth(resizeStartWidth.current + (event.clientX - resizeStartX.current))
  }

  function endResize(event?: ReactPointerEvent<HTMLDivElement>) {
    if (!resizing) return
    setResizing(false)
    document.body.classList.remove('rail-resizing')
    if (event && resizePointer.current !== null) {
      event.currentTarget.releasePointerCapture?.(resizePointer.current)
    }
    resizePointer.current = null
    onCommitRail(liveWidth.current || railWidth)
  }

  function resetRailWidth() {
    liveWidth.current = 0
    onResizeRail(RAIL_WIDTH_DEFAULT)
    onCommitRail(RAIL_WIDTH_DEFAULT)
  }

  function onResizeKeydown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 32 : 12
    if (event.key === 'ArrowLeft') applyRailWidth(railWidth - step, true)
    else if (event.key === 'ArrowRight') applyRailWidth(railWidth + step, true)
    else if (event.key === 'Home') {
      liveWidth.current = 0
      onResizeRail(RAIL_WIDTH_MIN)
      onCommitRail(RAIL_WIDTH_MIN)
    } else if (event.key === 'End') {
      liveWidth.current = 0
      onResizeRail(RAIL_WIDTH_MAX)
      onCommitRail(RAIL_WIDTH_MAX)
    } else return
    event.preventDefault()
  }

  return (
    <aside ref={railEl} className="rail" aria-label={t('rail.aria')}>
      <div className="rail-tools">
        <label className="rail-search input-shell">
          <svg className="icon" aria-hidden="true">
            <use href="#i-search" />
          </svg>
          <input
            ref={searchInput}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            type="search"
            placeholder={t('rail.searchPlaceholder')}
            autoComplete="off"
            aria-label={t('rail.searchAria')}
          />
          <kbd>/</kbd>
        </label>
        <button className="new-session" type="button" onClick={onNewSession}>
          <svg className="icon" aria-hidden="true">
            <use href="#i-plus" />
          </svg>
          {t('rail.newSession')}
          <kbd>N</kbd>
        </button>
      </div>

      <div className="rail-scroll">
        <div className="rail-group-head">
          <span>{t('rail.workspaces')}</span>
          <div className="rail-group-actions">
            {archivedCount > 0 && (
              <button
                type="button"
                className={`rail-archived-toggle${showArchived ? ' is-on' : ''}`}
                aria-label={t('rail.showArchived')}
                aria-pressed={showArchived}
                title={t('rail.showArchived')}
                onClick={() => setShowArchived((current) => !current)}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-archive" />
                </svg>
                <em>{archivedCount}</em>
              </button>
            )}
            <button
              type="button"
              className="rail-add"
              aria-label={t('rail.addWorkspace')}
              title={t('rail.addWorkspace')}
              onClick={onAddWorkspace}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-plus" />
              </svg>
            </button>
          </div>
        </div>

        {!visibleWorkspaces.length && (
          <div className="rail-empty">
            <span>NO WORKSPACE</span>
            <button type="button" className="rail-empty-add" onClick={onAddWorkspace}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-folder" />
              </svg>
              {t('rail.addWorkspace')}
            </button>
          </div>
        )}

        {visibleWorkspaces.map((workspace) => {
          const expanded = isExpanded(workspace)
          const runningCount = workspaceRunningCount(workspace)
          return (
            <div
              key={workspace.id}
              className={[
                'ws-node',
                workspace.id === activeWorkspaceId ? 'is-open' : '',
                workspace.archived ? 'is-archived' : '',
                !expanded && runningCount > 0 ? 'has-run' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <button
                type="button"
                className="ws-row"
                aria-expanded={expanded}
                onClick={() => toggleWorkspace(workspace)}
              >
                <span className="ws-icon" style={{ '--ws-color': workspace.color } as CSSProperties}>
                  <svg className="icon" aria-hidden="true">
                    <use href={`#${workspace.icon}`} />
                  </svg>
                </span>
                <b className="ws-name">{workspace.name}</b>
                <svg className="icon ws-chev" aria-hidden="true">
                  <use href={expanded ? '#i-chevron-down' : '#i-chevron-right'} />
                </svg>
              </button>
              <button
                type="button"
                className="ws-more"
                aria-label={t('rail.workspaceMenu.aria')}
                aria-haspopup="menu"
                onClick={(event) => {
                  event.stopPropagation()
                  openWorkspaceMenu(workspace, event)
                }}
              >
                <svg className="icon">
                  <use href="#i-ws-more" />
                </svg>
              </button>
              {!expanded && runningCount > 0 && (
                <span
                  className="ws-workspace-run"
                  role="status"
                  aria-label={t('rail.runningCount', { count: runningCount })}
                >
                  <i></i>
                  <i></i>
                  <i></i>
                </span>
              )}

              {expanded && (
                <div className="ws-sessions">
                  {sessionsFor(workspace.id).map((session) => (
                    <div
                      key={session.id}
                      className={`ws-session-row${session.id === activeId ? ' is-active' : ''}`}
                    >
                      <button type="button" className="ws-session" onClick={() => onSelect(session)}>
                        <span className="ws-session-title">{session.title}</span>
                      </button>
                      {isSessionRunning(session) && (
                        <span className="ws-session-run" role="status" aria-label={t('rail.running')}>
                          <i></i>
                          <i></i>
                          <i></i>
                        </span>
                      )}
                      <button
                        type="button"
                        className="session-more"
                        aria-label={t('rail.menu.aria')}
                        aria-haspopup="menu"
                        onClick={(event) => {
                          event.stopPropagation()
                          openSessionMenu(session, event)
                        }}
                      >
                        <svg className="icon">
                          <use href="#i-ws-more" />
                        </svg>
                      </button>
                    </div>
                  ))}
                  {!sessionsFor(workspace.id).length && (
                    <div className="ws-sessions-empty">
                      {search ? t('rail.noSessionMatch') : t('rail.noSessions')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <RailAccountCard
        accountName={accountName}
        accountEmail={accountEmail}
        accountRole={accountRole}
        onSettings={onSettings}
        onLogout={onLogout}
        onSignIn={onSignIn}
      />

      <div
        className={`rail-resize${resizing ? ' is-active' : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={t('rail.resizeAria')}
        aria-valuemin={RAIL_WIDTH_MIN}
        aria-valuemax={RAIL_WIDTH_MAX}
        aria-valuenow={Math.round(railWidth)}
        tabIndex={0}
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetRailWidth}
        onKeyDown={onResizeKeydown}
      ></div>
    </aside>
  )
})