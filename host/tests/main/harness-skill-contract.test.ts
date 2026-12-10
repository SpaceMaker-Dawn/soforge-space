import { describe, expect, it } from 'vitest'
import {
  HARNESS_SKILL_DESCRIPTOR_FIELDS,
  type HarnessSkillDescriptor,
} from '@soforge/harness-protocol'
import { BUILTIN_SKILL_SPECS, skillToolId, type BuiltinSkillSpec } from '@soforge/harness-skill'
import { IMAGE_TOOL_IDS } from '@soforge/harness-tool'
import {
  BuiltinSkillSource,
  CustomSkillSource,
  HarnessSkillCatalog,
  builtinParameters,
  type HarnessInvocationPlan,
  type HarnessSkillSource,
} from '@soforge/harness-runtime'
import type { CustomSkillRecord, SkillConfig } from '@desktop/shared/workspace'

/**
 * 1087 I-01/I-02/I-03/I-05 契约基线测试。
 *
 * 断言四件事：
 * 1. `skills.list` 返回体只含 `HARNESS_SKILL_DESCRIPTOR_FIELDS` 冻结字段集内的键；
 * 2. 产出上限/参考图要求由内置技能声明派生，改声明即改运行时；
 * 3. 1093 I-03（Z-07）起技能 → 工具允许多对一，描述符与计划仍须指向同一工具；
 * 4. 未登记的 skillId 以 `SKILL_NOT_FOUND` 拒绝，不静默错位。
 */

const FROZEN_FIELDS = [...HARNESS_SKILL_DESCRIPTOR_FIELDS].sort()
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1xkAAAAASUVORK5CYII='
const REQUIRED_DESCRIPTOR_FIELDS = [
  'skillId',
  'kind',
  'name',
  'description',
  'acceptsReference',
  'parameters',
  'toolId',
  'maxCount',
  'agentCallable',
]

function skillRow(skillId: string, patch: Partial<SkillConfig> = {}): SkillConfig {
  return {
    skillId,
    enabled: true,
    prompt: '',
    negativePrompt: '',
    updatedAt: 1,
    ...patch,
  }
}

function customSkill(): CustomSkillRecord {
  return {
    skillId: 'custom-portrait',
    name: '自定义立绘',
    description: '生成自定义立绘',
    icon: 'i-image',
    enabled: true,
    workflow: {},
    analysis: {
      nodeCount: 0,
      outputNodes: [],
      samplerNodes: [],
      slots: [],
      params: [],
      primaryPositiveSlotId: null,
      primaryNegativeSlotId: null,
      imageInputId: null,
      importedFileName: 'custom.json',
      importedAt: 1,
    },
    slotDefaults: {},
    paramDefaults: {},
    createdAt: 1,
    updatedAt: 1,
  }
}

function catalogOf(source: HarnessSkillSource): HarnessSkillCatalog {
  const catalog = new HarnessSkillCatalog({
    currentUserId: () => 'user-1',
    requireAccess: (userId) => ({ userId }),
  })
  catalog.registerSource(source)
  return catalog
}

function keysOf(descriptor: HarnessSkillDescriptor): string[] {
  return Object.keys(descriptor).sort()
}

describe('skills.list 返回体字段集（1087 I-03）', () => {
  it('内置描述符键集只含冻结字段，且必填字段齐备', () => {
    const descriptors = new BuiltinSkillSource({ listSkills: () => [] }).listSkills('user-1')
    expect(descriptors.map((item) => item.skillId)).toEqual(['t2i', 'edit', 'archive'])
    for (const descriptor of descriptors) {
      for (const key of keysOf(descriptor)) {
        expect(FROZEN_FIELDS, `${descriptor.skillId} 返回未冻结字段 ${key}`).toContain(key)
      }
      for (const required of REQUIRED_DESCRIPTOR_FIELDS) {
        expect(keysOf(descriptor), `${descriptor.skillId} 缺字段 ${required}`).toContain(required)
      }
    }
  })

  it('maxCount/agentCallable 与内置技能声明一致（显式可选字段，只增不删）', () => {
    const descriptors = new Map(
      new BuiltinSkillSource({ listSkills: () => [] }).listSkills('user-1').map((item) => [item.skillId, item]),
    )
    for (const spec of BUILTIN_SKILL_SPECS) {
      const descriptor = descriptors.get(spec.skillId)!
      expect(descriptor.maxCount).toBe(spec.maxCount)
      expect(descriptor.agentCallable).toBe(spec.agentCallable)
      expect(descriptor.toolId).toBe(spec.toolId)
      expect(descriptor.acceptsReference).toBe(spec.acceptsReference)
    }
    expect(descriptors.get('archive')?.agentCallable).toBe(false)
    expect(descriptors.get('archive')?.imageLabels).toEqual(['main', 'turnaround', 'breakdown'])
    expect(descriptors.get('t2i')?.imageLabels).toBeUndefined()
  })

  it('自定义技能只返回冻结字段集内的字段，不返回内置专属字段', () => {
    const source = new CustomSkillSource({ listCustomSkills: () => [customSkill()] })
    const [descriptor] = source.listSkills('user-1')
    expect(descriptor).toBeDefined()
    for (const key of keysOf(descriptor!)) {
      expect(FROZEN_FIELDS, `自定义技能返回未冻结字段 ${key}`).toContain(key)
    }
    expect(descriptor!.maxCount).toBeUndefined()
    expect(descriptor!.agentCallable).toBeUndefined()
    expect(descriptor!.toolId).toBe(IMAGE_TOOL_IDS.custom)
  })
})

