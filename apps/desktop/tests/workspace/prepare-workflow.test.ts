import { describe, expect, test } from 'vitest'
import {
  archiveSamplingDefaults,
  prepareWorkflow,
  resolveWorkflowTemplate,
  skillSamplingDefaults,
  TOOL_WORKFLOW_TEMPLATES,
} from '@/workspace/data/workflows'
import { IMAGE_TOOL_IDS, type ImageToolId } from '@desktop/shared/workspace'
import { skillToolId } from '@desktop/shared/workspace'
import type {
  ArchiveStageSamplingMap,
  GenerationRequest,
  RatioOption,
  SkillGenerationConfig,
} from '@/workspace/types'

const archiveRatio: RatioOption = {
  ratio: '9:16',
  aspect: '9:16 (Portrait Widescreen)',
  css: '9 / 16',
  res: '768 × 1368',
}

function archiveRequest(stageSampling?: ArchiveStageSamplingMap): GenerationRequest {
  return {
    mode: 'archive',
    prompt: 'hero portrait',
    count: 3,
    ratio: archiveRatio,
    negative: '',
    seed: '42',
    steps: '40',
    cfg: '5',
    invocation: 'local',
    endpoint: 'http://127.0.0.1:8188',
    stageSampling,
  }
}

describe('角色档案分段配置装配', () => {
  test('默认值直接读模板：主视觉尺寸由分辨率选择器推导，另两段是字面值', () => {
    const defaults = archiveSamplingDefaults()
    expect(defaults.main).toMatchObject({
      steps: 40,
      cfg: 5,
      denoise: 1,
      sampler: 'euler',
      scheduler: 'simple',
      width: 768,
      height: 1368,
    })
    expect(defaults.turnaround).toMatchObject({ steps: 30, cfg: 5, width: 1928, height: 1080 })
    expect(defaults.breakdown).toMatchObject({ steps: 40, cfg: 4, width: 1928, height: 1080 })
  })

  test('分段覆盖率写进各自采样器与 Latent，未覆盖的段沿用模板', () => {
    const prepared = prepareWorkflow(
      archiveRequest({
        main: {
          steps: 22,
          cfg: 6,
          width: 1024,
          height: 1792,
          sampler: 'dpmpp_2m',
          scheduler: 'karras',
          denoise: 0.8,
        },
        turnaround: { steps: 18, cfg: 4 },
      }),
    )
    const graph = prepared.build()

    expect(graph['566:558']!.inputs).toMatchObject({
      steps: 22,
      cfg: 6,
      sampler_name: 'dpmpp_2m',
      scheduler: 'karras',
      denoise: 0.8,
    })
    expect(graph['566:556']!.inputs).toMatchObject({ width: 1024, height: 1792 })
    expect(graph['539:507']!.inputs).toMatchObject({ steps: 18, cfg: 4, sampler_name: 'euler' })
    expect(graph['539:505']!.inputs).toMatchObject({ width: 1928, height: 1080 })
    // 未覆盖的第三段保持模板值
    expect(graph['569:458']!.inputs).toMatchObject({ steps: 40, cfg: 4, scheduler: 'simple', denoise: 1 })
  })

  test('生成卡片展示实际生效的步数、CFG 与分辨率', () => {
    const prepared = prepareWorkflow(
      archiveRequest({
        main: { steps: 22, cfg: 6, width: 1024, height: 1792 },
        turnaround: { steps: 18, cfg: 4 },
      }),
    )
    expect(prepared.meta.steps).toBe(22)
    expect(prepared.meta.cfg).toBe('6 / 4 / 4')
    expect(prepared.meta.resolution).toBe('1024 × 1792 · 1928 × 1080 × 2')
    expect(prepared.meta.imageRatios).toEqual(['1024 / 1792', '1928 / 1080', '1928 / 1080'])
  })

  test('未覆盖分辨率时保持既有展示口径', () => {
    const prepared = prepareWorkflow(archiveRequest())
    expect(prepared.meta.resolution).toBe('9:16 · 16:9 × 2')
    expect(prepared.meta.imageRatios).toEqual(['9 / 16', '16 / 9', '16 / 9'])
    expect(prepared.meta.cfg).toBe('5 / 5 / 4')
  })
})

