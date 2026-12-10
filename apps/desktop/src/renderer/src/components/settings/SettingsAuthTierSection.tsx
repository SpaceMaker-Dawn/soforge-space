import { useState } from 'react'
import { UiSelect, type UiSelectOption } from '@soforge/react-ui'
import { useI18n } from '@/i18n'
import {
  hasRuntimeDefaultTier,
  resolveEffectiveTier,
  tierDefaultOptions,
  writeRuntimeDefaultTier,
} from '@/services/auth-tier-prefs'
import {
  BUILTIN_DEFAULT_TIER,
  authTierView,
  type AuthTierId,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-7（F-12）：设置页「默认授权档位」= **已落库两行形制的镜像**，本批零落库。
 *
 * 三条照抄口径（对着 `SettingsAgentsPanel.tsx:193-249` 的模式轴写）：
 * ① 存的那层 / 生效的那层分列两行；② 选项由 `defaultableAuthTiers()` 生成（注册表加档位 = 这里自动多一项），
 * 单选型一律紧凑下拉不用 chips；③ 写后即时复读同一解析函数，不缓存派生态；未配置时「恢复内置默认」置灰。
 *
 * 唯一与模式轴不同的地方写在徽章里：本批 L2-②（存储形状）未授权，
 * 所以这一层是**进程内运行期层**——`settings.scope` 直说「未落盘」，界面上不假装它是设置项。
 */
export function SettingsAuthTierSection() {
  const { t } = useI18n()
  const [resolution, setResolution] = useState(() => resolveEffectiveTier(null))
  const stored = hasRuntimeDefaultTier()
  // 选项与档位名一律来自注册表：本文件不出现任何档位名字面量
  const options: UiSelectOption[] = tierDefaultOptions().map((id) => ({
    value: id,
    label: t(authTierView(id).labelKey),
  }))

  function commit(tier: AuthTierId | null) {
    writeRuntimeDefaultTier(tier)
    setResolution(resolveEffectiveTier(null))
  }

  return (
    <div className="settings-section" data-testid="settings-default-tier">
      <div className="settings-section-head">
        <h2>{t('authTier.settings.title')}</h2>
        <span>{t('authTier.settings.scope')}</span>
      </div>
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-row-copy">
            <b>{t('authTier.settings.title')}</b>
            <small>{t('authTier.settings.desc')}</small>
          </div>
          <div className="settings-agents-value">
            {/* `UiSelect` 的属性是白名单透传（不含 `data-*`），故 testid 落在这枚外层 span 上 */}
            <span className="settings-tier-select" data-testid="settings-default-tier-select">
              <UiSelect
                className="settings-row-select"
                size="small"
                aria-label={t('authTier.settings.title')}
                options={options}
                value={resolution.tier}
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
