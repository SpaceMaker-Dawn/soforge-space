import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { resolveSyncConflictNotice } from '@/workspace/syncNotice'

/**
 * 1090 I-07b（AC-30 ③「覆盖可见」）的渲染层判定：本地优先覆盖必须说话，且一轮只说一次。
 *
 * 判定本身是纯函数（不依赖组件实例），这里跑真实行为；
 * 「两条出口是否都接上了这个判定」在 `session-lock-view.test.ts` 里按接线断言（组件闭包无法脱离 DOM 调用）。
 */

describe('1090 I-07b AC-30 ③：冲突提示的出口分配', () => {
  test('无冲突的同步轮不提示（正常轮次不得多出 toast）', () => {
    expect(resolveSyncConflictNotice({ conflicts: 0 }, 'manual')).toBeNull()
    expect(resolveSyncConflictNotice({ conflicts: 0 }, 'auto')).toBeNull()
    expect(resolveSyncConflictNotice({ conflicts: -1 }, 'auto'), '计数异常不得提示成 0 个副本').toBeNull()
  })

  test('手动轮由 reportSync 说、后台轮由 onComplete 说——同一轮只有一个出口开口', () => {
    const manual = resolveSyncConflictNotice({ conflicts: 2 }, 'manual')
    const background = resolveSyncConflictNotice({ conflicts: 2 }, 'auto')
    expect(manual, '手动轮漏提示即静默覆盖').toBeTruthy()
    expect(background, '后台轮漏提示即静默覆盖').toBeTruthy()
    expect(manual!.exit).toBe('report')
    expect(background!.exit).toBe('complete')
    expect(manual!.exit).not.toBe(background!.exit)
  })

  test('词条键与计数参数：提示要说清「几个副本」，且用六语共有的键', () => {
    const notice = resolveSyncConflictNotice({ conflicts: 3 }, 'manual')!
    expect(notice.key).toBe('workspace.toasts.syncConflict')
    expect(notice.params).toEqual({ count: 3 })
    for (const locale of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']) {
      const json = JSON.parse(
        readFileSync(new URL(`../../src/renderer/src/locales/${locale}/workspace.json`, import.meta.url), 'utf8'),
      ) as { toasts: Record<string, string> }
      expect(json.toasts.syncConflict, `${locale} 缺词条 ${notice.key}`).toContain('{count}')
    }
  })
})
