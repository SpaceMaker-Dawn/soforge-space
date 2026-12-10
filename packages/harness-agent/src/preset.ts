import { skillToolId } from '@soforge/harness-skill'
import type {
  AgentPlanStepSummary,
  AgentPresetDescriptor,
  AgentRunInput, AgentRunPolicy,
  AgentRunStatus,
  AgentSkillBinding,
  AgentSkillResponsibility,
  AgentStepKind,
  AgentStepSnapshot,
  HarnessErrorCode, HarnessInvokeArguments,
  ModelSlot,
} from '@soforge/harness-protocol'

/**
 * 1070 智能体域：预设声明与执行器契约。
 *
 * 预设是纯数据（编译期常量，遵循插件装载模式）；执行器只解释数据，
 * 控制流由计划固定，LLM 只产出内容（AGENTS.md §2）。
 * 1093 I-06：档位轴取消后每个预设只有**一份计划**（`steps`）——不再按档分套、
 * 不再有档位取计划函数；能力面（技能作用域 / 工具白名单 / 技能绑定）由这份计划派生。
 */

/** LLM 文本步骤：模板渲染 → 网关补全 →（可选 JSON）解析为步骤输出 */
export interface AgentLlmStep {
  kind: 'llm'
  key: string
  title: string
  /** 系统提示（可选） */
  system?: string
  /** 用户指令模板，支持 {{input.x}} 与 {{steps.key.path}} 占位 */
  instruction: string
  /** 输出形态：text（默认）或 json（解析失败按步骤失败处理） */
  expect?: 'text' | 'json'
  /** 路径真值才执行，否则步骤 skipped（如 input.chapterText） */
  when?: string
  /** 失败不中止运行（运行终态按 partial 计） */
  optional?: boolean
  /** 失败重试次数（不含首次）；仅对可重试错误生效（超时/模型不可用/执行失败） */
  retries?: number
  /** 重试退避基数（毫秒，按已重试次数线性递增；默认 800） */
  backoffMs?: number
  /** 单步超时（毫秒）；超时按可重试失败处理 */
  timeoutMs?: number
}

/** 技能步骤：经既有技能运行链（逐次确认 + 审计 + 账号归属）生成产物 */
export interface AgentSkillStep {
  kind: 'skill'
  key: string
  title: string
  skillId: string
  /** 提示词来源路径（input/steps 下取字符串），缺失时回退 promptFallback */
  promptFrom?: string
  promptFallback?: string
  negativeFrom?: string
  count?: number
  ratio?: string
  /**
   * 1084：运行期解析比例（如 `steps.analyze.heroRatio`）。
   * 解析值必须在 `ratioOptions` 内才采用，否则回退 `ratio`——平台不同比例不同，
   * 但步骤仍是编译期常量，不允许预设按分支改控制流。
   */
  ratioFrom?: string
  /** 1084：`ratioFrom` 允许值白名单（由预设声明，避免执行器内置第二份比例表） */
  ratioOptions?: readonly string[]
  /** 参考图来源：先前技能步骤产物图（如 steps.portrait.images[0]） */
  referenceFrom?: string
  /**
   * 2026-12-02：该技能在本智能体里承担的职责。
   * 与 `descriptor.skillBindings` 同源（由 `skillBindingsOf` 汇总）。
   */
  responsibility?: AgentSkillResponsibility
  when?: string
  optional?: boolean
  /** 失败重试次数（不含首次）；仅对可重试错误生效（超时/引擎离线/执行失败） */
  retries?: number
  /** 重试退避基数（毫秒，按已重试次数线性递增；默认 800） */
  backoffMs?: number
  /** 单步超时（毫秒）；超时按可重试失败处理 */
  timeoutMs?: number
}

/** 人工确认门：执行到此暂停（运行状态 awaiting-confirmation），用户确认后继续，拒绝则终止 */
export interface AgentGateStep {
  kind: 'gate'
  key: string
  title: string
  /** 确认提示文案（运行弹窗展示，说明这一步在确认什么） */
  confirmText?: string
  /**
   * 1084：运行期解析确认文案（如 `steps.analyze.summary`），用于把识别出的
   * 平台/类目/图组方案带给用户；解析为空时回退 `confirmText`。
   */
  confirmTextFrom?: string
  /** 路径真值才需要确认，否则步骤 skipped */
  when?: string
}

