import type { ReactNode } from 'react'
import { useI18n } from '@/i18n'

interface SettingsLayoutProps {
  skills: boolean
  rail: ReactNode
  children: ReactNode
}

export function SettingsLayout({ skills, rail, children }: SettingsLayoutProps) {
  const { t } = useI18n()

  return (
    <section className="settings-screen" aria-label={t('settings.aria')}>
      {rail}
      <div className="settings-content">
        <div className={`settings-inner${skills ? ' is-skills' : ''}`}>{children}</div>
      </div>
    </section>
  )
}