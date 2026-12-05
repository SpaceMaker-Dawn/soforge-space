import { PRODUCT_MODES, tierOfInputForm, type ModelSlot, type ProductModeId } from '@soforge/harness-mode'
import { skillToolId } from '@soforge/harness-skill'
import type {
  AgentPlanStepSummary,
  AgentPresetDescriptor,
  AgentRunInput,
  AgentRunInputMode,
  AgentRunStatus,
  AgentSkillBinding,
  AgentSkillResponsibility,
  AgentStepKind,
  AgentStepSnapshot,
  HarnessErrorCode,
} from '@soforge/harness-protocol'

/**
 * 1070 智能体域：预设声明与执行器契约。
 *
 * 预设是纯数据（编译期常量，遵循插件装载模式）；执行器只解释数据，
 * 控制流由计划固定，LLM 只产出内容（AGENTS.md §2）。
 * 1090 I-06：计划按档位分套（`stepsByMode`），本次运行用哪一套由 `resolveRunTier` + `planOf`
 * 在运行上下文里定档取计划——档位进执行面，控制流仍不由 LLM 决定。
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

/**
 * 1090 I-03：档位 → 步骤计划（三套编译期计划，不是「只换 system 提示词」，N-05）。
 *
 * 键轴是**产品档位** `ProductModeId`（`analyze | create | minimal`，定义在
 * `packages/harness-mode/src/product-mode.ts:24`），**不是**运行入参的输入形态轴
 * `AgentRunInputMode`（`analyze | create | extract`，`packages/harness-protocol/src/index.ts:282`）：
 * 两条轴字面量重叠但不同义，禁止退化为 `string` 或 `AgentRunInputMode` 键（B-19）。
 *
 * 与条件步的区分（B-20 现状）：计划里的 `when`（如 `preset-kit.ts` 的
 * `when: 'input.chapterText'`）表达「这一步本次是否执行」，**不等于档位**；
 * 三档各自的提示词与字段内容属 I-15，本批只落形状与参数化。
 */
export type AgentStepsByMode = Record<ProductModeId, readonly AgentPlanStep[]>

/**
 * 1090 I-06：「当前档」从编译期常量改为**按运行上下文解析**（N-04/N-05 的执行面）。
 *
 * I-03 只把 `stepsByMode` 的键轴落进契约，取档是常量 `'analyze'`，整套档位机制在链路上不转。
 * 本批改由 `resolveRunTier` 定档，选择点唯一（`executor.ts` 的 `run` / `resumeRun` 都经它），
 * 与 I-05 的模板取键共用「先定档、再取计划、计划里的工具位再取模板」这条同一条解析链。
 *
 * 取数面（实测后写死的口径，偏差见交付报告）：会话档位目前**没有可读载体**——
 * `sessions` 表没有档位列（`host/src/main/workspace-db.ts:172-187`），`agents:run` 的 IPC 参数
 * 只有 `{ presetId, input }`（`host/src/main/bindings/ipc/agent-ipc.ts:24-39`），
 * 会话文档在 I-07 只把档位落进**首条用户消息**（`deriveSessionTier`）；会话级 `mode` 缓存已随 I-07c 评审 M1 删净（零读者、不入列）。故本批档位从运行入参解析：Q-12=A 把极简**升格**为
 * `AgentRunInput.mode` 的合法取值，它是形态轴上唯一携带档位语义的值（N-04 推翻 1089 的
 * 「minimal 不进协议/领域/宿主」）；`analyze` 与历史别名 `extract` 走长任务档、`create` 走创作档（I-07c 评审 S1：旧映射把 `create` 压成 `analyze`，创作档在链路上结构性不可达），
 * 所以返回值域自本批起才是完整三档——两档的计划今天仍同源（I-03 落的是同一份引用），逐格差异属 I-15；`analyze` / `create` 两个重叠字面量**不**在这里当档位读（B-19）。
 * 执行面改读会话档位需 `AgentRunInput` 先带 sessionId（协议与宿主 IPC 行位本批冻结），换算表已先合并到 domain 的 `INPUT_FORM_TIERS`。
 */
export const DEFAULT_RUN_TIER: ProductModeId = 'analyze'

/** 极简档常量：档位轴上的取值只在声明点出现字面量，执行面按符号引用（P-20 的门禁口径） */
export const MINIMAL_TIER: ProductModeId = 'minimal'

/** 输入形态轴上的极简取值（Q-12=A）。与 `MINIMAL_TIER` 分开写：两条轴的换算只发生在 `resolveRunTier`。 */
const MINIMAL_FORM: AgentRunInputMode = 'minimal'

