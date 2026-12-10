import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HarnessAuditStore } from '@host/main/audit-store'
import type { HarnessAuditEntry } from '@soforge/harness-runtime'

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
    const store = new HarnessAuditStore(directory, () => [TOKEN])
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
    const store = new HarnessAuditStore(directory, () => [TOKEN])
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

  it('redacts every configured secret (longest first) including confirmation/status/errorCode', () => {
    const directory = tempDirectory()
    const short = 'sk-short-0123456789'
    const long = `${short}-and-a-much-longer-suffix`
    const store = new HarnessAuditStore(directory, () => [short, long, ''])
    store.auditRequired({
      time: '2026-11-27T00:00:00.000Z',
      client: `client-${long}`,
      tool: `tool-${short}`,
      skillId: `skill-${long}`,
      runId: `run-${short}`,
      // 三个枚举型字段同样不许免检（下面会按字符串清洗，JSONL 里不得残留密钥片段）
      confirmation: `allowed-${long}` as HarnessAuditEntry['confirmation'],
      status: `queued-${short}` as HarnessAuditEntry['status'],
      errorCode: `execution_failed-${long}` as HarnessAuditEntry['errorCode'],
    })
    const audit = readFileSync(join(directory, 'harness-audit.jsonl'), 'utf8')
    expect(audit).not.toContain(short)
    expect(audit).not.toContain(long)
    expect(audit).not.toContain('and-a-much-longer-suffix')
    expect(audit.match(/\[redacted\]/g)?.length).toBe(7)
  })

  it('reports required audit failures without writing a partial record', () => {
    const directory = tempDirectory()
    const store = new HarnessAuditStore(directory, () => [TOKEN])
    mkdirSync(join(directory, 'harness-audit.jsonl'))
    expect(() => store.auditRequired({
      time: '2026-11-27T00:00:00.000Z',
      client: 'test',
      tool: 'skills.invoke',
      confirmation: 'allowed',
    })).toThrow()
  })

  /**
   * 1097 第 18b 轮 乙②：`skills.autoapprove` 这行留痕写在**决策时**，落盘面必须对得起这个语义——
   * 同一次调用随后写执行失败的收口记录时，既不改写也不去重也不合并它；且这枚新 `tool` 值
   * 走的是同一份键白名单与同一套边界脱敏（凭据形状与自由正文都进不了盘）。
   * 18a 的 `harness-runtime.test.ts` 证的是「决策时就写」，本例证的是「写了就不会被后来的擦掉」。
   */
  it('决策时写的免应答留痕按行追加：后续失败记录不擦它，非闭键与凭据同样进不了盘', () => {
    const directory = tempDirectory()
    const store = new HarnessAuditStore(directory, () => [TOKEN])
    store.audit({
      time: '2026-12-10T00:00:00.000Z',
      client: `mcp:example\nharness-${TOKEN}`,
      tool: 'skills.autoapprove',
      skillId: 't2i',
      confirmation: 'allowed',
      // 非白名单键（宿主前缀与决策说明都不该带正文上路）
      prompt: 'private prompt',
    } as HarnessAuditEntry & { prompt: string })
    // 同一次调用的第二条：执行失败后的收口记录
    store.audit({
      time: '2026-12-10T00:00:05.000Z',
      client: 'mcp:example',
      tool: 'skills.invoke',
      skillId: 't2i',
      confirmation: 'denied',
      status: 'failed',
      errorCode: 'execution_failed',
    })

    const raw = readFileSync(join(directory, 'harness-audit.jsonl'), 'utf8')
    const lines = raw.trimEnd().split(/\r?\n/).map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(lines).toHaveLength(2)
    // 恰这五枚键：新 `tool` 值不获豁免（白名单与 `skills.invoke` 同形）
    expect(Object.keys(lines[0] ?? {}).sort()).toEqual(['client', 'confirmation', 'skillId', 'time', 'tool'])
    expect(lines[0]?.tool).toBe('skills.autoapprove')
    expect(lines[0]?.confirmation).toBe('allowed')
    expect(lines[0]?.time).toBe('2026-12-10T00:00:00.000Z')
    // 宿主前缀原样落盘（`:` 不是被清洗的字符），换行与凭据照旧在边界处收掉
    expect(String(lines[0]?.client).startsWith('mcp:exampleharness-')).toBe(true)
    expect(String(lines[0]?.client)).not.toContain('\n')
    expect(raw).not.toContain(TOKEN)
    expect(raw).not.toContain('private prompt')
    // 第一条不因第二条的存在而被合并/覆盖：两行各占一行，且免应答行恰一枚
    expect(raw.match(/skills\.autoapprove/g)).toHaveLength(1)
    expect(lines[1]).toMatchObject({ tool: 'skills.invoke', confirmation: 'denied', status: 'failed' })
  })
})
