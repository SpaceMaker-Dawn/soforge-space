import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  RESOLUTION_RATIOS,
  RESOLUTION_TIERS,
  baselineResolution,
  formatResolution,
  resolutionFor,
} from '@spaceforge/harness-domain'

/**
 * 分辨率词表 ↔ 约束文档的对照测试。
 *
 * `scripts/check-ai-constraints.mjs` 从文档侧独立复算（不依赖领域包），
 * 这里从代码侧再算一遍：两边都通过，才说明 `RESOLUTION.md` 的表格不是手抄的。
 * 接线后（技能参数支持 `resolution`）本测试应扩展为「生成请求的 width/height 取自档位」。
 */

const docPath = fileURLToPath(new URL('../../packages/harness-domain/RESOLUTION.md', import.meta.url))
const text = readFileSync(docPath, 'utf8').replace(/\r\n/g, '\n')
const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
const meta = parseYaml(frontmatter) as {
  kind: string
  id: string
  status: string
  tiers: Array<{ id: string; label: string; shortEdge: number; devices: string[]; note: string }>
  ratios: string[]
}
const body = text.slice(text.indexOf('\n---\n') + 5)
const rowOf = (tierId: string) => body.split('\n').find((line) => line.startsWith(`| \`${tierId}\``)) ?? ''

describe('分辨率阶梯词表与约束文档一致', () => {
  it('frontmatter 与 RESOLUTION_TIERS/RESOLUTION_RATIOS 完全一致', () => {
    expect(meta.kind).toBe('reference')
    expect(meta.id).toBe('resolution')
    expect(meta.status).toBe('defined-not-wired')
    expect(meta.tiers.map((tier) => tier.id)).toEqual(RESOLUTION_TIERS.map((tier) => tier.id))
    expect(meta.tiers.map((tier) => tier.shortEdge)).toEqual(RESOLUTION_TIERS.map((tier) => tier.shortEdge))
    expect(meta.tiers.map((tier) => tier.label)).toEqual(RESOLUTION_TIERS.map((tier) => tier.label))
    for (const [index, tier] of RESOLUTION_TIERS.entries()) {
      expect(meta.tiers[index]!.devices).toEqual([...tier.devices])
      expect(meta.tiers[index]!.note).toBe(tier.note)
    }
    expect(meta.ratios).toEqual([...RESOLUTION_RATIOS])
  })

  it('尺寸表逐格等于 resolutionFor()，且横竖屏互为转置', () => {
    for (const tier of RESOLUTION_TIERS) {
      const row = rowOf(tier.id)
      expect(row, `缺少档位 ${tier.id} 的行`).not.toBe('')
      for (const ratio of RESOLUTION_RATIOS) {
        const expected = formatResolution(resolutionFor(ratio, tier.id))
        expect(row, `${tier.id} 的 ${ratio} 应为 ${expected}`).toContain(expected)
      }
      const portrait = resolutionFor('9:16', tier.id)
      const landscape = resolutionFor('16:9', tier.id)
      expect(portrait.width).toBe(landscape.height)
      expect(portrait.height).toBe(landscape.width)
      expect(portrait.width).toBe(tier.shortEdge)
    }
  })

  it('短边是档位唯一定义：每个尺寸的短边等于档位值，长边是 8 的倍数', () => {
    for (const tier of RESOLUTION_TIERS) {
      for (const ratio of RESOLUTION_RATIOS) {
        const size = resolutionFor(ratio, tier.id)
        expect(Math.min(size.width, size.height)).toBe(tier.shortEdge)
        expect(Math.max(size.width, size.height) % 8).toBe(0)
      }
    }
  })

  it('文档如实标注 1 MP 基准与未接线状态，基准表与 baselineResolution() 一致', () => {
    expect(body).toContain('未接线')
    expect(body).toMatch(/1\s?MP/)
    for (const ratio of RESOLUTION_RATIOS) {
      expect(body, `${ratio} 的 1 MP 基准尺寸缺失`).toContain(formatResolution(baselineResolution(ratio)))
      expect(body, `${ratio} 的 1K 尺寸缺失`).toContain(formatResolution(resolutionFor(ratio, '1k')))
    }
  })

  it('设备映射覆盖每个档位', () => {
    for (const tier of RESOLUTION_TIERS) {
      expect(body, `设备映射缺少 ${tier.id}`).toContain(`| \`${tier.id}\` |`)
      expect(body).toContain(String(tier.shortEdge))
    }
  })
})
