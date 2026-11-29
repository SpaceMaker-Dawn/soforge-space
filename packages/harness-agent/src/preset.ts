import type {
  AgentPlanStepSummary,
  AgentPresetDescriptor,
  AgentRunInput,
  AgentRunStatus,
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
  /** 参考图来源：先前技能步骤产物图（如 steps.portrait.images[0]） */
  referenceFrom?: string
  when?: string
  optional?: boolean
}

/** 归档步骤：由执行器内置落地（运行与步骤快照落库），预设只声明时机 */
export interface AgentPersistStep {
  kind: 'persist'
  key: string
  title: string
}

export type AgentPlanStep = AgentLlmStep | AgentSkillStep | AgentPersistStep

/** 智能体预设：智能体插件向注册表提供的编译期常量 */
export interface AgentPreset {
  descriptor: AgentPresetDescriptor
  steps: readonly AgentPlanStep[]
}

export function planSummaries(steps: readonly AgentPlanStep[]): AgentPlanStepSummary[] {
  return steps.map((step) => ({
    key: step.key,
    kind: step.kind as AgentStepKind,
    title: step.title,
    ...('optional' in step && step.optional ? { optional: true } : {}),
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
