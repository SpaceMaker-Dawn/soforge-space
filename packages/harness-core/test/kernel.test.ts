import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createHarnessKernel,
  enabledPlugins,
  resolveAssembly,
  type HarnessBundle,
  type HarnessKernel,
} from '../src/index.ts'

const bundles: HarnessBundle[] = [
  { id: 'desktop-core', plugins: [{ id: 'runtime-core' }, { id: 'store-workspace-db' }] },
  { id: 'comfy', plugins: [] },
  { id: 'llm', plugins: [{ id: 'tool-llm-text' }] },
  { id: 'agents', plugins: [] },
  { id: 'transport-desktop', plugins: [] },
]

test('desktop profile 按 bundle 顺序装配，缺失 bundle 记 issue', () => {
  const result = resolveAssembly('desktop', bundles)
  assert.equal(result.ok, true)
  assert.deepEqual(result.plugins.map((entry) => entry.id), [
    'runtime-core',
    'store-workspace-db',
    'tool-llm-text',
  ])

  const missing = resolveAssembly('desktop', bundles.filter((bundle) => bundle.id !== 'llm'))
  assert.equal(missing.ok, false)
  assert.ok(missing.issues.some((issue) => issue.code === 'unknown_bundle'))
})

test('patch 只覆盖已装配插件，未知目标记 issue', () => {
  const result = resolveAssembly('desktop', bundles, {
    entries: [
      { id: 'tool-llm-text', enabled: false },
      { id: 'agent-not-exist' },
    ],
  })
  assert.deepEqual(enabledPlugins(result).map((entry) => entry.id), ['runtime-core', 'store-workspace-db'])
  assert.ok(result.issues.some((issue) => issue.code === 'unknown_patch_target'))
})

test('内核装载、可逆注册与上下文隔离', async () => {
  const log: string[] = []
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': {
        component: {
          name: 'runtime-core',
          apply(ctx: any) {
            ctx.effect(() => {
              log.push('enter')
              return () => log.push('exit')
            })
            ctx.on('ping', () => log.push('ping'))
          },
        },
      },
      'store-workspace-db': {
        component: {
          name: 'store',
          apply(ctx: any) {
            ctx.provide('demo-store', { ok: true })
          },
        },
      },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
  })

  assert.deepEqual(kernel.issues, [])
  assert.equal(kernel.states()['runtime-core'], 2)
  assert.equal(kernel.states()['tool-llm-text'], 2)

  const context = kernel.context as any
  context.emit('ping')
  assert.ok(log.includes('ping'))
  assert.deepEqual(context.get('demo-store'), { ok: true })

  const isolated = kernel.context.isolate('demo-store')
  assert.equal((isolated as any).get('demo-store'), undefined)

  await kernel.dispose()
  assert.ok(log.includes('exit'))
  const before = log.length
  context.emit('ping')
  assert.equal(log.length, before, '卸载后监听器必须被撤销')
})

test('依赖缺失保持 PENDING，提供后自动激活', async () => {
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': { component: { name: 'runtime-core', apply() {} } },
      'store-workspace-db': {
        component: {
          name: 'needs-late-service',
          inject: ['late-service'],
          apply() {},
        },
      },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
    settleMs: 30,
  })

  assert.equal(kernel.states()['store-workspace-db'], 0)
  assert.ok(kernel.issues.some((issue) => issue.code === 'plugin_pending'))

  ;(kernel.context as any).provide('late-service', { ok: true })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(kernel.states()['store-workspace-db'], 2)

  await kernel.dispose()
})

test('disposePlugin 卸载提供方后依赖方自动 PENDING，reloadPlugin 后自动恢复', async () => {
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': {
        component: {
          name: 'runtime-core',
          inject: ['demo-store'],
          apply() {},
        },
      },
      'store-workspace-db': {
        component: {
          name: 'store',
          apply(ctx: any) {
            ctx.provide('demo-store', { ok: true })
          },
        },
      },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
    settleMs: 50,
  })

  assert.equal(kernel.states()['runtime-core'], 2)

  await kernel.disposePlugin('store-workspace-db')
  assert.equal(kernel.fibers.has('store-workspace-db'), false, '卸载后 fiber 必须移出索引')
  await waitForState(kernel, 'runtime-core', 0, '依赖方必须随提供方卸载而回到 PENDING')

  const state = await kernel.reloadPlugin('store-workspace-db')
  assert.equal(state, 2)
  await waitForState(kernel, 'runtime-core', 2, '重新提供后依赖方必须自动重载')
  assert.deepEqual((kernel.context as any).get('demo-store'), { ok: true })

  await kernel.dispose()
})

