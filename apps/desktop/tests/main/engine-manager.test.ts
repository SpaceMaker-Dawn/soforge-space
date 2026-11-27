import { describe, expect, test } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import { createDefaultComfyEngineConfig } from '../../src/shared/engine'
import { EngineManager, type EngineManagerDeps } from '../../src/main/engine-manager'
import { saveEngineConfig } from '../../src/main/engine-config'

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'sf-engine-manager-'))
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

function onlineResponse(): Response {
  return { ok: true, json: async () => ({ system: { os: 'test' } }) } as Response
}

function offlineResponse(): Response {
  return { ok: false, status: 503, json: async () => null } as Response
}

describe('EngineManager 托管生命周期', () => {
  test('启动后 owner=managed，停止只 kill 自己 spawn 的 pid', async () => {
    const root = tempRoot()
    try {
      const install = fakeInstall(root)
      const config = createDefaultComfyEngineConfig()
      config.mode = 'managed'
      config.managed.installPath = install
      config.managed.port = 18199
      saveEngineConfig(root, config)

      const child = Object.assign(new EventEmitter(), {
        pid: 4242,
        stdout: new PassThrough(),
        stderr: new PassThrough(),
      }) as unknown as ChildProcess
      const killed: number[] = []
      let fetchCalls = 0
      const deps: EngineManagerDeps = {
        userDataDir: root,
        sendStatus: () => undefined,
        spawnProcess: ((() => child) as unknown) as EngineManagerDeps['spawnProcess'],
        fetchImpl: (async () => {
          fetchCalls += 1
          return fetchCalls === 1 ? offlineResponse() : onlineResponse()
        }) as unknown as typeof fetch,
        killTree: async (pid) => {
          killed.push(pid)
          child.emit('exit', 0, null)
        },
        sleep: async () => undefined,
      }
      const manager = new EngineManager(deps)
      const started = await manager.start()
      expect(started.phase).toBe('online')
      expect(started.owner).toBe('managed')
      expect(started.pid).toBe(4242)
      expect(started.endpoint).toBe('http://127.0.0.1:18199')

      const stopped = await manager.stop()
      expect(killed).toEqual([4242])
      expect(stopped.phase).toBe('idle')
      expect(stopped.owner).toBe('none')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('附着模式不 spawn，停止不 kill 外部进程', async () => {
    const root = tempRoot()
    try {
      const config = createDefaultComfyEngineConfig()
      config.mode = 'attach'
      config.attachEndpoint = 'http://127.0.0.1:18188'
      saveEngineConfig(root, config)

      let spawned = 0
      let killed = 0
      const deps: EngineManagerDeps = {
        userDataDir: root,
        sendStatus: () => undefined,
        spawnProcess: (((..._args: unknown[]) => {
          spawned += 1
          return Object.assign(new EventEmitter(), {
            pid: 1,
            stdout: new PassThrough(),
            stderr: new PassThrough(),
          }) as unknown as ChildProcess
        }) as unknown) as EngineManagerDeps['spawnProcess'],
        fetchImpl: (async () => onlineResponse()) as unknown as typeof fetch,
        killTree: async () => {
          killed += 1
        },
      }
      const manager = new EngineManager(deps)
      const started = await manager.start()
      expect(started.phase).toBe('online')
      expect(started.owner).toBe('external')
      expect(spawned).toBe(0)

      const stopped = await manager.stop()
      expect(killed).toBe(0)
      expect(stopped.phase).toBe('idle')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('端口已有引擎时托管模式不重复 spawn', async () => {
    const root = tempRoot()
    try {
      const install = fakeInstall(root)
      const config = createDefaultComfyEngineConfig()
      config.mode = 'managed'
      config.managed.installPath = install
      saveEngineConfig(root, config)
      let spawned = 0
      const manager = new EngineManager({
        userDataDir: root,
        sendStatus: () => undefined,
        spawnProcess: (((..._args: unknown[]) => {
          spawned += 1
          return Object.assign(new EventEmitter(), {
            pid: 2,
            stdout: new PassThrough(),
            stderr: new PassThrough(),
          }) as unknown as ChildProcess
        }) as unknown) as EngineManagerDeps['spawnProcess'],
        fetchImpl: (async () => onlineResponse()) as unknown as typeof fetch,
        killTree: async () => undefined,
      })
      const started = await manager.start()
      expect(started.phase).toBe('online')
      expect(started.owner).toBe('external')
      expect(spawned).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
