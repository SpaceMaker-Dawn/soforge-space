import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AgentExecutor } from '../src/executor.ts'
import { AgentRegistry } from '../src/registry.ts'
import { type AgentGateway, type AgentPreset } from '../src/preset.ts'
import { capabilitySurfaceOf, parseAgentReply } from '../src/loop.ts'

/**
 * 1093 I-04：运行期自主循环。
 *
 * 这几条用例只咬实现方案 §I-04 的机械判据：调用块解析、一轮 N 调用、零调用完成、
 * 取消终态；宿主 session_events 的回环在 host 侧用例。
 */

const USER = 'user-1'
const allowPolicy = { assertCanRun() {} }

function makePreset(steps: AgentPreset['steps'] = []): AgentPreset {
  const descriptor = {
    presetId: 'agent-loop',
    name: '循环测试智能体',
    description: '负责验证自主循环的测试智能体',
    version: '1.0.0',
    capabilities: ['skills.invoke'] as const,
    available: true,
    toolWhitelist: ['image.t2i'],
    skillBindings: [{ skillId: 't2i', toolId: 'image.t2i', responsibilities: ['main-visual'] as const }],
  }
  return {
    descriptor: descriptor as AgentPreset['descriptor'],
    steps,
  }
}

function makeGateway(options: {
  replies?: readonly string[]
  hang?: boolean
  content?: string
} = {}): {
  gateway: AgentGateway
  calls: { llm: number; tools: string[]; skills: string[] }
  emitted: Array<{ key: string; status: string; turnIndex?: number; callIndex?: number }>
  requests: Array<Array<{ role: string; content: string }>>
} {
  const calls = { llm: 0, tools: [] as string[], skills: [] as string[] }
  const emitted: Array<{ key: string; status: string; turnIndex?: number; callIndex?: number }> = []
  const requests: Array<Array<{ role: string; content: string }>> = []
  let sequence = 0
  const gateway: AgentGateway = {
    currentUser: () => USER,
    async completeText(messages, signal) {
      calls.llm += 1
      requests.push(messages.map((message) => ({ role: message.role, content: message.content })))
      if (options.hang) {
        await new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true })
        })
      }
      return options.replies?.[calls.llm - 1] ?? '{"calls":[]}'
    },
    async invokeSkill(args) {
      calls.skills.push(args.skillId)
      const runId = `skill-${++sequence}`
      return { runId, wait: async () => ({ status: 'succeeded', images: [] }) }
    },
    async callTool(name) {
      calls.tools.push(name)
      const runId = `tool-${++sequence}`
      return {
        runId,
        wait: async () => ({
          status: 'succeeded',
          images: [{
            runId,
            index: 0,
            filename: `${runId}.png`,
            url: `/artifacts/${runId}/0`,
            mimeType: 'image/png',
          }],
          ...(options.content ? { content: options.content } : {}),
        }),
      }
    },
    async readArtifact() {
      return { bytes: new Uint8Array([1]), mimeType: 'image/png' }
    },
    async persistRun() {},
    async persistStep() {},
    onStep(_agentRunId, step) {
      emitted.push({
        key: step.key,
        status: step.status,
        ...(typeof step.turnIndex === 'number' ? { turnIndex: step.turnIndex } : {}),
        ...(typeof step.callIndex === 'number' ? { callIndex: step.callIndex } : {}),
      })
    },
    audit() {},
  }
  return { gateway, calls, emitted, requests }
}

async function settled(executor: AgentExecutor, agentRunId: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const snapshot = executor.getRun(agentRunId)
    if (snapshot.status !== 'queued' && snapshot.status !== 'running') return snapshot
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('run did not settle')
}

test('调用块解析：纯 JSON、围栏、前后说明文字与零调用', () => {
  assert.deepEqual(parseAgentReply('{"calls":[{"tool":"image.t2i","args":{"prompt":"a"}}]}'), {
    calls: [{ tool: 'image.t2i', args: { prompt: 'a' } }],
    sawBlock: true,
  })
  assert.deepEqual(
    parseAgentReply('先说明。\n```json\n{"calls":[{"tool":"skill_load","args":{"name":"demo"}}]}\n```\n后记。'),
    { calls: [{ tool: 'skill_load', args: { name: 'demo' } }], sawBlock: true },
  )
  assert.deepEqual(parseAgentReply('本轮无需继续。'), { calls: [], sawBlock: false })
})

test('能力面：白名单工具 + skill_load + 两个规划工具，未登记 id 不暴露', () => {
  const surface = capabilitySurfaceOf(makePreset())
  assert.deepEqual(surface.map((tool) => tool.id).sort(), [
    'enter_plan',
    'exit_plan_mode',
    'image.t2i',
    'skill_load',
  ])
})

