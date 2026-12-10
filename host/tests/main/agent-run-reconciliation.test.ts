import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { WorkspaceDb } from '@host/main/workspace-db'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'

/**
 * 1093 I-04：启动对账。
 *
 * 崩溃/重启把本库内所有非终态运行落成 `interrupted` 并保留 outputs；用户主动取消的
 * `cancelled` 与已完成/失败等终态不得被改写——两种「停下来」在库里必须不同义。
 */

const USER = 'user-1'
const roots: string[] = []

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function open() {
  const dataDir = join(mkdtempSync(join(tmpdir(), 'sf-agent-reconcile-')), 'data')
  roots.push(dataDir)
  return { dataDir, db: new WorkspaceDb(dataDir, testKeyProtector) }
}

function seed(db: WorkspaceDb, agentRunId: string, status: string, outputsJson?: string) {
  db.putAgentRun(USER, {
    agentRunId,
    agentId: 'agent-a',
    status,
    inputJson: JSON.stringify({ mode: 'create', instruction: 'x' }),
    ...(outputsJson ? { outputsJson } : {}),
    createdAt: 1,
    updatedAt: 1,
  })
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(join(root, '..'), { recursive: true, force: true })
})

describe('agent_runs 启动对账（1093 I-04）', () => {
  it('非终态运行标成 interrupted 且保留 outputs，cancelled 与既有终态不动', () => {
    const { dataDir, db } = open()
    const outputs = JSON.stringify({ images: [{ runId: 'tool-1', index: 0, filename: 'a.png' }] })
    seed(db, 'run-queued', 'queued')
    seed(db, 'run-running', 'running', outputs)
    seed(db, 'run-awaiting', 'awaiting-confirmation')
    seed(db, 'run-cancelled', 'cancelled')
    seed(db, 'run-succeeded', 'succeeded')
    db.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.interruptActiveAgentRuns()).toBe(3)

    expect(reopened.getAgentRun(USER, 'run-queued')!.run.status).toBe('interrupted')
    const interrupted = reopened.getAgentRun(USER, 'run-running')!.run
    expect(interrupted.status).toBe('interrupted')
    expect(interrupted.outputs).toEqual(JSON.parse(outputs))
    expect(reopened.getAgentRun(USER, 'run-awaiting')!.run.status).toBe('interrupted')
    expect(reopened.getAgentRun(USER, 'run-cancelled')!.run.status).toBe('cancelled')
    expect(reopened.getAgentRun(USER, 'run-succeeded')!.run.status).toBe('succeeded')
    // 对账幂等：重复执行不再命中任何行
    expect(reopened.interruptActiveAgentRuns()).toBe(0)
    reopened.close()

    const again = new WorkspaceDb(dataDir, testKeyProtector)
    expect(again.getAgentRun(USER, 'run-running')!.run.status).toBe('interrupted')
    expect(again.getAgentRun(USER, 'run-cancelled')!.run.status).toBe('cancelled')
    again.close()
  })
})
