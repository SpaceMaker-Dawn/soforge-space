import { BrowserWindow } from 'electron'
import type { HarnessContext, HarnessPluginTable } from '@soforge/harness-core'
import type { ModelSlot } from '@soforge/harness-agent'
import {
  AgentError,
  AgentExecutor,
  AgentRegistry,
  PLAN_ENTER_TOOL_ID,
  PLAN_EXIT_TOOL_ID,
  type AgentGateway,
  type AgentPreset,
  type AgentStepImage,
} from '@soforge/harness-agent'
import { AGENT_PRESET_MANIFEST } from '@soforge/harness-agent/presets'
import { builtinSkillSpecOf, skillIdOfTool } from '@soforge/harness-skill'
import { SKILL_LOAD_TOOL_ID } from '@soforge/harness-tool'
import { IPC, type HarnessInvokeArguments } from '@soforge/harness-protocol'
import type { HarnessAuditEntry, HarnessRuntime } from '@soforge/harness-runtime'
import type { LlmError, LlmService } from '@soforge/harness-llm'
import type { AuthService } from '@soforge/harness-core'
import { applySessionPlanAction, sessionPlanPhaseOf } from './session-plan'
import type { WorkspaceDb } from './workspace-db'

/**
 * 1070 智能体宿主装配：网关适配器（技能运行/模型/持久化/审计收敛）与两个插件。
 *
 * 隔离红线：执行器只经 AgentGateway 访问宿主能力，ctx 的 llm/comfy/store/secrets
 * 不进入执行面；技能步骤沿用 HarnessRuntime 既有确认与审计链。
 * 1090 I-06：执行面交回来的只是档位解析出的**模型槽位引用名**（D-06 的 `user.active` 之类），
 * 具体模型名仍由宿主在这里取数后传给 `llm.complete` 的覆盖位——槽位不承载端点与密钥。
 */

export interface AgentHostDeps {
  db: WorkspaceDb
  license: { requireAccess(userId: string): { userId: string } }
  broadcastStep(payload: { agentRunId: string; step: unknown }): void
  /** 运行进入终态时由宿主决定是否发系统通知。 */
  notifyRunSettled?(snapshot: import('@soforge/harness-protocol').AgentRunSnapshot): void
}

type ExecutorGateway = AgentGateway

/** 智能体技能步骤会携带的最小调用参数（与 AgentSkillStep 的执行面一致）。 */
export interface AgentSkillInvocationArguments {
  skillId: string
  prompt: string
  negativePrompt?: string
  count?: number
  ratio?: string
  reference?: { name: string; mimeType: string; dataBase64: string }
}

/** 接受生成参数（count/ratio）的内置技能；archive 固定三阶段、custom 走 params。 */
const GENERATION_ARG_SKILL_IDS: ReadonlySet<string> = new Set(['t2i', 'edit'])

/**
 * 1078 / D-03：按技能类型归一调用参数。
 *
 * 智能体技能步骤只声明最小参数；archive 拒绝 count/ratio 与参考图、custom 拒绝生成参数，
 * 由宿主适配层在提交运行时前剥离，避免预设需要感知每个技能的参数契约。
 */
export function normalizeAgentSkillArguments(
  args: AgentSkillInvocationArguments,
): AgentSkillInvocationArguments {
  if (GENERATION_ARG_SKILL_IDS.has(args.skillId)) return args
  if (args.skillId === 'archive') {
    // archive 固定三阶段、不接受参考图与生成参数（harness-runtime/skills.ts 的 prepare 契约）。
    return {
      skillId: args.skillId,
      prompt: args.prompt,
      ...(args.negativePrompt ? { negativePrompt: args.negativePrompt } : {}),
    }
  }
  // custom 技能：生成参数走 params，但可接受参考图（imageInputId）。
  return {
    skillId: args.skillId,
    prompt: args.prompt,
    ...(args.negativePrompt ? { negativePrompt: args.negativePrompt } : {}),
    ...(args.reference ? { reference: args.reference } : {}),
  }
}