test('reloadPlugin 重载后副作用与监听器回基线', async () => {
  const log: string[] = []
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': {
        component: {
          name: 'runtime-core',
          apply(ctx: any) {
            ctx.effect(() => {
              log.push('enter')
              return () => log.push('exit')
            })
            ctx.on('ping', () => log.push('ping'))
          },
        },
      },
      'store-workspace-db': { component: { name: 'store', apply() {} } },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
    settleMs: 50,
  })

  const context = kernel.context as any
  context.emit('ping')
  assert.deepEqual(log, ['enter', 'ping'])

  await kernel.reloadPlugin('runtime-core')
  assert.equal(kernel.states()['runtime-core'], 2)

  context.emit('ping')
  assert.equal(log.filter((item) => item === 'enter').length, 2, '旧副作用必须先撤销再重入')
  assert.equal(log.filter((item) => item === 'exit').length, 1, '重载必须恰好清理一次旧副作用')
  assert.equal(log.filter((item) => item === 'ping').length, 2, '旧监听器必须被撤销，新监听器恰好触发一次')

  await kernel.dispose()
})

test('并发 reload 串行执行，不产生重复实例', async () => {
  let active = 0
  let maxActive = 0
  let entered = 0
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': {
        component: {
          name: 'runtime-core',
          apply(ctx: any) {
            active += 1
            entered += 1
            maxActive = Math.max(maxActive, active)
            ctx.effect(() => () => {
              active -= 1
            })
          },
        },
      },
      'store-workspace-db': { component: { name: 'store', apply() {} } },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
    settleMs: 50,
  })

  await Promise.all([
    kernel.reloadPlugin('runtime-core'),
    kernel.reloadPlugin('runtime-core'),
  ])

  assert.equal(maxActive, 1, '旧实例撤销前不能创建新实例')
  assert.equal(active, 1, '最终只能有一个活跃实例')
  assert.equal(entered, 3, '初始装配 + 两次重载')
  assert.equal(kernel.states()['runtime-core'], 2)

  await kernel.dispose()
  assert.equal(active, 0, '退出后不能残留实例')
})

test('dispose 与 reload 竞态后不复活插件', async () => {
  let active = 0
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': {
        component: {
          name: 'runtime-core',
          apply(ctx: any) {
            active += 1
            ctx.effect(() => () => {
              active -= 1
            })
          },
        },
      },
      'store-workspace-db': { component: { name: 'store', apply() {} } },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
  })

  const reloading = kernel.reloadPlugin('runtime-core')
  const disposing = kernel.dispose()
  await Promise.allSettled([reloading, disposing])

  assert.equal(active, 0)
  assert.equal(kernel.fibers.size, 0)
  await assert.rejects(() => kernel.reloadPlugin('runtime-core'), /已停止/)
})

test('reloadPlugin/disposePlugin 对无实现或未装配的插件抛错', async () => {
  const kernel = await createHarnessKernel({
    profile: 'desktop',
    bundles,
    plugins: {
      'runtime-core': { component: { name: 'runtime-core', apply() {} } },
      'store-workspace-db': { component: { name: 'store', apply() {} } },
      'tool-llm-text': { component: { name: 'llm-tool', apply() {} } },
    },
  })

  await assert.rejects(() => kernel.reloadPlugin('agent-runtime'), /无实现/)
  await assert.rejects(() => kernel.disposePlugin('agent-runtime'), /未装配/)

  await kernel.dispose()
})

async function waitForState(
  kernel: HarnessKernel,
  id: string,
  expected: number,
  message?: string,
  timeoutMs = 1000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (kernel.states()[id] === expected) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(kernel.states()[id], expected, message ?? `插件 ${id} 未在 ${timeoutMs}ms 内进入状态 ${expected}`)
}
