import { useEffect, useRef, useState } from 'react'
import { SlotHost } from '@/ui'
import { useStore } from '@/runtime'
import { authStore } from '@/services/auth'
import { useEngineState } from '@/services/engine'
import { useThemeStyle } from '@/services/theme'
import { useAccountAvatar } from '@/services/avatar'
import { useI18n } from '@/i18n'

export type RailSettingsSection = 'profile' | 'general' | 'appearance' | 'connection' | 'model'

export interface RailAccountCardProps {
  accountName: string
  accountEmail: string
  accountRole: string
  onSettings: (section: RailSettingsSection) => void
  onLogout: () => void
  /** 1069：未登录态点击「登录」入口 */
  onSignIn: () => void
}

export function RailAccountCard({
  accountName,
  accountEmail,
  accountRole,
  onSettings,
  onLogout,
  onSignIn,
}: RailAccountCardProps) {
  const { t, locale } = useI18n()

  const [accountOpen, setAccountOpen] = useState(false)
  const accountButton = useRef<HTMLButtonElement | null>(null)
  const accountMenu = useRef<HTMLDivElement | null>(null)

  const auth = useStore(authStore)
  const engineState = useEngineState()
  const themeStyle = useThemeStyle()
  const { avatarUrl, showAvatarImage, onAvatarError } = useAccountAvatar()

  const avatarLetter = accountName.charAt(0).toUpperCase() || 'S'
  const role = auth.profile?.role || auth.session?.user.role || accountRole
  const roleLabel = role ? t(`account.roles.${role}`) : t('account.roles.creator')
  const engineLabel = t(
    engineState.state === 'online'
      ? 'settings.connection.online'
      : engineState.state === 'checking'
        ? 'settings.connection.checking'
        : 'settings.connection.offline',
  )
  const themeLabel = t(`account.themes.${themeStyle}.name`)
  const localeLabel = t(`account.languages.${locale}`)

  useEffect(() => {
    function onDocumentClick(event: MouseEvent) {
      if (!accountOpen) return
      const target = event.target as Node | null
      if (accountButton.current?.contains(target) || accountMenu.current?.contains(target)) return
      closeAccount()
    }
    document.addEventListener('click', onDocumentClick)
    return () => document.removeEventListener('click', onDocumentClick)
  }, [accountOpen])

  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape' && accountOpen) closeAccount()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [accountOpen])

  // 1069：未登录时底部账号卡替换为「登录」入口，保留连接与设置两个快捷齿轮
  if (!auth.session) {
    return (
      <div className="rail-foot">
        <div className="rail-signin-row">
          <button
            type="button"
            className="rail-signin"
            aria-label={t('account.signInAria')}
            title={t('account.signInHint')}
            onClick={onSignIn}
          >
            <span className="rail-signin-avatar" aria-hidden="true">
              <svg className="icon">
                <use href="#i-user" />
              </svg>
            </span>
            <span className="rail-signin-copy">
              <b>{t('account.signIn')}</b>
              <small>{t('account.signInHint')}</small>
            </span>
            <svg className="icon rail-signin-chev" aria-hidden="true">
              <use href="#i-chevron-right" />
            </svg>
          </button>
          <div className="rail-user-actions">
            <button
              type="button"
              className="rail-user-action"
              title={t('settings.nav.connection')}
              aria-label={t('settings.nav.connection')}
              onClick={(event) => {
                event.stopPropagation()
                openSettings('connection')
              }}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-cpu" />
              </svg>
            </button>
            <button
              type="button"
              className="rail-user-action"
              title={t('account.settings')}
              aria-label={t('account.settings')}
              onClick={(event) => {
                event.stopPropagation()
                openSettings('profile')
              }}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-ws-gear" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    )
  }

  function toggleAccount() {
    setAccountOpen((prev) => !prev)
  }

  function closeAccount() {
    setAccountOpen(false)
  }

  function openSettings(section: RailSettingsSection = 'profile') {
    closeAccount()
    onSettings(section)
  }

  function logout() {
    closeAccount()
    onLogout()
  }

  return (
    <div className="rail-foot">
      <div className={`rail-user${accountOpen ? ' is-open' : ''}`}>
        <button
          ref={accountButton}
          type="button"
          className="rail-user-main"
          aria-haspopup="menu"
          aria-expanded={accountOpen}
          aria-label={t('account.aria')}
          title={`${accountName} · ${roleLabel} · ${accountEmail}`}
          onClick={(event) => {
            event.stopPropagation()
            toggleAccount()
          }}
        >
          <span className="rail-user-avatar" aria-hidden="true">
            {showAvatarImage ? (
              <img src={avatarUrl} alt="" onError={onAvatarError} />
            ) : (
              avatarLetter
            )}
            <i
              className={`rail-user-presence${engineState.state === 'online' ? ' is-online' : ''}`}
              title={engineLabel}
            ></i>
          </span>
          <span className="rail-user-copy">
            <b>{accountName}</b>
          </span>
        </button>
        <div className="rail-user-actions">
          <button
            type="button"
            className="rail-user-action"
            title={t('settings.nav.connection')}
            aria-label={t('settings.nav.connection')}
            onClick={(event) => {
              event.stopPropagation()
              openSettings('connection')
            }}
          >
            <svg className="icon" aria-hidden="true">
              <use href="#i-cpu" />
            </svg>
          </button>
          <button
            type="button"
            className="rail-user-action"
            title={t('account.settings')}
            aria-label={t('account.settings')}
            onClick={(event) => {
              event.stopPropagation()
              openSettings('profile')
            }}
          >
            <svg className="icon" aria-hidden="true">
              <use href="#i-ws-gear" />
            </svg>
          </button>
        </div>
      </div>

      {accountOpen ? (
        <div
          ref={accountMenu}
          className="proto-account-menu sf-site"
          role="menu"
          aria-label={t('account.aria')}
          onClick={(event) => event.stopPropagation()}
        >
          <div>
            <button type="button" className="account-item" role="menuitem" onClick={() => openSettings('profile')}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-ws-gear" />
              </svg>
              <span>{t('account.settings')}</span>
              <kbd>Ctrl+,</kbd>
            </button>
            <button
              type="button"
              className="account-item"
              role="menuitem"
              onClick={() => openSettings('appearance')}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-palette" />
              </svg>
              <span>{t('account.theme')}</span>
              <em>{themeLabel}</em>
              <svg className="icon account-item-chev" aria-hidden="true">
                <use href="#i-chevron-right" />
              </svg>
            </button>
            <button
              type="button"
              className="account-item"
              role="menuitem"
              onClick={() => openSettings('appearance')}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-globe" />
              </svg>
              <span>{t('account.language')}</span>
              <em>{localeLabel}</em>
              <svg className="icon account-item-chev" aria-hidden="true">
                <use href="#i-chevron-right" />
              </svg>
            </button>
            <button
              type="button"
              className="account-item"
              role="menuitem"
              onClick={() => openSettings('general')}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-ws-sliders" />
              </svg>
              <span>{t('account.general')}</span>
            </button>
            <div className="account-menu-divider"></div>
            <SlotHost
              slot="account.menu.items"
              context={{
                user: { name: accountName, email: accountEmail, role: accountRole },
                close: closeAccount,
              }}
            />
            <button type="button" className="account-logout" role="menuitem" onClick={logout}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-logout" />
              </svg>
              <span>{t('account.logout')}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}