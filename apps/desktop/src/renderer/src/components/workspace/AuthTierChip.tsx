import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useI18n } from '@/i18n'
import { AUTH_TIER_CHIP_ICON, authTierAnnounceKey, authTierOf, type AuthTierId } from '@/workspace/authTier'
import {
  resolveEffectiveTier,
  writeSessionTier,
  type EffectiveTierResolution,
} from '@/services/auth-tier-prefs'

/**
 * 1097 授权档位 L1-3：输入框工具位上的档位芯片（`AuthTierChip`）与它的开合状态（`useAuthTierMenu`）。
 *
 * 落位与形状沿 1094 的「+」菜单先例：芯片在 `.composer-tools` 内（26px，与同行控件等高），
 * 弹层**另挂在 `.composer-bar` 之下**——`.composer-tools` 是 `overflow-x:auto`，向上开的弹层会被裁掉
 * （见 `desktop.css` 的 `.composer-add-menu` 注释）。故本文件只出芯片，菜单组件单独渲染。
 *
 * 窄屏（1024×700）由 CSS 退成 `⚠ ▾`（图标 + 色彩语义 + `aria-label`），
 * 所以**档名永远同时存在于可访问名里**，不靠可见文本承载语义。
 */

/** 播报的自动收起时长（F-05：一次播报，不常驻） */
const ANNOUNCE_TTL_MS = 5000

export interface AuthTierMenuState {
  /** 会话作用域：本批改不落盘，档位只按会话记在本机内存里 */
  sessionId: string | null
  open: boolean
  toggle: () => void
  close: () => void
  /** 选档唯一写入口（菜单行与行内确认都经它） */
  select: (tier: AuthTierId) => void
  /** 当前生效档位（含降级记账）——芯片与菜单共读这一枚 */
  resolution: EffectiveTierResolution
  /** 切换播报正文（null = 无播报） */
  announce: string | null
  btnRef: RefObject<HTMLButtonElement | null>
  menuRef: RefObject<HTMLDivElement | null>
}

/**
 * 档位菜单的开合 / 选档 / 播报状态。点外与 Esc 的收法与「+」菜单一致：
 * 收完把焦点交回芯片，不让光标掉到 body 上。
 */
export function useAuthTierMenu(sessionId: string | null): AuthTierMenuState {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [announce, setAnnounce] = useState<string | null>(null)
  // 读侧即算即读（不缓存派生态）：写一次档位后本组件重渲染，链上其它层的改动也即时反映
  const resolution = resolveEffectiveTier(sessionId)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const close = useCallback(() => setOpen(false), [])
  const toggle = useCallback(() => setOpen((current) => !current), [])

  function select(tier: AuthTierId) {
    writeSessionTier(sessionId, tier)
    const row = authTierOf(tier)
    setAnnounce(row ? t(authTierAnnounceKey(tier)) : null)
    setOpen(false)
    btnRef.current?.focus() // 第 7 轮 F4：菜单随选档卸载 ⇒ 焦点交回芯片，键盘用户不掉到 body（与 Escape 同一条收法）
  }

  // 播报只出现一次、5s 后自动收起（F-05）；卸载时清掉待触发的定时器
  useEffect(() => {
    if (!announce) return
    announceTimer.current = setTimeout(() => setAnnounce(null), ANNOUNCE_TTL_MS)
    return () => {
      if (announceTimer.current) clearTimeout(announceTimer.current)
    }
  }, [announce])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node | null
      if (!target || btnRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      btnRef.current?.focus()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return { sessionId, open, toggle, close, select, resolution, announce, btnRef, menuRef }
}

export interface AuthTierChipProps {
  state: AuthTierMenuState
  /** 开合的唯一入口（视图侧在此顺带收掉「+」菜单，两个弹层不同时出现） */
  onToggle: () => void
}

/** 档位芯片：图标 + 档名 + 展开箭头，高度与同行控件齐平（26px），窄屏由 CSS 只留图标与箭头 */
export function AuthTierChip({ state, onToggle }: AuthTierChipProps) {
  const { t } = useI18n()
  const row = authTierOf(state.resolution.tier)
  const name = row ? t(row.labelKey) : ''
  const tone = row?.tone ?? 'neutral'
  return (
    <button
      ref={state.btnRef}
      type="button"
      className={`auth-tier-chip is-${tone}${state.open ? ' is-open' : ''}`}
      data-testid="auth-tier-chip"
      data-tier={row?.id ?? state.resolution.tier}
      data-tone={tone}
      data-stale={state.resolution.stale ? 'true' : undefined}
      aria-haspopup="menu"
      aria-expanded={state.open}
      aria-label={`${t('authTier.chip.aria')} · ${name}`}
      title={name}
      onClick={onToggle}
      onKeyDown={(event) => {
        // 1097 第 7 轮 F4（V5-01）：方向键在芯片上即可开层（Enter/Space 由原生 `<button>` 天然触发 click）
        if (state.open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
        event.preventDefault()
        onToggle()
      }}
    >
      {row?.icon && (
        <svg className="icon" aria-hidden="true">
          <use href={`#${row.icon}`} />
        </svg>
      )}
      <b className="auth-tier-chip-label">{name}</b>
      <svg className="icon auth-tier-chip-caret" aria-hidden="true">
        <use href={`#${AUTH_TIER_CHIP_ICON}`} />
      </svg>
    </button>
  )
}

/**
 * 切换播报（F-05）：形态对齐 `ToolApprovalOutcome`——一条 `role="status"` 的可见终态，
 * 不叠模态、不常驻。正文来自注册表的 `announceKey`，自带「红线仍在」，组件不拼串。
 */
export function AuthTierAnnounce({ text }: { text: string }) {
  return (
    <div className="auth-tier-announce" role="status" data-testid="auth-tier-announce">
      {text}
    </div>
  )
}