/**
 * 1093 I-06：模型槽位（引用名）→ `llm.complete` 的 model 覆盖位。
 *
 * 档位轴退场后槽位不再按「档位 + 预设」解析，调用方只交引用名、永不内联端点与密钥（D-06）。
 * 宿主 `ctx.llm` 本身就是「激活连接优先、config 兜底」的委托路由（`model-connection-service.ts`），
 * `user.active` 即该链的第一优先级，因此这里把生效模型名**显式**传下去——同值覆盖，不改既有行为。
 * 其它槽位名本批没有按槽位取数的能力面，**不静默换个模型继续跑**：就地失败（方案评估 §5.5）。
 * 不传槽位（非智能体调用面）时保持原样，走 llm 既有生效链。
 */
function resolveSlotModel(llm: LlmService, slot?: ModelSlot): string {
  if (!slot) return ''
  if (slot !== 'user.active') {
    throw new AgentError('service_unavailable', `智能体暂不支持该模型槽位：${slot}`)
  }
  return llm.model ?? ''
}

/**
 * DEF-13 ⑦b：导出生产构造（凭据面测试对 8 成员闭集做断言）。
 * 只导出函数本身，不改变装配路径；调用点仍是 `createAgentHostPlugins`。
 */
/** 1093 I-05：规划态只读的拒绝原因（错误与 `tool/approval` 事件共用同一句）。 */
const PLAN_READ_ONLY_REASON = '规划态只读：只允许读取技能与改写/评审计划'

