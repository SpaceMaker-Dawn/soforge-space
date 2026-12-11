import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useI18n } from '@/i18n'
import { authTierNeedsConfirm, authTierOf, selectableAuthTiers, type AuthTierId } from '@/workspace/authTier'
import type { AuthTierMenuState } from '@/components/workspace/AuthTierChip'

/**
 * 1097 授权档位 L1-3 / L1-2：档位弹层。
 *
 * **行数只来自注册表**（`selectableAuthTiers()`）——本文件不出现任何档位名字面量，
 * 加一行表 = 这里多一行（`tests/renderer/auth-tier-composer-dom.test.tsx` 的注入用例钉住这条）。
 * 行式与容器复用 1094 的「+」菜单（`.composer-add-menu` / `.composer-add-item`），
 * 只叠加 `.auth-tier-*` 的语义色，DOM 同样挂在 `.composer-bar` 之下以免被 `overflow-x:auto` 裁掉。
 *
 * 两处刻意不落模态（Q-05 已签）：
 * ① 高危档选择前的确认在**行内展开**两枚按钮，不叠 `UiModal`；
 * ② 在途运行时只给一条「自下一次工具调用起生效」的说明行——档位切换不改本次运行（Q-01 已签）。
 */
export interface AuthTierMenuProps {
  state: AuthTierMenuState
  /** 智能体链是否有运行在途（F-15 说明行判据；档位只接智能体链 ⇒ 直调出图的 `running` 不算，第 7 轮 F5） */
  running: boolean
}

export function AuthTierMenu({ state, running }: AuthTierMenuProps) {
  const { t } = useI18n()
  const [pending, setPending] = useState<string | null>(null)
  const current = state.resolution.tier

  function pick(id: string, tier: AuthTierId, needsConfirm: boolean) {
    // 第 7 轮 F6（V5-03 旁路）：高危档只认行内「确认授予」钮——再点同一行只切换确认，绝不落值
    if (needsConfirm) {
      setPending(pending === id ? null : id)
      return
    }
    setPending(null)
    state.select(tier)
  }

  useEffect(() => {
    // 第 7 轮 F4（V5-01）：开层即把焦点交给当前项（无命中给首项），方向键与回车都从那里起步
    const rows = tierRowsOf(state.menuRef.current)
    if (!rows.length) return
    const target = rows.find((row) => row.getAttribute('aria-checked') === 'true') ?? rows[0]
    target.focus()
  }, [state.menuRef])

  function onMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!MENU_KEYS.includes(event.key)) return
    const rows = tierRowsOf(event.currentTarget)
    if (!rows.length) return
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    const last = rows.length - 1
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    const next =
      event.key === 'Home' ? 0
        : event.key === 'End' ? last
          : at < 0 ? (step > 0 ? 0 : last)
            : (at + step + rows.length) % rows.length
    event.preventDefault()
    rows[next]?.focus()
  }

  return (
    <div
      ref={state.menuRef}
      className="composer-add-menu auth-tier-menu"
      role="menu"
      aria-label={t('authTier.menu.aria')}
      data-testid="auth-tier-menu"
      data-tier-count={selectableAuthTiers().length}
      onKeyDown={onMenuKey}
    >
      <div className="composer-add-menu-title">{t('authTier.menu.title')}</div>
      <ul>
        {selectableAuthTiers().map((row) => {
          const selected = row.id === current
          const needsConfirm = authTierNeedsConfirm(row.id)
          const confirming = pending === row.id
          return (
            <li role="none" key={row.id}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={`composer-add-item auth-tier-row is-${row.tone}${selected ? ' is-on' : ''}`}
                data-tier={row.id}
                data-tone={row.tone}
                data-testid="auth-tier-row"
                onClick={() => pick(row.id, row.id, needsConfirm)}
              >
                {row.icon && (
                  <svg className="icon" aria-hidden="true">
                    <use href={`#${row.icon}`} />
                  </svg>
                )}
                <b>{t(row.labelKey)}</b>
                {/* D-16-01：说明行改两行折行后仍可能截断（de-DE 最长句需 4 行）⇒ 全文进 `title`，零新键 */}
                <small title={t(row.descKey)}>{t(row.descKey)}</small>
                {selected && (
                  <svg className="icon auth-tier-check" aria-hidden="true" data-testid="auth-tier-current">
                    <use href="#i-check" />
                  </svg>
                )}
              </button>
              {confirming && (
                <div
                  className="auth-tier-confirm"
                  role="group"
                  aria-label={t('authTier.confirmInline.title')}
                  data-testid="auth-tier-confirm"
                >
                  <span>{t('authTier.confirmInline.title')}</span>
                  <button
                    type="button"
                    className="auth-tier-confirm-btn"
                    data-testid="auth-tier-confirm-cancel"
                    onClick={() => setPending(null)}
                  >
                    {t('authTier.confirmInline.cancel')}
                  </button>
                  <button
                    type="button"
                    className="auth-tier-confirm-btn is-danger"
                    data-testid="auth-tier-confirm-ok"
                    onClick={() => {
                      setPending(null)
                      state.select(row.id)
                    }}
                  >
                    {t('authTier.confirmInline.ok')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {running && (
        <div className="composer-add-menu-hint auth-tier-run-hint" data-testid="auth-tier-run-hint">
          <svg className="icon" aria-hidden="true">
            <use href="#i-info" />
          </svg>
          {t('authTier.runScopedHint')}
        </div>
      )}
      {state.resolution.stale && state.resolution.staleValue && (
        <div className="composer-add-menu-hint auth-tier-stale" data-testid="auth-tier-stale">
          {t('authTier.menu.stale', {
            value: state.resolution.staleValue,
            name: t(authTierOf(current)?.labelKey ?? ''),
          })}
        </div>
      )}
      <div className="composer-add-menu-hint auth-tier-unstored" data-testid="auth-tier-unstored">
        {t('authTier.menu.unstored')}
      </div>
    </div>
  )
}

/**
 * 第 7 轮 F4（V5-01）：菜单内的键盘链——键集与 `ui/react-ui` 的 `UiDropdown`（`MENU_KEYS`）取同一口径，
 * 焦点用「真焦点」而非 `aria-activedescendant`（行本来就是 `<button>`，Tab 可达、Enter/Space 原生触发点击）。
 * 定义在组件之后：本文件上方 29-36 行曾被已清理的 `docs/test-report.md` V5-03 钉成区间锚（原文按
 * `git log --oneline -- docs/test-report.md` 回溯），该锚不再存在，但保持「不往常量上方插行」的形制。
 */
const MENU_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End']

/** 菜单行集合（与 `selectableAuthTiers()` 同源，零档位名字面量 ⇒ 加一行表键盘链自动跟随） */
function tierRowsOf(scope: HTMLElement | null): HTMLButtonElement[] {
  return scope ? [...scope.querySelectorAll<HTMLButtonElement>('[data-testid="auth-tier-row"]')] : []
}
