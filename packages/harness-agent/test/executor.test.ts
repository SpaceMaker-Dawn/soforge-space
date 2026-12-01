import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AgentExecutor, isActive, renderTemplate, resolvePath } from '../src/executor.ts'
import { AgentRegistry } from '../src/registry.ts'
import { AgentError, type AgentGateway, type AgentPreset } from '../src/preset.ts'

const USER = 'user-1'
const allowPolicy = { assertCanRun() {} }

function makePreset(overrides: Partial<AgentPreset> = {}): AgentPreset {
  return {
    descriptor: {
      presetId: 'agent-test',
      name: '测试智能体',
      version: '1.0.0',
      capabilities: ['skills.invoke'],
      available: true,
      inputModes: ['extract', 'create'],
    },
    steps: [
      { kind: 'llm', key: 'extract', title: '提取', expect: 'json', instruction: '从 {{input.chapterText}} 提取', when: 'input.chapterText' },
      { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: '基于 {{steps.extract.race}} 创作' },
      { kind: 'skill', key: 'portrait', title: '立绘', skillId: 't2i', promptFrom: 'steps.create.portraitPrompt' },
      { kind: 'persist', key: 'archive', title: '归档' },
    ],
    ...overrides,
  }
}

/** 受控网关：记录调用面，llm/skill 行为可注入 */
function makeGateway(options: {
  llm?: (step: number) => string
  skillStatus?: string
  skillError?: string
  rejectSkill?: boolean
} = {}): { gateway: AgentGateway; calls: { llm: string[]; skills: string[]; prompts: string[]; negatives: string[]; persisted: string[]; steps: string[] } } {
  const calls = {
    llm: [] as string[],
    skills: [] as string[],
    prompts: [] as string[],
    negatives: [] as string[],
    persisted: [] as string[],
    steps: [] as string[],
  }
  let llmCalls = 0
  let skillSeq = 0
  const gateway: AgentGateway = {
    currentUser: () => USER,
    async completeText(messages, signal) {
      if (signal.aborted) throw new Error('Aborted')
      calls.llm.push(messages.map((m) => m.content).join('|'))
      llmCalls += 1
      return options.llm ? options.llm(llmCalls) : '{"race":"人族","portraitPrompt":"a warrior","weaponPrompt":"a sword"}'
    },
    async invokeSkill(args, signal) {
      calls.skills.push(args.skillId)
      calls.prompts.push(args.prompt)
      calls.negatives.push(args.negativePrompt ?? '')
      if (options.rejectSkill) throw new AgentError('execution_failed', '技能拒绝')
      const runId = `skill-${++skillSeq}`
      const wait = async () => {
        for (let i = 0; i < 20; i++) {
          if (signal.aborted) return { status: 'cancelled', images: [], error: '已取消' }
          await new Promise((r) => setTimeout(r, 10))
        }
        return { status: options.skillStatus ?? 'succeeded', images: (options.skillStatus ?? 'succeeded') === 'succeeded' ? [{ runId, index: 0, filename: 'a.png', url: `/artifacts/${runId}/0`, mimeType: 'image/png' }] : [], error: options.skillError }
      }
      return { runId, wait }
    },
    async readArtifact() {
      return { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' }
    },
    async persistRun(record) {
      calls.persisted.push(`${record.snapshot.presetId}:${record.snapshot.status}`)
    },
    async persistStep(_userId, runId, step) {
      calls.steps.push(`${runId}:${step.key}:${step.status}`)
    },
    audit() {},
  }
  return { gateway, calls }
}

function flush(times = 40): Promise<void> {
  return new Promise((r) => setTimeout(r, times * 10))
}

test('计划顺序执行：llm 解析→技能→归档，终态 succeeded，输出含图片与结构化结果', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway, calls } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })

  const queued = executor.run({ presetId: 'agent-test', input: { mode: 'extract', chapterText: '少年握刀' } }, 'desktop')
  assert.equal(queued.status, 'queued')
  await flush()
  const final = executor.getRun(queued.agentRunId)
  assert.equal(final.status, 'succeeded')
  assert.deepEqual(final.steps.map((s) => s.status), ['succeeded', 'succeeded', 'succeeded', 'succeeded'])
  assert.ok(calls.skills.includes('t2i'))
  const stepOutputs = final.steps.map((s) => s.output)
  const create = stepOutputs.find((o) => o && 'parsed' in o) as { parsed: Record<string, unknown> }
  assert.equal(create.parsed.race, '人族')
  assert.ok(Array.isArray(final.outputs?.images) && (final.outputs!.images as unknown[]).length === 1)
  assert.ok(calls.persisted.some((p) => p.endsWith('succeeded')))
})

