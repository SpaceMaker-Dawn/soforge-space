import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IMAGE_TOOL_IDS } from '@soforge/harness-domain'
import type { AgentRunInput } from '@soforge/harness-protocol'
import { AgentExecutor } from '../src/executor.ts'
import { AgentRegistry } from '../src/registry.ts'
import {
  composeTieredPreset,
  createMinimalPlan,
  DEFAULT_RUN_TIER,
  isMinimalForm,
  MINIMAL_TIER,
  MINIMAL_TOOL_REF,
  planOf,
  resolveRunTier,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPreset,
} from '../src/preset.ts'

/**
 * 1090 I-06：档位进执行面（运行期接线）的执行器用例。
 *
 * 钉五条不变量：① 计划按 `resolveRunTier(运行入参)` 取，不再恒取长任务档；
 * ② 极简短计划的 `{{input.toolId}}` 在运行期解析成技能身份，越界工具由既有白名单执行点 fail closed；
 * ③ 每次 LLM 补全都带上该档解析出的模型槽位引用（宿主据此取 model）；
 * ④ 不在该档 `agentIds` 里的预设（插件自带智能体）拿不到槽位 → 不覆盖，维持 I-06 之前的生效链；
 * ⑤ 续跑复用本次运行的档位与计划，不退回描述符的长任务档序列。
 */

const USER = 'user-1'
const allowPolicy = { assertCanRun() {} }
/** `MODE_AGENT_IDS` 三档都含八个内置预设，故用真 id 才能取到槽位（D-06 的 R-06 口径） */
const TIERED_AGENT_ID = 'agent-character'

/** 长任务档：llm → 确认门 → 技能 → 归档（四步）；极简档用 `createMinimalPlan` 的单生成步 */
function makeTieredPreset(
  toolWhitelist: readonly string[] = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit],
  presetId: string = TIERED_AGENT_ID,
  minimalPlan: readonly AgentPlanStep[] = createMinimalPlan({ title: '极简出图', ratio: '1:1', promptFallback: 'fallback' }),
): AgentPreset {
  const longPlan: readonly AgentPlanStep[] = [
    { kind: 'llm', key: 'brief', title: '要点', instruction: '写要点：{{input.instruction}}' },
    { kind: 'gate', key: 'confirm', title: '确认方案', confirmText: '按该方案出图？' },
    { kind: 'skill', key: 'portrait', title: '主图', skillId: 't2i', promptFrom: 'steps.brief.text' },
    { kind: 'persist', key: 'archive', title: '归档' },
  ]
  return composeTieredPreset({
    descriptor: {
      presetId,
      name: '档位测试智能体',
      version: '1.0.0',
      capabilities: ['skills.invoke'],
      available: true,
      inputModes: ['analyze', 'create', 'minimal'],
      toolWhitelist,
    },
    longPlan,
    minimalPlan,
  })
}

interface GatewayCalls {
  llmSlots: (string | undefined)[]
  skills: string[]
  prompts: string[]
}

/** 受控网关：记录模型槽位与技能调用；技能终态可在用例里改（续跑面要「先失败后成功」） */
function makeGateway(): { gateway: AgentGateway; calls: GatewayCalls; skillStatus: { value: string } } {
  const calls: GatewayCalls = { llmSlots: [], skills: [], prompts: [] }
  const skillStatus = { value: 'succeeded' }
  let skillSeq = 0
  const gateway: AgentGateway = {
    currentUser: () => USER,
    async completeText(_messages, _signal, opts) {
      calls.llmSlots.push(opts?.slot)
      return '要点文本'
    },
    async invokeSkill(args) {
      calls.skills.push(args.skillId)
      calls.prompts.push(args.prompt)
      const runId = `skill-${++skillSeq}`
      const status = skillStatus.value
      return {
        runId,
        wait: async () => ({
          status,
          images:
            status === 'succeeded'
              ? [{ runId, index: 0, filename: 'a.png', url: `/artifacts/${runId}/0`, mimeType: 'image/png' }]
              : [],
          ...(status === 'succeeded' ? {} : { error: '注入的技能失败' }),
        }),
      }
    },
    async readArtifact() {
      return { bytes: new Uint8Array([1]), mimeType: 'image/png' }
    },
    async persistRun() {},
    async persistStep() {},
    audit() {},
  }
  return { gateway, calls, skillStatus }
}

function newExecutor(preset: AgentPreset, gateway: AgentGateway): AgentExecutor {
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [preset] })
  return new AgentExecutor({ gateway, registry, policy: allowPolicy })
}

