import {
  HarnessToolError,
  type HarnessInvokeArguments,
  type HarnessSkillDescriptor,
  type HarnessSkillParameter,
} from './contracts.ts'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS, type BuiltinSkillSpec } from '@spaceforge/harness-protocol'
import {
  isBuiltinSkillId,
  type ArchiveStageSampling,
  type CustomSkillRecord,
  type GenerationRequest,
  type RatioOption,
  type SkillConfig,
  type SkillGenerationConfig,
  type SkillParamField,
  type WorkspaceFileSource,
} from '@spaceforge/harness-domain'
import { archiveImageRatios, MAX_EDIT_REFERENCE_IMAGES, modeConfig, ratioOptionOf, ratioOptions } from '@spaceforge/harness-domain'
import { archiveSamplingDefaults } from '@spaceforge/harness-domain'

const MAX_REFERENCE_BYTES = 50 * 1024 * 1024
const MAX_TEXT_LENGTH = 100_000
const REFERENCE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

/**
 * 内置技能的**声明**（2026-12-02 起为单源）：名称、描述、绑定的能力工具、参考图要求与数量上限。
 * 参数校验与默认值仍由各技能自己的 prepare 负责，但「这个技能落到哪个工具」只在这里定义一次。
 * `maxCount`/`agentCallable` 同时被参数校验与 `scripts/check-ai-constraints.mjs` 使用，
 * 保证 SKILL.md 的约束与运行时一致。
 */
const BUILTIN_SKILLS = Object.fromEntries(
  BUILTIN_SKILL_SPECS.map((spec) => [spec.skillId, spec]),
) as Record<BuiltinSkillSpec['skillId'], BuiltinSkillSpec>

interface HarnessSkillDatabase {
  listSkills(userId: string): SkillConfig[]
  listCustomSkills(userId: string): CustomSkillRecord[]
}

interface HarnessSkillCatalogOptions {
  currentUserId(): string | null
  requireAccess(userId: string): { userId: string }
}

interface DecodedReference {
  source: WorkspaceFileSource
  bytes: number
}

export interface HarnessInvocationPlan {
  ownerId: string
  skill: HarnessSkillDescriptor
  /** 该技能绑定的能力工具；运行态按 toolId 分派，不再按技能名分支 */
  toolId: string
  request: GenerationRequest
  customSkills: CustomSkillRecord[]
  references?: DecodedReference[]
}

/**
 * 分层技能注册表（ARC-07 §6；B4 提供方拆分）。
 *
 * 注册表只做聚合与鉴权：可见技能 = 各来源贡献之和；调用计划由来源解析，
 * 不归任何来源管理的 skillId 报 invalid_arguments。来源经 registerSource
 * 注册并返回退订函数——提供方插件卸载时撤销，注册数量回基线。
 */
export class HarnessSkillCatalog {
  private readonly sources: HarnessSkillSource[] = []
  private readonly currentUserId: () => string | null
  private readonly requireAccess: (userId: string) => { userId: string }

  constructor(options: HarnessSkillCatalogOptions) {
    this.currentUserId = options.currentUserId
    this.requireAccess = options.requireAccess
  }

  registerSource(source: HarnessSkillSource): () => void {
    this.sources.push(source)
    return () => {
      const index = this.sources.indexOf(source)
      if (index >= 0) this.sources.splice(index, 1)
    }
  }

  currentUser(): string {
    const userId = this.currentUserId()
    if (!userId) throw new HarnessToolError('not_authenticated', '桌面尚未登录')
    try {
      const access = this.requireAccess(userId)
      if (access.userId !== userId) throw new Error('账号与工作台许可不匹配')
      return userId
    } catch {
      throw new HarnessToolError('access_denied', '当前账号没有工作台访问权限')
    }
  }

  listSkills(): HarnessSkillDescriptor[] {
    const ownerId = this.currentUser()
    return this.sources.flatMap((source) => source.listSkills(ownerId))
  }

  prepare(args: HarnessInvokeArguments): HarnessInvocationPlan {
    const ownerId = this.currentUser()
    for (const source of this.sources) {
      const plan = source.prepare(ownerId, args)
      if (plan) return plan
    }
    invalid(`技能不存在: ${args.skillId}`)
  }
}