export function createAgentGateway(
  runtime: HarnessRuntime,
  llm: LlmService,
  auth: AuthService,
  audit: { write(entry: HarnessAuditEntry): void },
  deps: AgentHostDeps,
): ExecutorGateway {
  const createdAtByRun = new Map<string, number>()
  const stepsByRun = new Map<string, unknown[]>()

  /** 规划中/待评审：图像生成类工具一律经管道以 `deny` 拒绝（失败在事件谱上可见）。 */
  const planReadOnly = (options: InvokeRuntimeOptions): InvokeRuntimeOptions => {
    const userId = auth.currentUserId()
    if (!userId || !options.sessionId) return options
    const phase = sessionPlanPhaseOf(deps.db.projectSession(userId, options.sessionId).plan)
    if (phase !== 'planning' && phase !== 'review') return options
    return { ...options, policyOverride: 'deny', policyReason: PLAN_READ_ONLY_REASON }
  }

  return {
    currentUser: () => auth.currentUserId() ?? '',

    async completeText(messages, signal, options) {
      try {
        const model = resolveSlotModel(llm, options?.slot)
        const result = await llm.complete({ messages, signal, ...(model ? { model } : {}) })
        return result.text
      } catch (error) {
        // 槽位解析失败等已归一为 AgentError 的错不再被改写成 provider_offline
        if (error instanceof AgentError) throw error
        const llmError = error as LlmError
        if (llmError?.code === 'not_configured') {
          throw new AgentError('service_unavailable', '模型服务未配置，请先在设置中配置模型服务')
        }
        if (llmError?.code === 'aborted') throw new AgentError('execution_failed', '运行已取消')
        if (llmError?.code === 'timeout' || llmError?.code === 'upstream_error') {
          throw new AgentError('provider_offline', `模型服务调用失败：${llmError.message}`)
        }
        throw new AgentError('provider_offline', error instanceof Error ? error.message : '模型服务调用失败')
      }
    },

    async invokeSkill(args, signal, options) {
      return invokeRuntime(runtime, normalizeAgentSkillArguments(args), signal, planReadOnly(options ?? {}))
    },

    async callTool(name, args, token) {
      // 1093 I-05：规划工具不执行生成，直接把动作落到会话事件，返回最新投影的摘要。
      // 它们不进 `runtime.invoke`（那里只有图像能力工具），也不占用第 10 个网关成员。
      if (name === PLAN_ENTER_TOOL_ID || name === PLAN_EXIT_TOOL_ID) {
        const userId = auth.currentUserId()
        if (!userId) throw new AgentError('service_unavailable', '未登录，无法操作计划')
        if (!token.sessionId) throw new AgentError('invalid_arguments', '规划工具需要会话上下文')
        // 1093 I-05 返修（Leader 复核#1）：`exit_plan_mode` 只在规划态可提交（对照 DSH `PLAN_NOT_ACTIVE`）。
        // 未先 `enter_plan`（unknown）、待评审（review）与已批准（locked）一律拒绝，且不追加任何
        // `plan/set` / `todo/write` / `plan/mode` 事件；IPC `session:plan-set` 的 submit 语义不变。
        if (name === PLAN_EXIT_TOOL_ID) {
          const phase = sessionPlanPhaseOf(deps.db.projectSession(userId, token.sessionId).plan)
          if (phase !== 'planning') {
            throw new AgentError(
              'invalid_arguments',
              `exit_plan_mode 只在规划态可提交计划（当前相位：${phase ?? '未进入规划'}）`,
            )
          }
        }
        try {
          if (name === PLAN_ENTER_TOOL_ID) {
            const projection = applySessionPlanAction(
              deps.db,
              userId,
              { sessionId: token.sessionId, action: 'enter' },
              { runId: token.agentRunId },
            )
            return {
              runId: `plan:${token.sessionId}`,
              wait: async () => ({
                status: 'succeeded',
                images: [],
                content: `已进入规划态（${sessionPlanPhaseOf(projection.plan) ?? 'planning'}）。`,
              }),
            }
          }
          const plan = (args as { plan?: unknown }).plan
          if (typeof plan !== 'string' || !plan.trim()) throw new Error('缺少计划正文')
          const projection = applySessionPlanAction(
            deps.db,
            userId,
            { sessionId: token.sessionId, action: 'submit', body: plan },
            { runId: token.agentRunId },
          )
          return {
            runId: `plan:${projection.plan.runId ?? token.sessionId}`,
            wait: async () => ({
              status: 'succeeded',
              images: [],
              content: `计划已提交评审：${projection.plan.title}`,
            }),
          }
        } catch (error) {
          throw new AgentError(
            'invalid_arguments',
            error instanceof Error ? error.message : '计划操作失败',
          )
        }
      }
      // 1093 I-03：skill_load 是模型可见的装载工具；与图像能力工具一样只从
      // `HarnessRuntime` 的管道入口进入（policy → guard → execute）。
      if (name === SKILL_LOAD_TOOL_ID) {
        const loaded = await runtime.loadSkill(args, {
          client: 'agent',
          signal: token.signal,
          ...(token.sessionId ? { sessionId: token.sessionId } : {}),
          ...(token.agentRunId ? { agentRunId: token.agentRunId } : {}), ...(token.policyOverride ? { policyOverride: token.policyOverride, policyReason: token.policyReason } : {}), // 1097 第 20 轮 R2：装载支同形透传档位两枚，已签口径「最严档也要问技能装载」自此在应用链生效（`runtime.ts` 的 `loadSkill` 早就收这两枚，缺的是挂载点）。刻意不把本支包进 `planReadOnly()`：规划态今天允许装载（`SKILL_LOAD_TOOL` 声明值 `allow`），装载只读 SKILL.md 正文、不执行不写盘，叠 `deny` 等于静默扩大 R-07 的语义面并把「带技能的计划」做坏。
        })
        return {
          runId: `skill:${loaded.id}`,
          wait: async () => ({ status: 'succeeded', images: [], content: loaded.content }),
        }
      }
      const skillId = skillIdOfTool(name)
      if (!skillId) {
        throw new AgentError('TOOL_UNKNOWN', `未注册的能力工具：${name}`)
      }
      // 非 skill_load 的工具只接受技能调用参数（上支已把 { name } 形态消化掉）；
      // 缺 prompt 的调用不落成半成品运行，直接按未知工具拒绝。
      if (!('prompt' in args)) {
        throw new AgentError('TOOL_UNKNOWN', `能力工具缺少调用参数：${name}`)
      }
      const spec = builtinSkillSpecOf(skillId)
      if (spec && !spec.agentCallable) {
        throw new AgentError('invalid_arguments', `技能不可被智能体调用：${skillId}`)
      }
      return invokeRuntime(
        runtime,
        { ...args, skillId },
        token.signal,
        planReadOnly({
          ...(token.sessionId ? { sessionId: token.sessionId } : {}),
          ...(token.agentRunId ? { agentRunId: token.agentRunId } : {}), ...(token.policyOverride ? { policyOverride: token.policyOverride, policyReason: token.policyReason } : {}), // 1097 L2-②：档位解析出的策略；规划态紧随其后被 planReadOnly 改写成 deny（R-07 压过任何档位）
        }),
      )
    },

    async readArtifact(runId, index) {
      return runtime.getArtifact(runId, index)
    },

    async persistRun(record) {
      const { snapshot, userId, input } = record
      if (!createdAtByRun.has(snapshot.agentRunId)) createdAtByRun.set(snapshot.agentRunId, Date.now())
      deps.db.putAgentRun(userId, {
        agentRunId: snapshot.agentRunId,
        agentId: snapshot.presetId,
        status: snapshot.status,
        inputJson: JSON.stringify(input),
        ...(snapshot.outputs ? { outputsJson: JSON.stringify(snapshot.outputs) } : {}),
        ...(snapshot.error ? { errorJson: JSON.stringify(snapshot.error) } : {}),
        createdAt: createdAtByRun.get(snapshot.agentRunId)!,
        updatedAt: Date.now(),
      })
      const steps = stepsByRun.get(snapshot.agentRunId)
      if (steps) deps.db.putAgentSteps(userId, snapshot.agentRunId, steps)
      if (!isActiveStatus(snapshot.status)) {
        createdAtByRun.delete(snapshot.agentRunId)
        stepsByRun.delete(snapshot.agentRunId)
        deps.notifyRunSettled?.(snapshot)
      }
    },

    async persistStep(_userId, agentRunId, step) {
      const steps = stepsByRun.get(agentRunId) ?? []
      const index = steps.findIndex((item) => (item as { stepId?: string }).stepId === step.stepId)
      if (index >= 0) steps[index] = step
      else steps.push(step)
      stepsByRun.set(agentRunId, steps)
    },

    onStep(agentRunId, step) {
      deps.broadcastStep({ agentRunId, step: JSON.parse(JSON.stringify(step)) })
    },

    audit(entry) {
      const harnessStatuses = new Set(['queued', 'running', 'succeeded', 'failed', 'cancelled', 'interrupted', 'skipped'])
      audit.write({
        time: new Date().toISOString(),
        client: entry.client,
        tool: entry.action,
        ...(entry.agentRunId ? { runId: entry.agentRunId } : {}),
        ...(entry.status && harnessStatuses.has(entry.status) ? { status: entry.status as never } : {}),
        ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
      })
    },
  }
}

