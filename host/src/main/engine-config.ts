import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import {
  createDefaultComfyEngineConfig,
  managedEngineEndpoint,
  normalizeComfyEngineConfig,
  splitComfyArgs,
  type ComfyEngineConfig,
  type ComfyEngineDefaults,
} from '@spaceforge/harness-protocol'

export const ENGINE_CONFIG_FILE = 'engine.json'
export const ENGINE_DATA_DIR = 'engine'
export const ENGINE_MODEL_CONFIG_FILE = 'extra_model_paths.yaml'

const RESERVED_EXTRA_ARGS = new Set([
  '--port',
  '--listen',
  '--user-directory',
  '--input-directory',
  '--output-directory',
  '--temp-directory',
  '--base-directory',
  '--database-url',
  '--extra-model-paths-config',
  '--disable-auto-launch',
])

const MODEL_FOLDERS: Array<[string, string]> = [
  ['checkpoints', 'checkpoints/'],
  ['clip', 'clip/'],
  ['clip_vision', 'clip_vision/'],
  ['configs', 'configs/'],
  ['controlnet', 'controlnet/'],
  ['diffusers', 'diffusers/'],
  ['diffusion_models', 'diffusion_models/'],
  ['embeddings', 'embeddings/'],
  ['gligen', 'gligen/'],
  ['hypernetworks', 'hypernetworks/'],
  ['latent_upscale_models', 'latent_upscale_models/'],
  ['loras', 'loras/'],
  ['model_patches', 'model_patches/'],
  ['audio_encoders', 'audio_encoders/'],
  ['photomaker', 'photomaker/'],
  ['style_models', 'style_models/'],
  ['text_encoders', 'text_encoders/'],
  ['upscale_models', 'upscale_models/'],
  ['background_removal', 'background_removal/'],
  ['frame_interpolation', 'frame_interpolation/'],
  ['geometry_estimation', 'geometry_estimation/'],
  ['optical_flow', 'optical_flow/'],
  ['detection', 'detection/'],
  ['vae', 'vae/'],
  ['vae_approx', 'vae_approx/'],
  ['unet', 'unet/'],
  ['classifiers', 'classifiers/'],
]

export interface EngineDirs {
  userDir: string
  inputDir: string
  outputDir: string
  tempDir: string
}

export interface EngineLaunchSpec {
  command: string
  args: string[]
  cwd: string
  endpoint: string
  port: number
  env: Record<string, string>
  installPath: string
}

export function engineConfigPath(userDataDir: string): string {
  return join(userDataDir, ENGINE_CONFIG_FILE)
}

export function engineDataRoot(userDataDir: string): string {
  return join(userDataDir, ENGINE_DATA_DIR)
}

export function loadEngineConfig(userDataDir: string, defaults?: ComfyEngineDefaults): ComfyEngineConfig {
  try {
    const raw = JSON.parse(readFileSync(engineConfigPath(userDataDir), 'utf8')) as unknown
    return normalizeComfyEngineConfig(raw, defaults)
  } catch {
    return createDefaultComfyEngineConfig(defaults)
  }
}

export function saveEngineConfig(userDataDir: string, value: unknown, defaults?: ComfyEngineDefaults): ComfyEngineConfig {
  const config = normalizeComfyEngineConfig(value, defaults)
  mkdirSync(userDataDir, { recursive: true })
  const target = engineConfigPath(userDataDir)
  const temp = `${target}.tmp`
  const body = JSON.stringify(config, null, 2)
  try {
    writeFileSync(temp, body)
    renameSync(temp, target)
  } catch {
    writeFileSync(target, body)
  }
  return config
}

function requireAbsolute(value: string, label: string): string {
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`${label}不能为空`)
  if (!isAbsolute(trimmed)) throw new Error(`${label}必须是绝对路径`)
  return resolve(trimmed)
}

/** 留空时落到 userData/engine 下的隔离目录；显式填写时必须是绝对路径。 */
export function resolveEngineDirs(userDataDir: string, config: ComfyEngineConfig): EngineDirs {
  const root = engineDataRoot(userDataDir)
  const pick = (value: string, name: string) =>
    value.trim() ? requireAbsolute(value, name) : join(root, name)
  return {
    userDir: pick(config.managed.userDir, 'user'),
    inputDir: pick(config.managed.inputDir, 'input'),
    outputDir: pick(config.managed.outputDir, 'output'),
    tempDir: pick(config.managed.tempDir, 'temp'),
  }
}