describe('2026-12-02 确认后的正/反向提示词写入工作流对应输入', () => {
  test('文生图：正向写入正向开关，反向追加到负向编码器', () => {
    const graph = prepareWorkflow({
      ...singleStageRequest('t2i'),
      prompt: '银发少女，汉服，庭院逆光',
      negative: '低质量，模糊',
    }).build()
    expect(graph['459:474']!.inputs.on_false).toBe('银发少女，汉服，庭院逆光')
    expect(graph['459:452']!.inputs.negative_prompt).toContain('低质量，模糊')
  })

  test('参考图编辑：正向写入编辑开关，反向追加到负向编码器', () => {
    const graph = prepareWorkflow({
      ...singleStageRequest('edit'),
      prompt: '把外套改成皮衣，保留发型',
      negative: '改坏脸部',
    }).build(['reference.png'])
    expect(graph['459:484']!.inputs.on_false).toBe('把外套改成皮衣，保留发型')
    expect(graph['459:474']!.inputs.negative_prompt).toContain('改坏脸部')
  })

  test('角色档案：正向写入主视觉，反向对三段生效', () => {
    const graph = prepareWorkflow({
      ...archiveRequest(),
      prompt: '青霞仙子，古风汉服',
      negative: '比例失调',
    }).build()
    expect(graph['566:562']!.inputs.on_false).toBe('青霞仙子，古风汉服')
    expect(graph['566:553']!.inputs.negative_prompt).toContain('比例失调')
    expect(graph['539:510']!.inputs.negative_prompt).toContain('比例失调')
    expect(graph['569:474']!.inputs.negative_prompt).toContain('比例失调')
  })
})

const portraitRatio: RatioOption = {
  ratio: '2:3',
  aspect: '2:3 (Portrait Photo)',
  css: '2 / 3',
  res: '840 × 1256',
}

function singleStageRequest(
  mode: 't2i' | 'edit',
  skillConfig?: SkillGenerationConfig,
): GenerationRequest {
  return {
    mode,
    prompt: 'a prompt',
    count: 2,
    ratio: portraitRatio,
    negative: '',
    seed: '7',
    steps: '50',
    cfg: '5',
    invocation: 'local',
    endpoint: 'http://127.0.0.1:8188',
    skillConfig,
  }
}

describe('单段内置技能的分段配置（与角色档案同一套字段）', () => {
  test('默认值读模板：单段默认值改由**能力工具**取键（1090 I-05 第五环），文生图与参考图编辑各有自己的采样器与空 Latent', () => {
    expect(skillSamplingDefaults(IMAGE_TOOL_IDS.t2i)).toMatchObject({
      steps: 50,
      cfg: 5,
      denoise: 1,
      sampler: 'euler',
      scheduler: 'simple',
      width: 840,
      height: 1256,
    })
    expect(skillSamplingDefaults(IMAGE_TOOL_IDS.edit)).toMatchObject({
      steps: 40,
      cfg: 4,
      sampler: 'euler',
      scheduler: 'simple',
      width: 1928,
      height: 1080,
    })
  })

  test('未配置时写模板默认采样器，且不改动 Latent 连线', () => {
    const graph = prepareWorkflow(singleStageRequest('t2i')).build()
    expect(graph['459:458']!.inputs).toMatchObject({ sampler_name: 'euler', scheduler: 'simple', denoise: 1 })
    // 宽度仍指向分辨率选择器，交给输入框比例决定
    expect(graph['459:456']!.inputs.width).toEqual(['13', 0])
    expect(graph['459:456']!.inputs.height).toEqual(['13', 1])
  })

  test('配置了采样器、调度器、降噪与分辨率后按技能值覆盖', () => {
    const graph = prepareWorkflow(
      singleStageRequest('t2i', {
        sampler: 'dpmpp_2m',
        scheduler: 'karras',
        denoise: 0.65,
        width: 1024,
        height: 1024,
      }),
    ).build()
    expect(graph['459:458']!.inputs).toMatchObject({
      sampler_name: 'dpmpp_2m',
      scheduler: 'karras',
      denoise: 0.65,
    })
    expect(graph['459:456']!.inputs).toMatchObject({ width: 1024, height: 1024 })
    // 输入框比例仍写入选择器，但 Latent 已改为字面值，实际输出由技能配置决定
    expect(graph['13']!.inputs.aspect_ratio).toBe('2:3 (Portrait Photo)')
  })

  test('参考图编辑走同一套覆盖，卡片展示实际像素', () => {
    const prepared = prepareWorkflow(
      singleStageRequest('edit', { width: 1000, height: 1500, sampler: 'euler_ancestral' }),
    )
    const graph = prepared.build(['reference.png'])
    expect(graph['459:458']!.inputs).toMatchObject({ sampler_name: 'euler_ancestral' })
    expect(graph['459:456']!.inputs).toMatchObject({ width: 1000, height: 1504 })
    expect(prepared.meta.resolution).toBe('1000 × 1504')
    expect(prepared.meta.ratioCss).toBe('1000 / 1504')
    expect(prepared.meta.imageRatios).toEqual(['1000 / 1504', '1000 / 1504'])
  })

  test('未配置分辨率时卡片继续用输入框比例', () => {
    const prepared = prepareWorkflow(singleStageRequest('t2i'))
    expect(prepared.meta.resolution).toBe('840 × 1256')
    expect(prepared.meta.imageRatios).toEqual(['2 / 3', '2 / 3'])
  })
  test('多张参考图写入四个 LoadImage 槽位和动态图片输入', () => {
    const prepared = prepareWorkflow(singleStageRequest('edit'))
    const graph = prepared.build(['a.png', 'b.png', 'c.png', 'd.png'])
    expect(graph['470']!.inputs.image).toBe('a.png')
    expect(graph['574']!.inputs.image).toBe('b.png')
    expect(graph['573']!.inputs.image).toBe('c.png')
    expect(graph['572']!.inputs.image).toBe('d.png')
    expect(graph['459:474']!.inputs).toMatchObject({
      'images.image_1': ['470', 0],
      'images.image_10': ['574', 0],
      'images.image_12': ['573', 0],
      'images.image_9': ['572', 0],
    })
    expect(graph['459:485']!.inputs).toMatchObject({
      'images.image0': ['470', 0],
      'images.image1': ['574', 0],
      'images.image2': ['573', 0],
      'images.image3': ['572', 0],
    })
    expect(graph['461']!.inputs.images).toEqual(['459:457', 0])
  })

  test('少于四张参考图时移除未使用的图片节点与槽位', () => {
    const prepared = prepareWorkflow(singleStageRequest('edit'))
    const graph = prepared.build(['first.png', 'second.png'])
    expect(graph['470']!.inputs.image).toBe('first.png')
    expect(graph['574']!.inputs.image).toBe('second.png')
    expect(graph['573']).toBeUndefined()
    expect(graph['572']).toBeUndefined()
    expect(graph['459:474']!.inputs).toMatchObject({
      'images.image_1': ['470', 0],
      'images.image_10': ['574', 0],
    })
    expect(graph['459:474']!.inputs).not.toHaveProperty('images.image_12')
    expect(graph['459:474']!.inputs).not.toHaveProperty('images.image_9')
    expect(graph['459:485']!.inputs).not.toHaveProperty('images.image2')
    expect(graph['459:485']!.inputs).not.toHaveProperty('images.image3')
  })

})