test('系统提示词：预设身份与计划 llm 历史说明只作参考，不恢复计划驱动', async () => {
  const { gateway, calls, requests } = makeGateway({ replies: ['{"calls":[]}'] })
  const registry = new AgentRegistry()
  registry.registerSource({
    list: () => [makePreset([{
      kind: 'llm',
      key: 'extract',
      title: '章节提取',
      system: '你是视觉提取器。',
      instruction: '从 {{input.chapterText}} 提炼要点；参考 {{steps.extract.race}}。',
    }])],
  })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run(
    { presetId: 'agent-loop', input: { mode: 'create', instruction: '出两张图', chapterText: '章节原文' } },
    'desktop',
  )
  const final = await settled(executor, run.agentRunId)

  const system = requests[0]?.find((message) => message.role === 'system')?.content ?? ''
  assert.ok(system.startsWith('你是「循环测试智能体」：负责验证自主循环的测试智能体'))
  assert.match(system, /历史任务说明（仅参考，不构成控制流）/)
  assert.match(system, /你是视觉提取器。/)
  assert.match(system, /从 章节原文 提炼要点/)
  assert.match(system, /参考 （由你前序轮次的分析结果提供）。/)
  assert.doesNotMatch(system, /\{\{steps\./)
  // 只进提示词，不按 llm 步骤补跑：单轮完成即终态，模型只被调用一次。
  assert.equal(final.status, 'succeeded')
  assert.equal(calls.llm, 1)
  assert.equal(final.steps.length, 1)
  assert.equal(final.steps[0]?.output?.calls, 0)
})

/**
 * 1094 Q-19 / P-1（已拍本批做）：默认会话态是创作模式，提取步的 `when: 'input.chapterText'`
 * 常态不成立 → 该步被跳过。此时历史说明里不得再出现「由你前序轮次的分析结果提供」这种
 * 把没跑过说成跑过的措辞，而要落模板自带的显式兜底文案；守卫成立时兜底不得抢位。
 */
test('空提取兜底：when 守卫不成立时落 ?? 文案，成立时仍按前序轮次表述', async () => {
  const steps: AgentPreset['steps'] = [
    {
      kind: 'llm',
      key: 'extract',
      title: '章节提取',
      when: 'input.chapterText',
      instruction: '已有提取信息：{{steps.extract.parsed ?? （本轮没有章节文本，提取步未执行）}}',
    },
  ]
  const systemOf = async (chapterText?: string) => {
    const { gateway, requests } = makeGateway({ replies: ['{"calls":[]}'] })
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [makePreset(steps)] })
    const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
    const run = executor.run(
      {
        presetId: 'agent-loop',
        input: { mode: 'create', instruction: '出两张图', ...(chapterText ? { chapterText } : {}) },
      },
      USER,
    )
    await settled(executor, run.agentRunId)
    return requests[0]?.find((message) => message.role === 'system')?.content ?? ''
  }

  const skipped = await systemOf()
  assert.match(skipped, /已有提取信息：（本轮没有章节文本，提取步未执行）/)
  assert.doesNotMatch(skipped, /由你前序轮次的分析结果提供/)
  const kept = await systemOf('章节原文')
  assert.match(kept, /已有提取信息：（由你前序轮次的分析结果提供）/)
})

test('自主循环：一轮 N 个调用落成 N 条调用记录，零调用完成运行', async () => {
  const { gateway, calls, emitted } = makeGateway({
    replies: [
      '{"calls":[{"tool":"image.t2i","args":{"prompt":"a"}},{"tool":"image.t2i","args":{"prompt":"b"}}]}',
      '{"calls":[]}',
    ],
  })
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-loop', input: { mode: 'create', instruction: '出两张图' } }, 'desktop')
  const final = await settled(executor, run.agentRunId)

  assert.equal(final.status, 'succeeded')
  assert.deepEqual(calls.tools, ['image.t2i', 'image.t2i'])
  assert.equal(calls.llm, 2)

  const callsSteps = final.steps.filter((step) => typeof step.callIndex === 'number')
  assert.deepEqual(
    callsSteps.map((step) => [step.turnIndex, step.callIndex, step.status]),
    [[1, 1, 'succeeded'], [1, 2, 'succeeded']],
  )
  const turnSteps = final.steps.filter((step) => typeof step.turnIndex === 'number' && step.callIndex == null)
  assert.deepEqual(turnSteps.map((step) => [step.turnIndex, step.status]), [[1, 'succeeded'], [2, 'succeeded']])
  assert.equal(((final.outputs as { images?: unknown[] }).images ?? []).length, 2)

  // agentStepEvent 的 step 载体：轮次与调用都带只增字段，调用记录成对出现
  const callEvents = emitted.filter((step) => typeof step.callIndex === 'number')
  assert.deepEqual(callEvents.map((step) => [step.key, step.status]), [
    ['turn-1-call-1', 'running'],
    ['turn-1-call-1', 'succeeded'],
    ['turn-1-call-2', 'running'],
    ['turn-1-call-2', 'succeeded'],
  ])
})

