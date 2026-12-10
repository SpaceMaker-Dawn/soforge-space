import archiveTemplate from '../templates/qwen-image-2.1-character.json' with { type: 'json' }
import editTemplate from '../templates/qwen-image-2.1-edit.json' with { type: 'json' }
import t2iTemplate from '../templates/qwen-image-2.1-t2i.json' with { type: 'json' }
import { clampCount, clampNumber, resolveSeed } from './generation.ts'
import { IMAGE_TOOL_IDS, type ImageToolId } from '@soforge/harness-tool'
import { isBuiltinSkillId, skillToolId } from '@soforge/harness-skill'
import { archiveImageRatios, skillDefaultsOf, ratioOptionOf, resolutionSize } from './config.ts'
import { archiveStageSeeds, composeArchiveStagePrompt, normalizeSkillSampling } from './archive.ts'
import type {
  ArchiveSheetStage,
  ArchiveStage,
  ArchiveStagePromptOverride,
  ArchiveStageSampling,
  SkillGenerationConfig,
  CustomSkillRecord,
  GenerationRequest,
  RatioOption,
  SkillParamField,
  WorkflowStage,
  WorkspaceImageLabel,
  SkillId,
} from '@soforge/harness-domain'

interface ComfyNode {
  class_type: string
  inputs: Record<string, unknown>
}

export type ComfyWorkflow = Record<string, ComfyNode>

export type WorkflowTranslator = (key: string, params?: Record<string, unknown>) => string

class WorkflowPlanningError extends Error {
  readonly key: string
  readonly params: Record<string, unknown> | undefined

  constructor(key: string, params: Record<string, unknown> | undefined, message: string) {
    super(message)
    this.name = 'WorkflowPlanningError'
    this.key = key
    this.params = params
  }
}

function localizedError(error: unknown, translate?: WorkflowTranslator): Error {
  if (error instanceof WorkflowPlanningError && translate) {
    return new Error(translate(error.key, error.params))
  }
  return error instanceof Error ? error : new Error(String(error))
}

function withLocalizedErrors<T>(operation: () => T, translate?: WorkflowTranslator): T {
  try {
    return operation()
  } catch (error) {
    throw localizedError(error, translate)
  }
}

export interface WorkflowMeta {
  seed: number
  steps: number
  cfg: string
  count: number
  ratio: string
  ratioCss: string
  resolution: string
  outputNodes: string[]
  progressNodes: Record<string, [number, number]>
  progressLabels: Record<string, WorkflowStage>
  labels: WorkspaceImageLabel[]
  imageRatios: string[]
}

export interface PreparedWorkflow {
  meta: WorkflowMeta
  build: (referenceNames?: string[], runId?: string) => ComfyWorkflow
}

/**
 * 静态工作流模板标识（1090 I-05 第五环的取值轴）。
 *
 * 字面量与内置技能 id 重叠，但**不同义**：`SkillId` 是「用户调了哪个技能」（= `string`，含
 * `custom-*`），`WorkflowTemplateId` 是「本地图编译到哪张 ComfyUI 图」。现状把两者当一根轴用
 * （拿 `request.mode` 直接索引模板表），键之所以查得到全靠 skillId 与模板名恰好同字面量（方案评估 §5.3
 * 判定的伪实现）。自本批起取键链固定为：技能 → 工具（`skillToolId`，唯一映射）→ 模板（下表）。
 */
export type WorkflowTemplateId = 't2i' | 'edit' | 'archive'

/** 单段模板（无三阶段编排）；`archive` 的采样器/隐层节点另有 `archiveStages` 一张表，不在单段取键域内。 */
type SingleStageTemplateId = Exclude<WorkflowTemplateId, 'archive'>

/** 单段模板对应的能力工具：`skillSamplingDefaults` / `applySingleStageConfig` 的对外取键域。 */
export type SingleStageToolId = typeof IMAGE_TOOL_IDS.t2i | typeof IMAGE_TOOL_IDS.edit

/**
 * 工具 → 静态工作流模板（AC-21：**全仓唯一定义处**，四条键必须齐备、不允许缺键）。
 *
 * `image.custom` 的值是 `null`，含义是**显式「无静态模板」**——自定义技能的图由它自己的
 * `analysis` 节点表决定（`buildCustomGraph`），不是「没写」。工具层在此只**声明**用哪张图，
 * 不持有编译器：把声明变成图仍然只有 `prepareWorkflow` 一个入口（1087 I-05 不变量）。
 */
