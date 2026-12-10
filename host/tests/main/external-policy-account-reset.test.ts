import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHarnessKernel, PROFILE_BUNDLES, type HarnessBundle } from '@soforge/harness-core'
import { HarnessRuntime, type HarnessApi, type HarnessAuditEntry } from '@soforge/harness-runtime'
import { createHarnessPlugins, withExternalConfirmPolicy } from '@host/main/harness-plugins'
import { ModelConnectionStore } from '@host/main/model-connection-store'
import { ModelConnectionService } from '@host/main/model-connection-service'
import { externalConfirmPolicySnapshot, setExternalConfirmPolicy } from '@host/main/external-confirm-policy'

/**
 * 1097 第 23a 轮（P1-1 宿主腿）：切账号必须把「外部免应答」档位位一起回收。
 *
 * 缺陷形制：档位位是主进程模块级单例（`host/src/main/external-confirm-policy.ts` 的 `let slot`），
 * 唯一生产写点在 `host/src/main/bindings/ipc/app-ipc.ts` 的 `IPC.externalConfirmPolicySet` handler，
 * 而 `host/src/main/harness-plugins.ts` 的 `auth/account-changed` 回调当时只调
 * `runtime.cancelOwner(previousUserId)`——会话级放行清了、进程级免应答位没清 ⇒ 换到 B 账号后界面
 * 显示缺省档（`ask-every-time`），外部 `skills.invoke` 仍在 `withExternalConfirmPolicy()` 里读到
 * `allow` 静默放行，且这条静默路径只写审计、不弹框。
 *
 * 分层（沿用本仓「装配线源码锁」纪律，见 `host/tests/main/agent-load-skill-tier.test.ts` 头部）：
 * - **形制层（源码锁）**：钉住回调体里那两枚调用同形出现、写侧只认 `null`、档位读写取自同一模块单例。
 *   运行时没有任何抓手能看见「事件线注册了却没清档位」这一格，故只能锁源码。
 * - **效力层（真内核 + 真事件线）**：`kernel.context.auth.notifyAccountChanged()` 经 `auth-bridge`
 *   的 `ctx.emit` 真发一次，断言 `externalConfirmPolicySnapshot()` 落回 `{ policyOverride: 'ask' }`
 *   且 `policyReason` 不残留——这条同时反证「装饰器写了但没挂上事件线」。
 * - **实效层（真装饰器 + 真模块单例）**：复位前后拿同一个包装实例走两次 `invoke`，证明档位是**每次调用
 *   现取**的（不是装配期快照），且复位后外部链真的重新逐次确认、不再写免应答审计行。
 *
 * 语义边界（Leader 已拍）：`null` = 复位到缺省 `ask`（宁可多问一次）；档位本身不落盘，本批不引入持久化。
 * 渲染层的三处复位（启动同步 / 登出 / 会话 prune）属第 23b 轮，不在本文件射程。
 * 内核插件集合照 `host/tests/main/harness-plugin-cascade.test.ts` 的 `CASCADE_IDS`——刻意不含
 * `transport-mcp`，避免测试进程真去监听 MCP 端口。
 */

const CASCADE_IDS = [
  'store-workspace-db',
  'auth-bridge',
  'audit-jsonl',
  'confirm-native',
  'llm-gateway',
  'comfy-gateway',
  'engine-comfyui',
  'tool-registry',
  'skill-registry',
  'skill-provider-builtin',
  'skill-provider-custom',
  'runtime-core',
  'tool-comfy-image',
] as const

function bundles(): HarnessBundle[] {
  return PROFILE_BUNDLES.desktop.map((id) => ({
    id,
    plugins: id === 'desktop-core' ? CASCADE_IDS.map((pluginId) => ({ id: pluginId })) : [],
  }))
}

function deps() {
  const comfy = {
    configure: vi.fn(),
    probe: vi.fn(),
    upload: vi.fn(),
    connect: vi.fn(),
    queue: vi.fn(),
    disconnect: vi.fn(),
    stop: vi.fn(),
    history: vi.fn(),
    readImage: vi.fn(),
    onEvent: vi.fn(() => () => {}),
  }
  const engine = {
    getConfig: () => ({ mode: 'attach', attachEndpoint: 'http://127.0.0.1:8188' }),
    getStatus: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    probe: vi.fn(),
    saveConfig: vi.fn(),
    isRunning: () => false,
  }
  return {
    db: { listSkills: () => [], listCustomSkills: () => [] } as never,
    models: new ModelConnectionService({
      store: new ModelConnectionStore(mkdtempSync(join(tmpdir(), 'sf-models-')), {
        available: () => false,
        seal: () => '',
        open: () => '',
      }),
      fallback: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
    }),
    authStore: { currentUserId: () => 'user-1' },
    license: { requireAccess: (userId: string) => ({ userId }) },
    auditStore: { audit: vi.fn(), auditRequired: vi.fn() } as never,
    // `ConfirmOutcome` 是闭集（`packages/harness-core/src/services.ts:41-44`），不是布尔：
    // `host/tests/main/harness-plugin-cascade.test.ts` 里那枚 `async () => true` 是靠 `host/tests/**`
    // 不在 `apps/desktop/tsconfig.node.json` 的 include 里才没被发现，本文件不复制这个形制。
    confirm: async () => 'allowed-once' as const,
    comfy: comfy as never,
    engine: engine as never,
    transportStore: {} as never,
    serverVersion: 'test',
  }
}