/**
 * 1093 I-02b：`invokeSkill` 与 `callTool` 共用的运行入口。
 * 两者都只经 `runtime.invoke` 进入 `ToolExecutionPipeline`（policy → approval → guard →
 * execute → post-execute → 结算），本文件不提供绕过管道的第二调用路径。
 */
interface InvokeRuntimeOptions {
  sessionId?: string
  agentRunId?: string
  /** 规划态只读：管道按 deny 拒绝图像工具（仍写 `tool/call` 与拒绝审批事件） */
  policyOverride?: 'allow' | 'ask' | 'deny'
  policyReason?: string
}

async function invokeRuntime(
  runtime: HarnessRuntime,
  args: HarnessInvokeArguments,
  signal: AbortSignal,
  options?: InvokeRuntimeOptions,
): Promise<{ runId: string; wait(): Promise<{ status: string; images: AgentStepImage[]; error?: string }> }> {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  signal.addEventListener('abort', onAbort, { once: true })
  if (signal.aborted) controller.abort()
  const context = {
    client: 'agent',
    signal: controller.signal,
    ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
    ...(options?.agentRunId ? { agentRunId: options.agentRunId } : {}),
    ...(options?.policyOverride ? { policyOverride: options.policyOverride } : {}),
    ...(options?.policyReason ? { policyReason: options.policyReason } : {}),
  }
  try {
    const snapshot = await runtime.invoke(args, context)
    const wait = async () => {
      try {
        const deadline = Date.now() + 30 * 60 * 1000
        while (Date.now() < deadline) {
          if (signal.aborted) {
            await runtime.cancelRun(snapshot.runId, context).catch(() => undefined)
            return { status: 'cancelled', images: [], error: '运行已取消' }
          }
          const current = await runtime.getRun(snapshot.runId, context).catch(() => null)
          if (current && current.status !== 'queued' && current.status !== 'running') {
            return {
              status: current.status,
              images: current.images.map((image) => ({
                runId: snapshot.runId,
                index: image.index,
                filename: image.filename,
                subfolder: image.subfolder,
                type: image.type,
                url: image.url,
                mimeType: image.mimeType,
              })),
              ...(current.error ? { error: current.error.message } : {}),
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 600))
        }
        return { status: 'failed', images: [], error: '技能执行超时' }
      } finally {
        signal.removeEventListener('abort', onAbort)
      }
    }
    return { runId: snapshot.runId, wait }
  } catch (error) {
    signal.removeEventListener('abort', onAbort)
    throw error
  }
}

