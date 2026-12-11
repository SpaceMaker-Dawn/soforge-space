import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AgentExecutor, isActive, renderTemplate, resolvePath } from '../src/executor.ts'
import { AgentRegistry } from '../src/registry.ts'
import { AgentError, type AgentGateway, type AgentPreset } from '../src/preset.ts'

/**
 * 1093 I-06：执行器只保留运行期自主循环——旧静态计划驱动器（`legacyPlan`/`legacyGate`）
 * 已随档位轴退场。本文件钉住执行器**与计划无关**的既有契约：
 * 输入校验、账号策略、归属、排队/限额/取消、确认与续跑入口的显式拒绝，以及纯工具函数。
 * 循环语义本身由 `loop.test.ts` 覆盖。
 */

const USER = 'user-1'
const allowPolicy = { assertCanRun() {} }

function makePreset(): AgentPreset {
  return {
    descriptor: {
      presetId: 'agent-test',
      name: '测试智能体',
      version: '1.0.0',
      capabilities: ['skills.invoke'],
      available: true,
      skillScope: ['t2i'],
      toolWhitelist: ['image.t2i'],
      // 1095 A1（方案 ②）：夹具不再声明 `inputModes`——按预设的形态白名单已退场，唯一事实源是 `src/run-modes.ts` 声明表
      skillBindings: [{ skillId: 't2i', toolId: 'image.t2i', responsibilities: ['main-visual'] }],
      plan: [{ key: 'build', kind: 'llm', title: '生成' }],
    },
    steps: [{ kind: 'llm', key: 'build', title: '生成', instruction: '写一个提示词' }],
  }
}

/** 受控网关：循环默认「零调用完成」；`hang` 用于占住并发槽 */
function makeGateway(options: { hang?: boolean; user?: string } = {}) {
  let currentUser = options.user ?? USER
  let llmCalls = 0
  const gateway: AgentGateway = {
    currentUser: () => currentUser,
    async completeText(_messages, signal) {
      llmCalls += 1
      if (options.hang) {
        await new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true })
        })
      }
      return '{"calls":[]}'
    },
    async invokeSkill() {
      throw new AgentError('execution_failed', '测试桩不调用技能')
    },
    async readArtifact() {
      return { bytes: new Uint8Array(), mimeType: 'image/png' }
    },
    async persistRun() {},
    async persistStep() {},
    async callTool() {
      throw new AgentError('TOOL_UNKNOWN', '测试桩不调用工具')
    },
    audit() {},
  }
  return {
    gateway,
    llmCalls: () => llmCalls,
    switchUser: (next: string) => {
      currentUser = next
    },
  }
}

function executorOf(gateway: AgentGateway, preset: AgentPreset = makePreset()) {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [preset] })
  return new AgentExecutor({ gateway, registry, policy: allowPolicy })
}

async function waitFor(predicate: () => boolean, label: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`等待超时：${label}`)
}

test('输入校验：未知形态与空分析文本在执行前被拒绝', () => {
  const { gateway } = makeGateway()
  const executor = executorOf(gateway)
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'minimal' as never } }, 'desktop'),
    (error: unknown) => error instanceof AgentError && error.code === 'invalid_arguments',
  )
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'analyze', chapterText: '   ' } }, 'desktop'),
    (error: unknown) => error instanceof AgentError && error.code === 'invalid_arguments',
  )
  // 历史别名 extract 与 analyze 同口径
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'extract' } }, 'desktop'),
    (error: unknown) => error instanceof AgentError && error.code === 'invalid_arguments',
  )
})

/**
 * 1095 A1（方案 ②，用户 2026-12-08 授权）：形态校验只剩一层——`src/run-modes.ts` 的声明表。
 * 按预设的形态白名单 `descriptor.inputModes` 已随协议字段一并退场，因此**任何已注册预设都接受
 * 表内全部形态**；「某个智能体只吃创作指令」自此无处表达（声明表的 `requiresPayload` 只管要不要
 * 载荷，不管谁能进）。代价与行为变更原登记在 2026-12-08 的会话态纠偏变更说明，该批文档已清理出仓（`git log --oneline --stat -- docs/` 回溯）。
 */
test('A1 回归（方案 ②）：描述符不再声明形态白名单，表内三值对任何预设都放行', () => {
  const { gateway } = makeGateway()
  const preset = makePreset()
  assert.equal('inputModes' in preset.descriptor, false)
  const executor = executorOf(gateway, preset)
  const create = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: '写一句卖点' } }, 'desktop')
  const analyze = executor.run({ presetId: 'agent-test', input: { mode: 'analyze', chapterText: '一段资料' } }, 'desktop')
  const extract = executor.run({ presetId: 'agent-test', input: { mode: 'extract', chapterText: '一段资料' } }, 'desktop')
  // 后两枚只会被同账号并发槽排到 queued（不是被白名单拒），三枚都必须进入运行
  assert.equal(isActive(create.status), true)
  assert.equal(isActive(analyze.status), true)
  assert.equal(isActive(extract.status), true)
})

/**
 * 表外形态仍然 fail closed：这是不经 IPC `VALID_MODES` 的包 API 直调面的最后一道闸。
 * 文案不得指责预设——拒绝来自声明表，不再有「这个智能体不支持该形态」这一层。
 */
test('A1 回归（方案 ②）：表外形态报「该输入形态未被声明表认领」，与预设无关', () => {
  const { gateway, llmCalls } = makeGateway()
  const executor = executorOf(gateway)
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'turbo' as never } }, 'desktop'),
    (error: unknown) =>
      error instanceof AgentError &&
      error.code === 'invalid_arguments' &&
      error.message === '该输入形态未被声明表认领: turbo',
  )
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'minimal' as never } }, 'desktop'),
    (error: unknown) =>
      error instanceof AgentError &&
      error.code === 'invalid_arguments' &&
      error.message === '该输入形态未被声明表认领: minimal',
  )
  assert.equal(llmCalls(), 0)
})

