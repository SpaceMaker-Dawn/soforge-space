import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  assertSessionLock,
  foldSessionEvents,
  projectSession,
  type SessionEventRecord,
  type SessionSelectionProjection,
} from '@desktop/shared/workspace'

/**
 * 1093 I-06：会话锁领域半段（AC-41 / AC-23）。
 *
 * 锁定载体已从「首条用户消息内嵌 productMode/agentPresetId」迁到会话事件
 * `agent/select` 的折叠投影 `SessionSelectionProjection`（首值权威）。
 * 这一层只碰两个纯函数：
 * - `foldSessionEvents` 的 `selection` 投影（首值生效、同值推进上界、异值/脏值忽略）；
 * - `assertSessionLock` 的写门禁矩阵（未定格放行、同值幂等、异值拒绝、空值放行）。
 * 宿主写入口与渲染层的负向用例分别在
 * `host/tests/main/workspace-db-session-lock.test.ts` 与 `tests/renderer/session-lock-view.test.ts`。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function event(seq: number, kind: string, payload: Record<string, unknown> = {}): SessionEventRecord {
  return { seq, kind, payload, createdAt: `2026-12-07T00:00:${String(seq).padStart(2, '0')}Z` }
}

const select = (seq: number, agentPresetId: unknown) => event(seq, 'agent/select', { agentPresetId })

const UNKNOWN: SessionSelectionProjection = { known: false, agentPresetId: null, derivedFromSeq: 0 }

describe('1093 I-06 agent/select 折叠：首值权威', () => {
  test('无事件 = 未知态；历史会话据此允许补齐', () => {
    const projection = projectSession([])
    expect(projection.selection).toEqual(UNKNOWN)
    expect(assertSessionLock(projection.selection, 'agent-character')).toBeNull()
  })

  test('首个 agent/select 落值；异值事件被忽略，不回写锁定', () => {
    const projection = foldSessionEvents([
      select(1, 'agent-character'),
      select(2, 'agent-ecommerce'),
      event(3, 'plan/mode', { active: true }),
    ])
    expect(projection.selection).toEqual({
      known: true,
      agentPresetId: 'agent-character',
      derivedFromSeq: 1,
    })
    expect(projection.watermark).toBe(3)
  })

  test('同值事件只推进 derivedFromSeq，不产生第二个真值', () => {
    const projection = foldSessionEvents([
      select(1, 'agent-character'),
      select(4, '  agent-character  '),
    ])
    expect(projection.selection).toEqual({
      known: true,
      agentPresetId: 'agent-character',
      derivedFromSeq: 4,
    })
  })

  test('乱序重放与重复投递：按 seq 折叠后结果稳定，首值仍是最早事件', () => {
    const ordered = [select(1, 'agent-scene'), select(2, 'agent-character'), select(3, 'agent-scene')]
    const once = foldSessionEvents(ordered)
    expect(once.selection).toMatchObject({ known: true, agentPresetId: 'agent-scene', derivedFromSeq: 3 })
    expect(foldSessionEvents([...ordered].reverse())).toEqual(once)
    expect(foldSessionEvents([...ordered, ...ordered])).toEqual(once)
  })

  test('脏载荷不锁定：空串、纯空白、非字符串都只前进水位', () => {
    for (const dirty of [undefined, null, '', '   ', 1, {}, ['agent-character']]) {
      const projection = foldSessionEvents([select(1, dirty), event(2, 'plan/mode', { active: true })])
      expect(projection.selection, `${String(dirty)} 被当成锁定值`).toEqual(UNKNOWN)
      expect(projection.watermark).toBe(2)
    }
  })
})

describe('1093 I-06 assertSessionLock 写门禁矩阵', () => {
  const locked: SessionSelectionProjection = { known: true, agentPresetId: 'agent-character', derivedFromSeq: 7 }

  test('未定格放行；已定格同值放行（含首尾空白归一）', () => {
    expect(assertSessionLock(UNKNOWN, 'agent-character')).toBeNull()
    expect(assertSessionLock(locked, 'agent-character')).toBeNull()
    expect(assertSessionLock(locked, '  agent-character  ')).toBeNull()
  })

  test('已定格异值拒绝', () => {
    expect(assertSessionLock(locked, 'agent-ecommerce')).toBe('sessionLocked')
  })

  test('空/非字符串新值按「未携带选择」放行，不是改写', () => {
    for (const empty of [null, undefined, '', '   ']) {
      expect(assertSessionLock(locked, empty)).toBeNull()
    }
    expect(assertSessionLock(locked, 1 as unknown as string)).toBeNull()
  })
})

describe('1093 I-06 旧载体退场：锁定判定不再读消息内嵌字段', () => {
  test('session-lock 源不引用消息文档或 productMode', () => {
    const source = readFileSync(join(ROOT, 'packages/harness-domain/src/session-lock.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
    expect(source).not.toMatch(/productMode|WorkspaceSessionDoc|WorkspaceUserMessageDoc|\.messages/)
    expect(source).toContain('SessionSelectionProjection')
  })

  test('宿主写入口只经事件投影判定（生产唯一读点）', () => {
    const source = readFileSync(join(ROOT, 'host/src/main/workspace-db.ts'), 'utf8')
    expect(source.match(/assertSessionLock\(/g) ?? []).toHaveLength(1)
    expect(source).toContain('this.projectSession(userId, sessionId).selection')
  })
})