/** 归档步骤：由执行器内置落地（运行与步骤快照落库），预设只声明时机 */
export interface AgentPersistStep {
  kind: 'persist'
  key: string
  title: string
}

export type AgentPlanStep = AgentLlmStep | AgentSkillStep | AgentGateStep | AgentPersistStep

/**
 * 1093 I-04：建议调用序列（能力面 + 建议调用的新形状）。
 *
 * `tool` 是能力工具 id。它只进模型提示词，**不构成控制流**——控制权在 loop.ts 的轮次循环。
 */
export interface AgentSuggestedCall {
  tool: string
  title: string
  optional?: boolean
}

/** 智能体预设：智能体插件向注册表提供的编译期常量 */
export interface AgentPreset {
  descriptor: AgentPresetDescriptor
  /** 本智能体的唯一计划（控制流固定，LLM 只产出内容）。 */
  steps: readonly AgentPlanStep[]
  /** 1093 I-04：由技能步派生的建议调用序列；只进提示词，不按它索引推进。 */
  suggestedCalls?: readonly AgentSuggestedCall[]
}

/**
 * 1094 Q-19 / P-1（已拍「P-1 本批做」）：模板占位符的**唯一**解析口径。
 *
 * `{{path}}` 之外多一种显式兜底写法 `{{path ?? 兜底文案}}`——「有则用、无则跳」的载体。
 * 取值缺失/为空，或所引步骤本轮被自己的 `when` 守卫跳过时，落兜底文案，而不是留一处空白
 * （执行器面）或一句「由你前序轮次的分析结果提供」（自主循环面）：默认会话态已是创作模式，
 * 章节提取步常态不执行，两种旧写法都会把「没跑过」写成「好像跑过」，模型据此虚构提取结果。
 * `renderTemplate` 与 `loop.ts` 的 `renderHistoricalText` 都读这里，不再各写一份正则。
 */
export const PLACEHOLDER_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

export function splitPlaceholder(token: string): { path: string; fallback: string | null } {
  const at = token.indexOf('??')
  if (at < 0) return { path: token.trim(), fallback: null }
  return { path: token.slice(0, at).trim(), fallback: token.slice(at + 2).trim() || null }
}

