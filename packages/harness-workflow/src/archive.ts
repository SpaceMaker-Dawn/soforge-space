import type {
  ArchiveStage,
  ArchiveStagePromptOverride,
  SkillGenerationConfig,
} from '@soforge/harness-domain'
import { isArchiveSampler, isArchiveScheduler } from '@soforge/harness-domain'
import { deriveStageSeed } from './generation.ts'

export interface ArchiveStagePromptPlan {
  positive: string
  negative: string
  /** 正向被覆盖时工作流需要拨动 switch，而不是只改文本 */
  overridePositive: boolean
}

/**
 * 角色档案二、三段的提示词合并规则：
 * - 正向：有覆盖用覆盖，否则沿用模板默认；
 * - 负向：模板负向（replaceNegative 时清空）+ 共用负向 + 阶段负向，按顺序用中文逗号连接。
 */
export function composeArchiveStagePrompt(
  override: ArchiveStagePromptOverride | undefined,
  defaultPositive: string,
  defaultNegative: string,
  sharedNegative: string,
): ArchiveStagePromptPlan {
  const positive = override?.positive?.trim() || defaultPositive
  const baseNegative = override?.replaceNegative ? '' : defaultNegative.trim()
  const negative = [baseNegative, sharedNegative.trim(), override?.negative?.trim() ?? '']
    .filter(Boolean)
    .join('，')
  return { positive, negative, overridePositive: Boolean(override?.positive?.trim()) }
}

/** 归一化后的采样与输出参数；缺省字段表示沿用工作流模板。 */
export interface SkillSamplingPlan {
  steps?: number
  cfg?: number
  seed?: number
  width?: number
  height?: number
  sampler?: string
  scheduler?: string
  denoise?: number
}

/** 分辨率对齐工作流的 8 像素栅格；上下限防止把显存打满或产出不可用小图。 */
export const SKILL_SIZE_MIN = 256
export const SKILL_SIZE_MAX = 4096
const SKILL_SIZE_MULTIPLE = 8

function snapSize(value: number): number {
  const snapped = Math.round(value / SKILL_SIZE_MULTIPLE) * SKILL_SIZE_MULTIPLE
  return Math.min(SKILL_SIZE_MAX, Math.max(SKILL_SIZE_MIN, snapped))
}

/**
 * 技能生成参数的唯一归一化入口：角色档案的每一段与单段内置技能共用同一套区间。
 *
 * 步数 1–150、CFG 0–30、种子非负整数；分辨率成对生效并吸附到 8 的倍数；
 * 采样器与调度器只接受白名单；降噪 0–1（两位小数）。
 */
export function normalizeSkillSampling(
  sampling: SkillGenerationConfig | undefined,
): SkillSamplingPlan {
  if (!sampling) return {}
  const plan: SkillSamplingPlan = {}
  if (typeof sampling.steps === 'number' && Number.isFinite(sampling.steps)) {
    plan.steps = Math.min(150, Math.max(1, Math.round(sampling.steps)))
  }
  if (typeof sampling.cfg === 'number' && Number.isFinite(sampling.cfg)) {
    plan.cfg = Math.min(30, Math.max(0, sampling.cfg))
  }
  if (typeof sampling.seed === 'number' && Number.isFinite(sampling.seed)) {
    plan.seed = Math.max(0, Math.round(sampling.seed))
  }
  if (typeof sampling.width === 'number' && Number.isFinite(sampling.width) &&
    typeof sampling.height === 'number' && Number.isFinite(sampling.height)) {
    plan.width = snapSize(sampling.width)
    plan.height = snapSize(sampling.height)
  }
  if (isArchiveSampler(sampling.sampler)) plan.sampler = sampling.sampler
  if (isArchiveScheduler(sampling.scheduler)) plan.scheduler = sampling.scheduler
  if (typeof sampling.denoise === 'number' && Number.isFinite(sampling.denoise)) {
    plan.denoise = Math.min(1, Math.max(0, Math.round(sampling.denoise * 100) / 100))
  }
  return plan
}

/** 三段种子：主视觉显式指定，三视图/解构图由主种子 +1/+2 派生 */
export function archiveStageSeeds(mainSeed: number): Record<ArchiveStage, number> {
  return {
    main: mainSeed,
    turnaround: deriveStageSeed(mainSeed, 1),
    breakdown: deriveStageSeed(mainSeed, 2),
  }
}
