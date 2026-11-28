import { useEffect, useRef, type CSSProperties } from 'react'
import { useI18n } from '@/i18n'
import { authStore, useStore } from '@/runtime'
import { useAccountAvatar } from '@/services/avatar'
import { currentRole } from '@/services/auth'
import { openExternal } from '@/services/desktop'
import { sfSiteUrl } from '@/runtime/services/app-config'
import { useEngineState } from '@/services/engine'
import { showToast } from '@/services/toast'
import { copyPlainText } from '@/workspace/utils'

export interface SettingsProfilePanelProps {
  sessionCount: number
  archivedCount: number
  storageLabel: string
  onLogout: () => void
  /** 1069：未登录态「立即登录」入口 */
  onSignIn?: () => void
  style?: CSSProperties
}

export function SettingsProfilePanel({
  sessionCount,
  archivedCount,
  storageLabel,
  onLogout,
  onSignIn,
  style,
}: SettingsProfilePanelProps) {
  const { t } = useI18n()
  const auth = useStore(authStore)
  const engine = useEngineState()
  const nameHeading = useRef<HTMLHeadingElement | null>(null)

  const user = auth.profile ?? auth.session?.user ?? null
  const displayName = user?.nickname || user?.email?.split('@')[0] || 'OPERATOR'
  const { avatarUrl, showAvatarImage, onAvatarError } = useAccountAvatar()
  const avatarLetter = displayName.charAt(0).toUpperCase()
  const email = user?.email || ''
  const role = currentRole()
  const roleLabel = role ? t(`account.roles.${role}`) : t('account.roles.creator')
  const membershipLabel = (() => {
    if (role === 'operator') return t('settings.profile.operatorFree')
    const level = auth.profile?.level || auth.profile?.vipLevel || user?.vipLevel || ''
    return level || 'FREE'
  })()
  const levelChip = auth.profile?.level || user?.levelCode || ''
  const vipTier = (() => {
    const level = (auth.profile?.vipLevel || user?.vipLevel || '').toLowerCase()
    if (level === 'svip') return 'svip'
    if (level === 'vip') return 'vip'
    return 'regular'
  })()
  const vipBadgeLabel =
    vipTier === 'svip'
      ? t('settings.profile.memberSvip')
      : vipTier === 'vip'
        ? t('settings.profile.memberVip')
        : t('settings.profile.memberRegular')
  const latencyLabel = engine.state === 'online' && engine.latencyMs > 0 ? String(engine.latencyMs) : '—'

  useEffect(() => {
    nameHeading.current?.focus?.()
  }, [])

  // 1069：未登录时资料区显示登录引导，本地统计不受影响
  if (!auth.session) {
    return (
      <section className="settings-page" aria-label={t('settings.profile.aria')} style={style}>
        <div className="settings-signin-guide">
          <span className="settings-avatar" aria-hidden="true">
            <svg className="icon">
              <use href="#i-user" />
            </svg>
          </span>
          <div className="settings-identity">
            <h1>{t('settings.profile.signedOutTitle')}</h1>
            <p>{t('settings.profile.signedOutDesc')}</p>
          </div>
          {onSignIn && (
            <button type="button" className="btn btn-sm" onClick={onSignIn}>
              {t('loginNotice.signIn')}
            </button>
          )}
        </div>
      </section>
    )
  }

  async function copyEmail() {
    const copied = await copyPlainText(email)
    showToast(copied ? t('toasts.copied') : t('toasts.copyFailed'))
  }

  async function openSite(path: string, message: string) {
    try {
      await openExternal(`${sfSiteUrl()}${path}`)
      showToast(message)
    } catch {
      showToast(t('toasts.externalFailed'))
    }
  }

  return (
    <section className="settings-page" aria-label={t('settings.profile.aria')} style={style}>
      <header className="settings-profile">
        <span className="settings-avatar" aria-hidden="true">
          {showAvatarImage ? <img src={avatarUrl} alt="" onError={onAvatarError} /> : avatarLetter}
          <i></i>
        </span>
        <div className="settings-identity">
          <div className="settings-name-row">
            <h1 ref={nameHeading} tabIndex={-1}>
              {displayName}
            </h1>
            <span className="settings-chip">{roleLabel}</span>
            {levelChip && <span className="settings-chip is-quiet">{levelChip}</span>}
            <span className={`settings-vip-badge is-${vipTier}`}>{vipBadgeLabel}</span>
          </div>
          <div className="settings-email">
            <span>{email}</span>
            <button
              type="button"
              className="settings-copy"
              aria-label={t('settings.profile.copyEmail')}
              onClick={() => void copyEmail()}
            >
              <svg className="icon">
                <use href="#i-copy" />
              </svg>
            </button>
          </div>
        </div>
        <div className="settings-profile-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void openSite('/me', t('settings.profile.manageToast'))}
          >
            <svg className="icon">
              <use href="#i-external" />
            </svg>
            {t('settings.profile.manage')}
          </button>
        </div>
      </header>

      <div className="settings-stats" aria-label={t('settings.profile.statsAria')}>
        <div className="settings-stat">
          <b>{sessionCount}</b>
          <span>{t('settings.profile.stats.sessions')}</span>
          <small>{t('settings.profile.stats.sessionsSub')}</small>
        </div>
        <div className="settings-stat">
          <b>{archivedCount}</b>
          <span>{t('settings.profile.stats.archived')}</span>
          <small>{t('settings.profile.stats.archivedSub')}</small>
        </div>
        <div className="settings-stat">
          <b>{storageLabel}</b>
          <span>{t('settings.profile.stats.storage')}</span>
          <small>{t('settings.profile.stats.storageSub')}</small>
        </div>
        <div className="settings-stat">
          <b>{latencyLabel} ms</b>
          <span>{t('settings.profile.stats.latency')}</span>
          <small>{t('settings.profile.stats.latencySub')}</small>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.profile.account')}</h2>
          <span>{t('settings.profile.accountMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.profile.email')}</b>
              <small>{t('settings.profile.emailDesc')}</small>
            </div>
            <span className="settings-row-value">{email}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.profile.role')}</b>
              <small>{t('settings.profile.roleDesc')}</small>
            </div>
            <span className="settings-badge is-accent">{roleLabel}</span>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.profile.vip')}</b>
              <small>{t('settings.profile.vipDesc')}</small>
            </div>
            <span className="settings-badge">{membershipLabel}</span>
          </div>
          <div className="settings-divider"></div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.profile.logout')}</b>
              <small>{t('settings.profile.logoutDesc')}</small>
            </div>
            <button type="button" className="settings-logout" onClick={onLogout}>
              <svg className="icon">
                <use href="#i-logout" />
              </svg>
              {t('settings.profile.logout')}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}