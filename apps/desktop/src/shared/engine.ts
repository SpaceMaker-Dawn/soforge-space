export type ComfyEngineMode = 'attach' | 'managed'

export type ComfyEnginePhase = 'idle' | 'checking' | 'starting' | 'online' | 'offline' | 'stopping' | 'error'

export type ComfyEngineOwner = 'none' | 'external' | 'managed'

export type ComfyEnginePickKind = 'directory' | 'python' | 'main'

export interface ComfyEngineManagedConfig {
  /** ComfyUI 安装根目录；standalone 通常包含 ComfyUI/main.py，portable 还包含 python_embeded。 */
  installPath: string
  /** Python 解释器绝对路径；留空时按常见布局探测。 */
  pythonPath: string
  /** main.py 绝对路径；留空时按常见布局探测。 */
  mainPath: string
  /** 托管进程监听端口；默认 18188，避免与官方 Comfy Desktop 常用的 8188 冲突。 */
  port: number
  /** 额外模型根目录列表；每个根目录按 ComfyUI 的 models 子目录约定生成 extra_model_paths.yaml。 */
  modelDirs: string[]
  /** 运行目录；留空时使用 userData/engine/user。 */
  userDir: string
  inputDir: string
  outputDir: string
  tempDir: string
  /** 可选 CORS Origin；留空不开启 --enable-cors-header。 */
  corsOrigin: string
  /** 额外启动参数；按引号拆分后直接追加，不经过 shell。 */
  extraArgs: string
  /** 桌面端启动时自动启动托管引擎。 */
  autoStart: boolean
}

export interface ComfyEngineConfig {
  mode: ComfyEngineMode
  attachEndpoint: string
  managed: ComfyEngineManagedConfig
}

export interface ComfyEngineStatus {
  mode: ComfyEngineMode
  phase: ComfyEnginePhase
  endpoint: string
  owner: ComfyEngineOwner
  port: number
  pid: number | null
  startedAt: number | null
  latencyMs: number
  message: string
  logTail: string
  updatedAt: number
}

export interface ComfyEngineSaveResult {
  config: ComfyEngineConfig
  status: ComfyEngineStatus
  restartRequired: boolean
}

export const DEFAULT_ATTACH_ENDPOINT = 'http://127.0.0.1:8188'
export const DEFAULT_MANAGED_PORT = 18188
export const MAX_ENGINE_LOG_BYTES = 64 * 1024

/** 统一配置（config.yaml）下发的默认值；未提供或非法时回落内置常量 */
export interface ComfyEngineDefaults {
  attachEndpoint?: string
  managedPort?: number
}

function defaultAttachEndpoint(defaults?: ComfyEngineDefaults): string {
  return normalizeEngineEndpoint(defaults?.attachEndpoint) ?? DEFAULT_ATTACH_ENDPOINT
}

function defaultManagedPort(defaults?: ComfyEngineDefaults): number {
  const port = defaults?.managedPort
  const parsed = typeof port === 'number' ? port : Number.parseInt(String(port ?? ''), 10)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : DEFAULT_MANAGED_PORT
}

export function createDefaultComfyEngineConfig(defaults?: ComfyEngineDefaults): ComfyEngineConfig {
  return {
    mode: 'attach',
    attachEndpoint: defaultAttachEndpoint(defaults),
    managed: {
      installPath: '',
      pythonPath: '',
      mainPath: '',
      port: defaultManagedPort(defaults),
      modelDirs: [],
      userDir: '',
      inputDir: '',
      outputDir: '',
      tempDir: '',
      corsOrigin: '',
      extraArgs: '',
      autoStart: false,
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function portValue(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : undefined
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    const text = stringValue(item)
    if (!text) continue
    const key = text.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
  }
  return out
}

/** 归一化 http(s) 端点；非法时返回 null。空串由调用方决定回落值。 */
export function normalizeEngineEndpoint(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `http://${raw}`
  const match = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)$/i.exec(withScheme)
  if (!match) return null
  const scheme = match[1]!.toLowerCase()
  let authority = match[2]!
  if (!authority || authority.includes('@')) return null
  if (scheme === 'http' && authority.endsWith(':80')) authority = authority.slice(0, -3)
  if (scheme === 'https' && authority.endsWith(':443')) authority = authority.slice(0, -4)
  if (!/^(\[[0-9a-f:]+\]|[a-z\d.-]+)(:\d+)?$/i.test(authority)) return null
  return `${scheme}://${authority}${match[3] ?? ''}`.replace(/\/+$/, '')
}

export function managedEngineEndpoint(port: number): string {
  return `http://127.0.0.1:${port}`
}

export function effectiveComfyEndpoint(config: ComfyEngineConfig, defaults?: ComfyEngineDefaults): string {
  if (config.mode === 'managed') return managedEngineEndpoint(config.managed.port)
  return normalizeEngineEndpoint(config.attachEndpoint) ?? defaultAttachEndpoint(defaults)
}

export function normalizeComfyEngineConfig(value: unknown, defaults?: ComfyEngineDefaults): ComfyEngineConfig {
  const source = isRecord(value) ? value : {}
  const managedSource = isRecord(source.managed) ? source.managed : {}
  const mode: ComfyEngineMode = source.mode === 'managed' ? 'managed' : 'attach'
  return {
    mode,
    attachEndpoint: normalizeEngineEndpoint(source.attachEndpoint) ?? defaultAttachEndpoint(defaults),
    managed: {
      installPath: stringValue(managedSource.installPath),
      pythonPath: stringValue(managedSource.pythonPath),
      mainPath: stringValue(managedSource.mainPath),
      port: portValue(managedSource.port) ?? defaultManagedPort(defaults),
      modelDirs: stringList(managedSource.modelDirs),
      userDir: stringValue(managedSource.userDir),
      inputDir: stringValue(managedSource.inputDir),
      outputDir: stringValue(managedSource.outputDir),
      tempDir: stringValue(managedSource.tempDir),
      corsOrigin: stringValue(managedSource.corsOrigin),
      extraArgs: stringValue(managedSource.extraArgs),
      autoStart: managedSource.autoStart === true,
    },
  }
}

/**
 * 按 shell 风格引号拆分额外参数，但不经过 shell。
 * 支持 '...' 与 "..."；未闭合引号抛错，由调用方转成可读错误。
 */
export function splitComfyArgs(input: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let escaping = false
  for (const char of input) {
    if (escaping) {
      current += char
      escaping = false
      continue
    }
    if (char === '\\' && quote !== "'") {
      escaping = true
      continue
    }
    if (quote) {
      if (char === quote) quote = null
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/.test(char)) {
      if (current) {
        args.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (quote) throw new Error('extraArgs 存在未闭合的引号')
  if (escaping) current += '\\'
  if (current) args.push(current)
  return args
}
