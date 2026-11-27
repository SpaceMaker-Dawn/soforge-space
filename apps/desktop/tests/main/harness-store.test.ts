import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HarnessStore } from '../../src/main/harness-store'
import { HARNESS_PROTOCOL_VERSIONS, type HarnessAuditEntry } from '@spaceforge/harness-runtime'

const directories: string[] = []

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'spaceforge-harness-store-'))
  directories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('HarnessStore', () => {
  it('creates a local config and reuses its token and port', () => {
    const directory = tempDirectory()
    const first = new HarnessStore(directory)
    first.updatePort(43127)

    const second = new HarnessStore(directory)
    const config = JSON.parse(readFileSync(join(directory, 'harness.json'), 'utf8')) as {
      endpoint: string
      token: string
      protocolVersions: string[]
    }

    expect(second.token).toBe(first.token)
    expect(second.preferredPort).toBe(43127)
    expect(config.endpoint).toBe('http://127.0.0.1:43127/mcp')
    expect(config.token).toBe(first.token)
    expect(config.protocolVersions).toEqual(HARNESS_PROTOCOL_VERSIONS)
  })

  it('replaces an invalid local config without retaining its token', () => {
    const directory = tempDirectory()
    writeFileSync(join(directory, 'harness.json'), JSON.stringify({
      version: 1,
      endpoint: 'http://0.0.0.0:8080/mcp',
      token: 'invalid',
    }))

    const store = new HarnessStore(directory)
    const config = JSON.parse(readFileSync(join(directory, 'harness.json'), 'utf8')) as {
      endpoint: string
      token: string
    }

    expect(config.endpoint).toBe('http://127.0.0.1:0/mcp')
    expect(config.token).toBe(store.token)
    expect(config.token).not.toBe('invalid')
  })

  it('writes only allowlisted audit metadata', () => {
    const directory = tempDirectory()
    const store = new HarnessStore(directory)
    store.audit({
      time: '2026-11-27T00:00:00.000Z',
      client: `example\nharness-${store.token}`,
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
    expect(audit).not.toContain(store.token)
    expect(audit).toContain('[redacted]')
    expect(audit).not.toContain('private prompt')
  })

  it('redacts a token before truncating audit values at the boundary', () => {
    const directory = tempDirectory()
    const store = new HarnessStore(directory)
    store.audit({
      time: '2026-11-27T00:00:00.000Z',
      client: `${'x'.repeat(150)}${store.token}tail`,
      tool: 'skills.invoke',
    })

    const audit = readFileSync(join(directory, 'harness-audit.jsonl'), 'utf8')
    expect(audit).not.toContain(store.token)
    expect(audit).not.toContain(store.token.slice(0, 10))
    expect(audit).toContain('[redacted]')
  })

  it('reports required audit failures without writing a partial record', () => {
    const directory = tempDirectory()
    const store = new HarnessStore(directory)
    mkdirSync(join(directory, 'harness-audit.jsonl'))
    expect(() => store.auditRequired({
      time: '2026-11-27T00:00:00.000Z',
      client: 'test',
      tool: 'skills.invoke',
      confirmation: 'allowed',
    })).toThrow()
  })
})
