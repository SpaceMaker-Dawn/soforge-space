import type { CSSProperties } from 'react'
import { UiSelect, type UiSelectOption, type UiSelectValue } from '@spaceforge/react-ui'
import type { FontSize, UiFontSize } from '@core'
import type { DesktopLocale } from '@/runtime'
import { useI18n } from '@/i18n'
import { setFontSize, useFontSize } from '@/services/font-size'
import { setUiFontSize, useUiFontSize } from '@/services/ui-scale'
import { setTheme, useThemeStyle } from '@/services/theme'

const themeIds = ['ironcore', 'nexus', 'daylight'] as const

export interface SettingsAppearancePanelProps {
  style?: CSSProperties
}

export function SettingsAppearancePanel({ style }: SettingsAppearancePanelProps) {
  const { t, locale, setLocale, options: localeOptionsSource } = useI18n()
  const currentThemeStyle = useThemeStyle()
  const fontSize = useFontSize()
  const uiFontSize = useUiFontSize()

  // 字体档位：只影响会话正文与提示词输入框，档位与像素映射见 1062 需求清单 Q1
  const fontSizeOptions: UiSelectOption[] = [
    { label: t('settings.appearance.fontSizeSmall'), value: 'small', description: '13px' },
    { label: t('settings.appearance.fontSizeMedium'), value: 'medium', description: '15px' },
    { label: t('settings.appearance.fontSizeLarge'), value: 'large', description: '17px' },
  ]

  // 界面档位：除会话外全部界面整体等比缩放，默认「中」= 现状（1077）
  const uiFontSizeOptions: UiSelectOption[] = [
    { label: t('settings.appearance.fontSizeSmall'), value: 'small', description: '90%' },
    { label: t('settings.appearance.fontSizeMedium'), value: 'medium', description: '100%' },
    { label: t('settings.appearance.fontSizeLarge'), value: 'large', description: '110%' },
  ]

  const localeOptions: UiSelectOption[] = localeOptionsSource.map((option) => ({
    label: t(`account.languages.${option.id}`),
    value: option.id,
  }))

  function chooseFontSize(value: UiSelectValue) {
    if (typeof value === 'string') setFontSize(value as FontSize)
  }

  function chooseUiFontSize(value: UiSelectValue) {
    if (typeof value === 'string') setUiFontSize(value as UiFontSize)
  }

  function chooseLocale(value: UiSelectValue) {
    if (typeof value !== 'string') return
    setLocale(value as DesktopLocale)
  }

  return (
    <section className="settings-page" aria-label={t('settings.appearance.aria')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.appearance.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.appearance.title')}</h1>
        <p>{t('settings.appearance.desc')}</p>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.appearance.theme')}</h2>
          <span>{t('settings.appearance.themeMono')}</span>
        </div>
        <div className="settings-theme-grid" role="radiogroup" aria-label={t('settings.appearance.theme')}>
          {themeIds.map((id) => (
            <button
              key={id}
              type="button"
              className={`settings-theme-card${currentThemeStyle === id ? ' is-active' : ''}`}
              role="radio"
              aria-checked={currentThemeStyle === id}
              onClick={() => setTheme(id)}
            >
              <span className={`settings-theme-preview is-${id}`} aria-hidden="true">
                <i></i>
                <b></b>
              </span>
              <span className="settings-theme-copy">
                <b>{t(`account.themes.${id}.name`)}</b>
                <small>{t(`account.themes.${id}.desc`)}</small>
              </span>
              <span className="settings-theme-check">
                <svg className="icon">
                  <use href="#i-check" />
                </svg>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.appearance.fontSize')}</h2>
          <span>{t('settings.appearance.fontSizeMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.appearance.fontSizeTitle')}</b>
              <small>{t('settings.appearance.fontSizeDesc')}</small>
            </div>
            <UiSelect
              className="settings-row-select"
              size="small"
              options={fontSizeOptions}
              value={fontSize}
              onChange={chooseFontSize}
            />
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.appearance.uiFontSizeTitle')}</b>
              <small>{t('settings.appearance.uiFontSizeDesc')}</small>
            </div>
            <UiSelect
              className="settings-row-select"
              size="small"
              options={uiFontSizeOptions}
              value={uiFontSize}
              onChange={chooseUiFontSize}
            />
          </div>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.appearance.language')}</h2>
          <span>{t('settings.appearance.languageMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.appearance.languageTitle')}</b>
              <small>{t('settings.appearance.languageDesc')}</small>
            </div>
            <UiSelect
              className="settings-row-select"
              size="small"
              options={localeOptions}
              value={locale}
              onChange={chooseLocale}
            />
          </div>
        </div>
        <p className="settings-note">{t('settings.appearance.languageNote')}</p>
      </div>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.appearance.motion')}</h2>
          <span>{t('settings.appearance.motionMono')}</span>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-copy">
              <b>{t('settings.appearance.motionTitle')}</b>
              <small>{t('settings.appearance.motionDesc')}</small>
            </div>
            <span className="settings-row-value">{t('settings.appearance.motionValue')}</span>
          </div>
        </div>
      </div>
    </section>
  )
}