describe('声明字段驱动运行时（1087 I-02）', () => {
  it('count.max / count.min 由 spec.maxCount 派生，改声明即改参数', () => {
    for (const spec of BUILTIN_SKILL_SPECS) {
      const count = builtinParameters(spec).find((parameter) => parameter.id === 'count')!
      expect(count.max, `${spec.skillId} 上限未取 spec.maxCount`).toBe(spec.maxCount)
      expect(count.min).toBe(spec.skillId === 'archive' ? spec.maxCount : 1)
    }

    const t2i: BuiltinSkillSpec = { ...BUILTIN_SKILL_SPECS[0]!, maxCount: 7 }
    expect(builtinParameters(t2i).find((parameter) => parameter.id === 'count')!.max).toBe(7)

    const archive = BUILTIN_SKILL_SPECS.find((spec) => spec.skillId === 'archive')!
    const widened: BuiltinSkillSpec = { ...archive, maxCount: 5 }
    const widenedCount = builtinParameters(widened).find((parameter) => parameter.id === 'count')!
    expect(widenedCount).toMatchObject({ min: 5, max: 5 })
  })

  it('acceptsReference 取声明值，不被 skillId 分支覆盖', () => {
    const descriptors = new Map(
      new BuiltinSkillSource({ listSkills: () => [] }).listSkills('user-1').map((item) => [item.skillId, item]),
    )
    for (const spec of BUILTIN_SKILL_SPECS) {
      expect(descriptors.get(spec.skillId)?.acceptsReference).toBe(spec.acceptsReference)
    }
  })
})

describe('技能分派与未登记拒绝（1087 I-01/I-05，1093 I-03 Z-07）', () => {
  function combinedCatalog() {
    const db = {
      listSkills: () => [skillRow('t2i'), skillRow('edit'), skillRow('archive')],
      listCustomSkills: () => [customSkill()],
    }
    const catalog = new HarnessSkillCatalog({
      currentUserId: () => 'user-1',
      requireAccess: (userId) => ({ userId }),
    })
    catalog.registerSource(new BuiltinSkillSource(db))
    catalog.registerSource(new CustomSkillSource(db))
    return catalog
  }

  it('内置技能计划 toolId 与唯一映射一致', () => {
    const catalog = combinedCatalog()
    for (const spec of BUILTIN_SKILL_SPECS) {
      const plan = catalog.prepare({
        skillId: spec.skillId,
        prompt: 'p',
        ...(spec.acceptsReference
          ? { reference: { name: 'ref.png', mimeType: 'image/png' as const, dataBase64: PNG_BASE64 } }
          : {}),
      })
      expect(plan.toolId).toBe(skillToolId(spec.skillId))
      expect(plan.skill.toolId).toBe(skillToolId(spec.skillId))
      expect(plan.request.mode).toBe(spec.skillId)
    }
  })

  it('custom-* 计划统一落到 image.custom', () => {
    const plan = combinedCatalog().prepare({ skillId: 'custom-portrait', prompt: 'p' })
    expect(plan.toolId).toBe(IMAGE_TOOL_IDS.custom)
    expect(plan.request.mode).toBe('custom-portrait')
    expect(skillToolId(plan.request.mode)).toBe(IMAGE_TOOL_IDS.custom)
  })

  it('多个技能可指向同一能力工具（多对一），计划原样返回', () => {
    const planOf = (skillId: string): HarnessInvocationPlan => ({
      ownerId: 'user-1',
      skill: {
        skillId,
        kind: 'custom',
        name: skillId,
        description: '',
        acceptsReference: false,
        parameters: [],
        toolId: IMAGE_TOOL_IDS.custom,
      },
      toolId: IMAGE_TOOL_IDS.custom,
      request: {} as HarnessInvocationPlan['request'],
      customSkills: [],
    })
    const catalog = new HarnessSkillCatalog({
      currentUserId: () => 'user-1',
      requireAccess: (userId) => ({ userId }),
    })
    catalog.registerSource({ listSkills: () => [], prepare: (_owner, args) => planOf(args.skillId) })
    const first = catalog.prepare({ skillId: 'custom-a', prompt: 'p' })
    const second = catalog.prepare({ skillId: 'custom-b', prompt: 'p' })
    expect(first.toolId).toBe(IMAGE_TOOL_IDS.custom)
    expect(second.toolId).toBe(IMAGE_TOOL_IDS.custom)
  })

  it('描述符与计划指向不同工具时，计划构造处抛 invalid_arguments', () => {
    const wrongSource: HarnessSkillSource = {
      listSkills: () => [],
      prepare: () => ({
        ownerId: 'user-1',
        skill: {
          skillId: 't2i',
          kind: 'builtin',
          name: '文生图',
          description: '',
          acceptsReference: false,
          parameters: [],
          toolId: IMAGE_TOOL_IDS.t2i,
        },
        toolId: IMAGE_TOOL_IDS.archive,
        request: {} as HarnessInvocationPlan['request'],
        customSkills: [],
      }),
    }
    const catalog = catalogOf(wrongSource)
    let code: string | undefined
    try {
      catalog.prepare({ skillId: 't2i', prompt: 'p' })
    } catch (error) {
      code = (error as { code?: string }).code
    }
    expect(code).toBe('invalid_arguments')
  })

  it('未登记的 skillId 以 SKILL_NOT_FOUND 拒绝', () => {
    const catalog = catalogOf({ listSkills: () => [], prepare: () => undefined })
    let code: string | undefined
    try {
      catalog.prepare({ skillId: 'missing-skill', prompt: 'p' })
    } catch (error) {
      code = (error as { code?: string }).code
    }
    expect(code).toBe('SKILL_NOT_FOUND')
  })
})