const flush = (times = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, times * 10))
const MINIMAL_INPUT: AgentRunInput = { mode: 'minimal', instruction: '赛博少女', toolId: IMAGE_TOOL_IDS.t2i }
/** 与 `createMinimalPlan` 同步形状、只去掉退避重试：续跑用例不等 2s 退避 */
const MINIMAL_PLAN_NO_RETRY: readonly AgentPlanStep[] = createMinimalPlan({
  title: '极简出图',
  ratio: '1:1',
  promptFallback: 'fallback',
}).map((step) => (step.kind === 'skill' ? { ...step, retries: 0, backoffMs: 0 } : step))

test('resolveRunTier：三档都可达——create 形态取创作档，analyze/extract 取长任务档（I-07c S1）', () => {
  assert.equal(resolveRunTier({ mode: 'minimal' }), MINIMAL_TIER)
  // 1090 I-07c：`create` 形态曾压成 `analyze`，创作档在执行面结构性不可达
  assert.equal(resolveRunTier({ mode: 'create' }), 'create')
  assert.equal(resolveRunTier({ mode: 'analyze' }), DEFAULT_RUN_TIER)
  assert.equal(resolveRunTier({ mode: 'extract' }), DEFAULT_RUN_TIER)
  assert.equal(isMinimalForm({ mode: 'minimal' }), true)
  assert.equal(isMinimalForm({ mode: 'extract' }), false)
})

test('planOf：按档取计划；未知档位键与空计划都 fail closed，不回落到别档', () => {
  const preset = makeTieredPreset()
  assert.equal(planOf(preset, MINIMAL_TIER).length, 1)
  const minimalStep = planOf(preset, MINIMAL_TIER)[0]!
  assert.ok(minimalStep.kind === 'skill')
  assert.equal(minimalStep.skillId, MINIMAL_TOOL_REF)
  assert.equal(planOf(preset, DEFAULT_RUN_TIER).length, 4)
  assert.equal(planOf(preset, 'create').length, 4)
  assert.equal(preset.steps, planOf(preset, DEFAULT_RUN_TIER))
  assert.throws(
    () => planOf(preset, 'extract' as never),
    (error: unknown) => error instanceof Error && /档位键不合法/.test(error.message),
  )
  const noMinimal = { ...preset, stepsByMode: { ...preset.stepsByMode, minimal: [] } }
  assert.throws(
    () => planOf(noMinimal, MINIMAL_TIER),
    (error: unknown) => error instanceof Error && /未声明minimal档计划/.test(error.message),
  )
})

test('极简运行：计划收敛为单生成步、无确认门，工具占位在运行期解析成技能 t2i', async () => {
  const { gateway, calls } = makeGateway()
  const executor = newExecutor(makeTieredPreset(), gateway)
  const queued = executor.run({ presetId: TIERED_AGENT_ID, input: MINIMAL_INPUT }, 'desktop')
  assert.deepEqual(queued.steps.map((step) => step.kind), ['skill'])
  assert.equal(queued.status, 'queued')
  await flush()
  const final = executor.getRun(queued.agentRunId)
  assert.equal(final.status, 'succeeded', `极简运行应一次跑完：${JSON.stringify(final.steps.map((s) => [s.key, s.status]))}`)
  assert.deepEqual(calls.skills, ['t2i'])
  assert.deepEqual(calls.prompts, ['赛博少女'])
  // 极简单步不经确认门、也没有 llm 步（选工具那一次点击就是确认）
  assert.deepEqual(calls.llmSlots, [])
})

test('极简档缺出图工具：run 就地拒绝（invalid_arguments），不建立运行', () => {
  const { gateway, calls } = makeGateway()
  const executor = newExecutor(makeTieredPreset(), gateway)
  assert.throws(
    () => executor.run({ presetId: TIERED_AGENT_ID, input: { mode: 'minimal', instruction: 'x' } }, 'desktop'),
    (error: unknown) => error instanceof Error && /极简模式需要选择出图工具/.test(error.message),
  )
  assert.deepEqual(calls.skills, [])
})

test('工具越界：白名单外、非技能工具一律 fail closed，技能运行链零调用', async () => {
  const { gateway, calls } = makeGateway()
  const executor = newExecutor(makeTieredPreset([IMAGE_TOOL_IDS.t2i]), gateway)
  for (const toolId of [IMAGE_TOOL_IDS.edit, IMAGE_TOOL_IDS.archive, IMAGE_TOOL_IDS.custom, 'image.nope', ' ']) {
    if (!toolId.trim()) {
      assert.throws(() => executor.run({ presetId: TIERED_AGENT_ID, input: { mode: 'minimal', instruction: 'x', toolId } }, 'desktop'))
      continue
    }
    const queued = executor.run({ presetId: TIERED_AGENT_ID, input: { mode: 'minimal', instruction: 'x', toolId } }, 'desktop')
    await flush(6)
    const final = executor.getRun(queued.agentRunId)
    assert.equal(final.status, 'failed', `${toolId} 不该被放行`)
    assert.equal(final.steps[0]!.error?.code, 'invalid_arguments', `${toolId} 的错误码：${final.steps[0]!.error?.message}`)
  }
  assert.deepEqual(calls.skills, [])
})

