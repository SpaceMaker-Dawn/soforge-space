import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getName: () => 'SoForge Harness' },
  Notification: class Notification {},
  shell: { openExternal: vi.fn() },
}))

import {
  normalizeNotificationPrefs,
  shouldDeliverNotification,
} from '../src/main/notifications'
import { DEFAULT_NOTIFICATION_PREFS } from '@spaceforge/harness-protocol'

describe('notification policy', () => {
  it('normalizes missing and invalid preferences to stable defaults', () => {
    expect(normalizeNotificationPrefs(undefined)).toEqual(DEFAULT_NOTIFICATION_PREFS)
    expect(normalizeNotificationPrefs({ turnComplete: 'nope', permissionRequest: 1 })).toEqual({
      ...DEFAULT_NOTIFICATION_PREFS,
      permissionRequest: true,
    })
    expect(normalizeNotificationPrefs({ turnComplete: 'always', waitingAnswer: false })).toEqual({
      turnComplete: 'always',
      permissionRequest: true,
      waitingAnswer: false,
    })
  })

  it('honors turn completion delivery timing', () => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, turnComplete: 'always' as const }
    expect(shouldDeliverNotification(prefs, 'turn-complete', true)).toBe(true)
    expect(shouldDeliverNotification(prefs, 'turn-complete', false)).toBe(true)

    const unfocused = { ...prefs, turnComplete: 'unfocused' as const }
    expect(shouldDeliverNotification(unfocused, 'turn-complete', true)).toBe(false)
    expect(shouldDeliverNotification(unfocused, 'turn-complete', false)).toBe(true)

    const never = { ...prefs, turnComplete: 'never' as const }
    expect(shouldDeliverNotification(never, 'turn-complete', false)).toBe(false)
  })

  it('honors independent permission and answer switches', () => {
    const prefs = {
      turnComplete: 'unfocused' as const,
      permissionRequest: false,
      waitingAnswer: true,
    }
    expect(shouldDeliverNotification(prefs, 'permission-request', false)).toBe(false)
    expect(shouldDeliverNotification(prefs, 'waiting-answer', true)).toBe(true)
    expect(shouldDeliverNotification({ ...prefs, waitingAnswer: false }, 'waiting-answer', false)).toBe(false)
  })
})