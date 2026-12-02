import { describe, expect, it, vi } from 'vitest'
import {
  AgentExecutor,
  AgentRegistry,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPreset,
} from '@spaceforge/harness-agent'
import { characterPreset } from '@spaceforge/harness-agent-character'
import { scenePreset } from '@spaceforge/harness-agent-scene'
import { monsterPreset } from '@spaceforge/harness-agent-monster'
import { weaponPreset } from '@spaceforge/harness-agent-weapon'
import { vehiclePreset } from '@spaceforge/harness-agent-vehicle'
import { ecommercePreset } from '@spaceforge/harness-agent-ecommerce'
import { foodPreset } from '@spaceforge/harness-agent-food'
import { furniturePreset } from '@spaceforge/harness-agent-furniture'
import { IMAGE_TOOL_IDS, type AgentSkillResponsibility } from '@spaceforge/harness-protocol'
import { IMAGE_TOOLS, imageTool, imageToolOfSkill } from '@spaceforge/harness-runtime'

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
  it('四个工具各有 id、技能映射与工作流编译入口', () => {
    expect(IMAGE_TOOLS.map((tool) => tool.id)).toEqual([
      IMAGE_TOOL_IDS.t2i,
      IMAGE_TOOL_IDS.edit,
      IMAGE_TOOL_IDS.archive,
      IMAGE_TOOL_IDS.custom,
    ])
    for (const tool of IMAGE_TOOLS) {
      expect(tool.name.length, `${tool.id} 缺名称`).toBeGreaterThan(0)
      expect(tool.description.length, `${tool.id} 缺描述`).toBeGreaterThan(0)
      expect(typeof tool.prepare, `${tool.id} 缺工作流编译入口`).toBe('function')
    }
    expect(imageTool(IMAGE_TOOL_IDS.t2i)?.skillId).toBe('t2i')
    expect(imageTool('unknown.tool')).toBeUndefined()
  })

  it('技能经 imageToolOfSkill 落到工具：内置一一对应，自定义统一走 image.custom', () => {
    expect(imageToolOfSkill('t2i')?.id).toBe(IMAGE_TOOL_IDS.t2i)
    expect(imageToolOfSkill('edit')?.id).toBe(IMAGE_TOOL_IDS.edit)
    expect(imageToolOfSkill('archive')?.id).toBe(IMAGE_TOOL_IDS.archive)
    expect(imageToolOfSkill('custom-abc')?.id).toBe(IMAGE_TOOL_IDS.custom)
    expect(imageToolOfSkill('llm-text')).toBeUndefined()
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
  }): AgentPreset {
    return {
      descriptor: {
        presetId: 'agent-test',
        name: '测试智能体',
        version: '1.0.0',
        capabilities: ['skills.invoke'],
        available: true,
        skillScope: ['t2i'],
        ...(options.toolWhitelist ? { toolWhitelist: options.toolWhitelist } : {}),
        ...(options.skillBindings ? { skillBindings: options.skillBindings } : {}),
        inputModes: ['create'],
      },
      steps: [
        { kind: 'skill', key: 'gen', title: '生成', skillId: 't2i', responsibility: 'main-visual', promptFallback: 'p' },
      ],
    }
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
})