test('模型槽位随运行下发：长任务档的 LLM 补全带 resolveLlmSlot 的结果，确认门后继续', async () => {
  const { gateway, calls } = makeGateway()
  const executor = newExecutor(makeTieredPreset(), gateway)
  const queued = executor.run({ presetId: TIERED_AGENT_ID, input: { mode: 'create', instruction: '从零创作' } }, 'desktop')
  await flush(6)
  assert.equal(executor.getRun(queued.agentRunId).status, 'awaiting-confirmation')
  assert.deepEqual(calls.llmSlots, ['user.active'])
  const confirmed = await executor.confirmGate(queued.agentRunId, 'approve')
  assert.equal(confirmed.agentRunId, queued.agentRunId)
  await flush()
  assert.equal(executor.getRun(queued.agentRunId).status, 'succeeded')
  assert.deepEqual(calls.skills, ['t2i'])
})

test('不在该档 agentIds 里的预设（插件自带智能体）：无槽位则不覆盖，运行不因 I-06 而中断', async () => {
  const { gateway, calls } = makeGateway()
  const executor = newExecutor(makeTieredPreset([IMAGE_TOOL_IDS.t2i], 'agent-from-plugin'), gateway)
  const queued = executor.run({ presetId: 'agent-from-plugin', input: { mode: 'create', instruction: '插件智能体' } }, 'desktop')
  await flush(6)
  assert.equal(executor.getRun(queued.agentRunId).status, 'awaiting-confirmation')
  // 槽位解析不出来 → 传 undefined，宿主沿用既有生效链（既不换档兜底，也不新增失败面）
  assert.deepEqual(calls.llmSlots, [undefined])
})

test('续跑按本次运行的档位取计划：极简运行续跑仍是单步，不退回长任务档四步', async () => {
  const { gateway, calls, skillStatus } = makeGateway()
  const executor = newExecutor(makeTieredPreset([IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit], TIERED_AGENT_ID, MINIMAL_PLAN_NO_RETRY), gateway)
  skillStatus.value = 'failed'
  const queued = executor.run(
    { presetId: TIERED_AGENT_ID, input: { mode: 'minimal', instruction: 'x', toolId: IMAGE_TOOL_IDS.edit } },
    'desktop',
  )
  await flush()
  assert.equal(executor.getRun(queued.agentRunId).status, 'failed')

  skillStatus.value = 'succeeded'
  const resumed = await executor.resumeRun(queued.agentRunId)
  assert.equal(resumed.steps.length, 1, '续跑步骤序列必须仍是极简档的 1 步')
  assert.deepEqual(resumed.steps.map((step) => step.key), ['minimal'])
  await flush()
  const final = executor.getRun(queued.agentRunId)
  assert.equal(final.status, 'succeeded', JSON.stringify(final.steps.map((s) => [s.key, s.status, s.error?.message])))
  assert.deepEqual(calls.skills, ['edit', 'edit'])
})

test('续跑面守卫：该档计划被改写后与步骤快照不一致时拒绝续跑', async () => {
  const { gateway, skillStatus } = makeGateway()
  // 注册表按注册次序去重（首个生效），故用可变来源模拟「同一预设的计划被改写」
  const source: { preset: AgentPreset } = { preset: makeTieredPreset([IMAGE_TOOL_IDS.t2i], TIERED_AGENT_ID, MINIMAL_PLAN_NO_RETRY) }
  const registry = new AgentRegistry()
  registry.registerSource({ list: () => [source.preset] })
  const executor = new AgentExecutor({ gateway, registry, policy: allowPolicy })
  skillStatus.value = 'failed'
  const queued = executor.run({ presetId: TIERED_AGENT_ID, input: MINIMAL_INPUT }, 'desktop')
  await flush()
  assert.equal(executor.getRun(queued.agentRunId).status, 'failed')

  // 极简计划多出一步：步骤序列与落库快照不再同序同长 → 按索引配位会跑错控制流
  source.preset = composeTieredPreset({
    descriptor: source.preset.descriptor,
    longPlan: source.preset.stepsByMode.analyze,
    minimalPlan: [
      { kind: 'skill', key: 'minimal', title: '极简出图', skillId: MINIMAL_TOOL_REF, promptFrom: 'input.instruction' },
      { kind: 'persist', key: 'extra', title: '多出的一步' },
    ],
  })
  await assert.rejects(() => executor.resumeRun(queued.agentRunId), /计划与该运行的步骤快照不一致/)
})
