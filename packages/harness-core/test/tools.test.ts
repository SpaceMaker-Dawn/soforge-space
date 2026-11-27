import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ToolNotFoundError, ToolRegistry } from '../src/tools.ts'

const context = { client: 'test', signal: new AbortController().signal }

test('注册、执行与注销成对生效', async () => {
  const registry = new ToolRegistry()
  const dispose = registry.register({
    name: 'demo.echo',
    description: '返回输入',
    invoke: async (input: { value: string }) => ({ echoed: input.value }),
  })
  assert.equal(registry.list().length, 1)
  assert.deepEqual(await registry.execute('demo.echo', { value: 'a' }, context), { echoed: 'a' })

  dispose()
  assert.equal(registry.list().length, 0)
  await assert.rejects(() => registry.execute('demo.echo', {}, context), ToolNotFoundError)
})

test('重复注册同名工具直接失败', () => {
  const registry = new ToolRegistry()
  const definition = { name: 'demo', description: '', invoke: async () => null }
  registry.register(definition)
  assert.throws(() => registry.register(definition), /已注册/)
})

test('未知工具给出可识别错误', async () => {
  const registry = new ToolRegistry()
  await assert.rejects(
    () => registry.execute('missing', {}, context),
    (error: unknown) => error instanceof ToolNotFoundError && error.code === 'tool_not_found',
  )
})