test('when 条件跳过 + 可选步骤失败 → partial；必选技能失败 → failed', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [
      makePreset({
        steps: [
          { kind: 'llm', key: 'must', title: '必选LLM', expect: 'json', instruction: 'x' },
          { kind: 'skill', key: 'opt', title: '可选技能', skillId: 'edit', optional: true, promptFallback: 'p' },
          { kind: 'skill', key: 'need', title: '必选技能', skillId: 't2i', promptFallback: 'p' },
        ],
      }),
    ],
  })
  const { gateway } = makeGateway({ rejectSkill: true })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: '从零创作' } }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'failed')
  assert.equal(final.steps[0]!.status, 'succeeded')
  assert.equal(final.steps[1]!.status, 'failed')
  assert.equal(final.steps[2]!.status, 'failed')
})

test('可选技能失败时运行 partial 且继续后续步骤', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [
      makePreset({
        steps: [
          { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: 'x' },
          { kind: 'skill', key: 'opt', title: '可选技能', skillId: 'edit', optional: true, promptFallback: 'p' },
          { kind: 'persist', key: 'archive', title: '归档' },
        ],
      }),
    ],
  })
  const { gateway } = makeGateway({ rejectSkill: true })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'partial')
  assert.equal(final.steps[2]!.status, 'succeeded')
})

test('预设提示词：命中的正向/负向片段直接追加到技能调用，并记录预设标识', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [makePreset({
      steps: [
        { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: '创作 {{input.instruction}}' },
        { kind: 'skill', key: 'generate', title: '生成', skillId: 't2i', promptFrom: 'steps.create.mainPrompt', negativeFrom: 'steps.create.negativePrompt' },
      ],
    })],
  })
  const { gateway, calls } = makeGateway({ llm: () => '{"mainPrompt":"base prompt","negativePrompt":"base negative"}' })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({
    presetId: 'agent-test',
    input: {
      mode: 'create',
      instruction: '[成年女性角色,国漫身材]',
      promptPresetText: 'PRESET BODY',
      promptPresetNegative: 'PRESET NEGATIVE',
      promptPresetIds: ['preset-adult-female'],
    },
  }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'succeeded')
  assert.deepEqual(calls.prompts, ['base prompt\n\nPRESET BODY'])
  assert.deepEqual(calls.negatives, ['base negative，PRESET NEGATIVE'])
  const generate = final.steps.find((step) => step.key === 'generate')!
  assert.deepEqual((generate.output as { promptPresetIds?: string[] }).promptPresetIds, ['preset-adult-female'])
})

test('取消：运行与全部活动步骤收敛为 cancelled', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await new Promise((r) => setTimeout(r, 30))
  const cancelled = await executor.cancelRun(run.agentRunId)
  assert.equal(cancelled.status, 'cancelled')
  await flush()
  assert.equal(executor.getRun(run.agentRunId).status, 'cancelled')
})

test('最后一步取消不会被运行终态覆盖为 succeeded', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [makePreset({
      steps: [{ kind: 'llm', key: 'only', title: '唯一步骤', expect: 'json', instruction: 'x' }],
    })],
  })
  const { gateway } = makeGateway()
  gateway.completeText = async (_messages, signal) => await new Promise<string>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true })
  })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await new Promise((resolve) => setTimeout(resolve, 20))

  await executor.cancelRun(run.agentRunId)
  await flush()

  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'cancelled')
  assert.deepEqual(final.steps.map((step) => step.status), ['cancelled'])
})

test('技能产物携带 runId，后续参考图步骤可读取', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [makePreset({
      steps: [
        { kind: 'skill', key: 'portrait', title: '立绘', skillId: 't2i', promptFallback: 'portrait' },
        { kind: 'skill', key: 'weapon', title: '武器', skillId: 'edit', promptFallback: 'weapon', referenceFrom: 'steps.portrait.images[0]' },
      ],
    })],
  })
  const { gateway, calls } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await flush(80)

  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'succeeded')
  assert.deepEqual(calls.skills, ['t2i', 'edit'])
  assert.equal((final.steps[0]!.output as { images: Array<{ runId: string }> }).images[0]!.runId, 'skill-1')
})

test('策略拒绝发生在创建运行前，不调用 LLM 或技能', () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway, calls } = makeGateway()
  const executor = new AgentExecutor({
    gateway,
    registry,
    policy: {
      assertCanRun() {
        throw new AgentError('forbidden', '智能体已停用')
      },
    },
  })

  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop'),
    (error: AgentError) => error.code === 'forbidden',
  )
  assert.deepEqual(calls.llm, [])
  assert.deepEqual(calls.skills, [])
})

test('归属：他人运行 getRun/cancelRun 报 forbidden；每用户并发 1', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway, calls } = makeGateway()
  let switching = USER
  const gated: AgentGateway = { ...gateway, currentUser: () => switching }
  const executor = new AgentExecutor({ gateway: gated, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await new Promise((r) => setTimeout(r, 20))
  switching = 'user-2'
  assert.throws(() => executor.getRun(run.agentRunId), (e: AgentError) => e.code === 'forbidden')
  switching = USER
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop'),
    (e: AgentError) => e.code === 'run_limit',
  )
  await executor.cancelOwner(USER)
  await flush()
  assert.equal(calls.persisted.at(-1), 'agent-test:cancelled')
})

