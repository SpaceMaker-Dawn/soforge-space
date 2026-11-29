import { describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_APP_CONFIG } from '@desktop/shared/config'
import {
  findConfigDir,
  loadAppConfig,
  readConfigPatch,
  resolveConfigFiles,
} from '@host/main/config-loader'

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'sf-config-loader-'))
}

function writeConfig(root: string, name: string, body: string): string {
  const dir = join(root, 'config')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, name)
  writeFileSync(file, body)
  return file
}

function loadFrom(root: string, overrides: Partial<Parameters<typeof loadAppConfig>[0]> = {}) {
  return loadAppConfig({
    isPackaged: false,
    resourcesPath: join(root, 'resources'),
    appPath: root,
    env: {},
    ...overrides,
  })
}

describe('findConfigDir', () => {
  test('从深层目录向上定位仓库根 config/', () => {
    const root = tempRoot()
    try {
      writeConfig(root, 'config.yaml', 'schema: 1\n')
      expect(findConfigDir(join(root, 'apps', 'desktop', 'out', 'main'))).toBe(join(root, 'config'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('找不到时返回 null', () => {
    const root = tempRoot()
    rmSync(root, { recursive: true, force: true })
    expect(findConfigDir(root)).toBeNull()
  })
})

describe('resolveConfigFiles', () => {
  test('SOFORGE_CONFIG_DIR 显式指定优先', () => {
    const root = tempRoot()
    try {
      const file = writeConfig(root, 'config.yaml', 'schema: 1\n')
      const files = resolveConfigFiles({
        isPackaged: false,
        resourcesPath: join(root, 'resources'),
        appPath: join(root, 'somewhere', 'else'),
        env: { SOFORGE_CONFIG_DIR: join(root, 'config') },
      })
      expect(files.base).toBe(file)
      expect(files.local).toBe(join(root, 'config', 'config.local.yaml'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('打包态读 resources 根且不读本地覆盖', () => {
    const root = tempRoot()
    try {
      mkdirSync(join(root, 'resources'), { recursive: true })
      writeFileSync(join(root, 'resources', 'config.yaml'), 'schema: 1\n')
      const files = resolveConfigFiles({
        isPackaged: true,
        resourcesPath: join(root, 'resources'),
        appPath: root,
        env: {},
      })
      expect(files.base).toBe(join(root, 'resources', 'config.yaml'))
      expect(files.local).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('非打包态未找到基线时全部为 null（走内置默认）', () => {
    const root = tempRoot()
    rmSync(root, { recursive: true, force: true })
    const files = resolveConfigFiles({
      isPackaged: false,
      resourcesPath: root,
      appPath: root,
      env: {},
    })
    expect(files.base).toBeNull()
    expect(files.local).toBeNull()
  })
})

describe('readConfigPatch', () => {
  test('未知键忽略、非法类型丢弃', () => {
    const root = tempRoot()
    try {
      const file = writeConfig(
        root,
        'config.yaml',
        ['schema: 1', 'evilPlugin: true', 'comfy:', '  endpoint: http://127.0.0.1:9999', '  managedPort: 70000'].join('\n'),
      )
      const patch = readConfigPatch(file)
      expect(patch).toEqual({
        schema: 1,
        comfy: { endpoint: 'http://127.0.0.1:9999' },
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('格式非法返回 null 不抛出', () => {
    const root = tempRoot()
    try {
      const file = writeConfig(root, 'config.yaml', 'backend: [oops\n')
      expect(readConfigPatch(file)).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('loadAppConfig', () => {
  test('内置默认 → 基线 → 本地，逐层覆盖', () => {
    const root = tempRoot()
    try {
      writeConfig(
        root,
        'config.yaml',
        ['backend:', '  apiBase: https://api.example.com/api/v1', 'llm:', '  model: test-model'].join('\n'),
      )
      writeConfig(
        root,
        'config.local.yaml',
        ['llm:', '  apiKey: local-secret', 'backend:', '  apiBase: http://127.0.0.1:8080/api/v1'].join('\n'),
      )
      const loaded = loadFrom(root)
      expect(loaded.config.backend.apiBase).toBe('http://127.0.0.1:8080/api/v1')
      expect(loaded.config.backend.siteUrl).toBe(DEFAULT_APP_CONFIG.backend.siteUrl)
      expect(loaded.config.llm.model).toBe('test-model')
      expect(loaded.config.llm.apiKey).toBe('local-secret')
      expect(loaded.files).toHaveLength(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('打包态读 resources 根基线、忽略 config.local.yaml（密钥不进安装包链路）', () => {
    const root = tempRoot()
    try {
      mkdirSync(join(root, 'resources'), { recursive: true })
      writeFileSync(join(root, 'resources', 'config.yaml'), 'llm:\n  model: prod-model\n')
      writeConfig(root, 'config.local.yaml', 'llm:\n  apiKey: local-secret\n')
      const loaded = loadFrom(root, { isPackaged: true, resourcesPath: join(root, 'resources') })
      expect(loaded.config.llm.model).toBe('prod-model')
      expect(loaded.config.llm.apiKey).toBe('')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('publicConfig 剥离密钥与 dev 配置，只保留模型名', () => {
    const root = tempRoot()
    try {
      writeConfig(root, 'config.yaml', 'schema: 1\n')
      writeConfig(
        root,
        'config.local.yaml',
        [
          'llm:',
          '  baseUrl: http://secret-endpoint.internal',
          '  model: test-model',
          '  apiKey: local-secret',
          'dev:',
          '  proxy:',
          '    account: http://localhost:9081',
        ].join('\n'),
      )
      const loaded = loadFrom(root)
      expect(JSON.stringify(loaded.publicConfig)).not.toContain('local-secret')
      expect(JSON.stringify(loaded.publicConfig)).not.toContain('9081')
      expect(JSON.stringify(loaded.publicConfig)).not.toContain('secret-endpoint')
      expect(loaded.publicConfig.llm.model).toBe('test-model')
      expect(loaded.publicConfig.comfy.endpoint).toBe(DEFAULT_APP_CONFIG.comfy.endpoint)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('无任何文件时完全回落内置默认', () => {
    const root = tempRoot()
    rmSync(root, { recursive: true, force: true })
    const loaded = loadFrom(root)
    expect(loaded.config).toEqual(DEFAULT_APP_CONFIG)
    expect(loaded.files).toEqual([])
  })
})