/** 本次提交是否极简档（执行器与用例共用的判定，避免在多处重抄形态字面量）。 */
export function isMinimalForm(input: Pick<AgentRunInput, 'mode'>): boolean {
  return input.mode === MINIMAL_FORM
}

/** 运行上下文 → 档位：换算表在 domain 的 `INPUT_FORM_TIERS`，与 I-07 的会话档位共用同一张表（B-19 两条轴、一处换算）。 */
export function resolveRunTier(input: Pick<AgentRunInput, 'mode'>): ProductModeId {
  return tierOfInputForm(input.mode)
}

/**
 * 某档在本预设上的计划（执行面唯一的取计划入口）。
 *
 * 空计划 = 该档不挂本智能体（AC-31 等式的右端、R-02 的兜底态）；运行期脏档位值索引不到也走同一条
 * fail closed，不回落到别的档位——「宁可不跑，不要跑成另一套序列」。
 * tsconfig 未开 `noUncheckedIndexedAccess`，故 `Object.hasOwn` 是这里必需的显式守卫。
 * 计划表的键轴是 `ProductModeId`（I-03 的轴守卫），这里不再把它降级成 `Record<string, …>` 读。
 */
export function planOf(preset: AgentPreset, tier: ProductModeId): readonly AgentPlanStep[] {
  if (!Object.hasOwn(preset.stepsByMode, tier)) {
    throw new AgentError('invalid_arguments', `智能体计划表没有${tier}档（档位键不合法）`)
  }
  const plan = preset.stepsByMode[tier]
  if (plan.length === 0) {
    throw new AgentError('invalid_arguments', `智能体未声明${tier}档计划`)
  }
  return plan
}

/** 智能体预设：智能体插件向注册表提供的编译期常量 */
export interface AgentPreset {
  descriptor: AgentPresetDescriptor
  /** 三套计划（I-03）。某档计划为空即该档不挂本智能体（AC-31 的等式右端）。 */
  stepsByMode: AgentStepsByMode
  /**
   * 「默认档（长任务档）计划」的只读派生量（见 `DEFAULT_RUN_TIER`）：注册表描述符、`planSummaries`
   * 与宿主快照继续读它——它们没有运行上下文。执行面不读它，按 `resolveRunTier` + `planOf`
   * 取本运行档位的那套计划（I-06）。
   */
  steps: readonly AgentPlanStep[]
}

/**
 * 描述符展示面的计划（目录/管理页的步数与技能作用域据此而来，无运行上下文可用）。
 * 执行面的取档在 `resolveRunTier`，两者不要混用（I-06）。
 */
export function currentTierSteps(
  stepsByMode: AgentStepsByMode,
  tier: ProductModeId = DEFAULT_RUN_TIER,
): readonly AgentPlanStep[] {
  return stepsByMode[tier]
}

/**
 * 三套计划的并集：`descriptor.skillScope` 与 `descriptor.skillBindings` 的唯一取数口径
 * （能力工具白名单 `toolWhitelist` 仍是一份，由各骨架声明，不按档位分裂）。
 */
export function stepsAcrossTiers(stepsByMode: AgentStepsByMode): readonly AgentPlanStep[] {
  return PRODUCT_MODES.flatMap((mode) => stepsByMode[mode.id])
}

/**
 * 三档预设装配（各骨架的唯一出口）：长任务档（analyze/create）本批共用同一份计划常量，
 * 极简档传 `createMinimalPlan()` 的单生成步短计划。
 *
 * 装配在这里而不是四份骨架里各写一遍，是为了让「作用域取三档并集、`steps` 是当前档派生量」
 * 这两条不变量只有一处实现——内容包只声明字段词表、提示词与比例。
 */
export function composeTieredPreset(input: {
  descriptor: AgentPresetDescriptor
  longPlan: readonly AgentPlanStep[]
  minimalPlan: readonly AgentPlanStep[]
}): AgentPreset {
  const stepsByMode: AgentStepsByMode = {
    analyze: input.longPlan,
    create: input.longPlan,
    minimal: input.minimalPlan,
  }
  const tierSteps = stepsAcrossTiers(stepsByMode)
  return {
    descriptor: {
      ...input.descriptor,
      skillScope: skillScopeOf(tierSteps),
      skillBindings: skillBindingsOf(tierSteps),
    },
    stepsByMode,
    steps: currentTierSteps(stepsByMode),
  }
}