function detectMainPath(installPath: string): string | null {
  const candidates = [join(installPath, 'ComfyUI', 'main.py'), join(installPath, 'main.py')]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function detectPythonPath(installPath: string): string | null {
  const candidates = [
    join(installPath, 'ComfyUI', '.venv', 'Scripts', 'python.exe'),
    join(installPath, 'ComfyUI', '.venv', 'bin', 'python'),
    join(installPath, 'python_embeded', 'python.exe'),
    join(installPath, 'standalone-env', 'python.exe'),
    join(installPath, 'standalone-env', 'Scripts', 'python.exe'),
    join(installPath, 'python.exe'),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function assertCandidate(value: string, label: string): string {
  if (!existsSync(value)) throw new Error(`${label}不存在：${value}`)
  return value
}

function validateCorsOrigin(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed === '*') return trimmed
  if (!/^https?:\/\/[^/?#\s]+$/i.test(trimmed)) {
    throw new Error('CORS Origin 必须是 http(s) 的源（例如 https://spaceforge.krado.cn）或 *')
  }
  return trimmed
}

function assertExtraArgs(value: string): string[] {
  const args = splitComfyArgs(value)
  for (const arg of args) {
    if (arg.includes('\0') || arg.includes('\n') || arg.includes('\r')) {
      throw new Error('额外启动参数包含非法字符')
    }
    const flag = arg.split('=', 1)[0]!
    if (RESERVED_EXTRA_ARGS.has(flag)) {
      throw new Error(`额外启动参数不能覆盖 ${flag}，请在对应设置项中修改`)
    }
  }
  return args
}

function yamlQuote(value: string): string {
  return `'${value.replace(/\\/g, '/').replace(/'/g, "''")}'`
}

/** 生成 ComfyUI 的 extra_model_paths.yaml；没有模型目录时返回 null。 */
export function writeModelPathsConfig(userDataDir: string, modelDirs: string[]): string | null {
  if (modelDirs.length === 0) return null
  const root = engineDataRoot(userDataDir)
  mkdirSync(root, { recursive: true })
  const lines = ['# Generated by SoForge Harness — do not edit manually.']
  modelDirs.forEach((dir, index) => {
    lines.push(`forge_models_${index}:`, `  base_path: ${yamlQuote(dir)}`)
    for (const [key, path] of MODEL_FOLDERS) lines.push(`  ${key}: ${path}`)
    lines.push('')
  })
  const target = join(root, ENGINE_MODEL_CONFIG_FILE)
  writeFileSync(target, lines.join('\n'))
  return target
}

export function resolveEngineLaunchSpec(
  userDataDir: string,
  config: ComfyEngineConfig,
): EngineLaunchSpec {
  const installPath = requireAbsolute(config.managed.installPath, 'ComfyUI 安装目录')
  if (!existsSync(installPath)) throw new Error(`ComfyUI 安装目录不存在：${installPath}`)

  const mainPath = config.managed.mainPath.trim()
    ? assertCandidate(requireAbsolute(config.managed.mainPath, 'main.py 路径'), 'main.py')
    : detectMainPath(installPath)
  if (!mainPath) {
    throw new Error('未找到 ComfyUI/main.py；请选择 ComfyUI 安装根目录或直接指定 main.py')
  }

  const pythonPath = config.managed.pythonPath.trim()
    ? assertCandidate(requireAbsolute(config.managed.pythonPath, 'Python 解释器'), 'Python 解释器')
    : detectPythonPath(installPath)
  if (!pythonPath) {
    throw new Error('未找到 Python 解释器；请选择 ComfyUI 自带 Python 的绝对路径')
  }

  const dirs = resolveEngineDirs(userDataDir, config)
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true })

  const modelDirs = config.managed.modelDirs.map((dir) => requireAbsolute(dir, '模型目录'))
  const modelConfig = writeModelPathsConfig(userDataDir, modelDirs)
  const corsOrigin = validateCorsOrigin(config.managed.corsOrigin)
  const extra = assertExtraArgs(config.managed.extraArgs)
  const port = config.managed.port

  const args = [
    '-s',
    mainPath,
    '--port',
    String(port),
    '--listen',
    '127.0.0.1',
    '--disable-auto-launch',
    '--user-directory',
    dirs.userDir,
    '--input-directory',
    dirs.inputDir,
    '--output-directory',
    dirs.outputDir,
    '--temp-directory',
    dirs.tempDir,
  ]
  if (modelConfig) args.push('--extra-model-paths-config', modelConfig)
  if (corsOrigin) args.push('--enable-cors-header', corsOrigin)
  args.push(...extra)

  return {
    command: pythonPath,
    args,
    cwd: installPath,
    endpoint: managedEngineEndpoint(port),
    port,
    env: {
      PYTHONIOENCODING: 'utf-8',
      PYTHONUTF8: '1',
      PYTHONFAULTHANDLER: '1',
    },
    installPath,
  }
}

export function engineConfigSignature(config: ComfyEngineConfig): string {
  return JSON.stringify(normalizeComfyEngineConfig(config))
}
