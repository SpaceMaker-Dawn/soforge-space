import { describe, expect, it, vi } from 'vitest'
import {
  AgentExecutor,
  AgentRegistry,
  capabilitySurfaceOf,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPreset,
} from '@soforge/harness-agent'
import {
  characterPreset,
  ecommercePreset,
  foodPreset,
  furniturePreset,
  monsterPreset,
  scenePreset,
  vehiclePreset,
  weaponPreset,
} from '@soforge/harness-agent/presets'
import { BUILTIN_SKILL_SPECS, builtinSkillSpecOf, skillToolId } from '@soforge/harness-skill'
import { IMAGE_TOOL_IDS, IMAGE_TOOLS, imageTool } from '@soforge/harness-tool'
import type { AgentSkillResponsibility } from '@soforge/harness-protocol'
import { imageToolOfSkill } from '@soforge/harness-runtime'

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
      // 1087 I-05：能力知识的唯一编译入口是 harness-workflow 的 prepareWorkflow，工具不再持有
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

describe('能力面按工具白名单强制（1093 I-06 自主循环）', () => {
  const USER = 'user-1'

  function makeGateway(reply: string) {
    const calls: string[] = []
    let turn = 0
    const gateway: AgentGateway = {
      currentUser: () => USER,
      async completeText() {
        turn += 1
        return turn === 1 ? reply : '{"calls":[]}'
      },
      async invokeSkill() {
        throw new Error('自主循环不直调技能，只经 callTool')
      },
      async readArtifact() {
        return { bytes: new Uint8Array(), mimeType: 'image/png' }
      },
      async persistRun() {},
      async persistStep() {},
      async callTool(name) {
        calls.push(name)
        return {
          runId: 'tool-1',
          async wait() {
            return { status: 'succeeded', images: [] }
          },
        }
      },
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
    return {
      descriptor: {
        presetId: 'agent-test',
        name: '测试智能体',
        version: '1.0.0',
        capabilities: ['skills.invoke'],
        available: true,
        skillScope: options.skillScope ?? [skillId],
        ...(options.toolWhitelist ? { toolWhitelist: options.toolWhitelist } : {}),
        ...(options.skillBindings ? { skillBindings: options.skillBindings } : {}),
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
    }
  }

  /** 能力面里的图像工具（skill_load 与规划工具是会话面能力，不参与本对照） */
  function imageToolIdsOf(preset: AgentPreset): string[] {
    return capabilitySurfaceOf(preset)
      .map((tool) => tool.id)
      .filter((id) => id.startsWith('image.'))
  }

  async function runAndSettle(preset: AgentPreset, reply: string) {
    const { gateway, calls } = makeGateway(reply)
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

  const CALL_T2I = '{"calls":[{"tool":"image.t2i","args":{"prompt":"p"}}]}'

  it('能力面 = 白名单 ∩ 工具注册表；未声明或未知 id 的项不暴露（fail closed）', () => {
    expect(imageToolIdsOf(presetOf({ toolWhitelist: [IMAGE_TOOL_IDS.t2i] }))).toEqual([IMAGE_TOOL_IDS.t2i])
    expect(imageToolIdsOf(presetOf({ toolWhitelist: [IMAGE_TOOL_IDS.edit, 'image.unknown'] })))
      .toEqual([IMAGE_TOOL_IDS.edit])
    expect(imageToolIdsOf(presetOf({}))).toEqual([])
  })

  it('白名单命中绑定工具时放行，调用经 callTool 进入工具管道', async () => {
    const { snapshot, calls } = await runAndSettle(
      presetOf({
        toolWhitelist: [IMAGE_TOOL_IDS.t2i],
        skillBindings: [{ skillId: 't2i', toolId: IMAGE_TOOL_IDS.t2i, responsibilities: ['main-visual'] }],
      }),
      CALL_T2I,
    )
    expect(snapshot.status).toBe('succeeded')
    expect(calls).toEqual([IMAGE_TOOL_IDS.t2i])
  })

  it('工具不在能力面内时运行失败，且不触达工具管道', async () => {
    const { snapshot, calls } = await runAndSettle(
      presetOf({
        toolWhitelist: [IMAGE_TOOL_IDS.edit],
        skillBindings: [{ skillId: 't2i', toolId: IMAGE_TOOL_IDS.t2i, responsibilities: ['main-visual'] }],
      }),
      CALL_T2I,
    )
    expect(snapshot.status).toBe('failed')
    expect(snapshot.error).toMatchObject({ code: 'invalid_arguments' })
    expect(snapshot.error?.message).toContain('工具不在能力面内')
    expect(calls).toEqual([])
  })

  it('agentCallable=false 的内置技能由宿主工具入口拒绝（1087 I-02，档位静态边界退场后）', () => {
    // archive 声明 agentCallable:false；能力面可见不代表可执行，执行入口在宿主 callTool。
    // 宿主侧的拒绝行为见 gateway-tool-handle-isolation.test.ts。
    expect(builtinSkillSpecOf('archive')?.agentCallable).toBe(false)
    expect(imageToolOfSkill('archive')?.id).toBe(IMAGE_TOOL_IDS.archive)
  })
})
