import { describe, expect, it } from 'vitest'
import { DEFAULT_TRAY_PREFS } from '@spaceforge/harness-protocol'
import {
  MAX_TRAY_TASK_COUNT,
  normalizeTaskCount,
  normalizeTrayPrefs,
  resolveCloseAction,
  shouldConfirmQuit,
} from '../src/main/tray-policy'

const minimize = { closeToTray: true, closeBehavior: 'minimize-to-tray' as const }
const quit = { closeToTray: false, closeBehavior: 'quit' as const }
const ask = { closeToTray: false, closeBehavior: 'ask' as const }

describe('resolveCloseAction', () => {
  it('minimizes to the tray by default', () => {
    expect(resolveCloseAction(DEFAULT_TRAY_PREFS, false, true, 0)).toBe('hide')
  })

  it('keeps running tasks alive when minimizing', () => {
    expect(resolveCloseAction(minimize, false, true, 2)).toBe('hide')
  })

  it('quits when the window behavior is quit and no task is running', () => {
    expect(resolveCloseAction(quit, false, true, 0)).toBe('quit')
  })

  it('asks for an extra confirmation when quitting with running tasks', () => {
    expect(resolveCloseAction(quit, false, true, 2)).toBe('confirm')
  })

  it('asks every time when the close behavior is ask', () => {
    expect(resolveCloseAction(ask, false, true, 0)).toBe('ask')
    expect(resolveCloseAction(ask, false, true, 3)).toBe('ask')
  })

  it('does not intercept close while quitting', () => {
    expect(resolveCloseAction(minimize, true, true, 2)).toBe('quit')
  })

  it('quits when the tray host is unavailable', () => {
    expect(resolveCloseAction(minimize, false, false, 0)).toBe('quit')
    expect(resolveCloseAction(minimize, false, false, 1)).toBe('confirm')
  })
})

describe('normalizeTrayPrefs', () => {
  it('fills closeBehavior from legacy closeToTray', () => {
    expect(normalizeTrayPrefs({ closeToTray: false })).toEqual({
      closeToTray: false,
      closeBehavior: 'quit',
    })
    expect(normalizeTrayPrefs({ closeToTray: true })).toEqual({
      closeToTray: true,
      closeBehavior: 'minimize-to-tray',
    })
  })

  it('normalizes invalid values and keeps both fields consistent', () => {
    expect(normalizeTrayPrefs({ closeBehavior: 'ask', closeToTray: true })).toEqual({
      closeToTray: false,
      closeBehavior: 'ask',
    })
    expect(normalizeTrayPrefs({ closeBehavior: 'invalid' })).toEqual(DEFAULT_TRAY_PREFS)
    expect(normalizeTrayPrefs(null)).toEqual(DEFAULT_TRAY_PREFS)
  })
})

describe('shouldConfirmQuit', () => {
  it('only asks when tasks are running', () => {
    expect(shouldConfirmQuit(0)).toBe(false)
    expect(shouldConfirmQuit(1)).toBe(true)
    expect(shouldConfirmQuit(2)).toBe(true)
  })
})

describe('normalizeTaskCount', () => {
  it('keeps valid counts and clamps the display limit', () => {
    expect(normalizeTaskCount(2)).toBe(2)
    expect(normalizeTaskCount('1')).toBe(1)
    expect(normalizeTaskCount(1.7)).toBe(1)
    expect(normalizeTaskCount(MAX_TRAY_TASK_COUNT + 50)).toBe(MAX_TRAY_TASK_COUNT)
  })

  it('folds invalid values to zero', () => {
    expect(normalizeTaskCount(0)).toBe(0)
    expect(normalizeTaskCount(-3)).toBe(0)
    expect(normalizeTaskCount(Number.NaN)).toBe(0)
    expect(normalizeTaskCount(undefined)).toBe(0)
    expect(normalizeTaskCount('abc')).toBe(0)
  })
})