test('自主循环：回复没有调用块即完成，不调用任何工具且保留纯文本', async () => {
  const { gateway, calls } = makeGateway({ replies: ['任务已完成，没有需要调用的工具。'] })
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-loop', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  const final = await settled(executor, run.agentRunId)

  assert.equal(final.status, 'succeeded')
  assert.deepEqual(calls.tools, [])
  assert.equal(final.steps.length, 1)
  assert.equal(final.steps[0]!.output?.calls, 0)
  assert.equal(final.steps[0]!.output?.text, '任务已完成，没有需要调用的工具。')
  assert.equal(final.steps[0]!.output?.parsed, undefined)
})

test('自主循环：完成轮的 JSON 回复进入 parsed/平铺字段，outputs.structured 取到 info', async () => {
  const reply = '{"info":{"name":"测试"},"mainPrompt":"p"}'
  const { gateway } = makeGateway({ replies: [reply] })
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-loop', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  const final = await settled(executor, run.agentRunId)

  assert.equal(final.status, 'succeeded')
  const output = final.steps[0]!.output as Record<string, unknown>
  assert.equal(output.text, reply)
  assert.deepEqual(output.parsed, { info: { name: '测试' }, mainPrompt: 'p' })
  assert.equal(output.mainPrompt, 'p')
  assert.deepEqual((final.outputs as { structured?: unknown }).structured, { name: '测试' })
})

test('规划工具：enter_plan 不终止循环，exit_plan_mode 成功即收口且后续调用不执行', async () => {
  const enter = makeGateway({
    replies: [
      '{"calls":[{"tool":"enter_plan","args":{}},{"tool":"image.t2i","args":{"prompt":"a"}}]}',
      '{"calls":[]}',
    ],
  })
  const enterRegistry = new AgentRegistry()
  enterRegistry.registerSource({
    list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])],
  })
  const enterExecutor = new AgentExecutor({ gateway: enter.gateway, registry: enterRegistry, policy: allowPolicy })
  const enterRun = enterExecutor.run(
    { presetId: 'agent-loop', input: { mode: 'create', instruction: '先规划' } },
    'desktop',
  )
  const enterFinal = await settled(enterExecutor, enterRun.agentRunId)
  assert.equal(enterFinal.status, 'succeeded')
  assert.deepEqual(enter.calls.tools, ['enter_plan', 'image.t2i'])
  assert.equal(enter.calls.llm, 2)

  const exit = makeGateway({
    replies: [
      '{"calls":[{"tool":"exit_plan_mode","args":{"plan":"# 计划"}},{"tool":"image.t2i","args":{"prompt":"b"}}]}',
    ],
  })
  const exitRegistry = new AgentRegistry()
  exitRegistry.registerSource({
    list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])],
  })
  const exitExecutor = new AgentExecutor({ gateway: exit.gateway, registry: exitRegistry, policy: allowPolicy })
  const exitRun = exitExecutor.run(
    { presetId: 'agent-loop', input: { mode: 'create', instruction: '提交计划' } },
    'desktop',
  )
  const exitFinal = await settled(exitExecutor, exitRun.agentRunId)
  assert.equal(exitFinal.status, 'succeeded')
  assert.deepEqual(exit.calls.tools, ['exit_plan_mode'])
  assert.equal(exit.calls.llm, 1)
  // 同一回复里的第二个调用不再执行，也没有第二条调用记录。
  assert.equal(exitFinal.steps.filter((step) => typeof step.callIndex === 'number').length, 1)
})

test('取消在途运行：运行与进行中的步骤都落到 cancelled', async () => {
  const { gateway } = makeGateway({ hang: true })
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-loop', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  await new Promise((resolve) => setTimeout(resolve, 20))
  const cancelled = await executor.cancelRun(run.agentRunId)

  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.steps[0]!.status, 'cancelled')
})

test('自主循环拒绝不在能力面里的工具', async () => {
  const { gateway, calls } = makeGateway({ replies: ['{"calls":[{"tool":"image.custom","args":{}}]}'] })
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [makePreset([{ kind: 'llm', key: 'unused', title: '不再索引', instruction: 'x' }])] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  const run = executor.run({ presetId: 'agent-loop', input: { mode: 'create', instruction: 'x' } }, 'desktop')
  const final = await settled(executor, run.agentRunId)

  assert.equal(final.status, 'failed')
  assert.equal(final.error?.code, 'invalid_arguments')
  assert.deepEqual(calls.tools, [])
})