/** `input.a.b` 形式的浅路径取值（不支持下标：守卫语义只看有没有值，与执行器的取值面同源） */
function inputPathValue(root: Record<string, unknown>, path: string): unknown {
  let current: unknown = root
  for (const segment of path.split('.')) {
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

/**
 * 被引用步的 `when` 守卫在本轮的落点：`true` = 成立、`false` = 确证不成立（该步会被跳过）、
 * `null` = 无从判定（步骤没声明 `when`，或守卫指向 `steps.*`——前序产物在写提示词时还看不到）。
 * 只认 `input.` 前缀，不把 `when` 扩成表达式语言（Q-19 已拍 P-3 不做）。
 */
export function stepGuardState(
  steps: readonly AgentPlanStep[],
  key: string,
  input: Record<string, unknown>,
): boolean | null {
  const step = steps.find((item) => item.key === key)
  const when = step && 'when' in step ? step.when : undefined
  if (!when || !when.startsWith('input.')) return null
  const value = inputPathValue(input, when.slice('input.'.length))
  return value != null && value !== ''
}

/** 计划里的技能步 → 建议调用序列（I-04）；未知技能没有能力工具，不进建议面。 */
export function suggestedCallsFromSteps(steps: readonly AgentPlanStep[]): AgentSuggestedCall[] {
  const calls: AgentSuggestedCall[] = []
  for (const step of steps) {
    if (step.kind !== 'skill') continue
    const tool = skillToolId(step.skillId)
    if (!tool) continue
    calls.push({ tool, title: step.title, ...(step.optional ? { optional: true } : {}) })
  }
  return calls
}

/**
 * 能力面派生（I-06 收口）：工具白名单 = 计划里技能步映射出的能力工具，去重保序。
 * 各内容包不再各自维护 `*_TOOL_WHITELIST` 常量，避免与计划漂移。
 */
export function toolWhitelistOf(steps: readonly AgentPlanStep[]): string[] {
  const ids: string[] = []
  for (const step of steps) {
    if (step.kind !== 'skill') continue
    const tool = skillToolId(step.skillId)
    if (tool && !ids.includes(tool)) ids.push(tool)
  }
  return ids
}

/**
 * 预设装配（各骨架的唯一出口）：从单一计划派生描述符的展示面与能力面。
 *
 * `skillScope` / `skillBindings` / `toolWhitelist` / `plan` 全部由 `steps` 派生，
 * 内容包只声明字段词表、提示词与比例——「计划是控制流唯一真值」只有一处实现。
 */
export function composePreset(input: {
  descriptor: AgentPresetDescriptor
  plan: readonly AgentPlanStep[]
}): AgentPreset {
  return {
    descriptor: {
      ...input.descriptor,
      skillScope: skillScopeOf(input.plan),
      skillBindings: skillBindingsOf(input.plan),
      toolWhitelist: toolWhitelistOf(input.plan),
      plan: planSummaries(input.plan),
    },
    steps: input.plan,
    suggestedCalls: suggestedCallsFromSteps(input.plan),
  }
}

export function planSummaries(steps: readonly AgentPlanStep[]): AgentPlanStepSummary[] {
  return steps.map((step) => {
    // 「可跳过」= 显式 optional，或带 when 条件（条件不成立即 skipped）；
    // 两者都意味着该步不会让整跑失败，界面与续跑口径一致。
    const skippable = ('optional' in step && step.optional === true) || ('when' in step && Boolean(step.when))
    return {
      key: step.key,
      kind: step.kind as AgentStepKind,
      title: step.title,
      ...(skippable ? { optional: true } : {}),
      ...(step.kind === 'skill' && step.responsibility ? { responsibility: step.responsibility } : {}),
    }
  })
}

/**
 * 2026-12-03（1087 I-04）：技能 → 能力工具的**唯一映射**在 `harness-skill` 的 `skillToolId`，
 * 本包只转出，不再维护第二份 `if` 链。未知技能返回 undefined——描述符里不写绑定。
 */
export { skillToolId }

/** 计划里出现的技能作用域（由步骤派生，不再由各骨架各自维护一份常量）。 */
export function skillScopeOf(steps: readonly AgentPlanStep[]): string[] {
  const scope: string[] = []
  for (const step of steps) {
    if (step.kind !== 'skill' || scope.includes(step.skillId)) continue
    scope.push(step.skillId)
  }
  return scope
}

/** 技能—工具绑定：按技能汇总它在本智能体里承担的职责。 */
export function skillBindingsOf(steps: readonly AgentPlanStep[]): AgentSkillBinding[] {
  const bySkill = new Map<string, { toolId: string; roles: AgentSkillResponsibility[] }>()
  for (const step of steps) {
    if (step.kind !== 'skill') continue
    const toolId = skillToolId(step.skillId)
    if (!toolId) continue
    const entry = bySkill.get(step.skillId) ?? { toolId, roles: [] }
    if (step.responsibility && !entry.roles.includes(step.responsibility)) {
      entry.roles.push(step.responsibility)
    }
    bySkill.set(step.skillId, entry)
  }
  return [...bySkill].map(([skillId, entry]) => ({
    skillId,
    toolId: entry.toolId,
    responsibilities: entry.roles,
  }))
}

/** 步骤执行可见的最小上下文：不含任何宿主服务句柄（红线 AGENTS.md §2/§3）。 */
export interface AgentStepContext {
  readonly input: AgentRunInput & Readonly<Record<string, unknown>>
  /** 已完成步骤的输出，按步骤 key 索引 */
  readonly stepOutputs: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

export class AgentError extends Error {
  readonly code: HarnessErrorCode
  constructor(code: HarnessErrorCode, message: string) {
    super(message)
    this.name = 'AgentError'
    this.code = code
  }
}

/** 运行记录（内存态）：快照 + 归属 + 取消控制 */
export interface AgentRunRecord {
  snapshot: {
    agentRunId: string
    presetId: string
    status: AgentRunStatus
    steps: AgentStepSnapshot[]
    outputs?: Readonly<Record<string, unknown>>
    error?: { code: HarnessErrorCode; message: string }
    /** 排队位次（1 起，仅 queued 时赋值） */
    queuePosition?: number
  }
  userId: string
  client: string
  input: AgentRunInput
  /** 1097 L2-②：本次运行的策略覆盖（宿主 IPC 白名单收口后的值；缺省＝不注入） */
  policy?: AgentRunPolicy
  controller: AbortController
}

export interface AgentPolicy {
  /** 在创建运行前强制校验账号许可与智能体启停状态；失败必须抛 AgentError。 */
  assertCanRun(userId: string, preset: AgentPreset): void
}

/** 宿主网关：执行器对宿主能力的唯一访问面（llm/技能运行/持久化都被收敛在此）。 */
export interface AgentGateway {
  currentUser(): string
  /**
   * LLM 文本补全（模型网关内部持有 LlmService，智能体执行面不可直达）。
   *
   * 1093 I-06：档位槽位声明退场后，执行面默认不传 `options`——模型按宿主既有生效链解析
   * （激活连接优先 → config 兜底 → 未配置即失败），不静默换模型。`ModelSlot` 引用位保留在
   * 协议层，供其它调用面按需显式指定；具体连接与密钥属宿主账号数据，执行面拿不到（红线 AGENTS.md §2/§3）。
   */
  completeText(
    messages: readonly { role: 'system' | 'user' | 'assistant'; content: string }[],
    signal: AbortSignal,
    options?: { slot?: ModelSlot },
  ): Promise<string>
  /** 技能调用：走 HarnessRuntime 既有链；wait() 轮询至终态 */
  invokeSkill(
    args: {
      skillId: string
      prompt: string
      negativePrompt?: string
      count?: number
      ratio?: string
      reference?: { name: string; mimeType: string; dataBase64: string }
    },
    signal: AbortSignal,
    /** 1093 I-02：会话事件写入键与运行归因（宿主原样透给 runtime 上下文） */
    options?: { sessionId?: string; agentRunId?: string },
  ): Promise<{ runId: string; wait(): Promise<{ status: string; images: AgentStepImage[]; error?: string }> }>
  /** 读取技能产物原图（参考图用） */
  readArtifact(runId: string, index: number): Promise<{ bytes: Uint8Array; mimeType: string }>
  /** 只写持久化：运行与步骤快照 */
  persistRun(record: Pick<AgentRunRecord, 'snapshot' | 'userId' | 'input'>): Promise<void>
  persistStep(userId: string, agentRunId: string, step: AgentStepSnapshot): Promise<void>
  /** 步骤事件出口（transport 投影 agent/step） */
  onStep?(agentRunId: string, step: AgentStepSnapshot): void
  audit(entry: { client: string; action: string; agentId: string; agentRunId?: string; status?: string; errorCode?: HarnessErrorCode }): void
  /**
   * 1093 I-02b：受控工具出口——执行面可持工具句柄，但每次调用都必须从
   * `ToolExecutionPipeline` 进入（policy → approval → guard → execute → post-execute → 结算），
   * 不提供绕过管道的注册表直调面；`secrets`/`store`/`comfy`/`llm` 也不因本出口成为网关成员。
   */
  callTool(
    name: string,
    args: Omit<HarnessInvokeArguments, 'skillId'> | { name: string },
    token: AgentToolCallToken,
  ): Promise<{
    runId: string
    wait(): Promise<{ status: string; images: AgentStepImage[]; error?: string; content?: string }>
  }>
}

export interface AgentStepImage {
  /** 来源技能运行 id；后续参考图步骤按 runId + index 读取产物。 */
  runId: string
  index: number
  filename: string
  subfolder?: string
  type?: string
  url: string
  mimeType: string
}

/** 1093 I-02b：`callTool` 的管道上下文；会话/运行归因沿用现有运行上下文，不新增 IPC 形状。
 * 1097 L2-② 只增两枚可选项：授权档位解析出的策略覆盖与其机器码来源，宿主原样并入 `invokeRuntime` 既有 options。 */
export interface AgentToolCallToken {
  signal: AbortSignal
  sessionId?: string
  agentRunId?: string
  policyOverride?: AgentRunPolicy['policyOverride']
  policyReason?: string
}