export const TOOL_WORKFLOW_TEMPLATES: Record<ImageToolId, WorkflowTemplateId | null> = {
  [IMAGE_TOOL_IDS.t2i]: 't2i',
  [IMAGE_TOOL_IDS.edit]: 'edit',
  [IMAGE_TOOL_IDS.archive]: 'archive',
  [IMAGE_TOOL_IDS.custom]: null,
}

/**
 * 第五环取键（纯函数）：能力工具 + 变体键 → 静态模板标识，`null` = 该工具无静态模板。
 *
 * `variantKey` 是**技能身份**：内置工具传 `null`，自定义技能传它自己的 `skillId`（实施方案 §5.3
 * 风险条）。本批一工具一份静态模板，变体不参与选表，只用于把「无静态模板」归因到具体技能；
 * 按变体分叉取模板属批次 5 的入参化（方案 1）。
 *
 * 三条 fail closed（都不静默回落——回落正是本批要拆掉的「靠字面量巧合对齐」）：
 * ① 工具 id 不在表里（编译期联合挡不住运行期脏值，`noUncheckedIndexedAccess` 未开）；
 * ② 无静态模板的工具却没带技能身份；③ 有静态模板的工具却带了变体键。
 */
export function resolveWorkflowTemplate(toolId: ImageToolId, variantKey: string | null): WorkflowTemplateId | null {
  if (!Object.hasOwn(TOOL_WORKFLOW_TEMPLATES, toolId)) {
    throw new Error(`能力工具 ${toolId} 未在 TOOL_WORKFLOW_TEMPLATES 登记（AC-21 不允许缺键）`)
  }
  const template = TOOL_WORKFLOW_TEMPLATES[toolId]
  if (template === null) {
    if (variantKey === null) throw new Error(`工具 ${toolId} 无静态模板，取键必须带技能身份 variantKey`)
    return null
  }
  if (variantKey !== null) throw new Error(`工具 ${toolId} 的静态模板 ${template} 不接受变体键 ${variantKey}`)
  return template
}

/** 静态分支的严格取键：拿到 `null`（无静态模板）说明调用方走错了分支，不替它猜一张图。 */
function requireStaticTemplate(toolId: ImageToolId, variantKey: string | null): WorkflowTemplateId {
  const template = resolveWorkflowTemplate(toolId, variantKey)
  if (template === null) throw new Error(`工具 ${toolId} 没有静态工作流模板，不能走模板构造分支`)
  return template
}

/** 单段工具的模板标识：`image.t2i` / `image.edit` 之外的工具一律 fail closed。 */
function singleStageTemplateOf(toolId: SingleStageToolId): SingleStageTemplateId {
  const template = resolveWorkflowTemplate(toolId, null)
  if (template !== 't2i' && template !== 'edit') {
    throw new Error(`工具 ${toolId} 的模板 ${template} 不是单段模板，取不到单段采样默认值`)
  }
  return template
}

const templates: Record<WorkflowTemplateId, ComfyWorkflow> = {
  t2i: t2iTemplate as unknown as ComfyWorkflow,
  edit: editTemplate as unknown as ComfyWorkflow,
  archive: archiveTemplate as unknown as ComfyWorkflow,
}

/** 模板对象读取：`templates` 的索引**只在此处**出现，其余取键点一律先过 `resolveWorkflowTemplate`。 */
function staticWorkflowOf(toolId: ImageToolId, variantKey: string | null): ComfyWorkflow {
  return templates[requireStaticTemplate(toolId, variantKey)]
}

function cloneWorkflow(toolId: ImageToolId, variantKey: string | null): ComfyWorkflow {
  return JSON.parse(JSON.stringify(staticWorkflowOf(toolId, variantKey))) as ComfyWorkflow
}

/**
 * 技能 → 工具 → 静态模板的桥（技能→工具的唯一映射在 `skillToolId`，这里不重抄一份）。
 *
 * 未知技能与 `image.custom` 都 fail closed：自定义技能没有静态模板，它的图由自己的
 * `analysis` 节点表生成（`buildCustomGraph`），`prepareWorkflow` 在进到这里之前就已分流。
 */
function templateOfSkill(skillId: SkillId): WorkflowTemplateId {
  const toolId = skillToolId(skillId)
  if (!toolId) throw new Error(`技能 ${skillId} 未绑定能力工具，第五环取不到工作流模板`)
  return requireStaticTemplate(toolId, isBuiltinSkillId(skillId) ? null : skillId)
}

