import { afterEach, describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pluginAssetMime, resolvePluginAsset, scanPlugins } from '../../src/main/plugins'

const roots: string[] = []

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-plugins-'))
  roots.push(dir)
  return dir
}

function writePlugin(root: string, id: string, manifest: unknown, main = 'export async function activate() {}') {
  const dir = join(root, 'plugins', id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest))
  if (main !== null) writeFileSync(join(dir, 'main.js'), main)
  return dir
}

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'composer-stamp',
    name: 'Composer Stamp',
    version: '0.1.0',
    apiVersion: 1,
    main: 'main.js',
    permissions: ['ui.slot', 'notify'],
    ...overrides,
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('扩展清单扫描', () => {
  test('合法清单返回 ready 描述', () => {
    const root = tempRoot()
    writePlugin(root, 'composer-stamp', manifest())
    const [plugin] = scanPlugins(root)
    expect(plugin?.status).toBe('ready')
    expect(plugin?.id).toBe('composer-stamp')
    expect(plugin?.permissions).toEqual(['ui.slot', 'notify'])
  })

  test('id 与目录不一致、未知能力、非 ESM 入口都标记 invalid', () => {
    const root = tempRoot()
    writePlugin(root, 'wrong-dir', manifest())
    writePlugin(root, 'unknown-perm', manifest({ id: 'unknown-perm', permissions: ['wat'] }))
    writePlugin(root, 'wrong-main', manifest({ id: 'wrong-main', main: 'main.txt' }))
    const plugins = scanPlugins(root)
    expect(plugins.map((item) => item.status)).toEqual(['invalid', 'invalid', 'invalid'])
    expect(plugins.every((item) => Boolean(item.error))).toBe(true)
  })

  test('main 越出扩展目录时拒绝', () => {
    const root = tempRoot()
    writePlugin(root, 'escape', manifest({ id: 'escape', main: '../outside.js' }))
    writePlugin(root, 'nested-escape', manifest({ id: 'nested-escape', main: 'sub/../../outside.js' }))
    const plugins = scanPlugins(root)
    expect(plugins.every((item) => item.status === 'invalid')).toBe(true)
  })

  test('缺少清单与超限清单只影响自身', () => {
    const root = tempRoot()
    writePlugin(root, 'composer-stamp', manifest())
    mkdirSync(join(root, 'plugins', 'empty'), { recursive: true })
    const huge = join(root, 'plugins', 'huge')
    mkdirSync(huge, { recursive: true })
    writeFileSync(join(huge, 'plugin.json'), JSON.stringify({ ...manifest({ id: 'huge' }), pad: 'x'.repeat(70 * 1024) }))
    const plugins = scanPlugins(root)
    expect(plugins.find((item) => item.id === 'composer-stamp')?.status).toBe('ready')
    expect(plugins.find((item) => item.id === 'empty')?.status).toBe('invalid')
    expect(plugins.find((item) => item.id === 'huge')?.status).toBe('invalid')
  })
})

describe('扩展静态资源', () => {
  test('白名单扩展可读取，HTML 与路径穿越被拒绝', () => {
    const root = tempRoot()
    writePlugin(root, 'composer-stamp', manifest())
    expect(resolvePluginAsset(root, 'composer-stamp', 'main.js')).not.toBeNull()
    expect(resolvePluginAsset(root, 'composer-stamp', '../composer-stamp/main.js')).toBeNull()
    expect(resolvePluginAsset(root, 'composer-stamp', 'index.html')).toBeNull()
    expect(resolvePluginAsset(root, '../composer-stamp', 'main.js')).toBeNull()
    expect(pluginAssetMime('main.js')).toBe('text/javascript')
    expect(pluginAssetMime('index.html')).toBeNull()
  })
})