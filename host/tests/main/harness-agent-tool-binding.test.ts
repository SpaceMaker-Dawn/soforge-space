import { describe, expect, it, vi } from 'vitest'
import {
  AgentExecutor,
  AgentRegistry,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPreset,
} from '@soforge/harness-agent'
import { characterPreset } from '@soforge/harness-agent-character'
import { scenePreset } from '@soforge/harness-agent-scene'
import { monsterPreset } from '@soforge/harness-agent-monster'
import { weaponPreset } from '@soforge/harness-agent-weapon'
import { vehiclePreset } from '@soforge/harness-agent-vehicle'
import { ecommercePreset } from '@soforge/harness-agent-ecommerce'
import { foodPreset } from '@soforge/harness-agent-food'
import { furniturePreset } from '@soforge/harness-agent-furniture'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS, skillToolId, type AgentSkillResponsibility } from '@soforge/harness-domain'
import { IMAGE_TOOLS, imageTool, imageToolOfSkill } from '@soforge/harness-runtime'

/**
 * AI 三件套（tool / skill / agent）的接线测试。
 *
 * 断言四件事：
 * 1. 能力工具目录与技能一一对应（t2i/edit/archive/custom-*），且每个工具都有工作流编译入口；
 * 2. 每个内置智能体的技能步骤都声明了职责，并落到 `skillBindings` 的技能—工具绑定；
 * 3. `skillScope` 由步骤派生，`toolWhitelist` 覆盖所有绑定工具；
 * 4. 执行器按绑定校验白名单：未绑定的技能、或工具不在白名单内，都在步骤边界失败且不调用技能。
 */

const PRESETS: readonly AgentPreset[] = [
  characterPreset,
  scenePreset,
  monsterPreset,
  weaponPreset,
  vehiclePreset,
  ecommercePreset,
  foodPreset,
  furniturePreset,
]

const EXPECTED_RESPONSIBILITY: Record<string, AgentSkillResponsibility[]> = {
  'agent-character': ['main-visual', 'detail'],
  'agent-scene': ['main-visual', 'detail'],
  'agent-monster': ['main-visual', 'detail'],
  'agent-weapon': ['main-visual', 'detail'],
  'agent-vehicle': ['main-visual', 'detail'],
  'agent-ecommerce': ['main-visual', 'scene', 'proof'],
  'agent-food': ['main-visual', 'detail', 'scene'],
  'agent-furniture': ['main-visual', 'scene', 'detail', 'variant'],
}

describe('能力工具目录', () => {
  it('四个工具各有 id、名称与描述；工具不编译工作流（无 prepare 入口）', () => {
    expect(IMAGE_TOOLS.map((tool) => tool.id)).toEqual([
      IMAGE_TOOL_IDS.t2i,
      IMAGE_TOOL_IDS.edit,
      IMAGE_TOOL_IDS.archive,
      IMAGE_TOOL_IDS.custom,
    ])
    for (const tool of IMAGE_TOOLS) {
      expect(tool.name.length, `${tool.id} 缺名称`).toBeGreaterThan(0)
      expect(tool.description.length, `${tool.id} 缺描述`).toBeGreaterThan(0)
      // 1087 I-05：能力知识的唯一编译入口是 harness-domain 的 prepareWorkflow，工具不再持有
      expect('prepare' in tool, `${tool.id} 仍声明 prepare`).toBe(false)
    }
    expect(imageTool(IMAGE_TOOL_IDS.t2i)?.id).toBe(IMAGE_TOOL_IDS.t2i)
    expect(imageTool('unknown.tool')).toBeUndefined()
  })

  it('技能经 imageToolOfSkill 落到工具：内置一一对应，自定义统一走 image.custom', () => {
    expect(imageToolOfSkill('t2i')?.id).toBe(IMAGE_TOOL_IDS.t2i)
    expect(imageToolOfSkill('edit')?.id).toBe(IMAGE_TOOL_IDS.edit)
    expect(imageToolOfSkill('archive')?.id).toBe(IMAGE_TOOL_IDS.archive)
    expect(imageToolOfSkill('custom-abc')?.id).toBe(IMAGE_TOOL_IDS.custom)
    expect(imageToolOfSkill('llm-text')).toBeUndefined()
  })

  it('skill→tool 映射单源：声明表、唯一映射函数、工具目录三处相等（1087 I-04）', () => {
    for (const spec of BUILTIN_SKILL_SPECS) {
      expect(spec.toolId, `${spec.skillId} 声明与唯一映射不一致`).toBe(skillToolId(spec.skillId))
      expect(imageToolOfSkill(spec.skillId)?.id, `${spec.skillId} 工具目录与唯一映射不一致`)
        .toBe(skillToolId(spec.skillId))
    }
    // 智能体白名单依据（skillBindings）与运行时依据（skillToolId）必须相等
    for (const preset of PRESETS) {
      for (const binding of preset.descriptor.skillBindings ?? []) {
        expect(binding.toolId, `${preset.descriptor.presetId}/${binding.skillId} 绑定与唯一映射不一致`)
          .toBe(skillToolId(binding.skillId))
      }
    }
    expect(skillToolId('custom-abc')).toBe(IMAGE_TOOL_IDS.custom)
    expect(skillToolId('unknown')).toBeUndefined()
  })
})

