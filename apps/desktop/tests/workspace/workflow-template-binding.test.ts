import { describe, expect, test } from 'vitest'
import { prepareWorkflow, TOOL_WORKFLOW_TEMPLATES } from '@/workspace/data/workflows'
import { IMAGE_TOOL_IDS } from '@desktop/shared/workspace'
import { skillToolId } from '@desktop/shared/workspace'
import type { GenerationRequest, RatioOption } from '@/workspace/types'

/**
 * 1090 I-05（第五环）反向探针用例：**编译结果由绑定表选模板**，而不是靠 skillId 与模板名同字面量。
 *
 * 与 `prepare-workflow.test.ts` 分文件的理由：那边 12 处 `prepareWorkflow(` 调用要零改动（实施方案 I-05
 * 的设计收益），本批新增的「图形状跟随表」断言需要再调三次编译器，故单独成文件。
 *
 * 反证方式（负探针）：把 `packages/harness-workflow/src/workflows.ts` 里
 * `TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.t2i]` 改成 `'edit'`，本文件两条用例与 `prepare-workflow.test.ts`
 * 的默认值用例同时打红——表若是纸面契约、没接编译，这里全绿就说明本批没接通。
 */

const portraitRatio: RatioOption = {
  ratio: '2:3',
  aspect: '2:3 (Portrait Photo)',
  css: '2 / 3',
  res: '840 × 1256',
}

function request(mode: GenerationRequest['mode']): GenerationRequest {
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
  }
}

// 三份模板互不重叠的节点（实测 t2i 15 键 / edit 20 键 / character 47 键，两两独有键非空）：
// 表一旦指错模板，编出来的图就会带上另一张模板的独有节点，或丢掉本模板的独有节点。
const templateMarkers: Record<string, { only: readonly string[]; absent: readonly string[] }> = {
  t2i: { only: ['13'], absent: ['470', '566:562'] },
  edit: { only: ['470'], absent: ['13', '566:562'] },
  archive: { only: ['566:562', '539:507'], absent: ['13', '470'] },
}

describe('1090 I-05 第五环：工具 → 模板的绑定表真正决定编译结果', () => {
  test('每个内置技能拿到表里那张模板独有的节点', () => {
    const graphs: Record<string, ReturnType<ReturnType<typeof prepareWorkflow>['build']>> = {
      t2i: prepareWorkflow(request('t2i')).build(),
      edit: prepareWorkflow(request('edit')).build(['a.png', 'b.png', 'c.png', 'd.png']),
      archive: prepareWorkflow(request('archive')).build(),
    }
    for (const skillId of ['t2i', 'edit', 'archive'] as const) {
      const toolId = skillToolId(skillId)
      // 断言的是「表说的」而不是「技能名恰好等于的」：模板名从表里取，节点指纹再从模板取
      const template = TOOL_WORKFLOW_TEMPLATES[toolId as keyof typeof TOOL_WORKFLOW_TEMPLATES]
      expect(template, `${skillId} 绑定的工具取不到模板`).toBe(skillId)
      const marker = templateMarkers[String(template)]!
      const graph = graphs[skillId]!
      for (const node of marker.only) {
        expect(graph[node], `${skillId}（${toolId}→${template}）的图缺少本模板独有节点 ${node}`).toBeDefined()
      }
      for (const node of marker.absent) {
        expect(graph[node], `${skillId}（${toolId}→${template}）的图混进了另一张模板的节点 ${node}`).toBeUndefined()
      }
    }
  })

  test('三条内置链路的图互不相同，自定义技能不进静态分支', () => {
    const t2iGraph = prepareWorkflow(request('t2i')).build()
    const editGraph = prepareWorkflow(request('edit')).build(['a.png'])
    const archiveGraph = prepareWorkflow(request('archive')).build()
    expect(Object.keys(t2iGraph)).not.toEqual(Object.keys(editGraph))
    expect(Object.keys(archiveGraph)).not.toEqual(Object.keys(t2iGraph))
    // image.custom 显式无静态模板：静态分支取不到键，自定义技能由 prepareWorkflow 提前分流
    expect(TOOL_WORKFLOW_TEMPLATES[IMAGE_TOOL_IDS.custom]).toBeNull()
    expect(skillToolId('custom-recipe')).toBe(IMAGE_TOOL_IDS.custom)
  })
})
