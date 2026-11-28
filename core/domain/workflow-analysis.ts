import type {
  CustomWorkflow,
  CustomWorkflowNode,
  SkillParamField,
  SkillPromptSlot,
  SkillWorkflowAnalysis,
  SkillWorkflowSection,
} from '@spaceforge/harness-domain'
import { ratioOptions } from './config'

export type WorkflowImportErrorCode =
  | 'invalid-json'
  | 'ui-format'
  | 'invalid-format'
  | 'no-output'
  | 'no-prompt'

export class WorkflowImportError extends Error {
  readonly code: WorkflowImportErrorCode

  constructor(code: WorkflowImportErrorCode) {
    super(code)
    this.name = 'WorkflowImportError'
    this.code = code
  }
}

export interface ParsedSkillWorkflow {
  workflow: CustomWorkflow
  analysis: SkillWorkflowAnalysis
}

const MAX_TRACE_DEPTH = 12
const TEXT_KEYS = ['text', 'positive_prompt', 'negative_prompt', 'prompt'] as const
const SAMPLER_ROLES = ['positive', 'negative'] as const

const NUMBER_PARAMS: Record<string, { min?: number; max?: number; step?: number }> = {
  seed: { min: 0, step: 1 },
  steps: { min: 1, max: 150, step: 1 },
  cfg: { min: 0, max: 30, step: 0.5 },
  denoise: { min: 0, max: 1, step: 0.05 },
  width: { min: 64, max: 4096, step: 8 },
  height: { min: 64, max: 4096, step: 8 },
  batch_size: { min: 1, max: 16, step: 1 },
  megapixels: { min: 0.1, max: 4, step: 0.1 },
  strength_model: { min: 0, max: 2, step: 0.05 },
  strength_clip: { min: 0, max: 2, step: 0.05 },
  stop_at_clip_layer: { step: 1 },
  start_at_step: { step: 1 },
  end_at_step: { step: 1 },
}

const TEXT_PARAM_SUGGESTIONS: Record<string, string[]> = {
  sampler_name: [
    'euler',
    'euler_ancestral',
    'dpmpp_2m',
    'dpmpp_2m_sde',
    'dpmpp_3m_sde',
    'ddim',
    'heun',
    'lms',
    'uni_pc',
  ],
  scheduler: ['simple', 'normal', 'karras', 'exponential', 'sgm_uniform', 'ddim_uniform', 'beta'],
  aspect_ratio: ratioOptions.map((item) => item.aspect),
}

const BOOLEAN_PARAMS = new Set(['switch', 'enabled'])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLink(value: unknown): value is [string, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    (typeof value[0] === 'string' || typeof value[0] === 'number') &&
    typeof value[1] === 'number'
  )
}

function nodeTitle(node: CustomWorkflowNode, nodeId: string) {
  return node._meta?.title?.trim() || node.class_type || nodeId
}

function isSamplerClass(className: string) {
  return /Sampler/.test(className) && !/Latent/.test(className)
}

function isSaveImageClass(className: string) {
  return className.includes('SaveImage')
}

function isPreviewImageClass(className: string) {
  return className.includes('PreviewImage') && !className.includes('SaveImage')
}

function isLoadImageClass(className: string) {
  return className.includes('LoadImage')
}

function normalizeWorkflow(raw: Record<string, unknown>): CustomWorkflow {
  if ('nodes' in raw && Array.isArray(raw.nodes)) throw new WorkflowImportError('ui-format')
  if ('links' in raw && Array.isArray(raw.links)) throw new WorkflowImportError('ui-format')
  const entries = Object.entries(raw)
  if (!entries.length) throw new WorkflowImportError('invalid-format')

  const workflow: CustomWorkflow = {}
  for (const [nodeId, value] of entries) {
    if (!isPlainObject(value)) throw new WorkflowImportError('invalid-format')
    const classType = value.class_type
    const inputs = value.inputs
    if (typeof classType !== 'string' || !classType.trim() || !isPlainObject(inputs)) {
      throw new WorkflowImportError('invalid-format')
    }
    const meta = isPlainObject(value._meta) ? value._meta : undefined
    const title = meta && typeof meta.title === 'string' ? meta.title : undefined
    workflow[nodeId] = {
      class_type: classType,
      inputs,
      ...(title ? { _meta: { title } } : {}),
    }
  }
  return workflow
}