/**
 * 1090 I-03（N-08）/ I-06：极简档唯一生成步的技能引用**占位**。
 *
 * 出图工具不写在计划常量里，而由运行入参决定（`AgentRunInput.toolId`，I-06 已落协议）。
 * 引用形状沿用既有模板占位语法，由执行器在运行期解析：`resolvePath` 取值 →
 * `skillIdOfTool` 还原成技能身份 → 预设的 `toolWhitelist` 执行点校验越界（fail closed）。
 */
export const MINIMAL_TOOL_REF = '{{input.toolId}}'

/** 模板占位引用（`{{...}}`）：值在运行期解析，编译期不得当作枚举成员收集。 */
export function isRuntimeRef(value: string): boolean {
  return /^\{\{[^}]+\}\}$/.test(value)
}

/** 占位引用对应的取值路径（`{{input.toolId}}` → `input.toolId`），交给 `resolvePath` 取运行入参。 */
export function runtimeRefPath(value: string): string {
  return value.slice(2, -2).trim()
}

/** 极简档技能步的出图时限（与各内容包的 `SKILL_TIMEOUT_MS` 同值；I-09 五包合并后收敛为一份）。 */
const MINIMAL_SKILL_TIMEOUT_MS = 20 * 60 * 1000

/**
 * 极简短任务计划（N-08 反转口径）：**含且仅含 1 个生成步、不含 gate 步**——
 * 「选工具那一次点击就是确认，不能再套一道门」（Q-13=A 的 approve/reject 清单门只属长任务档）。
 *
 * 提示词取用户输入原文，工具经 `MINIMAL_TOOL_REF` 占位；比例沿用本预设的主图比例常量。
 * 一条计划而不是八条：8 个 preset 共用本工厂，差异只在入参（不是 8×3=24 个预设）。
 */
export function createMinimalPlan(input: {
  title: string
  ratio: string
  promptFallback: string
}): readonly AgentPlanStep[] {
  return [
    {
      kind: 'skill',
      key: 'minimal',
      title: input.title,
      skillId: MINIMAL_TOOL_REF,
      promptFrom: 'input.instruction',
      promptFallback: input.promptFallback,
      ratio: input.ratio,
      count: 1,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: MINIMAL_SKILL_TIMEOUT_MS,
    },
  ]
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
 * 本包只转出，不再维护第二份 `if` 链。未知技能返回 undefined——描述符里不写绑定，
 * 执行器在白名单存在时按失败处理（fail closed）。
 */
export { skillToolId }

/** 计划里出现的技能作用域（由步骤派生，不再由各骨架各自维护一份常量）。 */
export function skillScopeOf(steps: readonly AgentPlanStep[]): string[] {
  const scope: string[] = []
  for (const step of steps) {
    // 极简档的 `{{input.toolId}}` 是运行期占位、不是编译期技能 id：不进静态作用域，
    // 否则描述符会把模板串当技能广播给注册表与界面（作用域校验改由 I-06 按解析值做）。
    if (step.kind !== 'skill' || isRuntimeRef(step.skillId) || scope.includes(step.skillId)) continue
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

/** 运行记录（内存态）：快照 + 归属 + 取消控制 + 本次运行的档位定稿 */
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
  /** 1090 I-06：`resolveRunTier(input)` 的定稿档位。快照步骤按它展开，续跑/出队复用它。 */
  tier: ProductModeId
  /** `planOf(preset, tier)` 的结果：与 `snapshot.steps` 同序同长，执行循环只读它，不读 `preset.steps`。 */
  plan: readonly AgentPlanStep[]
  /**
   * 1090 I-06：该档的模型槽位引用（`resolveLlmSlot(tier, presetId)`，D-06 只存引用名）。
   * 解析不出槽位（预设不在本档 `agentIds` 里）就留空：宿主沿用既有生效链，执行面不得拿别档槽位顶上。
   */
  slot?: ModelSlot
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
   * 1090 I-06 只增第三参 `{ slot?: ModelSlot }`：执行面交出去的是**档位解析出的槽位引用名**
   * （D-06：`resolveLlmSlot` 的返回值，形如 `user.active`），不是具体模型名——具体连接与密钥
   * 属宿主账号数据，执行面拿不到（红线 AGENTS.md §2/§3）。宿主把槽位解析成 `llm.complete` 的
   * `model` 覆盖值（`packages/harness-llm/src/contracts.ts:8-11` 的覆盖位）。
   * 不传 = 沿用既有生效链，其它调用面不受影响。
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