function getNode(workflow: ComfyWorkflow, id: string): ComfyNode {
  const node = workflow[id]
  if (!node) throw new WorkflowPlanningError('workspace.errors.missingNode', { id }, `工作流缺少节点 ${id}`)
  return node
}

function setInput(workflow: ComfyWorkflow, id: string, key: string, value: unknown) {
  getNode(workflow, id).inputs[key] = value
}

function appendNegative(workflow: ComfyWorkflow, id: string, negative: string) {
  if (!negative) return
  const node = getNode(workflow, id)
  const base = typeof node.inputs.negative_prompt === 'string' ? node.inputs.negative_prompt.trim() : ''
  node.inputs.negative_prompt = base ? `${base}，${negative}` : negative
}

// 三视图 / 解构图的正向在 switch 的 on_false，负向在文本编码节点上。
const archiveStageNodes: Record<ArchiveSheetStage, { switchId: string; encoderId: string }> = {
  turnaround: { switchId: '539:514', encoderId: '539:510' },
  breakdown: { switchId: '569:484', encoderId: '569:474' },
}

// 三段各自的采样器：主视觉 / 三视图 / 解构图。
const archiveSamplerNodes: Record<ArchiveStage, string> = {
  main: '566:558',
  turnaround: '539:507',
  breakdown: '569:458',
}

// 三段各自的空 Latent：分辨率写在这里。主视觉的宽高指向分辨率选择器，另两段是字面值。
const archiveLatentNodes: Record<ArchiveStage, string> = {
  main: '566:556',
  turnaround: '539:505',
  breakdown: '569:456',
}

/**
 * 读模板里某个空 Latent 的实际输出尺寸。
 *
 * `width`/`height` 可能是指向 ResolutionSelector 的连线，那时要回查被连节点，
 * 用与 ComfyUI 相同的算法换算；字面值直接读。默认值因此只有模板一份，
 * 界面不维护第二份预设。
 */
function latentSize(workflow: ComfyWorkflow, latentNodeId: string): { width: number; height: number } {
  const inputs = getNode(workflow, latentNodeId).inputs
  if (typeof inputs.width === 'number' && typeof inputs.height === 'number') {
    return { width: inputs.width, height: inputs.height }
  }
  const link = Array.isArray(inputs.width) ? inputs.width[0] : Array.isArray(inputs.height) ? inputs.height[0] : null
  const selector = link === null ? undefined : workflow[String(link)]
  const aspect = typeof selector?.inputs.aspect_ratio === 'string' ? selector.inputs.aspect_ratio : '1:1'
  const match = aspect.match(/(\d+)\s*:\s*(\d+)/)
  const megapixels = typeof selector?.inputs.megapixels === 'number' ? selector.inputs.megapixels : 1
  const multiple = typeof selector?.inputs.multiple === 'number' ? selector.inputs.multiple : 8
  return match ? resolutionSize(`${match[1]}:${match[2]}`, megapixels, multiple) : resolutionSize('1:1')
}

