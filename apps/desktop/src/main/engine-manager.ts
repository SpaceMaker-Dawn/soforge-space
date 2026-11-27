import { execFile, spawn, type ChildProcess } from 'node:child_process'
import {
  MAX_ENGINE_LOG_BYTES,
  effectiveComfyEndpoint,
  normalizeComfyEngineConfig,
  type ComfyEngineConfig,
  type ComfyEngineSaveResult,
  type ComfyEngineStatus,
} from '../shared/engine'
import {
  engineConfigSignature,
  loadEngineConfig,
  resolveEngineLaunchSpec,
  saveEngineConfig,
  type EngineLaunchSpec,
} from './engine-config'

const START_TIMEOUT_MS = 300_000
const PROBE_TIMEOUT_MS = 3_000
const STOP_WAIT_MS = 10_000
const PROGRESS_INTERVAL_MS = 2_000
const LOG_TAIL_CHARS = 8 * 1024

interface ProbeResult {
  online: boolean
  latencyMs: number
  message: string
}

export interface EngineManagerDeps {
  userDataDir: string
  sendStatus: (status: ComfyEngineStatus) => void
  configureEndpoint?: (endpoint: string) => void
  spawnProcess?: typeof spawn
  fetchImpl?: typeof fetch
  killTree?: (pid: number) => Promise<void>
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  startTimeoutMs?: number
}

