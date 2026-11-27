import type { CSSProperties, ReactNode } from 'react'
import { ShellHost } from '@/ui'
import { useI18n } from '@/i18n'

interface WorkspaceLayoutProps {
  styleVars: CSSProperties
  openSettings: () => void
  sidebar: ReactNode
  stageHeader: ReactNode
  thread: ReactNode
  composer: ReactNode
  overlay?: ReactNode
  children?: ReactNode
}

export function WorkspaceLayout({
  styleVars,
  openSettings,
  sidebar,
  stageHeader,
  thread,
  composer,
  overlay,
  children,
}: WorkspaceLayoutProps) {
  const { t } = useI18n()

  return (
    <main className="ws-page" style={styleVars} aria-label={t('workspace.stageAria')}>
      <ShellHost
        view="workspace"
        openSettings={openSettings}
        regions={{ sidebar, stageHeader, thread, composer, overlay }}
      />
      {children}
    </main>
  )
}