/** 某一采样器节点的默认采样参数与同段的默认输出尺寸 */
function samplerDefaults(
  workflow: ComfyWorkflow,
  samplerNodeId: string,
  latentNodeId: string,
): SkillSamplingDefaults {
  const inputs = getNode(workflow, samplerNodeId).inputs
  const size = latentSize(workflow, latentNodeId)
  return {
    steps: typeof inputs.steps === 'number' ? inputs.steps : 40,
    cfg: typeof inputs.cfg === 'number' ? inputs.cfg : 5,
    denoise: typeof inputs.denoise === 'number' ? inputs.denoise : 1,
    sampler: typeof inputs.sampler_name === 'string' ? inputs.sampler_name : 'euler',
    scheduler: typeof inputs.scheduler === 'string' ? inputs.scheduler : 'simple',
    width: size.width,
    height: size.height,
  }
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

/** 高级面板与设置页的默认值直接读模板，避免在界面里维护第二份预设 */
export function archiveSamplingDefaults(): Record<ArchiveStage, SkillSamplingDefaults> {
  return {
    main: samplerDefaults(templates.archive, archiveSamplerNodes.main, archiveLatentNodes.main),
    turnaround: samplerDefaults(templates.archive, archiveSamplerNodes.turnaround, archiveLatentNodes.turnaround),
    breakdown: samplerDefaults(templates.archive, archiveSamplerNodes.breakdown, archiveLatentNodes.breakdown),
  }
}

// 单段模板的采样器与空 Latent：分辨率与采样参数写在这两个节点上。
// 1090 I-05：键轴换成模板轴（`SingleStageTemplateId` 自派生，不再重抄字面量）。
const singleStageNodes: Record<SingleStageTemplateId, { sampler: string; latent: string }> = {
  t2i: { sampler: '459:458', latent: '459:456' },
  edit: { sampler: '459:458', latent: '459:456' },
}

const EDIT_TEXT_ENCODER_NODE = '459:474'
const EDIT_IMAGE_BATCH_NODE = '459:485'

interface EditReferenceSlot {
  nodeId: string
  textInputKey: string
  batchInputKey: string
}

/** 桌面版 qwen_image_2_1_edit.json 中四个 LoadImage 与动态图片输入的对应关系。 */
const editReferenceSlots: readonly EditReferenceSlot[] = [
  { nodeId: '470', textInputKey: 'images.image_1', batchInputKey: 'images.image0' },
  // 按 BatchImagesNode 的 image0..image3 顺序排列，少于四张时仍保留连续槽位。
  { nodeId: '574', textInputKey: 'images.image_10', batchInputKey: 'images.image1' },
  { nodeId: '573', textInputKey: 'images.image_12', batchInputKey: 'images.image2' },
  { nodeId: '572', textInputKey: 'images.image_9', batchInputKey: 'images.image3' },
]

/**
 * 将上传后的 ComfyUI 图片名写入多参考图工作流。
 * 少于四个输入时移除未使用的 LoadImage 节点和动态图片槽位，保留单参考图兼容性。
 */
function applyEditReferenceImages(workflow: ComfyWorkflow, referenceNames: string[]) {
  if (referenceNames.length === 0) {
    throw new WorkflowPlanningError('workspace.errors.missingReference', undefined, '缺失参考图')
  }
  if (referenceNames.length > editReferenceSlots.length) {
    throw new WorkflowPlanningError(
      'workspace.errors.tooManyReferences',
      { max: editReferenceSlots.length },
      `参考图最多 ${editReferenceSlots.length} 张`,
    )
  }
  const textInputs = getNode(workflow, EDIT_TEXT_ENCODER_NODE).inputs
  const batchInputs = getNode(workflow, EDIT_IMAGE_BATCH_NODE).inputs
  for (const [index, slot] of editReferenceSlots.entries()) {
    const name = referenceNames[index]
    if (!name) {
      delete workflow[slot.nodeId]
      delete textInputs[slot.textInputKey]
      delete batchInputs[slot.batchInputKey]
      continue
    }
    setInput(workflow, slot.nodeId, 'image', name)
  }
}

/** 单段工具（文生图 / 参考图编辑）的默认采样参数，从它绑定的模板读出（与角色档案同一形状，设置页共用一套控件） */
export function skillSamplingDefaults(toolId: SingleStageToolId): SkillSamplingDefaults {
  const nodes = singleStageNodes[singleStageTemplateOf(toolId)]
  return samplerDefaults(staticWorkflowOf(toolId, null), nodes.sampler, nodes.latent)
}

function applyStageSampling(
  workflow: ComfyWorkflow,
  stage: ArchiveStage,
  sampling: ArchiveStageSampling | undefined,
) {
  const plan = normalizeSkillSampling(sampling)
  const nodeId = archiveSamplerNodes[stage]
  if (plan.steps !== undefined) setInput(workflow, nodeId, 'steps', plan.steps)
  if (plan.cfg !== undefined) setInput(workflow, nodeId, 'cfg', plan.cfg)
  if (plan.seed !== undefined) setInput(workflow, nodeId, 'seed', plan.seed)
  if (plan.sampler) setInput(workflow, nodeId, 'sampler_name', plan.sampler)
  if (plan.scheduler) setInput(workflow, nodeId, 'scheduler', plan.scheduler)
  if (plan.denoise !== undefined) setInput(workflow, nodeId, 'denoise', plan.denoise)
  // 覆盖宽高会把主视觉指向分辨率选择器的连线换成字面值，这是分段独立定尺寸的代价。
  if (plan.width !== undefined && plan.height !== undefined) {
    setInput(workflow, archiveLatentNodes[stage], 'width', plan.width)
    setInput(workflow, archiveLatentNodes[stage], 'height', plan.height)
  }
}

/**
 * 单段内置技能（文生图、参考图编辑）的生成配置。
 *
 * 采样器与调度器缺省写模板默认值，保持旧行为；降噪与分辨率只在用户显式设置时覆盖，
 * 分辨率覆盖同样会把 Latent 指向分辨率选择器的连线换成字面值。
 */
function applySingleStageConfig(
  workflow: ComfyWorkflow,
  toolId: SingleStageToolId,
  config: SkillGenerationConfig | undefined,
) {
  const nodes = singleStageNodes[singleStageTemplateOf(toolId)]
  const defaults = skillSamplingDefaults(toolId)
  const plan = normalizeSkillSampling(config)
  setInput(workflow, nodes.sampler, 'sampler_name', plan.sampler ?? defaults.sampler)
  setInput(workflow, nodes.sampler, 'scheduler', plan.scheduler ?? defaults.scheduler)
  if (plan.denoise !== undefined) setInput(workflow, nodes.sampler, 'denoise', plan.denoise)
  if (plan.width !== undefined && plan.height !== undefined) {
    setInput(workflow, nodes.latent, 'width', plan.width)
    setInput(workflow, nodes.latent, 'height', plan.height)
  }
}

/** 「查看内置」直接读模板，避免在界面里维护第二份默认提示词 */
export function archiveStageDefaults(stage: ArchiveSheetStage): { positive: string; negative: string } {  const { switchId, encoderId } = archiveStageNodes[stage]
  const positive = getNode(templates.archive, switchId).inputs.on_false
  const negative = getNode(templates.archive, encoderId).inputs.negative_prompt
  return {
    positive: typeof positive === 'string' ? positive : '',
    negative: typeof negative === 'string' ? negative : '',
  }
}

function applyStageOverride(
  workflow: ComfyWorkflow,
  stage: ArchiveSheetStage,
  override: ArchiveStagePromptOverride | undefined,
  sharedNegative: string,
) {
  const { switchId, encoderId } = archiveStageNodes[stage]
  const defaultPositive = String(getNode(workflow, switchId).inputs.on_false ?? '')
  const defaultNegative = String(getNode(workflow, encoderId).inputs.negative_prompt ?? '')
  const plan = composeArchiveStagePrompt(override, defaultPositive, defaultNegative, sharedNegative)
  if (plan.overridePositive) {
    setInput(workflow, switchId, 'switch', false)
    setInput(workflow, switchId, 'on_false', plan.positive)
  }
  setInput(workflow, encoderId, 'negative_prompt', plan.negative)
}

function ratioOption(request: GenerationRequest): RatioOption {
  return ratioOptionOf(request.ratio?.ratio)
}

function clampParamValue(field: SkillParamField, raw: unknown): number | string | boolean {
  if (field.kind === 'number') {
    const value = typeof raw === 'number' ? raw : Number.parseFloat(String(raw))
    if (!Number.isFinite(value)) return typeof field.value === 'number' ? field.value : 0
    const min = field.min ?? Number.NEGATIVE_INFINITY
    const max = field.max ?? Number.POSITIVE_INFINITY
    return Math.min(max, Math.max(min, value))
  }
  if (field.kind === 'boolean') return Boolean(raw)
  return String(raw ?? '')
}

function customParamValue(
  skill: CustomSkillRecord,
  request: GenerationRequest,
  field: SkillParamField,
): number | string | boolean {
  const override = request.customParams?.[field.id]
  if (override !== undefined) return clampParamValue(field, override)
  const stored = skill.paramDefaults[field.id]
  if (stored !== undefined) return clampParamValue(field, stored)
  return clampParamValue(field, field.value)
}

function customParamByKey(
  skill: CustomSkillRecord,
  request: GenerationRequest,
  inputKey: string,
): number | string | boolean | undefined {
  const field = skill.analysis.params.find((item) => item.inputKey === inputKey)
  return field ? customParamValue(skill, request, field) : undefined
}

function customRatio(
  skill: CustomSkillRecord,
  request: GenerationRequest,
): Pick<WorkflowMeta, 'ratio' | 'ratioCss' | 'resolution'> {
  const aspect = customParamByKey(skill, request, 'aspect_ratio')
  if (typeof aspect === 'string' && aspect.trim()) {
    const match = aspect.match(/(\d+)\s*:\s*(\d+)/)
    if (match) {
      return {
        ratio: `${match[1]}:${match[2]}`,
        ratioCss: `${match[1]} / ${match[2]}`,
        resolution: aspect,
      }
    }
    return { ratio: aspect, ratioCss: '1 / 1', resolution: aspect }
  }
  const width = customParamByKey(skill, request, 'width')
  const height = customParamByKey(skill, request, 'height')
  if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
    return { ratio: `${width}:${height}`, ratioCss: `${width} / ${height}`, resolution: `${width} × ${height}` }
  }
  return { ratio: 'CUSTOM', ratioCss: '1 / 1', resolution: '—' }
}

