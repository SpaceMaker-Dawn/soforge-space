import { skillToolId } from '@desktop/shared/workspace'
import type { AgentInputHints, AgentRunInputMode } from '@desktop/shared/ipc'
import {
  BUILTIN_DEFAULT_MODE,
  COMPOSER_MODES,
  applyComposerMode,
  chainableComposerModeIds,
  composerDirectModeId,
  composerCanonicalMode,
  composerImportMode,
  composerInstructionMode,
  composerModeOf,
  composerRunPayload,
  composerSubmitPlan,
  composerSubmitWireMode,
  composerWireMode,
  defaultableComposerModes,
  selectableComposerModes,
  type AgentFormMode,
  type ComposerModeDescriptor,
  type ComposerModeId,
  type ComposerModeSwitch,
  type ComposerModeUndo,
  type ComposerPayloadField,
} from './composerModes'
import { readWorkspaceDefaultMode, resolveEffectiveMode } from '@/services/agent-context-prefs'

/**
 * 1089：输入框「模式」的唯一状态模型；1094 会话态可扩展轮把形态轴的全部语义收进
 * `composerModes.ts` 的注册表，本文件退化为**门面**——对外签名不变，内部一律读表。
 *
 * 模式是输入框归属的唯一开关（不是「模式 × 是否选智能体」的二维状态）：
 * - `analyze` / `create`：本框归属某个智能体，走 `agents:run`；
 * - `minimal`：本框不归属任何智能体，走 `harness:invoke` 直调基础工具。
 *
 * 1093 I-06：档位轴取消后「极简档」退场——`minimal` 不再是用户可见形态，
 * 只作为**无智能体直调链的内部标记**保留（提交/重放的派发快照，见下）。
 * 用户可选形态与图标、词条键、载荷字段、空值文案全部由注册表决定（`selectable` / `icon` /
 * `labelKey` / `payloadField` / `requiresPayload`），本文件不再点名枚举成员。
 *
 * `minimal` **只存在于渲染层运行上下文**——不进协议（`AgentRunInputMode` 由
 * `AGENT_RUN_MODES` 元组派生）、不进领域、不进宿主，也不得发往 `agents:run`
 * （表里那一行的 `runsAgent: false` 就是这条禁制的载体）。
 */
export type ComposerInputForm = ComposerModeId

/** 智能体形态（发往 `agents:run` 的合法值）= 协议元组派生，唯一增员点在协议侧 */
export type { AgentFormMode }

/** 注册表行与工具函数按原名对外可复用（组件只读表，不再自带第二份枚举） */
export {
  BUILTIN_DEFAULT_MODE,
  COMPOSER_MODES as COMPOSER_MODE_TABLE,
  applyComposerMode,
  chainableComposerModeIds,
  composerDirectModeId,
  composerImportMode,
  composerInstructionMode,
  composerModeOf,
  composerRunPayload,
  composerSubmitPlan,
  composerSubmitWireMode,
  composerWireMode,
  defaultableComposerModes,
  selectableComposerModes,
  type ComposerModeDescriptor,
  type ComposerModeSwitch,
  type ComposerModeUndo,
  type ComposerPayloadField,
}

/** 选择器全集：注册表 `selectable` 项按 `order` 排（帧 20 ① 第 5 步：派生后加形态不必动本文件） */
export const COMPOSER_INPUT_FORMS: readonly AgentFormMode[] = selectableComposerModes().map(
  (item) => item.id as AgentFormMode,
)

/** 图标沿用输入框既有 sprite，不新增图标资源（值由表里 `icon` 列派生） */
export const COMPOSER_RUN_MODE_ICONS: Record<AgentFormMode, string> = Object.fromEntries(
  COMPOSER_MODES.filter(
    (item): item is ComposerModeDescriptor & { icon: string } => item.runsAgent && Boolean(item.icon),
  ).map((item) => [item.id, item.icon]),
) as Record<AgentFormMode, string>

/** 词条键一律取自表（帧 16 ①：拼串等于新形态必须补函数分支） */
export function composerModeLabelKey(mode: AgentFormMode): string {
  return composerModeOf(mode)?.labelKey ?? BUILTIN_DEFAULT_LABEL_KEY
}

export function composerModeHintKey(mode: AgentFormMode): string {
  return composerModeOf(mode)?.hintKey ?? BUILTIN_DEFAULT_HINT_KEY
}

/** 内置默认形态的词条键——只在表里查不到该形态时兜底，避免菜单露原始键名 */
const BUILTIN_DEFAULT_ROW = composerModeOf(BUILTIN_DEFAULT_MODE)
const BUILTIN_DEFAULT_LABEL_KEY = BUILTIN_DEFAULT_ROW?.labelKey ?? 'agents.form.create'
const BUILTIN_DEFAULT_HINT_KEY = BUILTIN_DEFAULT_ROW?.hintKey ?? 'agents.formHint.create'

