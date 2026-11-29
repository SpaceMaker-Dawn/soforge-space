import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { MODEL_CONNECTIONS_FILE, ModelConnectionStore } from '@host/main/model-connection-store'
import { ModelConnectionService, createModelRouter } from '@host/main/model-connection-service'

const SECRET = 'sk-test-1076-secret'
const tempDirs: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-models-'))
  tempDirs.push(dir)
  return dir
}

function protector(available = true): WorkspaceKeyProtector {
  const prefix = 'sealed:'
  return {
    available: () => available,
    seal: (value) => prefix + Buffer.from(value, 'utf8').toString('base64'),
    open: (value) => {
      if (!value.startsWith(prefix)) throw new Error('bad payload')
      return Buffer.from(value.slice(prefix.length), 'base64').toString('utf8')
    },
  }
}

function connection(overrides: Record<string, unknown> = {}) {
  return {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: SECRET,
    ...overrides,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('ModelConnectionStore（加密持久化）', () => {
  it('落盘文件不含明文密钥，重启后恢复且公共投影只暴露 hasKey', () => {
    const dir = tempDir()
    const store = new ModelConnectionStore(dir, protector())
    const saved = store.save(connection())

    expect(saved.hasKey).toBe(true)
    expect(JSON.stringify(saved)).not.toContain(SECRET)
    expect(JSON.stringify(store.snapshot())).not.toContain(SECRET)
    expect(store.persisted).toBe(true)

    const raw = readFileSync(join(dir, MODEL_CONNECTIONS_FILE), 'utf8')
    expect(raw).not.toContain(SECRET)

    const reloaded = new ModelConnectionStore(dir, protector())
    expect(reloaded.snapshot().activeId).toBe(saved.id)
    expect(reloaded.find(saved.id)?.apiKey).toBe(SECRET)
    expect(reloaded.snapshot().connections[0]?.hasKey).toBe(true)
  })

  it('编辑留空保留密钥，clearKey 显式清除', () => {
    const dir = tempDir()
    const store = new ModelConnectionStore(dir, protector())
    const saved = store.save(connection())

    store.save({
      id: saved.id,
      name: 'DeepSeek 改名',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
    })
    expect(store.find(saved.id)?.name).toBe('DeepSeek 改名')
    expect(store.find(saved.id)?.apiKey).toBe(SECRET)

    store.save({
      id: saved.id,
      name: 'DeepSeek 改名',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      clearKey: true,
    })
    expect(store.find(saved.id)?.apiKey).toBe('')
    expect(store.snapshot().connections[0]?.hasKey).toBe(false)
  })

  it('删除激活连接后 activeId 归空', () => {
    const dir = tempDir()
    const store = new ModelConnectionStore(dir, protector())
    const saved = store.save(connection())
    expect(store.snapshot().activeId).toBe(saved.id)

    store.remove(saved.id)
    expect(store.snapshot().activeId).toBeNull()
    expect(store.snapshot().connections).toEqual([])
  })

  it('安全存储不可用时只保留内存态且不写文件', () => {
    const dir = tempDir()
    const store = new ModelConnectionStore(dir, protector(false))
    const saved = store.save(connection())

    expect(saved.hasKey).toBe(true)
    expect(store.find(saved.id)?.apiKey).toBe(SECRET)
    expect(store.persisted).toBe(false)
    expect(existsSync(join(dir, MODEL_CONNECTIONS_FILE))).toBe(false)
  })

  it('最多 20 个连接', () => {
    const dir = tempDir()
    const store = new ModelConnectionStore(dir, protector())
    for (let index = 0; index < 20; index += 1) {
      store.save(connection({ name: `连接 ${index}`, model: `model-${index}` }))
    }
    expect(() => store.save(connection({ name: '第 21 个' }))).toThrow(/最多/)
  })

  it('文件损坏时按空清单启动，警告不泄露文件内容', () => {
    const dir = tempDir()
    writeFileSync(join(dir, MODEL_CONNECTIONS_FILE), `garbage-${SECRET}`)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const store = new ModelConnectionStore(dir, protector())
    expect(store.snapshot().connections).toEqual([])
    expect(store.snapshot().activeId).toBeNull()
    expect(warn.mock.calls.flat().join(' ')).not.toContain(SECRET)
  })
})

describe('ModelConnectionService（激活即生效）', () => {
  function serviceOf(dir = tempDir()) {
    const store = new ModelConnectionStore(dir, protector())
    const service = new ModelConnectionService({
      store,
      fallback: {
        baseUrl: 'https://fallback.example.com/v1',
        apiKey: 'sk-fallback',
        model: 'fallback-model',
      },
    })
    return { service, store }
  }

  it('无连接时回落到统一配置，激活连接优先，删除后回落', () => {
    const { service } = serviceOf()
    expect(service.state().effective).toEqual({
      source: 'config',
      model: 'fallback-model',
      connectionId: null,
      connectionName: null,
    })

    const state = service.save(connection({ model: 'user-model', name: '用户模型' }))
    const id = state.connections[0]?.id ?? ''
    expect(service.state().effective).toEqual({
      source: 'user',
      model: 'user-model',
      connectionId: id,
      connectionName: '用户模型',
    })

    service.remove(id)
    expect(service.state().effective.source).toBe('config')
  })

  it('委托型路由器随激活切换，无需重建', () => {
    const { service } = serviceOf()
    const router = createModelRouter(service)
    expect(router.configured).toBe(true)
    expect(router.model).toBe('fallback-model')

    const state = service.save(connection({ model: 'user-model' }))
    expect(router.model).toBe('user-model')

    service.activate(null)
    expect(router.model).toBe('fallback-model')
    expect(state.connections[0]?.hasKey).toBe(true)
  })

  it('草稿探测使用输入密钥，编辑留空复用已存密钥并携带鉴权头', async () => {
    const { service } = serviceOf()
    let authorization: string | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        authorization = new Headers(init.headers).get('authorization')
        return new Response(
          JSON.stringify({ model: 'deepseek-chat', choices: [{ message: { content: 'pong' } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }),
    )

    const draft = await service.probe({
      draft: connection({ apiKey: 'sk-draft-only' }),
    })
    expect(draft.ok).toBe(true)
    expect(authorization).toBe('Bearer sk-draft-only')

    const saved = service.save(connection())
    const id = saved.connections[0]?.id ?? ''
    authorization = null
    const reused = await service.probe({
      draft: {
        id,
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
      },
    })
    expect(reused.ok).toBe(true)
    expect(authorization).toBe(`Bearer ${SECRET}`)
  })

  it('已存连接探测把 401 归类为 unauthorized', async () => {
    const { service } = serviceOf()
    const saved = service.save(connection())
    const id = saved.connections[0]?.id ?? ''
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('denied', { status: 401 })),
    )

    const result = await service.probe({ id })
    expect(result.ok).toBe(false)
    expect(result.error?.code).toBe('unauthorized')
  })
})