function resolveCustomMeta(request: GenerationRequest, skill: CustomSkillRecord): WorkflowMeta {
  const { analysis } = skill
  const batch = customParamByKey(skill, request, 'batch_size')
  const count = Math.min(16, Math.max(1, typeof batch === 'number' ? Math.round(batch) : 1))
  const stepsValue = customParamByKey(skill, request, 'steps')
  const steps = typeof stepsValue === 'number' ? Math.round(stepsValue) : 0
  const cfgValue = customParamByKey(skill, request, 'cfg')
  const cfg = typeof cfgValue === 'number' ? String(cfgValue) : '—'
  const seedValue = customParamByKey(skill, request, 'seed')
  const seed =
    typeof seedValue === 'number' && Number.isFinite(seedValue) && seedValue >= 0
      ? Math.min(seedValue, Number.MAX_SAFE_INTEGER - 2)
      : Math.floor(Math.random() * 1_000_000_000_000_000)
  const ratio = customRatio(skill, request)
  const nodes = analysis.samplerNodes.length ? analysis.samplerNodes : analysis.outputNodes
  const progressNodes: Record<string, [number, number]> = {}
  const progressLabels: Record<string, WorkflowStage> = {}
  nodes.forEach((nodeId, index) => {
    progressNodes[nodeId] = [(index * 100) / nodes.length, ((index + 1) * 100) / nodes.length]
    progressLabels[nodeId] = 'generate'
  })
  const labels: WorkspaceImageLabel[] = Array.from({ length: count }, (_, index) => ({
    kind: 'mode',
    mode: request.mode,
    index,
  }))
  return {
    seed,
    steps,
    cfg,
    count,
    ratio: ratio.ratio,
    ratioCss: ratio.ratioCss,
    resolution: ratio.resolution,
    outputNodes: analysis.outputNodes.length ? analysis.outputNodes : nodes,
    progressNodes,
    progressLabels,
    labels,
    imageRatios: Array.from({ length: count }, () => ratio.ratioCss),
  }
}