describe('智能体的技能职责与工具绑定', () => {
  it('每个技能步骤都声明职责，并出现在 skillBindings 里', () => {
    for (const preset of PRESETS) {
      const { presetId, skillBindings } = preset.descriptor
      const skillSteps = preset.steps.filter((step) => step.kind === 'skill')
      expect(skillSteps.length, `${presetId} 没有技能步骤`).toBeGreaterThan(0)
      expect(skillBindings, `${presetId} 缺 skillBindings`).toBeDefined()

      for (const step of skillSteps) {
        const skillStep = step as Extract<AgentPlanStep, { kind: 'skill' }>
        expect(skillStep.responsibility, `${presetId}/${step.key} 未声明职责`).toBeDefined()
        const binding = skillBindings!.find((item) => item.skillId === skillStep.skillId)
        expect(binding, `${presetId} 缺 ${skillStep.skillId} 的绑定`).toBeDefined()
        expect(binding!.toolId).toBe(imageToolOfSkill(skillStep.skillId)?.id)
        expect(binding!.responsibilities, `${presetId}/${step.key} 职责未汇总进绑定`)
          .toContain(skillStep.responsibility)
      }
    }
  })

  it('职责集合与产品定义一致（每个智能体做哪几件事）', () => {
    for (const preset of PRESETS) {
      const { presetId, skillBindings } = preset.descriptor
      // 绑定按技能分组，职责顺序不承载语义，按集合比较
      const roles = [...new Set(skillBindings!.flatMap((item) => item.responsibilities))].sort()
      expect(roles, `${presetId} 技能职责与定义不符`).toEqual([...EXPECTED_RESPONSIBILITY[presetId]].sort())
    }
  })

  it('skillScope 由步骤派生，toolWhitelist 覆盖全部绑定工具', () => {
    for (const preset of PRESETS) {
      const { presetId, skillScope, toolWhitelist, skillBindings } = preset.descriptor
      const stepSkills = [...new Set(
        preset.steps.filter((step) => step.kind === 'skill').map((step) => (step as { skillId: string }).skillId),
      )]
      expect(skillScope, `${presetId} skillScope 与步骤不一致`).toEqual(stepSkills)
      expect(toolWhitelist, `${presetId} 未声明工具白名单`).toBeDefined()
      for (const binding of skillBindings!) {
        expect(toolWhitelist, `${presetId} 白名单缺少 ${binding.toolId}`).toContain(binding.toolId)
      }
    }
  })

  it('计划摘要带职责，且与步骤一致', () => {
    for (const preset of PRESETS) {
      const plan = preset.descriptor.plan ?? []
      expect(plan.length).toBe(preset.steps.length)
      preset.steps.forEach((step, index) => {
        const summary = plan[index]!
        expect(summary.key).toBe(step.key)
        const responsibility = step.kind === 'skill' ? step.responsibility : undefined
        expect(summary.responsibility, `${preset.descriptor.presetId}/${step.key} 摘要职责不一致`)
          .toBe(responsibility)
      })
    }
  })
})

