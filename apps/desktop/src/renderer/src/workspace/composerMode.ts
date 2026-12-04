import { skillToolId } from '@desktop/shared/workspace'
import type { AgentInputHints, AgentRunInputMode } from '@desktop/shared/ipc'

/**
 * 1089：输入框「模式」的唯一状态模型。
 *
 * 模式是输入框归属的唯一开关（不是「模式 × 是否选智能体」的二维状态）：
 * - `analyze` / `create`：本框归属某个智能体，走 `agents:run`；
 * - `minimal`：本框不归属任何智能体，走 `harness:invoke` 直调基础工具。
 *
 * `minimal` **只存在于渲染层运行上下文**——不进协议（`AgentRunInputMode` 只有
 * `analyze | create | extract`）、不进领域、不进宿主，也不得发往 `agents:run`。
 */
export type ComposerInputForm = 'analyze' | 'create' | 'minimal'

/** 选择器三态的固定顺序：分析 / 创作 / 极简 */
export const COMPOSER_INPUT_FORMS: readonly ComposerInputForm[] = ['analyze', 'create', 'minimal']

/** 智能体形态（发往 `agents:run` 的合法值） */
export type AgentFormMode = Exclude<ComposerInputForm, 'minimal'>

/** 图标沿用输入框既有 sprite，不新增图标资源 */
export const COMPOSER_RUN_MODE_ICONS: Record<ComposerInputForm, string> = {
  analyze: 'i-eye',
  create: 'i-sparkles',
  minimal: 'i-ws-minus',
}

/** 词条键：`agents.form.*` 是输入形态名，`agents.formHint.*` 是下拉里的一行说明（1090 I-01 族 B 正名） */
export function composerModeLabelKey(mode: ComposerInputForm): string {
  return `agents.form.${mode}`
}

export function composerModeHintKey(mode: ComposerInputForm): string {
  return `agents.formHint.${mode}`
}

/**
 * 历史别名归一化：实现只有 `normalizeInputForm` 这一处（渲染层），`hydrateAgentMode` 是它在
 * 水合面上的兜底包装（未知历史值按分析形态展示，不再另判 `extract`）；宿主 `agents:run`
 * 边界另有一处改写（`host/src/main/bindings/ipc/agent-ipc.ts`）。
 * `extract` 读回即视作 `analyze`；未知值返回 null，由调用方按「未记忆」处理。
 */
export function normalizeInputForm(value: unknown): AgentFormMode | null {
  if (value === 'extract' || value === 'analyze') return 'analyze'
  if (value === 'create') return 'create'
  return null
}

/** 水合历史会话卡片时的归一化：库内值不改写，只影响内存态展示；未知历史值按分析形态展示。 */
export function hydrateAgentMode(value: AgentRunInputMode | string): AgentFormMode {
  return normalizeInputForm(value) ?? 'analyze'
}

/** Q-02：未选智能体时默认落在极简态；已选智能体时不可能停在极简。 */
export function defaultComposerMode(hasAgent: boolean): ComposerInputForm {
  return hasAgent ? 'analyze' : 'minimal'
}

export interface ComposerModePlan {
  /** 立即可落地的模式；null 表示等智能体选定后再落（Q-04=A） */
  mode: ComposerInputForm | null
  /** 切到极简要解除本框的智能体归属 */
  clearAgent: boolean
  /** 分析/创作但尚无智能体：唤起现有 `/` 智能体面板，选择后生效 */
  openAgentPalette: boolean
  /** 面板选定智能体后要落的形态 */
  pendingAgentMode: AgentFormMode | null
}

/** 三态互斥的转移表：无智能体时唯一合法态是极简，故分析/创作需先补一次智能体选择。 */
export function planComposerMode(next: ComposerInputForm, hasAgent: boolean): ComposerModePlan {
  if (next === 'minimal') {
    return { mode: 'minimal', clearAgent: hasAgent, openAgentPalette: false, pendingAgentMode: null }
  }
  if (hasAgent) {
    return { mode: next, clearAgent: false, openAgentPalette: false, pendingAgentMode: null }
  }
  return { mode: null, clearAgent: false, openAgentPalette: true, pendingAgentMode: next }
}

/** 面板选定智能体后落形态：优先用待落值，其次从极简进入时默认分析形态。 */
export function agentModeAfterPick(
  pending: AgentFormMode | null,
  current: ComposerInputForm,
): AgentFormMode {
  if (pending) return pending
  return current === 'create' ? 'create' : 'analyze'
}

/** 本框归属智能体时模式必为 analyze/create（极简态不带智能体）；此处只做类型收敛。 */
export function agentFormOf(mode: ComposerInputForm): AgentFormMode {
  return mode === 'create' ? 'create' : 'analyze'
}