/** 技能来源端口（ARC-07 §6）：提供方贡献可见描述符与调用计划，注册表负责聚合。 */
export interface HarnessSkillSource {
  listSkills(ownerId: string): HarnessSkillDescriptor[]
  /** skillId 不归本来源管理时返回 undefined；归属但非法时抛 HarnessToolError。 */
  prepare(ownerId: string, args: HarnessInvokeArguments): HarnessInvocationPlan | undefined
}

/** 内置技能提供方：描述符来自代码，启停与默认参数来自宿主存储的 skill_settings。 */
export class BuiltinSkillSource implements HarnessSkillSource {
  private readonly db: Pick<HarnessSkillDatabase, 'listSkills'>

  constructor(db: Pick<HarnessSkillDatabase, 'listSkills'>) {
    this.db = db
  }

  listSkills(ownerId: string): HarnessSkillDescriptor[] {
    const rows = new Map(this.db.listSkills(ownerId).map((row) => [row.skillId, row]))
    const skills: HarnessSkillDescriptor[] = []
    for (const skillId of ['t2i', 'edit', 'archive'] as const) {
      const setting = rows.get(skillId)
      if (setting && !setting.enabled) continue
      skills.push({
        kind: 'builtin',
        ...BUILTIN_SKILLS[skillId],
        acceptsReference: skillId === 'edit',
        parameters: builtinParameters(skillId),
        ...(skillId === 'archive'
          ? { imageLabels: ['main', 'turnaround', 'breakdown'] as const, imageRatios: archiveImageRatios }
          : {}),
      })
    }
    return skills
  }

  prepare(ownerId: string, args: HarnessInvokeArguments): HarnessInvocationPlan | undefined {
    if (!isBuiltinSkillId(args.skillId)) return undefined
    return this.prepareBuiltin(ownerId, args)
  }

  private builtinDescriptor(skillId: 't2i' | 'edit' | 'archive'): HarnessSkillDescriptor {
    return {
      kind: 'builtin',
      ...BUILTIN_SKILLS[skillId],
      acceptsReference: skillId === 'edit',
      parameters: builtinParameters(skillId),
    }
  }