function isActiveStatus(status: string): boolean {
  // 等待人工确认仍属在途：不能提前判为 settled（否则步骤快照缓冲与通知都会提前结束）
  return status === 'queued' || status === 'running' || status === 'awaiting-confirmation'
}

/** 预设来源包装：把常量预设暴露给注册表 */
function presetSource(presets: readonly AgentPreset[]): { list(): AgentPreset[] } {
  return { list: () => [...presets] }
}

/**
 * 1090 I-03：内置智能体表不再逐条手写「表键 → 预设」的八行映射，改由编译期清单
 * `AGENT_PRESET_MANIFEST`（`@soforge/harness-agent/presets`）展开——一个智能体一个预设贡献插件，
 * 表键即 `pluginId`（与 `descriptor.presetId` 同值，等式由 `npm run check:ai` 断言）。
 * 新增智能体只改清单；`agent-runtime` 表键是运行时插件、不属这 8 条，保持手写。
 */

export function createAgentHostPlugins(deps: AgentHostDeps): HarnessPluginTable {
  const registry = new AgentRegistry()
  const table: HarnessPluginTable = {
    'agent-runtime': {
      component: {
        name: 'agent-runtime',
        inject: ['harness', 'llm', 'auth', 'audit'],
        apply(ctx: HarnessContext) {
          // 1093 I-04：启动对账——本库内在途运行统一落 interrupted（保留 outputs）。
          deps.db.interruptActiveAgentRuns?.()
          const gateway = createAgentGateway(
            ctx.harness!,
            ctx.llm!,
            ctx.auth!,
            { write: (entry) => ctx.audit!.write(entry) },
            deps,
          )
          const executor = new AgentExecutor({
            gateway,
            registry,
            // 1093 I-06：审批统一在工具管道的 approval 事件内完成，执行器不再有确认门开关。
            policy: {
              assertCanRun(userId, preset) {
                try {
                  deps.license.requireAccess(userId)
                } catch (error) {
                  throw new AgentError('access_denied', error instanceof Error ? error.message : '工作台许可校验失败')
                }
                const setting = deps.db.listAgentSettings(userId).find((entry) => entry.agentId === preset.descriptor.presetId)
                if (setting?.enabled === false) throw new AgentError('forbidden', '智能体已停用')
              },
            },
          })
          ctx.on('auth/account-changed', (previousUserId: string) => {
            executor.cancelOwner(previousUserId)
          })
          ctx.provide('agents', executor)
          ctx.effect(() => () => void executor.dispose())
        },
      },
    },
  }
  for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
    table[pluginId] = {
      component: {
        name: pluginId,
        inject: ['agents'],
        apply(ctx: HarnessContext) {
          // 卸载本插件即撤销预设来源；注册表在本文件插件表闭包内共享
          const unregister = registry.registerSource(presetSource([preset]))
          ctx.effect(() => unregister)
        },
      },
    }
  }
  return table
}

export function broadcastAgentStep(payload: { agentRunId: string; step: unknown }): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.agentStepEvent, payload)
  }
}
