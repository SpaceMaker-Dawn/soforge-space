import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { McpTransportFileStore } from '@host/main/mcp-transport-store'
import { HARNESS_PROTOCOL_VERSIONS } from '@spaceforge/harness-runtime'

const directories: string[] = []

function tempDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'spaceforge-harness-mcp-store-'))
  directories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('McpTransportFileStore', () => {
  it('creates a local config and reuses its token and port', () => {
    const directory = tempDirectory()
    const first = new McpTransportFileStore(directory)
    first.updatePort(43127)

    const second = new McpTransportFileStore(directory)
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

    const store = new McpTransportFileStore(directory)
    const config = JSON.parse(readFileSync(join(directory, 'harness.json'), 'utf8')) as {
      endpoint: string
      token: string
    }

    expect(config.endpoint).toBe('http://127.0.0.1:0/mcp')
    expect(config.token).toBe(store.token)
    expect(config.token).not.toBe('invalid')
  })
})