function findPromptKey(node: CustomWorkflowNode): string | null {
  for (const key of TEXT_KEYS) {
    if (typeof node.inputs[key] === 'string') return key
  }
  return null
}

interface SlotCandidate {
  role: (typeof SAMPLER_ROLES)[number]
  nodeId: string
  inputKey: string
  source: string
  samplerNodeId?: string
}

function traceSlots(
  workflow: CustomWorkflow,
  samplerNodes: string[],
): { slots: SlotCandidate[]; sectionSlots: Map<string, string[]> } {
  const seen = new Set<string>()
  const slots: SlotCandidate[] = []
  const sectionSlots = new Map<string, string[]>()

  const trace = (
    originId: string,
    role: (typeof SAMPLER_ROLES)[number],
    source: string,
    samplerNodeId: string,
    owned: string[],
  ) => {
    const visited = new Set<string>()
    let frontier = [originId]
    for (let depth = 0; depth <= MAX_TRACE_DEPTH && frontier.length; depth += 1) {
      const next: string[] = []
      for (const nodeId of frontier) {
        if (visited.has(nodeId)) continue
        visited.add(nodeId)
        const node = workflow[nodeId]
        if (!node) continue
        const promptKey = findPromptKey(node)
        const slotId = `${nodeId}:${promptKey ?? ''}`
        if (promptKey) {
          if (!owned.includes(slotId)) owned.push(slotId)
          if (!seen.has(slotId)) {
            seen.add(slotId)
            slots.push({
              role,
              nodeId,
              inputKey: promptKey,
              source: `${source} · ${nodeTitle(node, nodeId)}`,
              samplerNodeId,
            })
          }
          continue
        }
        for (const input of Object.values(node.inputs)) {
          if (!isLink(input)) continue
          const upstreamId = String(input[0])
          if (!visited.has(upstreamId)) next.push(upstreamId)
        }
      }
      frontier = next
    }
  }

  for (const samplerId of samplerNodes) {
    const sampler = workflow[samplerId]
    if (!sampler) continue
    const source = nodeTitle(sampler, samplerId)
    const owned: string[] = []
    sectionSlots.set(samplerId, owned)
    for (const role of SAMPLER_ROLES) {
      const link = sampler.inputs[role]
      if (isLink(link)) trace(String(link[0]), role, source, samplerId, owned)
    }
  }

  // 未被采样器连线覆盖的文本节点：negative_prompt 归负向，其余归正向兜底。
  const fallbackSamplerId = samplerNodes[0]
  for (const [nodeId, node] of Object.entries(workflow)) {
    const promptKey = findPromptKey(node)
    if (!promptKey) continue
    const slotId = `${nodeId}:${promptKey}`
    if (seen.has(slotId)) continue
    seen.add(slotId)
    slots.push({
      role: promptKey === 'negative_prompt' ? 'negative' : 'positive',
      nodeId,
      inputKey: promptKey,
      source: nodeTitle(node, nodeId),
      samplerNodeId: fallbackSamplerId,
    })
    if (fallbackSamplerId) sectionSlots.get(fallbackSamplerId)?.push(slotId)
  }
  return { slots, sectionSlots }
}

