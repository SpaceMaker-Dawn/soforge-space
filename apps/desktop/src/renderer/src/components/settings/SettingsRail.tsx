import { useI18n } from '@/i18n'

export interface SettingsRailNavItem {
  id: string
  icon: string
  label: string
  keywords: string
}

export interface SettingsRailGroup {
  label: string
  items: SettingsRailNavItem[]
}

export interface SettingsRailProps {
  version: string
  active: string
  groups: SettingsRailGroup[]
  hasMatches: boolean
  search: string
  onSearchChange: (value: string) => void
  onSelect: (section: string) => void
  onClose: () => void
}

export function SettingsRail({
  version,
  active,
  groups,
  hasMatches,
  search,
  onSearchChange,
  onSelect,
  onClose,
}: SettingsRailProps) {
  const { t } = useI18n()

  return (
    <aside className="settings-rail" aria-label={t('settings.railAria')}>
      <button type="button" className="settings-back" onClick={onClose}>
        <svg className="icon" aria-hidden="true">
          <use href="#i-chevron-left" />
        </svg>
        {t('settings.back')}
      </button>

      <label className="settings-search ui-control ui-control--sm">
        <span className="ui-control__affix" aria-hidden="true">
          <svg className="icon">
            <use href="#i-search" />
          </svg>
        </span>
        <input
          value={search}
          className="ui-control__input"
          type="search"
          placeholder={t('settings.search')}
          autoComplete="off"
          aria-label={t('settings.searchAria')}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </label>

      <nav className="settings-nav" aria-label={t('settings.navAria')}>
        {groups.map((group) => (
          <div key={group.label} className="settings-group">
            <div className="settings-group-label">{group.label}</div>
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item${active === item.id ? ' is-active' : ''}`}
                onClick={() => onSelect(item.id)}
              >
                <svg className="icon" aria-hidden="true">
                  <use href={`#${item.icon}`} />
                </svg>
                {item.label}
              </button>
            ))}
          </div>
        ))}
        {!hasMatches && <div className="settings-search-empty">{t('settings.searchEmpty')}</div>}
      </nav>

      <footer className="settings-rail-foot">
        <span>{t('settings.railFoot', { version })}</span>
        <span>{t('settings.localPrefs')}</span>
      </footer>
    </aside>
  )
}