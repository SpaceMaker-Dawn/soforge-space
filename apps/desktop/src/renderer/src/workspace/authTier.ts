import {
  AUTH_RED_LINE_KEYS,
  AUTH_SURFACES,
  AUTH_TIER_IDS,
  AUTH_TIER_MIN_COUNT,
  AUTH_TIER_TONES,
  AUTH_TIERS,
  BUILTIN_DEFAULT_TIER,
  UNGOVERNED_SURFACES,
  authTierOf,
  authTierPolicyOverride,
  authTierSelectableId,
  authTierTableProblem,
  defaultableAuthTiers,
  firstAuthTier,
  selectableAuthTiers,
  type AuthRedLineKey,
  type AuthSurfaceId,
  type AuthTierDescriptor,
  type AuthTierId,
  type AuthTierPolicy,
  type AuthTierPolicyProduct,
  type AuthTierTone,
} from './authTiers'

/**
 * 1097 授权档位 L1-2：**档位门面**——对外只暴露这一枚入口（`composerMode.ts` 之于模式轴同位）。
 *
 * 组件与设置页一律 `@/workspace/authTier`，不直连注册表文件；本文件对注册表**只转发不加语义**
 * （1094 踩过的 6 个 TS2724 就是门面漏转发），所以导出清单与 `authTiers.ts` 的导出集一一对应，
 * 由 `tests/renderer/auth-tier-registry.test.ts` 逐名核对两份清单，不靠人眼。
 *
 * 唯一的派生件是 `AUTH_TIER_CHIP_ICON`（芯片右侧的箭头条 sprite 名）——它与表无关、属本组件族
 * 共用的静态资源位，因此不放注册表。
 */
export {
  AUTH_RED_LINE_KEYS,
  AUTH_SURFACES,
  AUTH_TIER_IDS,
  AUTH_TIER_MIN_COUNT,
  AUTH_TIER_TONES,
  AUTH_TIERS as AUTH_TIER_TABLE,
  BUILTIN_DEFAULT_TIER,
  UNGOVERNED_SURFACES,
  authTierOf,
  authTierPolicyOverride,
  authTierSelectableId,
  authTierTableProblem,
  defaultableAuthTiers,
  firstAuthTier,
  selectableAuthTiers,
  type AuthRedLineKey,
  type AuthSurfaceId,
  type AuthTierDescriptor,
  type AuthTierId,
  type AuthTierPolicy,
  type AuthTierPolicyProduct,
  type AuthTierTone,
}

/** 芯片的展开箭头 sprite（菜单与芯片共用，不新增图标资源——1091 FE-04 口径） */
export const AUTH_TIER_CHIP_ICON = 'i-chevron-down'

/**
 * 芯片/菜单一行的图标与色彩语义（表字段直读，缺行时落内置默认档那一行）。
 * 之所以要有 `fallback`：会话里存着的值可能已被改表（帧 17 的「诚实面」口径——只降级显示，不改写已存值）。
 */
export function authTierView(tier: unknown): { icon: string; tone: AuthTierTone; labelKey: string; descKey: string } {
  const row = authTierOf(tier) ?? authTierOf(BUILTIN_DEFAULT_TIER)
  return {
    icon: row?.icon ?? '',
    tone: row?.tone ?? 'neutral',
    labelKey: row?.labelKey ?? '',
    descKey: row?.descKey ?? '',
  }
}

/** 播报正文的词条键（F-05：一次播报，正文自带「红线仍在」，组件不拼串） */
export function authTierAnnounceKey(tier: unknown): string {
  return authTierOf(tier)?.announceKey ?? authTierOf(BUILTIN_DEFAULT_TIER)?.announceKey ?? ''
}

/** 选中该档前是否需要行内确认（Q-05）——只问表，不在组件里点名档位 */
export function authTierNeedsConfirm(tier: unknown): boolean {
  return Boolean(authTierOf(tier)?.confirmOnSelect)
}