function buildCustomGraph(
  request: GenerationRequest,
  skill: CustomSkillRecord,
  referenceNames: string[] = [],
): ComfyWorkflow {
  const workflow = JSON.parse(JSON.stringify(skill.workflow)) as ComfyWorkflow
  const { analysis } = skill

  for (const slot of analysis.slots) {
    if (slot.id === analysis.primaryPositiveSlotId) continue
    const node = workflow[slot.nodeId]
    if (!node) continue
    const value = skill.slotDefaults[slot.id]
    if (typeof value === 'string') node.inputs[slot.inputKey] = value
  }

  const positive = analysis.slots.find((slot) => slot.id === analysis.primaryPositiveSlotId)
  if (positive && workflow[positive.nodeId]) {
    workflow[positive.nodeId]!.inputs[positive.inputKey] = request.prompt.trim()
  }

  const negative = analysis.slots.find((slot) => slot.id === analysis.primaryNegativeSlotId)
  if (negative && workflow[negative.nodeId] && request.negative.trim()) {
    const node = workflow[negative.nodeId]!
    const base = typeof node.inputs[negative.inputKey] === 'string' ? String(node.inputs[negative.inputKey]).trim() : ''
    node.inputs[negative.inputKey] = base ? `${base}，${request.negative.trim()}` : request.negative.trim()
  }

  for (const field of analysis.params) {
    const node = workflow[field.nodeId]
    if (!node) continue
    const value = customParamValue(skill, request, field)
    if (field.kind === 'number' && typeof value === 'number') node.inputs[field.inputKey] = value
    else if (field.kind === 'boolean' && typeof value === 'boolean') node.inputs[field.inputKey] = value
    else if (field.kind === 'text' && typeof value === 'string') node.inputs[field.inputKey] = value
    else if (field.kind === 'image' && typeof value === 'string' && value) node.inputs[field.inputKey] = value
  }

  const referenceName = referenceNames[0]
  if (referenceName && analysis.imageInputId && workflow[analysis.imageInputId]) {
    workflow[analysis.imageInputId]!.inputs.image = referenceName
  }
  return workflow
}

