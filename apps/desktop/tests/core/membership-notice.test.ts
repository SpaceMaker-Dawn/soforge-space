import { describe, expect, test } from 'vitest'
import { membershipNoticeReason } from '@/components/membershipNotice'

const now = 1_000

describe('membershipNoticeReason', () => {
  test('maps membership failures from the profile', () => {
    expect(
      membershipNoticeReason('membershipRequired', { vipLevel: 'vip', vipExpireAt: now }, now),
    ).toBe('expired')
    expect(membershipNoticeReason('membershipRequired', { vipLevel: 'none', vipExpireAt: -1 }, now)).toBe(
      'noPermission',
    )
  })

  test('keeps license and network failures distinct', () => {
    expect(membershipNoticeReason('licenseExpired', null, now)).toBe('licenseExpired')
    expect(membershipNoticeReason('offline', null, now)).toBe('offline')
    expect(membershipNoticeReason('licenseInvalid', null, now)).toBe('deviceCheck')
    expect(membershipNoticeReason('deviceMismatch', null, now)).toBe('deviceCheck')
    expect(membershipNoticeReason('clockRollback', null, now)).toBe('deviceCheck')
  })

  test('does not turn authentication into a permission notice', () => {
    expect(membershipNoticeReason('notAuthenticated', null, now)).toBeNull()
  })

  test('uses the profile when no license reason is present', () => {
    expect(membershipNoticeReason(undefined, { vipLevel: 'vip', vipExpireAt: 0 }, now)).toBeNull()
    expect(membershipNoticeReason(undefined, { vipLevel: 'none', vipExpireAt: -1 }, now)).toBe(
      'noPermission',
    )
  })
})
