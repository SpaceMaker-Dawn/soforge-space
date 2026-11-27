import {
  inactiveMembershipReason,
  isActiveMembership,
  type MembershipIdentity,
} from '@desktop/shared/types'
import type { WorkbenchLicenseFailureReason } from '@desktop/shared/ipc'

export type MembershipNoticeReason =
  | 'expired'
  | 'noPermission'
  | 'licenseExpired'
  | 'deviceCheck'
  | 'offline'

export function membershipNoticeReason(
  reason: WorkbenchLicenseFailureReason | undefined,
  profile: MembershipIdentity | null | undefined,
  now: number,
): MembershipNoticeReason | null {
  if (reason === 'notAuthenticated') return null
  if (reason === 'offline') return 'offline'
  if (reason === 'licenseExpired') return 'licenseExpired'
  if (reason === 'licenseInvalid' || reason === 'deviceMismatch' || reason === 'clockRollback') {
    return 'deviceCheck'
  }
  if (reason === 'membershipRequired') return inactiveMembershipReason(profile, now)
  if (!reason && profile && !isActiveMembership(profile, now)) {
    return inactiveMembershipReason(profile, now)
  }
  return null
}