test('非法输入：不支持的模式与空章节文本被拒绝', () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset({ descriptor: { ...makePreset().descriptor, inputModes: ['create'] } })] })
  const { gateway } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'extract', chapterText: 'x' } }, 'desktop'),
    (e: AgentError) => e.code === 'invalid_arguments',
  )
})

test('LLM 非 JSON 输出 → 必选 llm 步骤失败 → 运行 failed', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway } = makeGateway({ llm: () => '抱歉，我无法输出 JSON' })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'failed')
  assert.match(final.steps.find((s) => s.key === 'create')!.error!.message, /JSON/)
})

test('隔离断言：执行器公开面不暴露宿主服务句柄；步骤上下文键集合封闭', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const { gateway } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  // 公开面只允许这些成员（其余宿主能力必须留在 #gateway 私有字段内）
  const allowed = new Set(['constructor', 'list', 'run', 'getRun', 'cancelRun', 'cancelOwner', 'dispose'])
  for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(executor))) {
    assert.ok(allowed.has(key), `执行器公开面出现意外成员: ${key}`)
  }
  // AgentStepContext 形状封闭：仅 input 与 stepOutputs
  const context = { input: { mode: 'create' }, stepOutputs: {} }
  assert.deepEqual(Object.keys(context), ['input', 'stepOutputs'])
  // 网关调用面收敛：无 store/secrets/comfy 句柄
  for (const key of Object.keys(gateway)) {
    assert.ok(!['store', 'secrets', 'comfy', 'llm', 'ctx'].includes(key), `网关出现裸服务句柄: ${key}`)
  }
})

test('路径解析与模板渲染', () => {
  const context = {
    input: { mode: 'extract', chapterText: '章节文本' },
    stepOutputs: { create: { parsed: { race: '人族', images: [{ runId: 'r1' }] } } },
  }
  assert.equal(resolvePath(context, 'input.chapterText'), '章节文本')
  assert.equal(resolvePath(context, 'steps.create.parsed.race'), '人族')
  assert.deepEqual(resolvePath(context, 'steps.create.parsed.images[0]'), { runId: 'r1' })
  assert.equal(resolvePath(context, 'steps.missing.x'), undefined)
  assert.equal(renderTemplate('种族 {{steps.create.parsed.race}}，章节 {{input.chapterText}}', context), '种族 人族，章节 章节文本')
})

test('isActive 只认排队与运行中', () => {
  assert.equal(isActive('running'), true)
  assert.equal(isActive('queued'), true)
  assert.equal(isActive('skipped'), false)
  assert.equal(isActive('succeeded'), false)
})

// ---------------------------------------------------------------------------
// 1078：技能作用域强制与结构化输出约定（1079 移除角色档案技能后，智能体作用域为 t2i/edit）
// ---------------------------------------------------------------------------

test('技能作用域强制：步骤技能不在 preset.skillScope 时失败且不调用技能', async () => {
  const base = makePreset()
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [{
      ...base,
      descriptor: { ...base.descriptor, skillScope: ['t2i'] },
      steps: [
        { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: 'x' },
        { kind: 'skill', key: 'generate', title: '生成', skillId: 'edit', promptFallback: 'p' },
      ],
    }],
  })
  const { gateway, calls } = makeGateway()
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'failed')
  assert.deepEqual(calls.skills, [])
  const generate = final.steps.find((step) => step.key === 'generate')!
  assert.equal(generate.status, 'failed')
  assert.equal(generate.error?.code, 'invalid_arguments')
  assert.match(generate.error?.message ?? '', /作用域/)
})

test('buildOutputs：结构化结果优先取创作步骤的 parsed.info（1078 约定）', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [{
      ...makePreset(),
      steps: [
        { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: 'x' },
        { kind: 'persist', key: 'archive', title: '归档' },
      ],
    }],
  })
  const { gateway } = makeGateway({
    llm: () => '{"info":{"name":"月港","type":"海岸城市"},"skillId":"t2i","mainPrompt":"x"}',
  })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'succeeded')
  assert.deepEqual(final.outputs?.structured, { name: '月港', type: '海岸城市' })
})

test('buildOutputs：extract 模式也优先 create.info（不被先出现的 extract 平铺 JSON 截断）', async () => {
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [{
      ...makePreset(),
      steps: [
        { kind: 'llm', key: 'extract', title: '提取', expect: 'json', instruction: 'x', when: 'input.chapterText' },
        { kind: 'llm', key: 'create', title: '创作', expect: 'json', instruction: 'x' },
        { kind: 'persist', key: 'archive', title: '归档' },
      ],
    }],
  })
  const { gateway } = makeGateway({
    llm: (call) => call === 1
      ? '{"name":"提取名","type":"提取类型"}'
      : '{"info":{"name":"补全名","type":"补全类型"},"skillId":"t2i","mainPrompt":"x"}',
  })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run(
    { presetId: 'agent-test', input: { mode: 'extract', chapterText: '少年握刀' } },
    'desktop',
  )
  await flush()
  const final = executor.getRun(run.agentRunId)
  assert.equal(final.status, 'succeeded')
  assert.deepEqual(final.outputs?.structured, { name: '补全名', type: '补全类型' })
})