async function boot() {
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles: bundles(),
    plugins: createHarnessPlugins(deps()),
    settleMs: 200,
  })
  expect(kernel.issues).toEqual([])
  expect(kernel.states()['runtime-core']).toBe(2)
  expect(kernel.states()['auth-bridge']).toBe(2)
  return kernel
}

afterEach(() => {
  // 模块级单例：本文件的写侧动作必须在每例后回到缺省，避免污染同文件后续读数
  setExternalConfirmPolicy(null)
})

describe('1097 第 23a 轮 P1-1 宿主腿：切账号回收外部免应答档位', () => {
  it('源码锁：`auth/account-changed` 回调体同形出现「清会话放行 + 复位档位位」，写侧只认 `null`', async () => {
    const { readFileSync } = await import('node:fs')
    const { dirname, join: joinPath, resolve } = await import('node:path')
    const { fileURLToPath } = await import('node:url')
    const source = readFileSync(
      joinPath(resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), 'host/src/main/harness-plugins.ts'),
      'utf8',
    )
    // 该事件在本文件只注册一处 ⇒ 档位复位不存在第二处可被漏改的落点
    expect(source.match(/ctx\.on\('auth\/account-changed'/g)).toHaveLength(1)
    const handler = source.match(/ctx\.on\('auth\/account-changed', \(previousUserId: string\) => \{([\s\S]*?)\n\s*\}\)/)
    expect(handler, '取不到回调体 ⇒ 形制被改动，本锁须按实测改写').not.toBeNull()
    expect(handler![1]).toContain('runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null)')
    // 反证①：P1-1 原形——只清会话级放行、不碰档位位。回退到这一形制本例即红。
    expect(source).not.toMatch(/^\s*runtime\.cancelOwner\(previousUserId\)\s*$/m)
    // 反证②：全文件恰一处写侧调用，实参必须是 `null`（写 `'ask'` / `'allow'` / 漏参都是未登记的第三形）
    expect(source.match(/setExternalConfirmPolicy\([^)]*\)/g)).toEqual(['setExternalConfirmPolicy(null)'])
    // 反证③：读写两枚取自同一个模块单例（本地再实现一份会让效力层与生产链静默失配）
    expect(source).toContain(
      "import { externalConfirmPolicySnapshot, setExternalConfirmPolicy } from './external-confirm-policy'",
    )
  })

  it('效力层：真事件线一次 notifyAccountChanged ⇒ 档位回 `{ policyOverride: ask }` 且 reason 不残留', async () => {
    const cancelOwner = vi.spyOn(HarnessRuntime.prototype, 'cancelOwner')
    const kernel = await boot()
    try {
      setExternalConfirmPolicy({ policyOverride: 'allow', policyReason: 'auth.tier.full-access' })
      expect(externalConfirmPolicySnapshot()).toEqual({
        policyOverride: 'allow',
        policyReason: 'auth.tier.full-access',
      })
      kernel.context.auth!.notifyAccountChanged('user-previous')
      const snapshot = externalConfirmPolicySnapshot()
      expect(snapshot).toEqual({ policyOverride: 'ask' })
      expect(snapshot).not.toHaveProperty('policyReason')
      // 会话级放行的回收照旧在位（本批是「加一枚」，不是「换一枚」）
      expect(cancelOwner).toHaveBeenCalledTimes(1)
      expect(cancelOwner).toHaveBeenCalledWith('user-previous')
    } finally {
      await kernel.dispose()
      cancelOwner.mockRestore()
    }
  })

  it('实效层：同一个包装实例在复位前后读数相反——注入 + 免应答审计 → 原对象转发、零审计', async () => {
    const forwarded: Array<{ client: string; signal: AbortSignal; policyOverride?: string }> = []
    const traces: HarnessAuditEntry[] = []
    const api = {
      invoke: vi.fn(async (_args: unknown, context: { client: string; signal: AbortSignal }) => {
        forwarded.push(context)
        return { runId: 'run-1' }
      }),
    } as unknown as HarnessApi
    // 读侧用生产同一个函数引用（`host/src/main/harness-plugins.ts` 装配点注入的也正是它）⇒ 证明档位现取
    const wrapped = withExternalConfirmPolicy(api, externalConfirmPolicySnapshot, (entry) => traces.push(entry))
    const incoming = { client: 'mcp:desk', signal: new AbortController().signal }

    setExternalConfirmPolicy({ policyOverride: 'allow', policyReason: 'auth.tier.full-access' })
    await wrapped.invoke({ skillId: 't2i', prompt: '免应答' }, incoming)
    expect(forwarded).toHaveLength(1)
    expect(forwarded[0]).not.toBe(incoming)
    expect(forwarded[0]).toEqual({
      client: 'mcp:desk',
      signal: incoming.signal,
      policyOverride: 'allow',
      policyReason: 'auth.tier.full-access',
    })
    expect(traces).toHaveLength(1)
    expect(traces[0]).toMatchObject({ tool: 'skills.autoapprove', confirmation: 'allowed', client: 'mcp:desk' })

    // 切账号复位的正是这一枚位（`host/src/main/harness-plugins.ts` 的 `auth/account-changed` 回调体）
    setExternalConfirmPolicy(null)
    await wrapped.invoke({ skillId: 't2i', prompt: '免应答' }, incoming)
    expect(forwarded).toHaveLength(2)
    expect(forwarded[1]).toBe(incoming) // 原对象转发 ⇒ 判定核照旧逐次问人
    expect(traces).toHaveLength(1) // 免应答审计行不再多写
  })
})
