import { useState } from 'react'
import { UiSelect, type UiSelectOption } from '@soforge/react-ui'
import { useI18n } from '@/i18n'
import {
  hasTierScope, hasWorkspaceDefaultTier,
  resolveEffectiveTier,
  tierDefaultOptions,
  writeWorkspaceDefaultTier,
} from '@/services/auth-tier-prefs'
import {
  BUILTIN_DEFAULT_TIER,
  authTierView,
  type AuthTierId,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-7（F-12）+ 第 33 轮落盘：设置页「默认授权档位」= **工作区用户层**，写侧即落本机偏好。
 *
 * 三条照抄口径（对着 `SettingsAgentsPanel.tsx:193-249` 的模式轴写）：
 * ① 存的那层 / 生效的那层分列两行；② 选项由 `defaultableAuthTiers()` 生成（注册表加档位 = 这里自动多一项），
 * 单选型一律紧凑下拉不用 chips；③ 写后即时复读同一解析函数，不缓存派生态；未配置时「恢复内置默认」置灰。
 *
 * 第 33 轮起两侧都是 `ws.<id>` 一行盘上偏好（作用域取自已记的「最后工作区」指针，与模式轴同源）；
 * 仍然不同的一点是档位多一条**宿主镜像**：写侧每落一次都把生效档解析出的策略值推给宿主（见档位模块）。
 */
export function SettingsAuthTierSection() {
  const { t } = useI18n()
  const [resolution, setResolution] = useState(() => resolveEffectiveTier(null))
  const stored = hasWorkspaceDefaultTier(); const scoped = hasTierScope() // 1097 第 34 轮 S-1：无工作区作用域时用户层落不进盘（`writeWorkspaceDefaultTier` 的 `:135` 走进程内标量那一条），界面上的「按工作区存本机」就是假话——那一下不承诺存储，下拉置灰
  // 选项与档位名一律来自注册表：本文件不出现任何档位名字面量
  const options: UiSelectOption[] = tierDefaultOptions().map((id) => ({
    value: id,
    label: t(authTierView(id).labelKey),
  }))

  function commit(tier: AuthTierId | null) {
    writeWorkspaceDefaultTier(tier)
    setResolution(resolveEffectiveTier(null))
  }

  return (
    <div className="settings-section" data-testid="settings-default-tier">
      <div className="settings-section-head">
        <h2>{t('authTier.settings.title')}</h2>
        {scoped ? <span>{t('authTier.settings.scope')}</span> : null} {/* 无作用域态不渲染这句落盘承诺（S-1）；六语词条数不动，闸门 C-09b 词条槽与本批键数口径均不受影响 */}
      </div>
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-row-copy">
            <b>{t('authTier.settings.title')}</b>
            {scoped ? <small>{t('authTier.settings.desc')}</small> : null} {/* S-1：同一句假话的另一半——无作用域时「（存本机）」不成立 */}
          </div>
          <div className="settings-agents-value">
            {/* `UiSelect` 的属性是白名单透传（不含 `data-*`），故 testid 落在这枚外层 span 上；`:61` 的 `disabled={!scoped}` 是 S-1（第 34 轮）——无工作区作用域时这一档写不进盘（写侧走 `runtimeDefaultTier` 那条进程内标量腿），置灰而不是让用户以为点了就重启仍生效 */}
            <span className="settings-tier-select" data-testid="settings-default-tier-select">
              <UiSelect
                className="settings-row-select"
                size="small"
                aria-label={t('authTier.settings.title')}
                options={options}
                value={resolution.tier} disabled={!scoped}
                onChange={(value) => {
                  if (typeof value === 'string') commit(value as AuthTierId)
                }}
              />
            </span>
            <button
              type="button"
              className="settings-badge"
              data-testid="settings-default-tier-reset"
              disabled={!stored}
              onClick={() => commit(null)}
            >
              {t('authTier.settings.reset')}
            </button>
          </div>
        </div>
        <div className="settings-row" data-testid="settings-default-tier-effective">
          <div className="settings-row-copy">
            <b>{t('authTier.settings.effective')}</b>
            <small>{t('authTier.settings.effectiveSource')}</small>
          </div>
          <div className="settings-agents-value">
            <span className="settings-badge is-accent">
              {t(authTierView(resolution.tier).labelKey)}
            </span>
            <span className="settings-badge is-muted">
              {t('authTier.settings.builtin', {
                name: t(authTierView(BUILTIN_DEFAULT_TIER).labelKey),
              })}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
