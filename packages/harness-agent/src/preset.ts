import { IMAGE_TOOL_IDS } from '@spaceforge/harness-protocol'
import type {
  AgentPlanStepSummary,
  AgentPresetDescriptor,
  AgentRunInput,
  AgentRunStatus,
  AgentSkillBinding,
  AgentSkillResponsibility,
  AgentStepKind,
  AgentStepSnapshot,
  HarnessErrorCode,
} from '@spaceforge/harness-protocol'

/**
 * 1070 智能体域：预设声明与执行器契约。
 *
 * 预设是纯数据（编译期常量，遵循插件装载模式）；执行器只解释数据，
 * 控制流由计划固定，LLM 只产出内容（AGENTS.md §2）。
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
   * 与 `descriptor.skillBindings` 同源（由 `skillBindingsOf` 汇总），执行器按绑定校验工具白名单。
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

/** 智能体预设：智能体插件向注册表提供的编译期常量 */
export interface AgentPreset {
  descriptor: AgentPresetDescriptor
  steps: readonly AgentPlanStep[]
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
 * 2026-12-02：技能 → 能力工具。内置技能用协议词表，`custom-*` 落到自定义工作流。
 * 未知技能返回 undefined——描述符里不写绑定，执行器在白名单存在时按失败处理（fail closed）。
 */
export function skillToolId(skillId: string): string | undefined {
  if (skillId === 't2i') return IMAGE_TOOL_IDS.t2i
  if (skillId === 'edit') return IMAGE_TOOL_IDS.edit
  if (skillId === 'archive') return IMAGE_TOOL_IDS.archive
  return skillId.startsWith('custom-') ? IMAGE_TOOL_IDS.custom : undefined
}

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
  controller: AbortController
}

export interface AgentPolicy {
  /** 在创建运行前强制校验账号许可与智能体启停状态；失败必须抛 AgentError。 */
  assertCanRun(userId: string, preset: AgentPreset): void
}

/** 宿主网关：执行器对宿主能力的唯一访问面（llm/技能运行/持久化都被收敛在此）。 */
export interface AgentGateway {
  currentUser(): string
  /** LLM 文本补全（模型网关内部持有 LlmService，智能体执行面不可直达） */
  completeText(
    messages: readonly { role: 'system' | 'user' | 'assistant'; content: string }[],
    signal: AbortSignal,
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
  ): Promise<{ runId: string; wait(): Promise<{ status: string; images: AgentStepImage[]; error?: string }> }>
  /** 读取技能产物原图（参考图用） */
  readArtifact(runId: string, index: number): Promise<{ bytes: Uint8Array; mimeType: string }>
  /** 只写持久化：运行与步骤快照 */
  persistRun(record: Pick<AgentRunRecord, 'snapshot' | 'userId' | 'input'>): Promise<void>
  persistStep(userId: string, agentRunId: string, step: AgentStepSnapshot): Promise<void>
  /** 步骤事件出口（transport 投影 agent/step） */
  onStep?(agentRunId: string, step: AgentStepSnapshot): void
  audit(entry: { client: string; action: string; agentId: string; agentRunId?: string; status?: string; errorCode?: HarnessErrorCode }): void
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