/**
 * 历史别名归一化：实现只有注册表里的 `normalizesTo` 一列（本函数是它的读侧包装），
 * `hydrateAgentMode` 是它在**水合面**的兜底包装；宿主 `agents:run` 边界另有一处改写
 * （`host/src/main/bindings/ipc/agent-ipc.ts` 的 `normalizeRunInput`）。
 * `extract` 读回即视作 `analyze`；`minimal` 与未知值返回 null，由调用方按「未记忆」处理。
 */
export function normalizeInputForm(value: unknown): AgentFormMode | null {
  return composerCanonicalMode(value)
}

/**
 * 水合历史会话卡片时的归一化：库内值不改写，只影响内存态展示。
 * 1094 会话态可扩展轮（Q-18 已拍）：未知历史值的兜底从「恒为分析形态」改为
 * **该工作区的生效默认值**——与水合面之外的默认值口径统一（帧 17 末段：两处兜底口径不同是现存不一致）。
 */
export function hydrateAgentMode(
  value: AgentRunInputMode | string,
  workspaceId?: string | null,
): AgentFormMode {
  return normalizeInputForm(value) ?? defaultComposerMode(workspaceId)
}

/**
 * 默认会话态（帧 17 已拍的四层链，取数入口收在 `resolveEffectiveMode`，本函数只看「新建/重置」这一层）：
 * 工作区用户层 `ws.<workspaceId>.defaultMode` > 内置层 `BUILTIN_DEFAULT_MODE`（已拍 `create`）
 * > 注册表首项。值失效（形态已退役）按 `normalizesTo` 降级、不抛错、不改写已存值。
 * 帧 20 ① 第 5 步之后：**加形态不必动这里**。
 */
export function defaultComposerMode(workspaceId?: string | null): AgentFormMode {
  return resolveEffectiveMode(null, workspaceId ?? null).mode
}

/** 工作区层是否显式配过默认值（设置面板的「来源」徽章读它） */
export function hasWorkspaceDefaultMode(workspaceId: string | null | undefined): boolean {
  return readWorkspaceDefaultMode(workspaceId) !== null
}

export interface ComposerModePlan {
  /** 立即可落地的形态；null 表示等智能体选定后再落（Q-04=A） */
  mode: AgentFormMode | null
  /** 分析/创作但尚无智能体：唤起现有 `/` 智能体面板，选择后生效 */
  openAgentPalette: boolean
  /** 面板选定智能体后要落的形态 */
  pendingAgentMode: AgentFormMode | null
}

/**
 * 形态转移表：无智能体时选分析/创作需先补一次智能体选择。
 *
 * 1094 Q-03 后 `/` 面板整块退场，本表在生产链路已无调用点（形态改由「导入章节文本」写入）；
 * 按帧 11 的连带处置「不删」保留为 1089 Q-04=A 的可测契约，删除须与历史文档锚点同批处理。
 * 1094 会话态可扩展轮（帧 19 ③ 已拍两轴正交）：座位轴的任何动作**不再写会话态轴**，本表表达的
 * 正是那条被禁的跨轴写——因此它只剩契约价值（`minimal-mode-gate.test.ts` 的符号反向锁与
 * `composer-mode.test.ts` 的转移表用例），不得接回生产；按用户「不要静默删」的口径原地保留并登记。
 */
export function planComposerMode(next: AgentFormMode, hasAgent: boolean): ComposerModePlan {
  if (hasAgent) return { mode: next, openAgentPalette: false, pendingAgentMode: null }
  return { mode: null, openAgentPalette: true, pendingAgentMode: next }
}

/** 面板选定智能体后落形态：优先用待落值，否则保持当前形态。1094 起同 `planComposerMode` 保留不删。 */
export function agentModeAfterPick(
  pending: AgentFormMode | null,
  current: AgentFormMode,
): AgentFormMode {
  return pending ?? current
}

/**
 * 本框归属智能体时形态必为可发往 `agents:run` 的值；此处只做类型收敛。
 * 1094 会话态可扩展轮（帧 20 ① 第 5 步）：查不到对应行、或该行 `runsAgent: false` 时的兜底
 * 从「恒为 analyze」改为**内置默认层**——写死 analyze 等于在本文件留第二处形态事实源，
 * 加会话态时这里会成为漏改点。返回类型仍是 `AgentFormMode`，不放宽调用点。
 */
export function agentFormOf(mode: ComposerInputForm): AgentFormMode {
  return composerCanonicalMode(mode) ?? BUILTIN_DEFAULT_MODE
}

/**
 * 无智能体直调链的形态标记（1094 帧 20 ① 第 5 步：值由表里 `runsAgent: false` 那一行回答，
 * 视图与重放面不再各写一枚 `'minimal'` 字面量）。表自检保证这种行有且仅有一枚；
 * 万一表被改坏到查不到，退回内置默认层——那是一条 `runsAgent: true` 的链，
 * `isDispatchReleasable` 即断开，宁可落一张不放行的卡，也不给直调开门。
 */
