import { describe, expect, it } from 'vitest'
import { MAX_TRAY_TASK_COUNT, normalizeTaskCount, resolveCloseAction, shouldConfirmQuit } from '../src/main/tray-policy'

describe('resolveCloseAction', () => {
  it('关闭主界面默认隐藏到系统托盘', () => {
    expect(resolveCloseAction({ closeToTray: true }, false, true, 0)).toBe('hide')
  })

  it('有任务运行时隐藏不中断任务', () => {
    expect(resolveCloseAction({ closeToTray: true }, false, true, 2)).toBe('hide')
  })

  it('偏好关闭且无任务时点关闭即退出', () => {
    expect(resolveCloseAction({ closeToTray: false }, false, true, 0)).toBe('quit')
  })

  it('偏好关闭但有任务时先二次确认', () => {
    expect(resolveCloseAction({ closeToTray: false }, false, true, 2)).toBe('confirm')
  })

  it('退出流程中不再拦截关闭', () => {
    expect(resolveCloseAction({ closeToTray: true }, true, true, 2)).toBe('quit')
  })

  it('托盘不可用且无任务时退回退出，避免窗口无法再唤起', () => {
    expect(resolveCloseAction({ closeToTray: true }, false, false, 0)).toBe('quit')
  })

  it('托盘不可用但有任务时同样先确认', () => {
    expect(resolveCloseAction({ closeToTray: true }, false, false, 1)).toBe('confirm')
  })
})

describe('shouldConfirmQuit', () => {
  it('没有任务时直接退出', () => {
    expect(shouldConfirmQuit(0)).toBe(false)
  })

  it('有任务运行时要求二次确认', () => {
    expect(shouldConfirmQuit(1)).toBe(true)
    expect(shouldConfirmQuit(2)).toBe(true)
  })
})

describe('normalizeTaskCount', () => {
  it('保留合法计数', () => {
    expect(normalizeTaskCount(2)).toBe(2)
    expect(normalizeTaskCount('1')).toBe(1)
    expect(normalizeTaskCount(1.7)).toBe(1)
  })

  it('把异常与非正数折叠为 0', () => {
    expect(normalizeTaskCount(0)).toBe(0)
    expect(normalizeTaskCount(-3)).toBe(0)
    expect(normalizeTaskCount(Number.NaN)).toBe(0)
    expect(normalizeTaskCount(undefined)).toBe(0)
    expect(normalizeTaskCount('abc')).toBe(0)
  })

  it('不超过展示上限', () => {
    expect(normalizeTaskCount(MAX_TRAY_TASK_COUNT + 50)).toBe(MAX_TRAY_TASK_COUNT)
  })
})
