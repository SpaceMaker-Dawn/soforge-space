import type { UiTheme, UiThemeMode } from '@spaceforge/react-ui'
import { createStore, useStore } from '../store'

export type ThemeStyle = UiTheme
export type ThemeMode = UiThemeMode

export interface ThemeStyleConfig {
  id: ThemeStyle
  name: string
  nameEn: string
  logoText: string
  description: string
  defaultMode: ThemeMode
  primary: string
  primaryLight: string
  primaryDark: string
  primaryForeground: string
  secondary: string
  secondaryLight: string
  secondaryDark: string
  secondaryForeground: string
  background: string
  foreground: string
  card: string
  cardForeground: string
  popover: string
  popoverForeground: string
  muted: string
  mutedForeground: string
  border: string
  input: string
  ring: string
  statusOnline: string
  statusWarning: string
  statusError: string
  bgSurface: string
  bgElevated: string
  radiusSm: string
  radiusMd: string
  radiusLg: string
  radiusXl: string
  fontDisplay: string
  fontBody: string
  cardBorderWidth: string
  cardBoxShadow: string
  cardHoverShadow: string
  glowPrimary: string
  glowSecondary: string
  btnGlowShadow: string
  btnHoverGlowShadow: string
  logoLetterSpacing: string
  logoTextShadow: string
}

export const themeStyles: ThemeStyleConfig[] = [
  {
    id: 'ironcore',
    name: '机甲军事',
    nameEn: 'IRONCORE',
    logoText: 'SpaceForge',
    description: '琥珀橙工业风，金属铆钉，危险条纹，CONFIDENTIAL水印',
    defaultMode: 'dark',
    primary: '#f0a030',
    primaryLight: '#f5be6a',
    primaryDark: '#c07820',
    primaryForeground: '#1a1a1a',
    secondary: '#4ecdc4',
    secondaryLight: '#7ee0d9',
    secondaryDark: '#2ea69e',
    secondaryForeground: '#1a1a1a',
    background: '#1a1a1a',
    foreground: '#d4d0c8',
    card: '#2a2a2a',
    cardForeground: '#d4d0c8',
    popover: '#303030',
    popoverForeground: '#d4d0c8',
    muted: '#5a564e',
    mutedForeground: '#8a8478',
    border: '#444040',
    input: '#333030',
    ring: '#f0a030',
    statusOnline: '#27ae60',
    statusWarning: '#f39c12',
    statusError: '#c0392b',
    bgSurface: '#242424',
    bgElevated: '#2a2a2a',
    radiusSm: '2px',
    radiusMd: '4px',
    radiusLg: '6px',
    radiusXl: '10px',
    fontDisplay: "'Rajdhani', 'Oswald', 'Impact', sans-serif",
    fontBody: "'HarmonyOS Sans SC', 'Noto Sans SC', 'Rajdhani', 'Segoe UI', sans-serif",
    cardBorderWidth: '2px',
    cardBoxShadow: 'inset 0 2px 8px rgba(0,0,0,0.4)',
    cardHoverShadow: 'inset 0 2px 8px rgba(0,0,0,0.4), 0 0 12px rgba(240,160,48,0.15)',
    glowPrimary: 'rgba(240,160,48,0.25)',
    glowSecondary: 'rgba(78,205,196,0.25)',
    btnGlowShadow: '0 0 8px rgba(240,160,48,0.2)',
    btnHoverGlowShadow: '0 0 16px rgba(240,160,48,0.35)',
    logoLetterSpacing: '3px',
    logoTextShadow: '0 0 10px rgba(240,160,48,0.4)',
  },
  {
    id: 'nexus',
    name: '赛博游戏',
    nameEn: 'NEXUS',
    logoText: 'SpaceForge',
    description: '青色霓虹双色调，HUD边角装饰，CRT扫描线',
    defaultMode: 'dark',
    primary: '#00f0ff',
    primaryLight: '#66f7ff',
    primaryDark: '#00b8c5',
    primaryForeground: '#0a0a14',
    secondary: '#ff2d95',
    secondaryLight: '#ff6bb0',
    secondaryDark: '#cc0070',
    secondaryForeground: '#ffffff',
    background: '#0a0a14',
    foreground: '#e0e0ff',
    card: '#12121f',
    cardForeground: '#e0e0ff',
    popover: '#16162a',
    popoverForeground: '#e0e0ff',
    muted: '#555588',
    mutedForeground: '#8888bb',
    border: '#2a2a55',
    input: '#1a1a30',
    ring: '#00f0ff',
    statusOnline: '#22c55e',
    statusWarning: '#f59e0b',
    statusError: '#ef4444',
    bgSurface: '#16162a',
    bgElevated: '#1a1a30',
    radiusSm: '2px',
    radiusMd: '6px',
    radiusLg: '10px',
    radiusXl: '16px',
    fontDisplay: "'Orbitron', 'Rajdhani', monospace",
    fontBody: "'HarmonyOS Sans SC', 'Rajdhani', 'Share Tech Mono', 'Segoe UI', sans-serif",
    cardBorderWidth: '1px',
    cardBoxShadow: 'none',
    cardHoverShadow: '0 0 15px rgba(0,240,255,0.12)',
    glowPrimary: 'rgba(0,240,255,0.25)',
    glowSecondary: 'rgba(255,45,149,0.25)',
    btnGlowShadow: '0 0 10px rgba(0,240,255,0.2)',
    btnHoverGlowShadow: '0 0 20px rgba(0,240,255,0.35), 0 0 40px rgba(0,240,255,0.1)',
    logoLetterSpacing: '3px',
    logoTextShadow: '0 0 12px rgba(0,240,255,0.5), 0 0 24px rgba(0,240,255,0.2)',
  },
  {
    id: 'daylight',
    name: '晨曦',
    nameEn: 'DAYLIGHT',
    logoText: 'SpaceForge',
    description: '浅色纸面与墨青主色，柔和阴影，适合日间长时间使用',
    defaultMode: 'light',
    primary: '#0E7490',
    primaryLight: '#22A6C3',
    primaryDark: '#0B5C73',
    primaryForeground: '#FFFFFF',
    secondary: '#C2186A',
    secondaryLight: '#E45C99',
    secondaryDark: '#9C1154',
    secondaryForeground: '#FFFFFF',
    background: '#F4F7FA',
    foreground: '#17202B',
    card: '#FFFFFF',
    cardForeground: '#17202B',
    popover: '#FFFFFF',
    popoverForeground: '#17202B',
    muted: '#E7EDF4',
    mutedForeground: '#5B6B7C',
    border: '#D8E1EB',
    input: '#FFFFFF',
    ring: '#0E7490',
    statusOnline: '#15803D',
    statusWarning: '#B45309',
    statusError: '#DC2626',
    bgSurface: '#FFFFFF',
    bgElevated: '#F8FAFC',
    radiusSm: '4px',
    radiusMd: '8px',
    radiusLg: '10px',
    radiusXl: '14px',
    fontDisplay: "'Rajdhani', 'HarmonyOS Sans SC', sans-serif",
    fontBody: "'HarmonyOS Sans SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif",
    cardBorderWidth: '1px',
    cardBoxShadow: '0 1px 2px rgba(15,23,42,0.06)',
    cardHoverShadow: '0 6px 20px rgba(15,23,42,0.10)',
    glowPrimary: 'rgba(14,116,144,0.12)',
    glowSecondary: 'rgba(194,24,106,0.10)',
    btnGlowShadow: '0 1px 2px rgba(15,23,42,0.12)',
    btnHoverGlowShadow: '0 6px 16px rgba(14,116,144,0.18)',
    logoLetterSpacing: '1px',
    logoTextShadow: 'none',
  },
]