function resolveMeta(request: GenerationRequest): WorkflowMeta {
  // 1090 I-05 第五环：默认值与三段分支都按「技能 → 工具 → 静态模板」取键，不再把 request.mode
  // 当模板键（现状那两条词表靠同字面量巧合对齐，见 `TOOL_WORKFLOW_TEMPLATES`）。
  const template = templateOfSkill(request.mode)
  const config = skillDefaultsOf(template)
  const ratio = ratioOption(request)
  const seed = resolveSeed(request.seed)

  if (template === 'archive') {
    const labels: WorkspaceImageLabel[] = [
      { kind: 'stage', stage: 'main' },
      { kind: 'stage', stage: 'turnaround' },
      { kind: 'stage', stage: 'breakdown' },
    ]
    // 卡片上的步数、CFG 与尺寸按实际生效值展示：分段配置覆盖后不能再写死模板值。
    const defaults = archiveSamplingDefaults()
    const plans = {
      main: normalizeSkillSampling(request.stageSampling?.main),
      turnaround: normalizeSkillSampling(request.stageSampling?.turnaround),
      breakdown: normalizeSkillSampling(request.stageSampling?.breakdown),
    }
    const sizeOf = (stage: ArchiveStage) => {
      const plan = plans[stage]
      return plan.width !== undefined && plan.height !== undefined
        ? { width: plan.width, height: plan.height }
        : { width: defaults[stage].width, height: defaults[stage].height }
    }
    const mainSize = sizeOf('main')
    const sheetSize = sizeOf('turnaround')
    const sized = Object.values(plans).some((plan) => plan.width !== undefined)
    const stepOf = (stage: ArchiveStage) => plans[stage].steps ?? defaults[stage].steps
    const cfgOf = (stage: ArchiveStage) => plans[stage].cfg ?? defaults[stage].cfg
    return {
      seed,
      steps: stepOf('main'),
      cfg: `${cfgOf('main')} / ${cfgOf('turnaround')} / ${cfgOf('breakdown')}`,
      count: 3,
      // 「比例」保留工作流固定口径；实际像素由 resolution 与 imageRatios 反映。
      ratio: '9:16 + 16:9',
      ratioCss: `${mainSize.width} / ${mainSize.height}`,
      resolution: sized
        ? `${mainSize.width} × ${mainSize.height} · ${sheetSize.width} × ${sheetSize.height} × 2`
        : '9:16 · 16:9 × 2',
      outputNodes: ['565', '538', '571'],
      progressNodes: {
        '566:558': [0, 33.3],
        '539:507': [33.3, 66.6],
        '569:458': [66.6, 100],
      },
      progressLabels: {
        '566:558': 'main',
        '539:507': 'turnaround',
        '569:458': 'breakdown',
      },
      labels,
      imageRatios: sized
        ? [sizeOf('main'), sizeOf('turnaround'), sizeOf('breakdown')].map(
            (size) => `${size.width} / ${size.height}`,
          )
        : [...archiveImageRatios],
    }
  }

  const count = clampCount(request.count, config.defaultCount)
  const steps = Math.round(clampNumber(request.steps, Number.parseFloat(config.defaultSteps) || 40, 1, 150))
  const cfg = String(clampNumber(request.cfg, Number.parseFloat(config.defaultCfg) || 5, 0, 30))
  const samplerNode = '459:458'
  const labels: WorkspaceImageLabel[] = Array.from({ length: count }, (_, index) => ({
    kind: 'mode',
    mode: request.mode,
    index,
  }))
  // 技能配置固定了分辨率时，卡片按实际像素展示，不再回落到输入框所选的会话比例。
  const fixed = normalizeSkillSampling(request.skillConfig)
  const fixedSize =
    fixed.width !== undefined && fixed.height !== undefined
      ? { width: fixed.width, height: fixed.height }
      : null
  const imageRatioCss = fixedSize ? `${fixedSize.width} / ${fixedSize.height}` : ratio.css

  return {
    seed,
    steps,
    cfg,
    count,
    ratio: fixedSize ? `${fixedSize.width}:${fixedSize.height}` : ratio.ratio,
    ratioCss: imageRatioCss,
    resolution: fixedSize ? `${fixedSize.width} × ${fixedSize.height}` : ratio.res,
    outputNodes: ['461'],
    progressNodes: { [samplerNode]: [0, 100] },
    progressLabels: { [samplerNode]: 'generate' },
    labels,
    imageRatios: Array.from({ length: count }, () => imageRatioCss),
  }
}