  private prepareBuiltin(ownerId: string, args: HarnessInvokeArguments): HarnessInvocationPlan {
    const skillId = args.skillId as 't2i' | 'edit' | 'archive'
    const rows = this.db.listSkills(ownerId)
    const setting = rows.find((row) => row.skillId === skillId)
    if (setting && !setting.enabled) throw new HarnessToolError('skill_disabled', '该技能已停用')
    if (args.params !== undefined) invalid('内置技能不接受 params 参数')

    const defaults = modeConfig(skillId)
    const prompt = requiredPrompt(args.prompt)
    const negative = optionalText(args.negativePrompt, 'negativePrompt') ?? setting?.negativePrompt.trim() ?? ''
    let ratio: RatioOption
    let count: number
    let seed: string
    let steps: number
    let cfg: number
    let references: DecodedReference[] = []
    let stagePrompts: GenerationRequest['stagePrompts']
    let stageSampling: GenerationRequest['stageSampling']
    let skillConfig: SkillGenerationConfig | undefined

    if (skillId === 'archive') {
      if (args.count !== undefined && args.count !== 3) invalid('archive 的 count 固定为 3')
      if (args.ratio !== undefined) invalid('archive 不接受 ratio 参数')
      if (args.reference !== undefined || args.references !== undefined) invalid('archive 不接受参考图')
      count = 3
      ratio = ratioOptionOf('9:16')
      const saved = setting?.archive
      const samplingDefaults = archiveSamplingDefaults()
      seed = optionalSeed(args.seed ?? saved?.main?.seed ?? undefined)
      steps = integerOption(args.steps ?? saved?.main?.steps, 'steps', 1, 150) ?? Number(defaults.defaultSteps)
      cfg = numberOption(args.cfg ?? saved?.main?.cfg, 'cfg', 0, 30) ?? Number(defaults.defaultCfg)
      stageSampling = {}
      for (const stage of ['main', 'turnaround', 'breakdown'] as const) {
        const config = saved?.[stage]
        stageSampling[stage] = {
          steps: stage === 'main' ? steps : integerOption(config?.steps, 'steps', 1, 150) ?? samplingDefaults[stage].steps,
          cfg: stage === 'main' ? cfg : numberOption(config?.cfg, 'cfg', 0, 30) ?? samplingDefaults[stage].cfg,
          ...(typeof config?.seed === 'number' ? { seed: config.seed } : {}),
          ...(config?.width !== undefined && config.height !== undefined ? { width: config.width, height: config.height } : {}),
          ...(config?.sampler !== undefined ? { sampler: config.sampler } : {}),
          ...(config?.scheduler !== undefined ? { scheduler: config.scheduler } : {}),
          ...(config?.denoise !== undefined ? { denoise: config.denoise } : {}),
        }
      }
      if (args.stageSampling) {
        for (const stage of ['main', 'turnaround', 'breakdown'] as const) {
          const override = args.stageSampling[stage]
          if (!override) continue
          stageSampling[stage] = { ...(stageSampling[stage] ?? {}), ...definedFields(override) } as ArchiveStageSampling
        }
      }
      const turnaround = saved?.turnaround
      const breakdown = saved?.breakdown
      if (turnaround?.positive || turnaround?.negative || breakdown?.positive || breakdown?.negative) {
        stagePrompts = {
          ...(turnaround?.positive || turnaround?.negative
            ? { turnaround: { positive: turnaround.positive, negative: turnaround.negative } }
            : {}),
          ...(breakdown?.positive || breakdown?.negative
            ? { breakdown: { positive: breakdown.positive, negative: breakdown.negative } }
            : {}),
        }
      }
      if (args.stagePrompts) {
        stagePrompts = { ...(stagePrompts ?? {}), ...definedFields(args.stagePrompts) }
      }
    } else {
      if (args.count !== undefined) count = integerOption(args.count, 'count', 1, 4)!
      else count = defaults.defaultCount
      const ratioId = args.ratio ?? defaults.defaultRatio
      ratio = ratioOptions.find((option) => option.ratio === ratioId) ?? invalid(`不支持的 ratio: ${ratioId}`)
      const saved = setting?.generation
      seed = optionalSeed(args.seed ?? saved?.seed ?? undefined)
      steps = integerOption(args.steps ?? saved?.steps, 'steps', 1, 150) ?? Number(defaults.defaultSteps)
      cfg = numberOption(args.cfg ?? saved?.cfg, 'cfg', 0, 30) ?? Number(defaults.defaultCfg)
      skillConfig = { ...generationFields(saved), ...definedFields(args.skillConfig) }
      if (skillId === 'edit') {
        references = decodeReferences(args.reference, args.references, true)
      } else if (args.reference !== undefined || args.references !== undefined) {
        invalid('文生图不接受参考图')
      }
    }

    const request: GenerationRequest = {
      mode: skillId,
      prompt,
      negative,
      count,
      ratio,
      seed,
      steps: String(steps),
      cfg: String(cfg),
      invocation: 'local',
      endpoint: '',
      stagePrompts,
      stageSampling,
      skillConfig,
    }
    return {
      ownerId,
      skill: this.builtinDescriptor(skillId),
      toolId: BUILTIN_SKILLS[skillId].toolId,
      request,
      customSkills: [],
      references: references.length
        ? references.map((item) => ({ source: item.source, bytes: item.bytes }))
        : undefined,
    }
  }
}

/** 自定义技能提供方：描述符与调用计划来自宿主存储的 custom_skills。 */
export class CustomSkillSource implements HarnessSkillSource {
  private readonly db: Pick<HarnessSkillDatabase, 'listCustomSkills'>

  constructor(db: Pick<HarnessSkillDatabase, 'listCustomSkills'>) {
    this.db = db
  }

  listSkills(ownerId: string): HarnessSkillDescriptor[] {
    const skills: HarnessSkillDescriptor[] = []
    for (const skill of this.db.listCustomSkills(ownerId)) {
      if (!skill.enabled) continue
      skills.push({
        skillId: skill.skillId,
        kind: 'custom',
        name: skill.name,
        description: skill.description,
        acceptsReference: Boolean(skill.analysis.imageInputId),
        parameters: skill.analysis.params
          .filter((field) => field.kind !== 'image')
          .map(customParameter),
      })
    }
    return skills
  }

  prepare(ownerId: string, args: HarnessInvokeArguments): HarnessInvocationPlan | undefined {
    if (isBuiltinSkillId(args.skillId)) return undefined
    return this.prepareCustom(ownerId, args, this.db.listCustomSkills(ownerId))
  }

