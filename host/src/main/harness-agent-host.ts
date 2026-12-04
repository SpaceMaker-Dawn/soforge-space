import { BrowserWindow } from 'electron'
import type { HarnessContext, HarnessPluginTable } from '@soforge/harness-core'
import type { ModelSlot } from '@soforge/harness-domain'
import { AgentExecutor, AgentRegistry, type AgentGateway, type AgentPreset } from '@soforge/harness-agent'
import { AGENT_PRESET_MANIFEST } from '@soforge/harness-agent/presets'
import { AgentError } from '@soforge/harness-agent'
import { IPC } from '@soforge/harness-protocol'
import type { HarnessAuditEntry, HarnessRuntime } from '@soforge/harness-runtime'
import type { LlmError, LlmService } from '@soforge/harness-llm'
import type { AuthService } from '@soforge/harness-core'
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
 * 1090 I-06：档位模型槽位（引用名）→ `llm.complete` 的 model 覆盖位。
 *
 * 槽位来自执行器的 `resolveLlmSlot(档位, 预设)`（`packages/harness-domain/src/product-mode.ts:154`），
 * 档位表里只写引用名、永不内联端点与密钥（D-06）。宿主 `ctx.llm` 本身就是「激活连接优先、
 * config 兜底」的委托路由（`model-connection-service.ts:151-165`），`user.active` 即该链的第一优先级，
 * 因此这里把生效模型名**显式**传下去——同值覆盖，不改既有行为，但「档位 → 模型」这条链在运行期成立。
 * 其它槽位名（`config.fallback` 与未登记名）本批没有按槽位取数的能力面，**不静默换个模型继续跑**：
 * 就地失败（方案评估 §5.5）。不传槽位（非智能体调用面）时保持原样，走 llm 既有生效链。
 */
function resolveSlotModel(llm: LlmService, slot?: ModelSlot): string {
  if (!slot) return ''
  if (slot !== 'user.active') {
    throw new AgentError('service_unavailable', `智能体暂不支持该模型槽位：${slot}`)
  }
  return llm.model ?? ''
}

function createAgentGateway(
  runtime: HarnessRuntime,
  llm: LlmService,
  auth: AuthService,
  audit: { write(entry: HarnessAuditEntry): void },
  deps: AgentHostDeps,
): ExecutorGateway {
  const createdAtByRun = new Map<string, number>()
  const stepsByRun = new Map<string, unknown[]>()

  return {
    currentUser: () => auth.currentUserId() ?? '',

    async completeText(messages, signal, options) {
      try {
        const model = resolveSlotModel(llm, options?.slot)
        const result = await llm.complete({ messages, signal, ...(model ? { model } : {}) })
        return result.text
      } catch (error) {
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

    async invokeSkill(args, signal) {
      const controller = new AbortController()
      const onAbort = () => controller.abort()
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) controller.abort()
      const context = { client: 'agent', signal: controller.signal }
      const normalized = normalizeAgentSkillArguments(args)
      try {
        const snapshot = await runtime.invoke(
          {
            skillId: normalized.skillId,
            prompt: normalized.prompt,
            ...(normalized.negativePrompt ? { negativePrompt: normalized.negativePrompt } : {}),
            ...(normalized.count !== undefined ? { count: normalized.count } : {}),
            ...(normalized.ratio ? { ratio: normalized.ratio } : {}),
            ...(normalized.reference ? { reference: normalized.reference } : {}),
          },
          context,
        )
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