function buildGraph(request: GenerationRequest, meta: WorkflowMeta, referenceNames: string[] = []) {
  if (request.mode === 't2i') {
    const workflow = cloneWorkflow(IMAGE_TOOL_IDS.t2i, null)
    setInput(workflow, '459:474', 'switch', false)
    setInput(workflow, '459:474', 'on_false', request.prompt)
    setInput(workflow, '13', 'aspect_ratio', ratioOption(request).aspect)
    setInput(workflow, '459:456', 'batch_size', meta.count)
    setInput(workflow, '459:458', 'seed', meta.seed)
    setInput(workflow, '459:458', 'steps', meta.steps)
    setInput(workflow, '459:458', 'cfg', Number(meta.cfg))
    applySingleStageConfig(workflow, IMAGE_TOOL_IDS.t2i, request.skillConfig)
    appendNegative(workflow, '459:452', request.negative)
    return workflow
  }

  if (request.mode === 'edit') {
    const workflow = cloneWorkflow(IMAGE_TOOL_IDS.edit, null)
    applyEditReferenceImages(workflow, referenceNames)
    setInput(workflow, '459:484', 'switch', false)
    setInput(workflow, '459:484', 'on_false', request.prompt)
    // 新模板没有 ResolutionSelector，仍让输入框比例生效；技能配置可在后面覆盖像素尺寸。
    const size = resolutionSize(ratioOption(request).ratio)
    setInput(workflow, '459:456', 'width', size.width)
    setInput(workflow, '459:456', 'height', size.height)
    setInput(workflow, '459:456', 'batch_size', meta.count)
    setInput(workflow, '459:458', 'seed', meta.seed)
    setInput(workflow, '459:458', 'steps', meta.steps)
    setInput(workflow, '459:458', 'cfg', Number(meta.cfg))
    applySingleStageConfig(workflow, IMAGE_TOOL_IDS.edit, request.skillConfig)
    appendNegative(workflow, '459:474', request.negative)
    return workflow
  }

  // 第一段主视觉固定用输入框提示词；第二、三段默认用内置模板，可被 stagePrompts 覆盖。
  const workflow = cloneWorkflow(IMAGE_TOOL_IDS.archive, null)
  const seeds = archiveStageSeeds(meta.seed)
  setInput(workflow, '566:562', 'switch', false)
  setInput(workflow, '566:562', 'on_false', request.prompt)
  setInput(workflow, '566:558', 'seed', seeds.main)
  setInput(workflow, '539:507', 'seed', seeds.turnaround)
  setInput(workflow, '569:458', 'seed', seeds.breakdown)
  applyStageSampling(workflow, 'main', request.stageSampling?.main)
  applyStageSampling(workflow, 'turnaround', request.stageSampling?.turnaround)
  applyStageSampling(workflow, 'breakdown', request.stageSampling?.breakdown)
  appendNegative(workflow, '566:553', request.negative)
  applyStageOverride(workflow, 'turnaround', request.stagePrompts?.turnaround, request.negative)
  applyStageOverride(workflow, 'breakdown', request.stagePrompts?.breakdown, request.negative)
  return workflow
}

/**
 * 1093 I-02：`prepareWorkflow` 的唯一调用点是 `harness-runtime` 的 `ToolExecutionPipeline`
 * guard 段——运行时不再直接调用编译器，「策略 → 审批 → 准备」的顺序由管道保证。
 */
export function prepareWorkflow(
  request: GenerationRequest,
  customSkills: CustomSkillRecord[] = [],
  translate?: WorkflowTranslator,
): PreparedWorkflow {
  return withLocalizedErrors(() => {
    if (!isBuiltinSkillId(request.mode)) {
      const skill = customSkills.find((item) => item.skillId === request.mode)
      if (!skill) throw new WorkflowPlanningError('workspace.errors.skillMissing', undefined, '技能不存在')
      const meta = resolveCustomMeta(request, skill)
      return {
        meta,
        build: (referenceNames, runId) => withLocalizedErrors(() => {
          const workflow = buildCustomGraph(request, skill, referenceNames)
          if (runId) {
            for (const nodeId of skill.analysis.samplerNodes) {
              const node = workflow[nodeId]
              if (node) node.inputs.spaceforge_run_id = runId
            }
          }
          return workflow
        }, translate),
      }
    }

    const meta = resolveMeta(request)
    return {
      meta,
      build: (referenceNames, runId) => withLocalizedErrors(() => {
        const workflow = buildGraph(request, meta, referenceNames)
        if (runId) {
          // ComfyUI 以节点输入签名做执行缓存，参数完全相同时会直接复用上次结果（表现为瞬间完成）；
          // 给采样节点挂一个执行期会被忽略的输入即可改变签名，让相同参数真正重跑采样。
          for (const nodeId of Object.keys(meta.progressNodes)) {
            getNode(workflow, nodeId).inputs.spaceforge_run_id = runId
          }
        }
        return workflow
      }, translate),
    }
  }, translate)
}