describe('执行器按工具白名单强制', () => {
  const USER = 'user-1'

  function makeGateway() {
    const calls: string[] = []
    const gateway: AgentGateway = {
      currentUser: () => USER,
      async completeText() {
        return '{}'
      },
      async invokeSkill(args) {
        calls.push(args.skillId)
        return {
          runId: 'skill-1',
          async wait() {
            return { status: 'succeeded', images: [] }
          },
        }
      },
      async readArtifact() {
        return { bytes: new Uint8Array(), mimeType: 'image/png' }
      },
      async persistRun() {},
      async persistStep() {},
      audit() {},
    }
    return { gateway, calls }
  }

  function presetOf(options: {
    toolWhitelist?: readonly string[]
    skillBindings?: AgentPreset['descriptor']['skillBindings']
    skillId?: string
    skillScope?: string[]
    responsibility?: AgentSkillResponsibility
  }): AgentPreset {
    const skillId = options.skillId ?? 't2i'
    return tiered({
      descriptor: {
        presetId: 'agent-test',
        name: '测试智能体',
        version: '1.0.0',
        capabilities: ['skills.invoke'],
        available: true,
        skillScope: options.skillScope ?? [skillId],
        ...(options.toolWhitelist ? { toolWhitelist: options.toolWhitelist } : {}),
        ...(options.skillBindings ? { skillBindings: options.skillBindings } : {}),
        inputModes: ['create'],
      },
      steps: [
        {
          kind: 'skill',
          key: 'gen',
          title: '生成',
          skillId,
          responsibility: options.responsibility ?? 'main-visual',
          promptFallback: 'p',
        },
      ],
    })
  }

  /** 1090 I-03：`AgentPreset` 自本批起必带三档计划。夹具按「三档同集」装配——档位分叉由 manifest 用例把住。 */
  function tiered(preset: { descriptor: AgentPreset['descriptor']; steps: readonly AgentPlanStep[] }): AgentPreset {
    return { ...preset, stepsByMode: { analyze: preset.steps, create: preset.steps, minimal: preset.steps } }
  }

  async function runAndSettle(preset: AgentPreset) {
    const { gateway, calls } = makeGateway()
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [preset] })
    const executor = new AgentExecutor({ gateway, registry, policy: { assertCanRun() {} } })
    const snapshot = executor.run({ presetId: 'agent-test', input: { mode: 'create', instruction: 'x' } }, 'desktop')
    await vi.waitFor(() => {
      const status = executor.getRun(snapshot.agentRunId).status
      expect(['succeeded', 'failed', 'partial', 'cancelled']).toContain(status)
    })
    return { snapshot: executor.getRun(snapshot.agentRunId), calls }
  }

  it('白名单命中绑定工具时放行', async () => {
    const { snapshot, calls } = await runAndSettle(presetOf({
      toolWhitelist: [IMAGE_TOOL_IDS.t2i],
      skillBindings: [{ skillId: 't2i', toolId: IMAGE_TOOL_IDS.t2i, responsibilities: ['main-visual'] }],
    }))
    expect(snapshot.status).toBe('succeeded')
    expect(calls).toEqual(['t2i'])
  })

  it('工具不在白名单内时步骤失败，且不调用技能', async () => {
    const { snapshot, calls } = await runAndSettle(presetOf({
      toolWhitelist: [IMAGE_TOOL_IDS.edit],
      skillBindings: [{ skillId: 't2i', toolId: IMAGE_TOOL_IDS.t2i, responsibilities: ['main-visual'] }],
    }))
    expect(snapshot.status).toBe('failed')
    expect(snapshot.steps[0]?.error).toMatchObject({ code: 'invalid_arguments' })
    expect(calls).toEqual([])
  })

  it('声明了白名单但技能没有绑定时失败（fail closed）', async () => {
    const { snapshot, calls } = await runAndSettle(presetOf({ toolWhitelist: [IMAGE_TOOL_IDS.t2i] }))
    expect(snapshot.status).toBe('failed')
    expect(snapshot.steps[0]?.error).toMatchObject({ code: 'invalid_arguments' })
    expect(calls).toEqual([])
  })

  it('未声明白名单时保持旧行为（不校验工具）', async () => {
    const { snapshot, calls } = await runAndSettle(presetOf({}))
    expect(snapshot.status).toBe('succeeded')
    expect(calls).toEqual(['t2i'])
  })

  it('agentCallable=false 的内置技能在 executor 步骤边界被拒（1087 I-02）', async () => {
    // archive 声明 agentCallable:false；即使预设误写进计划、且 whitelist 未声明，也必须失败
    const { snapshot, calls } = await runAndSettle(presetOf({ skillId: 'archive', skillScope: ['archive'] }))
    expect(snapshot.status).toBe('failed')
    expect(snapshot.steps[0]?.error).toMatchObject({ code: 'invalid_arguments' })
    expect(String(snapshot.steps[0]?.error?.message ?? '')).toContain('不可被智能体调用')
    expect(calls).toEqual([])
  })
})
