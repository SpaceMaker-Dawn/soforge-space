import { describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createDefaultComfyEngineConfig,
  normalizeComfyEngineConfig,
  splitComfyArgs,
} from '../../src/shared/engine'
import {
  loadEngineConfig,
  resolveEngineDirs,
  resolveEngineLaunchSpec,
  saveEngineConfig,
  writeModelPathsConfig,
} from '../../src/main/engine-config'

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'sf-engine-config-'))
}

function fakeInstall(root: string): string {
  const install = join(root, 'comfy')
  mkdirSync(join(install, 'ComfyUI', '.venv', 'Scripts'), { recursive: true })
  mkdirSync(join(install, 'ComfyUI', '.venv', 'bin'), { recursive: true })
  writeFileSync(join(install, 'ComfyUI', 'main.py'), 'print("ok")\n')
  writeFileSync(join(install, 'ComfyUI', '.venv', 'Scripts', 'python.exe'), '')
  writeFileSync(join(install, 'ComfyUI', '.venv', 'bin', 'python'), '')
  return install
}

describe('ComfyEngineConfig 归一化', () => {
  test('缺省值与非法字段回落', () => {
    const config = normalizeComfyEngineConfig({
      mode: 'weird',
      attachEndpoint: 'not a url',
      managed: { port: 99999, modelDirs: [' C:\\models ', 'c:/models'], autoStart: 'yes' },
    })
    expect(config.mode).toBe('attach')
    expect(config.attachEndpoint).toBe('http://127.0.0.1:8188')
    expect(config.managed.port).toBe(18188)
    expect(config.managed.modelDirs).toEqual(['C:\\models'])
    expect(config.managed.autoStart).toBe(false)
  })

  test('endpoint 归一化与默认配置不变', () => {
    expect(normalizeComfyEngineConfig({ attachEndpoint: 'http://127.0.0.1:8188/' }).attachEndpoint).toBe(
      'http://127.0.0.1:8188',
    )
    const defaults = createDefaultComfyEngineConfig()
    expect(normalizeComfyEngineConfig(defaults)).toEqual(defaults)
  })
})

describe('额外启动参数拆分', () => {
  test('空格、引号与转义', () => {
    expect(splitComfyArgs('--lowvram --cuda-device 0')).toEqual(['--lowvram', '--cuda-device', '0'])
    expect(splitComfyArgs('--title "hello world"')).toEqual(['--title', 'hello world'])
    expect(splitComfyArgs("--path 'C:\\Program Files\\x'")).toEqual(['--path', 'C:\\Program Files\\x'])
  })

  test('未闭合引号抛错', () => {
    expect(() => splitComfyArgs('--title "oops')).toThrow()
  })
})

describe('engine.json 持久化', () => {
  test('保存后可读回归一化配置', () => {
    const root = tempRoot()
    try {
      const config = createDefaultComfyEngineConfig()
      config.mode = 'managed'
      config.managed.installPath = 'C:\\comfy'
      const saved = saveEngineConfig(root, config)
      expect(saved.mode).toBe('managed')
      expect(loadEngineConfig(root)).toEqual(saved)
      expect(JSON.parse(readFileSync(join(root, 'engine.json'), 'utf8')).mode).toBe('managed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('文件损坏时回落默认配置', () => {
    const root = tempRoot()
    try {
      writeFileSync(join(root, 'engine.json'), '{ bad json')
      expect(loadEngineConfig(root)).toEqual(createDefaultComfyEngineConfig())
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('托管启动规格', () => {
  test('自动探测 main.py/Python，生成隔离目录与模型 YAML', () => {
    const root = tempRoot()
    try {
      const install = fakeInstall(root)
      const models = join(root, 'models')
      mkdirSync(models, { recursive: true })
      const config = createDefaultComfyEngineConfig()
      config.mode = 'managed'
      config.managed.installPath = install
      config.managed.port = 18188
      config.managed.modelDirs = [models]
      config.managed.extraArgs = '--lowvram'

      const dirs = resolveEngineDirs(root, config)
      expect(dirs.userDir).toBe(join(root, 'engine', 'user'))
      expect(dirs.outputDir).toBe(join(root, 'engine', 'output'))

      const spec = resolveEngineLaunchSpec(root, config)
      expect(spec.endpoint).toBe('http://127.0.0.1:18188')
      expect(spec.args).toContain('--port')
      expect(spec.args).toContain('18188')
      expect(spec.args).toContain('127.0.0.1')
      expect(spec.args).toContain('--user-directory')
      expect(spec.args).toContain('--extra-model-paths-config')
      expect(spec.args.at(-1)).toBe('--lowvram')
      const yaml = readFileSync(join(root, 'engine', 'extra_model_paths.yaml'), 'utf8')
      expect(yaml).toContain('forge_models_0')
      expect(yaml).toContain('checkpoints/')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('缺安装目录、保留参数与非法 CORS 均拒绝', () => {
    const root = tempRoot()
    try {
      const config = createDefaultComfyEngineConfig()
      config.mode = 'managed'
      expect(() => resolveEngineLaunchSpec(root, config)).toThrow()

      const install = fakeInstall(root)
      config.managed.installPath = install
      config.managed.extraArgs = '--port 9000'
      expect(() => resolveEngineLaunchSpec(root, config)).toThrow()
      config.managed.extraArgs = ''
      config.managed.corsOrigin = 'https://spaceforge.krado.cn/path'
      expect(() => resolveEngineLaunchSpec(root, config)).toThrow()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('模型 YAML 多目录与路径引号转义', () => {
    const root = tempRoot()
    try {
      const path = join(root, "it's models")
      const yamlPath = writeModelPathsConfig(root, [path, 'D:\\shared\\models'])
      expect(yamlPath).not.toBeNull()
      const yaml = readFileSync(yamlPath!, 'utf8')
      expect(yaml).toContain("forge_models_0:")
      expect(yaml).toContain("forge_models_1:")
      expect(yaml).toContain("it''s models")
      expect(yaml).toContain('D:/shared/models')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
