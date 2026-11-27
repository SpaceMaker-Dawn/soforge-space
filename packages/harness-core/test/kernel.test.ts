import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createHarnessKernel,
  enabledPlugins,
  resolveAssembly,
  type HarnessBundle,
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
