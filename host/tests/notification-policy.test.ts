import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getName: () => 'SoForge Harness' },
  Notification: class Notification {},
  shell: { openExternal: vi.fn() },
}))

import {
  defaultNotificationText,
  normalizeNotificationPrefs,
  shouldDeliverNotification,
} from '../src/main/notifications'
import { DEFAULT_NOTIFICATION_PREFS } from '@soforge/harness-protocol'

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

  it('兜底文案自洽：无占位符残留、无空槽破句（N2）', () => {
    const permission = defaultNotificationText('permission-request')
    const waiting = defaultNotificationText('waiting-answer')
    for (const text of [permission, waiting]) {
      expect(text.title.trim()).not.toBe('')
      expect(text.body.trim()).not.toBe('')
      expect(text.body).not.toMatch(/\{\w+\}/)
      // 「请求执行技能 ，请返回工作台确认。」这类由空槽拼出的破句不得再出现
      expect(text.body).not.toMatch(/(技能|，)\s*(，|。)/)
    }
  })
})