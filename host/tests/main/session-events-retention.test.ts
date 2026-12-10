import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import {
  SESSION_EVENT_BATCH_MAX,
  SESSION_EVENT_BATCH_MAX_BYTES,
  SESSION_EVENT_MAX_PER_SESSION,
  SESSION_EVENT_TRIM_MARKER,
  foldSessionEvents,
} from '@soforge/harness-domain'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { WorkspaceDb } from '@host/main/workspace-db'
import { appendToolObservation } from '@host/main/harness-plugins'
import { tNative } from '@host/main/locale'

/**
 * 1093 I-02 前置一/三与 I-02 事件回环：
 *
 * 1. 单会话 2000 条上限的滚动裁剪只淘汰最旧的工具观测事件，并留 `system/trim` 标记；
 *    状态事件（`plan/*`、`goal/set`、`todo/write`）永不裁剪，可裁行不足时 fail closed。
 * 2. 批次字节上限 1 MiB：超限整批拒写，错误可读（实际字节/上限）。
 * 3. `tool/call`、`tool/result` 经宿主写侧落到 `session_events`，读回与折叠逐项相等。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

const roots: string[] = []
const USER = 'user-1'
const SESSION = '01K000000000000000000000F1'

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-session-retention-'))
  roots.push(dir)
  return dir
}

function makeSession(): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: SESSION,
    userId: USER,
    workspaceId: 'cloud',
    skill: 't2i',
    title: '裁剪会话',
    cover: null,
    imageCount: 0,
    messages: [{ kind: 'user', id: 'msg-1', text: '计划', time: '10:00' }],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
  }
}

function open() {
  const dataDir = join(tempRoot(), 'data')
  const db = new WorkspaceDb(dataDir, testKeyProtector)
  db.putSession(USER, makeSession())
  return { db, close: () => db.close() }
}

function steps(count: number, from = 0) {
  return Array.from({ length: count }, (_unused, index) => ({
    kind: 'plan/step',
    payload: { key: `s${from + index}`, status: 'running' },
  }))
}

/** 填满到上限：2 条工具事件 + 1 条 plan/set + 其余 plan/step */
function fillWithToolHead(db: WorkspaceDb) {
  db.appendSessionEvents(USER, SESSION, [
    { kind: 'plan/set', payload: { runId: 'run-r', steps: [] } },
    { kind: 'tool/call', payload: { callId: 'call-1', toolId: 'image.generate', status: 'pending' } },
    { kind: 'tool/call', payload: { callId: 'call-2', toolId: 'image.generate', status: 'pending' } },
    ...steps(197),
  ])
  for (let round = 1; round < SESSION_EVENT_MAX_PER_SESSION / SESSION_EVENT_BATCH_MAX; round += 1) {
    db.appendSessionEvents(USER, SESSION, steps(SESSION_EVENT_BATCH_MAX, round * SESSION_EVENT_BATCH_MAX))
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1093 I-02 前置一：会话事件滚动裁剪', () => {
  test('满 2000 条后再写：只淘汰最旧的工具事件，写 system/trim 标记，状态事件逐项保留', () => {
    const { db, close } = open()
    fillWithToolHead(db)
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    const before = db.listSessionEvents(USER, SESSION)
    const stateBefore = before.filter((event) => event.kind !== 'tool/call')

    const seq = db.appendSessionEvent(USER, SESSION, {
      kind: 'tool/result',
      payload: { callId: 'call-3', status: 'succeeded' },
    })
    expect(seq).toBe(SESSION_EVENT_MAX_PER_SESSION + 2) // 标记占 2001，新事件 2002

    const after = db.listSessionEvents(USER, SESSION)
    expect(after).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    expect(after.some((event) => event.kind === 'tool/call')).toBe(false)
    // 状态事件永不裁剪：逐项相等（不只看条数）
    const stateAfter = after.filter((event) => event.kind === 'plan/set' || event.kind === 'plan/step')
    expect(stateAfter).toEqual(stateBefore)

    const marker = after.find((event) => event.kind === SESSION_EVENT_TRIM_MARKER)
    expect(marker?.payload).toEqual({ reason: 'limit', removed: 2, firstSeq: 2, lastSeq: 3 })
    expect(after.at(-1)).toMatchObject({ seq: 2002, kind: 'tool/result' })
    // 折叠面与读回一致；工具事件不参与状态投影
    expect(db.projectSession(USER, SESSION)).toEqual(foldSessionEvents(after))
    expect(db.projectSession(USER, SESSION).plan.known).toBe(true)
    expect(db.projectSession(USER, SESSION).watermark).toBe(2002)
    close()
  })

  test('连续 60 轮、每轮 3 条 tool/call：按真实行数裁剪，水位增长不再造成后续永久拒写', () => {
    const { db, close } = open()
    // 先填满 2000 条可裁工具事件（10 批 × 200）
    for (let round = 0; round < SESSION_EVENT_MAX_PER_SESSION / SESSION_EVENT_BATCH_MAX; round += 1) {
      db.appendSessionEvents(
        USER,
        SESSION,
        Array.from({ length: SESSION_EVENT_BATCH_MAX }, (_unused, index) => ({
          kind: 'tool/call',
          payload: { callId: `seed-${round * SESSION_EVENT_BATCH_MAX + index}`, toolId: 'image.generate', status: 'pending' },
        })),
      )
    }
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)

    for (let round = 1; round <= 60; round += 1) {
      expect(() =>
        db.appendSessionEvents(
          USER,
          SESSION,
          Array.from({ length: 3 }, (_unused, index) => ({
            kind: 'tool/call',
            payload: { callId: `round-${round}-${index}`, toolId: 'image.generate', status: 'pending' },
          })),
        ),
      ).not.toThrow()
      expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    }

    const after = db.listSessionEvents(USER, SESSION)
    expect(after.some((event) => event.kind === SESSION_EVENT_TRIM_MARKER)).toBe(true)
    expect(after.at(-1)?.payload).toMatchObject({ callId: 'round-60-2' })
    expect(db.projectSession(USER, SESSION).watermark).toBe(after.at(-1)?.seq)

    // 后续追加仍可写：再裁 2 行并写标记 + 结果事件，总数回到上限。
    const seq = db.appendSessionEvent(USER, SESSION, {
      kind: 'tool/result',
      payload: { callId: 'after-60', status: 'succeeded' },
    })
    expect(seq).toBe(after.at(-1)!.seq + 2)
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    close()
  })

  test('可裁工具事件不足时整批拒写（不删状态事件，fail closed）', () => {
    const { db, close } = open()
    for (let round = 0; round < SESSION_EVENT_MAX_PER_SESSION / SESSION_EVENT_BATCH_MAX; round += 1) {
      db.appendSessionEvents(USER, SESSION, steps(SESSION_EVENT_BATCH_MAX, round * SESSION_EVENT_BATCH_MAX))
    }
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    expect(() =>
      db.appendSessionEvent(USER, SESSION, {
        kind: 'tool/call',
        payload: { callId: 'late' },
      }),
    ).toThrow(tNative('workspace.eventTooMany'))
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    close()
  })
})