function collectParams(workflow: CustomWorkflow): SkillParamField[] {
  const params: SkillParamField[] = []
  for (const [nodeId, node] of Object.entries(workflow)) {
    const group = node._meta?.title?.trim() || node.class_type
    for (const [inputKey, value] of Object.entries(node.inputs)) {
      if (isLink(value)) continue
      const id = `${nodeId}:${inputKey}`
      const numeric = NUMBER_PARAMS[inputKey]
      if (numeric && typeof value === 'number' && Number.isFinite(value)) {
        params.push({
          id,
          nodeId,
          inputKey,
          kind: 'number',
          label: inputKey,
          group,
          value,
          ...numeric,
        })
        continue
      }
      if (inputKey in TEXT_PARAM_SUGGESTIONS || inputKey === 'ckpt_name' || inputKey === 'lora_name') {
        if (typeof value !== 'string') continue
        params.push({
          id,
          nodeId,
          inputKey,
          kind: 'text',
          label: inputKey,
          group,
          value,
          ...(TEXT_PARAM_SUGGESTIONS[inputKey] ? { suggestions: TEXT_PARAM_SUGGESTIONS[inputKey] } : {}),
        })
        continue
      }
      if (BOOLEAN_PARAMS.has(inputKey) && typeof value === 'boolean') {
        params.push({ id, nodeId, inputKey, kind: 'boolean', label: inputKey, group, value })
        continue
      }
      if (inputKey === 'image' && isLoadImageClass(node.class_type) && typeof value === 'string') {
        params.push({ id, nodeId, inputKey, kind: 'image', label: inputKey, group, value })
      }
    }
  }
  return params
}

export function parseSkillWorkflow(content: string, fileName: string): ParsedSkillWorkflow {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch {
    throw new WorkflowImportError('invalid-json')
  }
  if (!isPlainObject(raw)) throw new WorkflowImportError('invalid-format')

  const workflow = normalizeWorkflow(raw)
  const entries = Object.entries(workflow)

  const saveNodes = entries.filter(([, node]) => isSaveImageClass(node.class_type)).map(([id]) => id)
  const previewNodes = entries.filter(([, node]) => isPreviewImageClass(node.class_type)).map(([id]) => id)
  const outputNodes = saveNodes.length ? saveNodes : previewNodes
  if (!outputNodes.length) throw new WorkflowImportError('no-output')

  const samplerNodes = entries.filter(([, node]) => isSamplerClass(node.class_type)).map(([id]) => id)
  const { slots: candidates, sectionSlots } = traceSlots(workflow, samplerNodes)
  const slots: SkillPromptSlot[] = candidates.map((item) => {
    const node = workflow[item.nodeId]!
    const fallback = node.inputs[item.inputKey]
    return {
      id: `${item.nodeId}:${item.inputKey}`,
      nodeId: item.nodeId,
      inputKey: item.inputKey,
      role: item.role,
      label: item.source,
      defaultValue: typeof fallback === 'string' ? fallback : '',
      source: item.source,
      samplerNodeId: item.samplerNodeId,
    }
  })
  const positive = slots.find((slot) => slot.role === 'positive')
  if (!positive) throw new WorkflowImportError('no-prompt')
  const negative = slots.find((slot) => slot.role === 'negative')

  const imageNode = entries.find(
    ([, node]) => isLoadImageClass(node.class_type) && typeof node.inputs.image === 'string',
  )

  const params = collectParams(workflow)
  const sections: SkillWorkflowSection[] = samplerNodes.map((id) => {
    const node = workflow[id]!
    return {
      id,
      title: nodeTitle(node, id),
      slotIds: sectionSlots.get(id) ?? [],
      paramIds: params.filter((param) => param.nodeId === id).map((param) => param.id),
    }
  })

  const analysis: SkillWorkflowAnalysis = {
    nodeCount: entries.length,
    outputNodes,
    samplerNodes,
    slots,
    params,
    sections,
    primaryPositiveSlotId: positive.id,
    primaryNegativeSlotId: negative?.id ?? null,
    imageInputId: imageNode?.[0] ?? null,
    importedFileName: fileName,
    importedAt: Date.now(),
  }
  return { workflow, analysis }
}

export function skillDefaultsFromAnalysis(analysis: SkillWorkflowAnalysis): {
  slotDefaults: Record<string, string>
  paramDefaults: Record<string, number | string | boolean>
} {
  return {
    slotDefaults: Object.fromEntries(analysis.slots.map((slot) => [slot.id, slot.defaultValue])),
    paramDefaults: Object.fromEntries(analysis.params.map((param) => [param.id, param.value])),
  }
}