  private prepareCustom(
    ownerId: string,
    args: HarnessInvokeArguments,
    customSkills: CustomSkillRecord[],
  ): HarnessInvocationPlan {
    const skill = customSkills.find((item) => item.skillId === args.skillId)
    if (!skill) invalid(`技能不存在: ${args.skillId}`)
    if (!skill.enabled) throw new HarnessToolError('skill_disabled', '该技能已停用')
    for (const key of ['count', 'ratio', 'seed', 'steps', 'cfg'] as const) {
      if (args[key] !== undefined) invalid(`自定义技能不接受 ${key}，请使用 params`)
    }

    const prompt = requiredPrompt(args.prompt)
    const negative = optionalText(args.negativePrompt, 'negativePrompt') ?? ''
    const fields = new Map(skill.analysis.params.map((field) => [field.id, field]))
    const customParams: Record<string, number | string | boolean> = {}
    for (const [id, value] of Object.entries(args.params ?? {})) {
      const field = fields.get(id)
      if (!field || field.kind === 'image') invalid(`未知或不可外部覆盖的参数: ${id}`)
      customParams[id] = validateCustomParam(field, value)
    }
    const batchField = skill.analysis.params.find((field) => field.inputKey === 'batch_size')
    if (batchField) {
      const supplied = customParams[batchField.id]
      const stored = skill.paramDefaults[batchField.id] ?? batchField.value
      const raw = typeof supplied === 'number' ? supplied : typeof stored === 'number' ? stored : 1
      const count = Math.min(4, Math.max(1, Math.round(raw)))
      if (typeof supplied === 'number' && (supplied < 1 || supplied > 4)) {
        invalid('params.batch_size 范围为 1–4')
      }
      customParams[batchField.id] = count
    }
    if (args.references !== undefined) invalid('该自定义技能暂不支持多参考图')
    if (args.reference !== undefined && !skill.analysis.imageInputId) invalid('该自定义技能不接受参考图')
    const reference = decodeReference(args.reference, Boolean(skill.analysis.imageInputId))
    const request: GenerationRequest = {
      mode: skill.skillId,
      prompt,
      negative,
      count: typeof customParams[batchField?.id ?? ''] === 'number' ? customParams[batchField!.id] as number : 1,
      ratio: ratioOptions[0]!,
      seed: '',
      steps: '0',
      cfg: '—',
      invocation: 'local',
      endpoint: '',
      customParams,
    }
    return {
      ownerId,
      skill: {
        skillId: skill.skillId,
        kind: 'custom',
        name: skill.name,
        description: skill.description,
        toolId: IMAGE_TOOL_IDS.custom,
        acceptsReference: Boolean(skill.analysis.imageInputId),
        parameters: skill.analysis.params.filter((field) => field.kind !== 'image').map(customParameter),
      },
      toolId: IMAGE_TOOL_IDS.custom,
      request,
      customSkills: [skill],
      references: reference ? [{ source: reference.source, bytes: reference.bytes }] : undefined,
    }
  }
}

function builtinParameters(skillId: 't2i' | 'edit' | 'archive'): HarnessSkillParameter[] {
  const parameters: HarnessSkillParameter[] = [
    { id: 'count', kind: 'number', label: '输出数量', min: skillId === 'archive' ? 3 : 1, max: skillId === 'archive' ? 3 : 4, step: 1 },
    ...(skillId === 'archive' ? [] : [{ id: 'ratio', kind: 'text' as const, label: '画面比例', suggestions: ratioOptions.map((option) => option.ratio) }]),
    { id: 'seed', kind: 'text', label: '种子' },
    { id: 'steps', kind: 'number', label: '采样步数', min: 1, max: 150, step: 1 },
    { id: 'cfg', kind: 'number', label: 'CFG', min: 0, max: 30, step: 0.1 },
  ]
  return parameters
}

function customParameter(field: SkillParamField): HarnessSkillParameter {
  return {
    id: field.id,
    kind: field.kind,
    label: field.label,
    ...(field.min !== undefined ? { min: field.min } : {}),
    ...(field.max !== undefined ? { max: field.max } : {}),
    ...(field.step !== undefined ? { step: field.step } : {}),
    ...(field.suggestions ? { suggestions: [...field.suggestions] } : {}),
  }
}

function generationFields(config: SkillGenerationConfig | undefined): SkillGenerationConfig {
  if (!config) return {}
  return {
    ...(config.steps !== undefined ? { steps: config.steps } : {}),
    ...(config.cfg !== undefined ? { cfg: config.cfg } : {}),
    ...(config.seed !== undefined ? { seed: config.seed } : {}),
    ...(config.width !== undefined && config.height !== undefined ? { width: config.width, height: config.height } : {}),
    ...(config.sampler !== undefined ? { sampler: config.sampler } : {}),
    ...(config.scheduler !== undefined ? { scheduler: config.scheduler } : {}),
    ...(config.denoise !== undefined ? { denoise: config.denoise } : {}),
  }
}