/**
 * 1090 I-05（第五环）门禁用例：工具 → 静态工作流模板的绑定表与取键。
 *
 * 覆盖 AC-07（三根轴不同名）、AC-08（取键收口在 `resolveWorkflowTemplate`）、AC-21（表定义处唯一、
 * 四条键齐备、`image.custom` 显式 null）。「表真的在选图」由同目录 `workflow-template-binding.test.ts`
 * 从编译结果侧证明；反证方式是把 `TOOL_WORKFLOW_TEMPLATES.image.t2i` 指错模板。
 */
describe('1090 I-05 第五环：工具 → 静态工作流模板', () => {
  test('三条轴不同名：技能 id ≠ 工具 id ≠ 模板 id，链路靠表而非字面量巧合（AC-07）', () => {
    const picked: string[] = []
    for (const skillId of ['t2i', 'edit', 'archive'] as const) {
      const toolId = skillToolId(skillId)
      expect(toolId, `技能 ${skillId} 未绑定能力工具`).toBe(`image.${skillId}`)
      const template = resolveWorkflowTemplate(toolId as ImageToolId, null)
      expect(template, `工具 ${toolId} 取不到静态模板`).not.toBeNull()
      // 工具轴与另两根轴不同名（P-2 的根因）：靠 `image.` 前缀这一步就再也对不上键
      expect(toolId).not.toBe(skillId)
      expect(template).not.toBe(toolId)
      // 模板轴与技能轴字面量恰好相同——本批不靠这层巧合，只把它当声明结果校验一遍
      expect(template).toBe(skillId)
      picked.push(template as string)
    }
    // 一工具一模板：三个内置工具不会撞到同一张图
    expect([...new Set(picked)].sort()).toEqual(['archive', 'edit', 't2i'])
  })

  test('绑定表四条键齐备，image.custom 显式为 null（AC-21、AC-08）', () => {
    expect(Object.keys(TOOL_WORKFLOW_TEMPLATES).sort()).toEqual([...Object.values(IMAGE_TOOL_IDS)].sort())
    expect(TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.t2i]).toBe('t2i')
    expect(TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.edit]).toBe('edit')
    expect(TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.archive]).toBe('archive')
    // 「无静态模板」是写出来的 null，不是漏键：自定义技能的图来自它自己的 analysis 节点表
    expect(Object.hasOwn(TOOL_WORKFLOW_TEMPLATES, IMAGE_TOOL_IDS.custom)).toBe(true)
    expect(TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.custom]).toBeNull()
    expect(resolveWorkflowTemplate(IMAGE_TOOL_IDS.custom, 'custom-recipe')).toBeNull()
  })

  test('取键三条 fail closed：未登记工具、缺技能身份、有静态模板却带变体键', () => {
    expect(() => resolveWorkflowTemplate('image.nope' as ImageToolId, null)).toThrow(/未在 TOOL_WORKFLOW_TEMPLATES 登记/)
    expect(() => resolveWorkflowTemplate(IMAGE_TOOL_IDS.custom, null)).toThrow(/必须带技能身份/)
    expect(() => resolveWorkflowTemplate(IMAGE_TOOL_IDS.t2i, 'custom-recipe')).toThrow(/不接受变体键/)
  })
})