/**
 * 模式名一律取自六语词条（Q-02：界面全量叫「分析模式」）。
 * 预设自带的 `inputHints.*Label` 是「粘贴商品资料」这类输入位描述，不是模式名，
 * 因此不再作为芯片文案；字段按「只增」保留，读取顺序见 `composerModePlaceholder`。
 */
export function composerModeName(mode: ComposerInputForm, t: (key: string) => string): string {
  return t(composerModeLabelKey(mode))
}

export function composerModePlaceholder(
  mode: ComposerInputForm,
  hints: AgentInputHints | undefined,
  t: (key: string) => string,
): string {
  if (mode === 'analyze') {
    return (
      hints?.analyzePlaceholder ??
      hints?.extractPlaceholder ??
      t('agents.input.chapterPlaceholder')
    )
  }
  return hints?.instructionPlaceholder ?? t('agents.input.instructionPlaceholder')
}

export function composerModeEmptyError(
  mode: AgentFormMode,
  hints: AgentInputHints | undefined,
  t: (key: string) => string,
): string {
  if (mode === 'analyze') {
    return hints?.analyzeEmptyError ?? hints?.extractEmptyError ?? t('agents.error.needChapter')
  }
  return t('agents.error.needInstruction')
}

/** 只有基础图像能力对极简态可见（Q-05：不含 `archive` 与自定义技能）。 */
export const MINIMAL_SKILL_IDS = ['t2i', 'edit'] as const

export type MinimalSkillId = (typeof MINIMAL_SKILL_IDS)[number]

export function isMinimalSkillId(id: string): boolean {
  return (MINIMAL_SKILL_IDS as readonly string[]).includes(id)
}

/**
 * 1089 第二批（O-B）：**「模式 → 智能体 → 技能 → 工具」的唯一决策链**。
 *
 * 无论哪种模式都按同一顺序解析，不允许任何一环被跳过：
 * - 环 1 模式：`analyze` / `create` 归属智能体，`minimal` 按定义不归属智能体；
 * - 环 2 智能体：分析/创作必须有 `presetId`，极简恒为 `null`；
 * - 环 3 技能：极简只开放 `MINIMAL_SKILL_IDS`（Q-05），其余模式沿用领域声明的内置技能
 *   与 `custom-*`；未注册技能在此 fail closed；
 * - 环 4 工具：`toolId` **只从 `skillId` 经领域唯一映射 `skillToolId()` 得到**（1087 I-04），
 *   渲染层不再写第二份映射表，也不存在「跳过技能直落工具」的入口。
 *
 * 出口判定 `mayInvoke` 只回答一件事：**本次是否允许触达 `harness:invoke`**。
 * 未确认（`confirmed !== true`）恒为 false；分析/创作走 `agents:run`，同样为 false。
 * 两条入口面由 `face` 标注：**提交面**（`resolveComposerDispatch` + `confirmComposerDispatch`）
 * 与**重放面**（`resolveReplayDispatch`，见下）。第四批（O-P）后，两条面都只能把请求送进
 * 确认卡，`harness:invoke` 的实际放行点全仓唯一（`settleDraftGeneration` 用
 * `confirmComposerDispatch(chain).mayInvoke` 复算），渲染层没有第二条通往生成的路径；
 * `minimal` 仍只是渲染层状态，本模块不出渲染层。
 */
export interface ComposerDispatchInput {
  mode: ComposerInputForm
  /** 本框归属的智能体；极简态传 null/缺省 */
  agentId?: string | null
  /** 输入框当前技能位（`GenerationRequest.mode`） */
  skillId?: string | null
  /** 确认卡是否已放行（Q-06：极简态必过卡） */
  confirmed?: boolean
  /** 入口面；缺省为提交面，重放面只放宽环 3 的极简白名单 */
  face?: ComposerDispatchFace
}

/** 链的入口面：提交（输入框）与重放（卡片「重新生成」），第四批后两者都要过确认卡 */
export type ComposerDispatchFace = 'submit' | 'replay'

export interface ComposerDispatchPlan {
  mode: ComposerInputForm
  agentId: string | null
  skillId: string | null
  /** 领域唯一映射的产物；链路断在环 3 之前时为 null */
  toolId: string | null
  /** 这条链是从哪一面解析出来的；确认复算必须沿同一条面（重放面环 3 更宽） */
  face: ComposerDispatchFace
  /** 提交/重放两条路径决定是否发起 `harness:invoke` 的唯一依据 */
  mayInvoke: boolean
}