export function directDispatchMode(): ComposerInputForm {
  return composerDirectModeId() ?? BUILTIN_DEFAULT_MODE
}

/**
 * 模式名一律取自六语词条（Q-02：界面全量叫「分析模式」），键由表给。
 * 预设自带的 `inputHints.*Label` 是「粘贴商品资料」这类输入位描述，不是模式名，
 * 因此不再作为芯片文案；字段按「只增」保留，读取顺序见 `composerModePlaceholder`。
 */
export function composerModeName(mode: AgentFormMode, t: (key: string) => string): string {
  return t(composerModeLabelKey(mode))
}

/** 表里某形态的菜单/下拉一行说明（帧 17 的统一切换入口与设置下拉同源） */
export function composerModeHint(mode: AgentFormMode, t: (key: string) => string): string {
  return t(composerModeHintKey(mode))
}

export function composerModePlaceholder(
  mode: ComposerInputForm,
  hints: AgentInputHints | undefined,
  t: (key: string) => string,
): string {
  const row = composerModeOf(mode)
  if (!row) return t(BUILTIN_DEFAULT_ROW?.placeholderKey ?? 'agents.input.instructionPlaceholder')
  // 预设覆盖文案按表里的字段顺序回退读（历史 `extract*` 字段位仍在链上），最后落六语词条
  for (const field of row.placeholderHints ?? []) {
    const value = hints?.[field]
    if (typeof value === 'string' && value) return value
  }
  return t(row.placeholderKey)
}

export function composerModeEmptyError(
  mode: AgentFormMode,
  hints: AgentInputHints | undefined,
  t: (key: string) => string,
): string {
  const row = composerModeOf(mode)
  for (const field of row?.emptyErrorHints ?? []) {
    const value = hints?.[field]
    if (typeof value === 'string' && value) return value
  }
  return t(row?.emptyErrorKey ?? BUILTIN_DEFAULT_ROW?.emptyErrorKey ?? 'agents.error.needInstruction')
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

/** 环 2：智能体归属。表里 `runsAgent: false` 的形态按定义无智能体；其余缺 presetId 即链路断开。 */
function dispatchAgentId(mode: ComposerInputForm, agentId?: string | null): string | null {
  if (!composerModeOf(mode)?.runsAgent) return null
  const value = typeof agentId === 'string' ? agentId.trim() : ''
  return value || null
}

/** 环 3：技能。可见集由形态决定（`runsAgent`），越界与未注册都返回 null（fail closed）。 */
function dispatchSkillId(mode: ComposerInputForm, skillId?: string | null, replay = false): string | null {
  const value = typeof skillId === 'string' ? skillId.trim() : ''
  if (!value) return null
  // 重放面放宽的只是「直调链的技能白名单」这一条，未注册技能仍然在同一环断开
  if (!replay && !composerModeOf(mode)?.runsAgent && !isMinimalSkillId(value)) return null
  return skillToolId(value) ? value : null
}


/**
 * 链是否已经走到工具（环 1–4 全通）。与 `mayInvoke` 的差别只有一项：不含 `confirmed`。
 * 第四批（O-P）后重放也要先落确认卡，落卡时 `confirmed` 恒为 false、`mayInvoke` 还不能作数，
 * 故用本函数自检「确认后是否放得行」，避免落一张永远点不动的死卡。
 */
export function isDispatchReleasable(plan: ComposerDispatchPlan): boolean {
  const row = composerModeOf(plan.mode)
  // 表里查不到的形态一律 fail closed：不能因为「读不到 runsAgent」就当作直调链放行
  if (!row) return false
  return (
    !row.runsAgent &&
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
    mode: directDispatchMode(),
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

/**
 * 1096 第 3 轮 N3-01（P2）：冷重载首帧的工作区默认补算口径。**唯一取数入口仍是上面那四层链**，
 * 本函数只回答一件事——「水合到位后这次重算该不该发生」：
 * - 工作区还没水合（null/undefined）→ 不猜，返回 null，等下一次水合到位；
 * - 用户在本视图里手选过形态（`touched`）→ 让位，绝不覆写；
 * - 会话行已记账（链落在 `session` 层）→ 会话态优先于工作区默认，让位；
 * - 其余情况按链重算，值没变也返回 null（免得视图白做一次 setState）。
 * 返回 null = 「保持现状」，视图层不需要点名任何形态字面量。
 */
export function hydratedComposerMode(
  workspaceId: string | null | undefined,
  sessionId: string | null | undefined,
  current: AgentFormMode,
  touched: boolean,
): AgentFormMode | null {
  if (!workspaceId || touched) return null
  const resolved = resolveEffectiveMode(sessionId ?? null, workspaceId)
  if (resolved.source === 'session') return null
  return resolved.mode === current ? null : resolved.mode
}