describe('1093 I-02 前置三：整批字节上限', () => {
  test('单条合规但整批超过 1 MiB：整批拒写，报实际字节/上限', () => {
    const { db, close } = open()
    const batch = Array.from({ length: 175 }, (_unused, index) => ({
      kind: 'plan/step',
      payload: { key: `big-${index}`, text: 'x'.repeat(6000) },
    }))
    expect(batch.length).toBeLessThanOrEqual(SESSION_EVENT_BATCH_MAX)
    let message = ''
    try {
      db.appendSessionEvents(USER, SESSION, batch)
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain(tNative('workspace.eventBatchTooLarge'))
    expect(message).toMatch(new RegExp(`/\\s*${SESSION_EVENT_BATCH_MAX_BYTES}\\)`))
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    close()
  })
})

describe('1093 I-02 事件回环：tool/call 与 tool/result 经宿主写侧落库', () => {
  test('写 → 读 → 折叠：逐项相等，审批事件不落库', () => {
    const { db, close } = open()
    const call = {
      kind: 'tool/call' as const,
      payload: { callId: 'call-r', toolId: 'image.generate', toolName: '文生图工作流', policy: 'ask', client: 'desktop' },
    }
    const result = {
      kind: 'tool/result' as const,
      payload: { callId: 'call-r', toolId: 'image.generate', status: 'succeeded', imageCount: 1 },
    }
    appendToolObservation(db, USER, call, { sessionId: SESSION })
    appendToolObservation(db, USER, { kind: 'tool/approval', payload: { callId: 'call-r' } }, { sessionId: SESSION })
    appendToolObservation(db, USER, result, { sessionId: SESSION })
    // 缺账号 / 缺会话：观测面静默跳过，不抛错
    appendToolObservation(db, null, result, { sessionId: SESSION })
    appendToolObservation(db, USER, result, {})

    const events = db.listSessionEvents(USER, SESSION)
    expect(events.map((event) => event.kind)).toEqual(['tool/call', 'tool/result'])
    expect(events[0]?.payload).toEqual(call.payload)
    expect(events[1]?.payload).toEqual(result.payload)
    expect(db.projectSession(USER, SESSION)).toEqual(foldSessionEvents(events))
    close()
  })

  test('写侧失败不阻断执行（事件是观测面）', () => {
    expect(() =>
      appendToolObservation(
        { appendSessionEvent: () => { throw new Error('db down') } },
        USER,
        { kind: 'tool/call', payload: {} },
        { sessionId: SESSION },
      ),
    ).not.toThrow()
  })

  test('skill/load 经宿主写侧往返；单事件超 64 KiB 整批拒写且不落库', () => {
    const { db, close } = open()
    const payload = {
      skillId: 'project:demo',
      source: 'project',
      hash: 'a'.repeat(64),
      bytes: 321,
    }
    appendToolObservation(db, USER, { kind: 'skill/load', payload }, { sessionId: SESSION })

    const events = db.listSessionEvents(USER, SESSION)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ seq: 1, kind: 'skill/load' })
    expect(events[0]?.payload).toEqual(payload)
    expect(db.projectSession(USER, SESSION)).toEqual(foldSessionEvents(events))
    expect(db.projectSession(USER, SESSION).watermark).toBe(1)

    expect(() =>
      db.appendSessionEvent(USER, SESSION, {
        kind: 'skill/load',
        payload: { skillId: 'project:demo', content: 'x'.repeat(65 * 1024) },
      }),
    ).toThrow(tNative('workspace.eventTooLarge'))
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(1)
    close()
  })

  test('1093 I-06 P-15：删除会话级联回收事件；tombstone 保留，删除后读写被拒，重开不复活', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    db.putSession(USER, makeSession())
    db.appendSessionEvents(USER, SESSION, [
      { kind: 'agent/select', payload: { agentPresetId: 'agent-character' } },
      ...steps(5),
    ])
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(6)

    db.removeSession(SESSION, USER)

    const raw = (db as unknown as { db: DatabaseSync }).db
    const count = raw
      .prepare('SELECT COUNT(*) AS n FROM session_events WHERE session_id = ?')
      .get(SESSION) as { n: number }
    expect(Number(count.n)).toBe(0)
    // tombstone 行保留，供同步端看见本地删除
    const row = raw.prepare('SELECT deleted_at FROM sessions WHERE id = ?').get(SESSION) as {
      deleted_at: number | null
    }
    expect(row.deleted_at).not.toBeNull()

    expect(() => db.appendSessionEvents(USER, SESSION, steps(1))).toThrow(
      tNative('workspace.sessionMissing'),
    )
    expect(() => db.appendSessionEvent(USER, SESSION, { kind: 'tool/call', payload: {} })).toThrow(
      tNative('workspace.sessionMissing'),
    )
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    // 删除后投影读空（`session:projection` 走同一读法）：锁值 unknown、水位 0，不伪造卡片。
    const empty = db.projectSession(USER, SESSION)
    expect(empty.selection).toEqual({ known: false, agentPresetId: null, derivedFromSeq: 0 })
    expect(empty.watermark).toBe(0)
    expect(() => db.selectSessionAgent(USER, SESSION, 'agent-character')).toThrow(
      tNative('workspace.sessionMissing'),
    )
    db.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    const rawReopened = (reopened as unknown as { db: DatabaseSync }).db
    const persisted = rawReopened
      .prepare('SELECT COUNT(*) AS n FROM session_events WHERE session_id = ?')
      .get(SESSION) as { n: number }
    expect(Number(persisted.n)).toBe(0)
    expect(reopened.listSessionEvents(USER, SESSION)).toEqual([])
    reopened.close()
  })

  test('skill/load 不参与滚动裁剪：满额后只淘汰工具事件，装载记录保留', () => {
    const { db, close } = open()
    fillWithToolHead(db)
    const stateBefore = db
      .listSessionEvents(USER, SESSION)
      .filter((event) => event.kind === 'plan/set' || event.kind === 'plan/step')
    db.appendSessionEvent(USER, SESSION, {
      kind: 'skill/load',
      payload: { skillId: 'project:demo', source: 'project', hash: 'b'.repeat(64), bytes: 12 },
    })

    const after = db.listSessionEvents(USER, SESSION)
    expect(after).toHaveLength(SESSION_EVENT_MAX_PER_SESSION)
    expect(after.filter((event) => event.kind === 'skill/load')).toHaveLength(1)
    expect(after.some((event) => event.kind === 'tool/call')).toBe(false)
    expect(after.find((event) => event.kind === SESSION_EVENT_TRIM_MARKER)?.payload).toMatchObject({
      removed: 2,
    })
    expect(
      after.filter((event) => event.kind === 'plan/set' || event.kind === 'plan/step'),
    ).toEqual(stateBefore)
    close()
  })
})