/** 环 2：智能体归属。极简按定义无智能体；其余形态缺 presetId 即链路断开。 */
function dispatchAgentId(mode: ComposerInputForm, agentId?: string | null): string | null {
  if (mode === 'minimal') return null
  const value = typeof agentId === 'string' ? agentId.trim() : ''
  return value || null
}

/** 环 3：技能。可见集由模式决定，越界与未注册都返回 null（fail closed）。 */
function dispatchSkillId(mode: ComposerInputForm, skillId?: string | null, replay = false): string | null {
  const value = typeof skillId === 'string' ? skillId.trim() : ''
  if (!value) return null
  // 重放面放宽的只是「极简白名单」这一条，未注册技能仍然在同一环断开
  if (!replay && mode === 'minimal' && !isMinimalSkillId(value)) return null
  return skillToolId(value) ? value : null
}

/**
 * 链是否已经走到工具（环 1–4 全通）。与 `mayInvoke` 的差别只有一项：不含 `confirmed`。
 * 第四批（O-P）后重放也要先落确认卡，落卡时 `confirmed` 恒为 false、`mayInvoke` 还不能作数，
 * 故用本函数自检「确认后是否放得行」，避免落一张永远点不动的死卡。
 */
export function isDispatchReleasable(plan: ComposerDispatchPlan): boolean {
  return (
    plan.mode === 'minimal' &&
    plan.agentId === null &&
    plan.skillId !== null &&
    plan.toolId !== null
  )
}

export function resolveComposerDispatch(input: ComposerDispatchInput): ComposerDispatchPlan {
  const mode = input.mode
  const face: ComposerDispatchFace = input.face === 'replay' ? 'replay' : 'submit'
  const agentId = dispatchAgentId(mode, input.agentId)
  const skillId = dispatchSkillId(mode, input.skillId, face === 'replay')
  const toolId = skillId ? (skillToolId(skillId) ?? null) : null
  const skeleton: ComposerDispatchPlan = { mode, agentId, skillId, toolId, face, mayInvoke: false }
  return { ...skeleton, mayInvoke: isDispatchReleasable(skeleton) && input.confirmed === true }
}

/**
 * 确认卡放行：沿**入卡时解析出的同一条链、同一个入口面**只把 `confirmed` 翻成 true 复算，
 * 不重新读取输入框状态（草稿属于创建它的那条链）。链断过的这里仍然是 false。
 */
export function confirmComposerDispatch(plan: ComposerDispatchPlan): ComposerDispatchPlan {
  return resolveComposerDispatch({
    mode: plan.mode,
    agentId: plan.agentId,
    skillId: plan.skillId,
    face: plan.face,
    confirmed: true,
  })
}

/**
 * 1089 第三批（A1）：**重放（卡片「重新生成」）也走同一条链**，不再另开通往 `harness:invoke` 的门。
 *
 * 与提交面的差异只有两处，且都不是「跳过某一环」：
 * - 环 1/环 2：重放对象是**当时已确认过的工具直调请求**，按定义不归属任何智能体，
 *   故形态环取 `minimal` 的「无智能体」口径（`agentId` 恒 null），与当前芯片显示什么无关；
 * - 环 3：放宽为「技能已注册即可」——历史卡可能是 `archive` / `custom-*`，它们不该被
 *   极简白名单挡掉（Q-05 管的是**输入框可见集**，不是历史重放）；未注册技能仍在此断开。
 *
 * 1089 第四批（O-P，用户拍板「重生成也过确认卡」）：`confirmed` 取 **false**——
 * 重放与提交一样只能落确认卡，放行仍由 `confirmComposerDispatch` 在同一条链上复算，
 * 「重新生成」由一次点击变为两次点击（行为变更已写进需求清单与变更说明）。
 */
export interface ComposerReplayInput {
  /** 历史请求的技能位（`GenerationRequest.mode`） */
  skillId?: string | null
}

export function resolveReplayDispatch(input: ComposerReplayInput): ComposerDispatchPlan {
  return resolveComposerDispatch({
    mode: 'minimal',
    agentId: null,
    skillId: input.skillId,
    face: 'replay',
    confirmed: false,
  })
}

/**
 * 极简态把 1079 命中的现成预设并入出图串（与执行器「原样追加」同源）：
 * 正向用空行分隔、负向用中文逗号连接，负向再与用户已填负向合并。
 */
export function composeMinimalPrompt(text: string, presetPrompt: string): string {
  const body = text.trim()
  const preset = presetPrompt.trim()
  if (!preset) return body
  if (!body) return preset
  return `${body}\n\n${preset}`
}

export function composeMinimalNegative(userNegative: string, presetNegative: string): string {
  const user = userNegative.trim()
  const preset = presetNegative.trim()
  if (!preset) return user
  if (!user) return preset
  return `${user}，${preset}`
}
