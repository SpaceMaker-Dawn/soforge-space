#!/usr/bin/env node
/**
 * 1087 I-07/I-08：分辨率词表文档的包内检查入口。
 * 校验 RESOLUTION.md 的结构化字段与代码词表一致，并对尺寸表做独立复算
 * （checker 内部按「短边定级 + 长边 8 对齐」重算，不调用 resolutionFor）。
 * 状态固定为 experimental：词表已定义、生成链路未接线，接线另立需求。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkResolutionDoc } from '../../../scripts/lib/ai-doc-checks.mjs'
import { RESOLUTION_RATIOS, RESOLUTION_TIERS } from '../src/index.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
process.exitCode = checkResolutionDoc({ root, tiers: RESOLUTION_TIERS, ratios: RESOLUTION_RATIOS })
