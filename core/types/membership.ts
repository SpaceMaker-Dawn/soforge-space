/**
 * 会员身份判定是跨端准入规则：工作台等会员能力必须使用同一口径。
 * 0 到期时间表示永久有效；缺失、none、未知等级与已到期时间均视为无会员。
 */
export interface MembershipIdentity {
  vipLevel?: string | null
  vipExpireAt?: number | null
}

export function isActiveMembership(identity: MembershipIdentity | null | undefined, now = Date.now()): boolean {
  if (!identity) return false
  const level = (identity.vipLevel ?? '').trim().toLowerCase()
  if (level !== 'vip' && level !== 'svip') return false
  const expiresAt = Number(identity.vipExpireAt ?? 0)
  if (!Number.isFinite(expiresAt) || expiresAt < 0) return false
  return expiresAt === 0 || expiresAt > now
}

export type InactiveMembershipReason = 'expired' | 'noPermission'

export function inactiveMembershipReason(
  identity: MembershipIdentity | null | undefined,
  now = Date.now(),
): InactiveMembershipReason {
  const expiresAt = Number(identity?.vipExpireAt ?? 0)
  if (Number.isFinite(expiresAt) && expiresAt > 0 && expiresAt <= now) return 'expired'
  return 'noPermission'
}