function defaultKillTree(pid: number): Promise<void> {
  if (!Number.isInteger(pid) || pid <= 0) return Promise.resolve()
  if (process.platform === 'win32') {
    return new Promise((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve())
    })
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {}
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {}
  }, 3_000).unref?.()
  return Promise.resolve()
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class EngineManager {
  private config: ComfyEngineConfig
  private status: ComfyEngineStatus
  private child: ChildProcess | null = null
  private startPromise: Promise<ComfyEngineStatus> | null = null
  private stopping = false
  private disposed = false
  private log = ''
  private progressTimer: NodeJS.Timeout | null = null
  private readonly sendStatus: (status: ComfyEngineStatus) => void
  private readonly configureEndpoint: (endpoint: string) => void
  private readonly spawnProcess: typeof spawn
  private readonly fetchImpl: typeof fetch
  private readonly killTree: (pid: number) => Promise<void>
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly startTimeoutMs: number

  constructor(private readonly deps: EngineManagerDeps) {
    this.config = loadEngineConfig(deps.userDataDir)
    this.sendStatus = deps.sendStatus
    this.configureEndpoint = deps.configureEndpoint ?? (() => {})
    this.spawnProcess = deps.spawnProcess ?? spawn
    this.fetchImpl = deps.fetchImpl ?? fetch
    this.killTree = deps.killTree ?? defaultKillTree
    this.now = deps.now ?? Date.now
    this.sleep = deps.sleep ?? defaultSleep
    this.startTimeoutMs = deps.startTimeoutMs ?? START_TIMEOUT_MS
    this.status = this.baseStatus('idle', 'none', null, '')
  }

  getConfig(): ComfyEngineConfig {
    return normalizeComfyEngineConfig(this.config)
  }

  getStatus(): ComfyEngineStatus {
    return { ...this.status, logTail: this.status.logTail }
  }

  private baseStatus(
    phase: ComfyEngineStatus['phase'],
    owner: ComfyEngineStatus['owner'],
    pid: number | null,
    message: string,
  ): ComfyEngineStatus {
    return {
      mode: this.config.mode,
      phase,
      endpoint: effectiveComfyEndpoint(this.config),
      owner,
      port: this.config.managed.port,
      pid,
      startedAt: pid ? this.now() : null,
      latencyMs: 0,
      message,
      logTail: '',
      updatedAt: this.now(),
    }
  }

  private logTail(): string {
    return this.log.slice(-LOG_TAIL_CHARS)
  }

  private appendLog(chunk: string): void {
    const text = chunk.replace(/\u001b\[[0-9;]*m/g, '')
    this.log = (this.log + text).slice(-MAX_ENGINE_LOG_BYTES)
  }

  private emit(patch: Partial<ComfyEngineStatus>): ComfyEngineStatus {
    this.status = {
      ...this.status,
      ...patch,
      mode: this.config.mode,
      logTail: patch.logTail ?? this.status.logTail,
      updatedAt: this.now(),
    }
    try {
      this.sendStatus(this.getStatus())
    } catch {
      // 状态推送失败不影响引擎本身
    }
    return this.getStatus()
  }

  private startProgress(): void {
    this.clearProgress()
    this.progressTimer = setInterval(() => {
      if (this.status.phase !== 'starting') return
      this.emit({ phase: 'starting', logTail: this.logTail() })
    }, PROGRESS_INTERVAL_MS)
    this.progressTimer.unref?.()
  }

  private clearProgress(): void {
    if (!this.progressTimer) return
    clearInterval(this.progressTimer)
    this.progressTimer = null
  }

  private async fetchOnline(endpoint: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<ProbeResult> {
    const started = this.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await this.fetchImpl(`${endpoint}/system_stats`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      const latencyMs = this.now() - started
      if (!response.ok) return { online: false, latencyMs, message: `HTTP ${response.status}` }
      const payload = (await response.json().catch(() => null)) as { system?: unknown } | null
      return payload?.system
        ? { online: true, latencyMs, message: '' }
        : { online: false, latencyMs, message: 'system_stats 响应不合法' }
    } catch (error) {
      return {
        online: false,
        latencyMs: this.now() - started,
        message: error instanceof Error ? error.message : '探活失败',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private async waitUntilOnline(
    endpoint: string,
    child: ChildProcess,
    timeoutMs: number,
  ): Promise<ProbeResult> {
    const deadline = this.now() + timeoutMs
    let last: ProbeResult = { online: false, latencyMs: 0, message: '启动中' }
    while (this.now() < deadline) {
      if (this.child !== child) throw new Error('ComfyUI 进程已退出')
      last = await this.fetchOnline(endpoint, 1_500)
      if (last.online) return last
      await this.sleep(500)
    }
    throw new Error(`ComfyUI 启动超时（${Math.round(timeoutMs / 1000)} 秒）${last.message ? `：${last.message}` : ''}`)
  }

  private attachChild(child: ChildProcess): void {
    this.child = child
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string | Buffer) => this.appendLog(String(chunk)))
    child.stderr?.on('data', (chunk: string | Buffer) => this.appendLog(String(chunk)))
    child.on('error', (error) => {
      this.appendLog(`\n[spawn error] ${error.message}\n`)
      if (this.child === child) {
        this.child = null
        this.clearProgress()
      }
    })
    child.on('exit', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.clearProgress()
      if (this.status.phase === 'starting') return
      if (this.stopping || this.disposed) {
        this.emit({
          phase: 'idle',
          owner: 'none',
          pid: null,
          startedAt: null,
          message: '引擎已停止',
          logTail: this.logTail(),
        })
        return
      }
      this.emit({
        phase: 'error',
        owner: 'none',
        pid: null,
        startedAt: null,
        message: `ComfyUI 进程已退出（${code ?? signal ?? 'unknown'}）`,
        logTail: this.logTail(),
      })
    })
  }

  async start(): Promise<ComfyEngineStatus> {
    if (this.disposed) throw new Error('引擎管理器已释放')
    if (this.startPromise) return this.startPromise
    if (this.child && this.status.phase === 'online') return this.getStatus()
    this.startPromise = this.startInternal().finally(() => {
      this.startPromise = null
    })
    return this.startPromise
  }

  private async startInternal(): Promise<ComfyEngineStatus> {
    const config = this.getConfig()
    if (config.mode === 'attach') return this.startAttach(config)
    return this.startManaged(config)
  }

  private async startAttach(config: ComfyEngineConfig): Promise<ComfyEngineStatus> {
    const endpoint = effectiveComfyEndpoint(config)
    this.configureEndpoint(endpoint)
    this.emit({ phase: 'checking', owner: 'none', endpoint, message: '正在检测已启动的 ComfyUI' })
    const probe = await this.fetchOnline(endpoint)
    if (probe.online) {
      return this.emit({
        phase: 'online',
        owner: 'external',
        endpoint,
        pid: null,
        startedAt: null,
        latencyMs: probe.latencyMs,
        message: '',
        logTail: '',
      })
    }
    return this.emit({
      phase: 'offline',
      owner: 'none',
      endpoint,
      pid: null,
      startedAt: null,
      latencyMs: probe.latencyMs,
      message: probe.message || '未检测到 ComfyUI',
    })
  }

  private async startManaged(config: ComfyEngineConfig): Promise<ComfyEngineStatus> {
    if (this.child) return this.getStatus()
    let spec: EngineLaunchSpec
    try {
      spec = resolveEngineLaunchSpec(this.deps.userDataDir, config)
    } catch (error) {
      const message = error instanceof Error ? error.message : '托管配置不完整'
      this.emit({
        phase: 'error',
        owner: 'none',
        endpoint: effectiveComfyEndpoint(config),
        port: config.managed.port,
        pid: null,
        startedAt: null,
        message,
        logTail: '',
      })
      throw new Error(message)
    }
    this.configureEndpoint(spec.endpoint)
    this.emit({
      phase: 'checking',
      owner: 'none',
      endpoint: spec.endpoint,
      port: spec.port,
      message: '正在检查端口上的 ComfyUI',
    })
    const existing = await this.fetchOnline(spec.endpoint, 1_500)
    if (existing.online) {
      return this.emit({
        phase: 'online',
        owner: 'external',
        endpoint: spec.endpoint,
        port: spec.port,
        pid: null,
        startedAt: null,
        latencyMs: existing.latencyMs,
        message: '该端口已有 ComfyUI 在线，未重复启动；停止操作不会终止它',
        logTail: '',
      })
    }

    this.emit({
      phase: 'starting',
      owner: 'managed',
      endpoint: spec.endpoint,
      port: spec.port,
      pid: null,
      startedAt: this.now(),
      message: '正在启动 ComfyUI',
      logTail: '',
    })
    if (this.disposed) throw new Error('引擎管理器已释放')
    this.startProgress()
    const child = this.spawnProcess(spec.command, spec.args, {
      cwd: spec.cwd,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...spec.env },
    })
    this.attachChild(child)
    try {
      const probe = await this.waitUntilOnline(spec.endpoint, child, this.startTimeoutMs)
      this.clearProgress()
      return this.emit({
        phase: 'online',
        owner: 'managed',
        endpoint: spec.endpoint,
        port: spec.port,
        pid: child.pid ?? null,
        startedAt: this.now(),
        latencyMs: probe.latencyMs,
        message: '',
        logTail: '',
      })
    } catch (error) {
      this.clearProgress()
      const pid = child.pid
      if (this.child === child) {
        this.child = null
        if (pid) await this.killTree(pid).catch(() => undefined)
      }
      const message = error instanceof Error ? error.message : 'ComfyUI 启动失败'
      if (this.stopping || this.disposed) {
        this.stopping = false
        return this.emit({
          phase: 'idle',
          owner: 'none',
          endpoint: spec.endpoint,
          port: spec.port,
          pid: null,
          startedAt: null,
          message: '引擎已停止',
          logTail: this.logTail(),
        })
      }
      this.emit({
        phase: 'error',
        owner: 'none',
        endpoint: spec.endpoint,
        port: spec.port,
        pid: null,
        startedAt: null,
        message,
        logTail: this.logTail(),
      })
      throw new Error(message)
    }
  }

  async stop(): Promise<ComfyEngineStatus> {
    if (this.stopping) return this.getStatus()
    const child = this.child
    if (!child) {
      return this.emit({
        phase: 'idle',
        owner: 'none',
        pid: null,
        startedAt: null,
        message: '当前没有由 SoForge Harness 托管的引擎',
      })
    }
    this.stopping = true
    const pid = child.pid
    this.emit({
      phase: 'stopping',
      owner: 'managed',
      pid: pid ?? null,
      message: '正在停止 ComfyUI',
    })
    try {
      if (pid) await this.killTree(pid)
      const deadline = this.now() + STOP_WAIT_MS
      while (this.child === child && this.now() < deadline) await this.sleep(100)
    } finally {
      if (this.child === child) {
        this.child = null
      }
      this.stopping = false
      this.clearProgress()
    }
    return this.emit({
      phase: 'idle',
      owner: 'none',
      pid: null,
      startedAt: null,
      message: '引擎已停止',
      logTail: this.logTail(),
    })
  }

  async probe(): Promise<ComfyEngineStatus> {
    const endpoint = effectiveComfyEndpoint(this.config)
    this.emit({ phase: 'checking', endpoint, message: '正在检测 ComfyUI' })
    const probe = await this.fetchOnline(endpoint)
    if (probe.online) {
      return this.emit({
        phase: 'online',
        owner: this.child ? 'managed' : 'external',
        endpoint,
        pid: this.child?.pid ?? this.status.pid,
        latencyMs: probe.latencyMs,
        message: '',
      })
    }
    return this.emit({
      phase: this.status.phase === 'starting' ? 'starting' : 'offline',
      owner: this.child ? 'managed' : 'none',
      endpoint,
      latencyMs: probe.latencyMs,
      message: probe.message || '未检测到 ComfyUI',
      pid: this.child?.pid ?? null,
    })
  }

  async saveConfig(value: unknown): Promise<ComfyEngineSaveResult> {
    const next = normalizeComfyEngineConfig(value)
    const previous = this.config
    const wasManaged = Boolean(this.child)
    const restartRequired = wasManaged && engineConfigSignature(previous) !== engineConfigSignature(next)
    this.config = saveEngineConfig(this.deps.userDataDir, next)
    if (wasManaged && next.mode === 'attach') {
      await this.stop()
    }
    if (!this.child && this.status.phase !== 'starting' && this.status.phase !== 'stopping') {
      const endpoint = effectiveComfyEndpoint(this.config)
      this.configureEndpoint(endpoint)
      this.status = {
        ...this.status,
        endpoint,
        port: this.config.managed.port,
        updatedAt: this.now(),
      }
    }
    this.emit({})
    return { config: this.getConfig(), status: this.getStatus(), restartRequired }
  }

  autoStart(): void {
    const config = this.getConfig()
    if (config.mode === 'managed' && config.managed.autoStart) {
      void this.start().catch(() => undefined)
    }
  }

  isRunning(): boolean {
    return Boolean(this.child) || Boolean(this.startPromise)
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.clearProgress()
    if (this.startPromise) {
      await Promise.race([this.startPromise.catch(() => undefined), this.sleep(1_000)])
    }
    if (this.child) await this.stop().catch(() => undefined)
  }
}