test('账号策略拒绝发生在创建运行之前，不触达网关', () => {
  const { gateway } = makeGateway()
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset()] })
  const executor = new AgentExecutor({
    gateway,
    registry,
    policy: {
      assertCanRun() {
        throw new AgentError('forbidden', '账号无许可')
      },
    },
  })
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop'),
    (error: unknown) => error instanceof AgentError && error.code === 'forbidden',
  )
  assert.equal(executor.list().agents.length, 1)
})

test('归属：他人看不到运行；同账号第二个运行进入队列并带位次', async () => {
  const { gateway, switchUser } = makeGateway({ hang: true })
  const executor = executorOf(gateway)
  const first = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'a' } }, 'desktop')
  await waitFor(() => executor.getRun(first.agentRunId).status === 'running', '首个运行进入 running')

  const second = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'b' } }, 'desktop')
  assert.equal(second.status, 'queued')
  assert.equal(executor.getRun(second.agentRunId).queuePosition, 1)

  switchUser('user-2')
  assert.throws(
    () => executor.getRun(first.agentRunId),
    (error: unknown) => error instanceof AgentError && error.code === 'forbidden',
  )
  // 他人账号也不能取消该运行；切回本人才能收尾
  await assert.rejects(
    () => executor.cancelRun(first.agentRunId),
    (error: unknown) => error instanceof AgentError && error.code === 'forbidden',
  )
  switchUser(USER)
  await executor.cancelRun(first.agentRunId)
})

test('队列限额：占槽后最多再排 3 个，第 5 个按 run_limit 拒绝', async () => {
  const { gateway } = makeGateway({ hang: true })
  const executor = executorOf(gateway)
  const first = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'a' } }, 'desktop')
  await waitFor(() => executor.getRun(first.agentRunId).status === 'running', '首个运行进入 running')
  for (let index = 0; index < 3; index += 1) {
    const queued = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: `q${index}` } }, 'desktop')
    assert.equal(queued.status, 'queued')
  }
  assert.throws(
    () => executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'overflow' } }, 'desktop'),
    (error: unknown) => error instanceof AgentError && error.code === 'run_limit',
  )
  await executor.cancelRun(first.agentRunId)
})

test('取消排队中的运行会出队且不执行', async () => {
  const { gateway, llmCalls } = makeGateway({ hang: true })
  const executor = executorOf(gateway)
  const first = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'a' } }, 'desktop')
  await waitFor(() => executor.getRun(first.agentRunId).status === 'running', '首个运行进入 running')
  const queued = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'b' } }, 'desktop')
  const cancelled = await executor.cancelRun(queued.agentRunId)
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(llmCalls(), 1)
  await executor.cancelRun(first.agentRunId)
})

test('确认门与续跑入口：自主循环没有静态步骤，两者一律按参数非法拒绝', async () => {
  const { gateway } = makeGateway()
  const executor = executorOf(gateway)
  const run = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await waitFor(() => executor.getRun(run.agentRunId).status === 'succeeded', '运行完成')
  await assert.rejects(
    () => executor.confirmGate(run.agentRunId, 'approve'),
    (error: unknown) => error instanceof AgentError && error.code === 'invalid_arguments',
  )
  await assert.rejects(
    () => executor.resumeRun(run.agentRunId),
    (error: unknown) => error instanceof AgentError && error.code === 'invalid_arguments',
  )
})

test('isActive 只认排队与运行中', () => {
  assert.equal(isActive('queued'), true)
  assert.equal(isActive('running'), true)
  assert.equal(isActive('awaiting-confirmation'), false)
  assert.equal(isActive('succeeded'), false)
  assert.equal(isActive('failed'), false)
  assert.equal(isActive('cancelled'), false)
})

test('路径解析与模板渲染', () => {
  const context = {
    input: { chapterText: '章节', count: 2 },
    stepOutputs: {
      portrait: { images: [{ url: '/a.png' }] },
      analyze: { race: '人族' },
    },
  }
  assert.equal(resolvePath(context, 'input.chapterText'), '章节')
  assert.equal(resolvePath(context, 'stepOutputs.portrait.images[0].url'), undefined)
  assert.equal(resolvePath(context, 'steps.portrait.images[0].url'), '/a.png')
  assert.equal(resolvePath(context, 'steps.missing.deep'), undefined)
  assert.equal(renderTemplate('种族：{{steps.analyze.race}} / {{input.count}}', context), '种族：人族 / 2')
  assert.equal(renderTemplate('缺失：{{steps.none.x}}!', context), '缺失：!')
})

/** 1094 Q-19 / P-1：`?? 兜底文案` 是本包占位符的显式「无值」出口（空串与缺失同形） */
test('模板兜底：?? 文案在缺值与空串时生效，无兜底的旧写法仍返回空串', () => {
  const context = {
    input: { chapterText: '章节', empty: '' },
    stepOutputs: { extract: { parsed: '已提取' } },
  }
  assert.equal(renderTemplate('{{steps.extract.parsed ?? 未执行}}', context), '已提取')
  assert.equal(renderTemplate('{{steps.none.parsed ?? 未执行}}', context), '未执行')
  assert.equal(renderTemplate('{{input.empty ?? 未填写}}', context), '未填写')
  assert.equal(renderTemplate('{{input.chapterText ?? 未填写}}', context), '章节')
  assert.equal(renderTemplate('[{{input.empty}}]', context), '[]')
})
