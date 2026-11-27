import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  DEFAULT_SHELL_ID,
  notifyService,
  pluginService,
  prefsService,
  shellsService,
  slotsService,
  useStore,
  type ShellRegion,
  type SlotName,
} from '@/runtime'
import { translate } from '@/i18n'
import { DefaultShell } from './DefaultShell'
import { ErrorBoundary } from './ErrorBoundary'
import { SlotHost } from './SlotHost'

export interface ShellViewProps {
  view: string
  renderRegion: (region: ShellRegion) => ReactNode
  renderSlot: (slot: SlotName) => ReactNode
  openSettings?: () => void
}

interface ShellHostProps {
  view: string
  openSettings?: () => void
  regions: Partial<Record<ShellRegion, ReactNode>>
}

export function ShellHost({ view, openSettings, regions }: ShellHostProps) {
  const ready = useStore(pluginService.readyStore)
  const prefs = useStore(prefsService.store)
  const shells = useStore(shellsService.store)
  const [failedOwner, setFailedOwner] = useState<string | null>(null)
  const missingNotice = useRef('')

  const activeId = prefs.plugins.activeShell
  const activeShell = shellsService.get(activeId)
  const renderedShell = activeShell && failedOwner !== activeShell.owner ? activeShell : null

  useEffect(() => {
    if (!ready) return
    if (activeId === DEFAULT_SHELL_ID) {
      setFailedOwner(null)
      missingNotice.current = ''
      return
    }
    if (shells.some((item) => item.id === activeId)) {
      missingNotice.current = ''
      return
    }
    if (missingNotice.current !== activeId) {
      missingNotice.current = activeId
      notifyService.notify(translate('settings.plugins.shellFallback'))
    }
  }, [activeId, ready, shells])

  const renderRegion = (region: ShellRegion): ReactNode => regions[region] ?? null
  const renderSlot = (slot: SlotName): ReactNode => <SlotHost slot={slot} />

  if (renderedShell) {
    const Shell = renderedShell.component as ComponentType<ShellViewProps>
    return (
      <ErrorBoundary
        key={renderedShell.owner}
        onError={(error) => {
          setFailedOwner(renderedShell.owner)
          prefsService.updatePlugins({ activeShell: DEFAULT_SHELL_ID })
          slotsService.reportRenderError(renderedShell.owner, error)
        }}
      >
        <Shell
          view={view}
          renderRegion={renderRegion}
          renderSlot={renderSlot}
          openSettings={openSettings}
        />
      </ErrorBoundary>
    )
  }

  return <DefaultShell renderRegion={renderRegion} renderSlot={renderSlot} />
}