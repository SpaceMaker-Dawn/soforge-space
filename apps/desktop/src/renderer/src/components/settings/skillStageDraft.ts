import type { SkillGenerationConfig } from '@desktop/shared/workspace'
import { normalizeSkillSampling } from '@client-core'

/** 设置页里一段（或单段技能）的采样控件草稿：全部用字符串承载，空串表示留空。 */
export interface SkillStageDraft {
  steps: string
  cfg: string
  seed: string
  denoise: string
  sampler: string
  scheduler: string
  width: string
  height: string
}

export interface SkillSamplingDefaults {
  steps: number
  cfg: number
  denoise: number
  sampler: string
  scheduler: string
  width: number
  height: number
}

/** 从已存配置生成草稿；缺省字段回落到模板默认值。 */
export function skillStageDraft(
  config: SkillGenerationConfig | undefined,
  defaults: SkillSamplingDefaults,
): SkillStageDraft {
  return {
    steps: String(config?.steps ?? defaults.steps),
    cfg: String(config?.cfg ?? defaults.cfg),
    seed: config?.seed == null ? '' : String(config.seed),
    denoise: String(config?.denoise ?? defaults.denoise),
    sampler: config?.sampler ?? defaults.sampler,
    scheduler: config?.scheduler ?? defaults.scheduler,
    width: config?.width == null ? '' : String(config.width),
    height: config?.height == null ? '' : String(config.height),
  }
}

/**
 * 草稿 → 落库配置。走领域归一化（区间、8 像素吸附、采样器白名单、降噪收敛），
 * 步数与 CFG 始终写回，分辨率只有宽高都填了才生效。
 */
export function skillStagePayload(
  draft: SkillStageDraft,
  defaults: SkillSamplingDefaults,
): SkillGenerationConfig {
  const plan = normalizeSkillSampling({
    steps: Number.parseInt(draft.steps, 10),
    cfg: Number.parseFloat(draft.cfg),
    seed: Number.parseInt(draft.seed, 10),
    denoise: Number.parseFloat(draft.denoise),
    sampler: draft.sampler,
    scheduler: draft.scheduler,
    width: Number.parseInt(draft.width, 10),
    height: Number.parseInt(draft.height, 10),
  })
  const payload: SkillGenerationConfig = {
    steps: plan.steps ?? defaults.steps,
    cfg: plan.cfg ?? defaults.cfg,
  }
  if (plan.seed !== undefined) payload.seed = plan.seed
  if (plan.denoise !== undefined) payload.denoise = plan.denoise
  if (plan.sampler) payload.sampler = plan.sampler
  if (plan.scheduler) payload.scheduler = plan.scheduler
  if (plan.width !== undefined && plan.height !== undefined) {
    payload.width = plan.width
    payload.height = plan.height
  }
  return payload
}
