import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HarnessAuditStore } from '@host/main/audit-store'
import type { HarnessAuditEntry } from '@spaceforge/harness-runtime'

const TOKEN = 'audit-store-test-token-0123456789abcdefghij'

const directories: string[] = []

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'spaceforge-harness-audit-'))
  directories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('HarnessAuditStore', () => {
  it('writes only allowlisted audit metadata', () => {
    const directory = tempDirectory()
    const store = new HarnessAuditStore(directory, () => TOKEN)
    store.audit({
      time: '2026-11-27T00:00:00.000Z',
      client: `example\nharness-${TOKEN}`,
      tool: 'skills.invoke',
      skillId: 't2i',
      runId: 'run-1',
      confirmation: 'allowed',
      status: 'queued',
      token: 'secret-token',
      prompt: 'private prompt',
    } as HarnessAuditEntry & { token: string; prompt: string })

    const audit = readFileSync(join(directory, 'harness-audit.jsonl'), 'utf8')
    expect(audit).toContain('exampleharness')
    expect(audit).toContain('run-1')
    expect(audit).not.toContain('secret-token')
    expect(audit).not.toContain(TOKEN)
    expect(audit).toContain('[redacted]')
    expect(audit).not.toContain('private prompt')
  })

  it('redacts a token before truncating audit values at the boundary', () => {
    const directory = tempDirectory()
    const store = new HarnessAuditStore(directory, () => TOKEN)
    store.audit({
      time: '2026-11-27T00:00:00.000Z',
      client: `${'x'.repeat(150)}${TOKEN}tail`,
      tool: 'skills.invoke',
    })

    const audit = readFileSync(join(directory, 'harness-audit.jsonl'), 'utf8')
    expect(audit).not.toContain(TOKEN)
    expect(audit).not.toContain(TOKEN.slice(0, 10))
    expect(audit).toContain('[redacted]')
  })

  it('reports required audit failures without writing a partial record', () => {
    const directory = tempDirectory()
    const store = new HarnessAuditStore(directory, () => TOKEN)
    mkdirSync(join(directory, 'harness-audit.jsonl'))
    expect(() => store.auditRequired({
      time: '2026-11-27T00:00:00.000Z',
      client: 'test',
      tool: 'skills.invoke',
      confirmation: 'allowed',
    })).toThrow()
  })
})