function requiredPrompt(value: string): string {
  const prompt = typeof value === 'string' ? value.trim() : ''
  if (!prompt || prompt.length > MAX_TEXT_LENGTH) invalid('prompt 必须为 1–100000 个字符')
  return prompt
}

function optionalText(value: string | undefined, name: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) invalid(`${name} 必须为不超过 100000 的字符串`)
  return value.trim()
}

function optionalSeed(value: number | string | undefined): string {
  if (value === undefined || value === '') return ''
  const seed = String(value).trim()
  if (!/^\d+$/.test(seed) || seed.length > 64) invalid('seed 必须是非负整数字符串')
  return seed
}

function integerOption(value: number | undefined, name: string, min: number, max: number): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isInteger(value) || value < min || value > max) invalid(`${name} 必须为 ${min}–${max} 的整数`)
  return value
}

function numberOption(value: number | undefined, name: string, min: number, max: number): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isFinite(value) || value < min || value > max) invalid(`${name} 必须为 ${min}–${max} 的数字`)
  return value
}

function validateCustomParam(field: SkillParamField, value: number | string | boolean): number | string | boolean {
  if (field.kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) invalid(`参数 ${field.id} 必须为数字`)
    if (field.min !== undefined && value < field.min) invalid(`参数 ${field.id} 小于最小值 ${field.min}`)
    if (field.max !== undefined && value > field.max) invalid(`参数 ${field.id} 大于最大值 ${field.max}`)
    return value
  }
  if (field.kind === 'boolean') {
    if (typeof value !== 'boolean') invalid(`参数 ${field.id} 必须为布尔值`)
    return value
  }
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) invalid(`参数 ${field.id} 必须为不超过 100000 的字符串`)
  return value
}

function decodeReferences(
  reference: HarnessInvokeArguments['reference'],
  references: HarnessInvokeArguments['references'],
  required: boolean,
): DecodedReference[] {
  if (reference !== undefined && references !== undefined) {
    invalid('参考图请使用 reference 或 references 之一，不要同时传入')
  }
  const inputs = references ?? (reference ? [reference] : [])
  if (!inputs.length) {
    if (required) invalid('该技能需要参考图')
    return []
  }
  if (inputs.length > MAX_EDIT_REFERENCE_IMAGES) {
    invalid(`参考图最多 ${MAX_EDIT_REFERENCE_IMAGES} 张`)
  }
  return inputs.map((item) => decodeReference(item, true)!)
}

function decodeReference(
  reference: HarnessInvokeArguments['reference'],
  required: boolean,
): DecodedReference | undefined {
  if (reference === undefined) {
    if (required) invalid('该技能需要参考图')
    return undefined
  }
  if (!REFERENCE_MIME_TYPES.has(reference.mimeType)) invalid('参考图仅支持 PNG、JPEG 与 WebP')
  if (!reference.name || reference.name.length > 255) invalid('参考图名称必须为 1–255 个字符')
  const encoded = reference.dataBase64.replace(/\s+/g, '')
  const maxEncodedLength = 4 * Math.ceil(MAX_REFERENCE_BYTES / 3)
  if (!encoded || encoded.length > maxEncodedLength) invalid('参考图为空或超过 50 MB')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) invalid('参考图 base64 不合法')
  const bytes = Buffer.from(encoded, 'base64')
  if (!bytes.length || bytes.byteLength > MAX_REFERENCE_BYTES) invalid('参考图为空或超过 50 MB')
  if (bytes.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) invalid('参考图 base64 不合法')
  if (!matchesImageMime(bytes, reference.mimeType)) invalid('参考图内容与 mimeType 不一致')
  const copy = Uint8Array.from(bytes)
  return {
    bytes: copy.byteLength,
    source: {
      name: reference.name,
      type: reference.mimeType,
      arrayBuffer: async () => copy.buffer,
    },
  }
}

function matchesImageMime(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  }
  if (mimeType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
}

function invalid(message: string): never {
  throw new HarnessToolError('invalid_arguments', message)
}

/** 只保留显式传入的字段，避免 undefined 覆盖库内配置。 */
function definedFields<T extends object>(value: T | undefined): Partial<T> {
  if (!value) return {}
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Partial<T>
}