export const themeStyleStore = createStore<ThemeStyle>(readStoredStyle())

function isThemeStyle(value: string | null): value is ThemeStyle {
  return value === 'ironcore' || value === 'nexus' || value === 'daylight'
}

function readStoredStyle(): ThemeStyle {
  try {
    const stored = localStorage.getItem('theme-style')
    return isThemeStyle(stored) ? stored : 'ironcore'
  } catch {
    return 'ironcore'
  }
}

function styleConfig(styleId: ThemeStyle): ThemeStyleConfig {
  return themeStyles.find((item) => item.id === styleId) ?? themeStyles[0]!
}

export function themeModeOf(styleId: ThemeStyle): ThemeMode {
  return styleConfig(styleId).defaultMode
}

export function applyTheme(styleId: ThemeStyle): void {
  const theme = styleConfig(styleId)
  const mode = themeModeOf(styleId)
  const root = document.documentElement
  root.style.setProperty('--brand-primary', theme.primary)
  root.style.setProperty('--brand-primary-light', theme.primaryLight)
  root.style.setProperty('--brand-primary-dark', theme.primaryDark)
  root.style.setProperty('--brand-primary-foreground', theme.primaryForeground)
  root.style.setProperty('--brand-secondary', theme.secondary)
  root.style.setProperty('--brand-secondary-light', theme.secondaryLight)
  root.style.setProperty('--brand-secondary-dark', theme.secondaryDark)
  root.style.setProperty('--brand-secondary-foreground', theme.secondaryForeground)
  root.style.setProperty('--brand-background', theme.background)
  root.style.setProperty('--brand-foreground', theme.foreground)
  root.style.setProperty('--brand-card', theme.card)
  root.style.setProperty('--brand-card-foreground', theme.cardForeground)
  root.style.setProperty('--brand-popover', theme.popover)
  root.style.setProperty('--brand-popover-foreground', theme.popoverForeground)
  root.style.setProperty('--brand-muted', theme.muted)
  root.style.setProperty('--brand-muted-foreground', theme.mutedForeground)
  root.style.setProperty('--brand-border', theme.border)
  root.style.setProperty('--brand-input', theme.input)
  root.style.setProperty('--brand-ring', theme.ring)
  root.style.setProperty('--color-status-online', theme.statusOnline)
  root.style.setProperty('--color-status-warning', theme.statusWarning)
  root.style.setProperty('--color-status-error', theme.statusError)
  root.style.setProperty('--color-bg-surface', theme.bgSurface)
  root.style.setProperty('--color-bg-elevated', theme.bgElevated)
  root.style.setProperty('--brand-radius-sm', theme.radiusSm)
  root.style.setProperty('--brand-radius-md', theme.radiusMd)
  root.style.setProperty('--brand-radius-lg', theme.radiusLg)
  root.style.setProperty('--brand-radius-xl', theme.radiusXl)
  root.style.setProperty('--font-display', theme.fontDisplay)
  root.style.setProperty('--font-body', theme.fontBody)
  root.style.setProperty('--card-border-width', theme.cardBorderWidth)
  root.style.setProperty('--card-box-shadow', theme.cardBoxShadow)
  root.style.setProperty('--card-hover-shadow', theme.cardHoverShadow)
  root.style.setProperty('--color-glow-primary', theme.glowPrimary)
  root.style.setProperty('--color-glow-secondary', theme.glowSecondary)
  root.style.setProperty('--btn-glow-shadow', theme.btnGlowShadow)
  root.style.setProperty('--btn-hover-glow-shadow', theme.btnHoverGlowShadow)
  root.style.setProperty('--logo-text', theme.logoText)
  root.style.setProperty('--logo-letter-spacing', theme.logoLetterSpacing)
  root.style.setProperty('--logo-text-shadow', theme.logoTextShadow)

  const rgbVars: Array<[string, string]> = [
    ['--brand-primary-rgb', theme.primary],
    ['--brand-primary-light-rgb', theme.primaryLight],
    ['--brand-primary-dark-rgb', theme.primaryDark],
    ['--brand-primary-foreground-rgb', theme.primaryForeground],
    ['--brand-secondary-rgb', theme.secondary],
    ['--brand-secondary-light-rgb', theme.secondaryLight],
    ['--brand-secondary-dark-rgb', theme.secondaryDark],
    ['--brand-secondary-foreground-rgb', theme.secondaryForeground],
    ['--brand-background-rgb', theme.background],
    ['--brand-foreground-rgb', theme.foreground],
    ['--brand-card-rgb', theme.card],
    ['--brand-card-foreground-rgb', theme.cardForeground],
    ['--brand-popover-rgb', theme.popover],
    ['--brand-popover-foreground-rgb', theme.popoverForeground],
    ['--brand-muted-rgb', theme.muted],
    ['--brand-muted-foreground-rgb', theme.mutedForeground],
    ['--brand-border-rgb', theme.border],
    ['--brand-input-rgb', theme.input],
    ['--brand-ring-rgb', theme.ring],
    ['--color-status-online-rgb', theme.statusOnline],
    ['--color-status-warning-rgb', theme.statusWarning],
    ['--color-status-error-rgb', theme.statusError],
    ['--color-bg-surface-rgb', theme.bgSurface],
    ['--color-bg-elevated-rgb', theme.bgElevated],
  ]
  for (const [name, value] of rgbVars) root.style.setProperty(name, hexToRgbChannels(value))

  root.dataset.themeStyle = styleId
  root.dataset.themeMode = mode
  root.style.colorScheme = mode
}

function hexToRgbChannels(hex: string): string {
  const normalized = hex.replace('#', '').trim()
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => char + char)
          .join('')
      : normalized
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value) || full.length !== 6) return '0 0 0'
  return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`
}

export function setTheme(style: ThemeStyle): void {
  themeStyleStore.set(style)
  try {
    localStorage.setItem('theme-style', style)
    localStorage.setItem('theme-mode', themeModeOf(style))
  } catch {
    // 写入失败时主题仅本次运行生效
  }
  applyTheme(style)
}

export function initTheme(): ThemeStyle {
  const style = readStoredStyle()
  themeStyleStore.set(style)
  applyTheme(style)
  return style
}

export function useThemeStyle(): ThemeStyle {
  return useStore(themeStyleStore)
}