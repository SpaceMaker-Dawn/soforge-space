import { BrowserWindow } from 'electron'
import type { HarnessContext, HarnessPluginTable } from '@spaceforge/harness-core'
import { AgentExecutor, AgentRegistry, type AgentGateway, type AgentPreset } from '@spaceforge/harness-agent'
import { characterPreset } from '@spaceforge/harness-agent-character'
import { ecommercePreset } from '@spaceforge/harness-agent-ecommerce'
import { foodPreset } from '@spaceforge/harness-agent-food'
import { furniturePreset } from '@spaceforge/harness-agent-furniture'
import { monsterPreset } from '@spaceforge/harness-agent-monster'
import { scenePreset } from '@spaceforge/harness-agent-scene'
import { vehiclePreset } from '@spaceforge/harness-agent-vehicle'
import { weaponPreset } from '@spaceforge/harness-agent-weapon'
import { AgentError } from '@spaceforge/harness-agent'
import { IPC } from '@spaceforge/harness-protocol'
import type { HarnessAuditEntry, HarnessRuntime } from '@spaceforge/harness-runtime'
import type { LlmError, LlmService } from '@spaceforge/harness-llm'
import type { AuthService } from '@spaceforge/harness-core'
import type { WorkspaceDb } from './workspace-db'

/**
 * 1070 智能体宿主装配：网关适配器（技能运行/模型/持久化/审计收敛）与两个插件。
 *
 * 隔离红线：执行器只经 AgentGateway 访问宿主能力，ctx 的 llm/comfy/store/secrets
 * 不进入执行面；技能步骤沿用 HarnessRuntime 既有确认与审计链。
 */

export interface AgentHostDeps {
  db: WorkspaceDb
  license: { requireAccess(userId: string): { userId: string } }
  broadcastStep(payload: { agentRunId: string; step: unknown }): void
  /** 运行进入终态时由宿主决定是否发系统通知。 */
  notifyRunSettled?(snapshot: import('@spaceforge/harness-protocol').AgentRunSnapshot): void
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

    async completeText(messages, signal) {
      try {
        const result = await llm.complete({ messages, signal })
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

/** 1078：内置智能体预设与插件 id 的编译期映射（一个智能体一个预设贡献插件）。 */
const AGENT_PRESET_PLUGINS = [
  ['agent-character', characterPreset],
  ['agent-scene', scenePreset],
  ['agent-monster', monsterPreset],
  ['agent-weapon', weaponPreset],
  ['agent-vehicle', vehiclePreset],
  // 1084：电商智能体（平台档案 × 类目范式，与视觉创作骨架不同）
  ['agent-ecommerce', ecommercePreset],
  // 1085：食品智能体（形态范式 × 风味区 × 点餐渠道，面向点餐系统配图）
  ['agent-food', foodPreset],
  // 1086：家具智能体（形态 × 空间 × 风格 × 材质 × 渠道，面向家具商品系统配图）
  ['agent-furniture', furniturePreset],
] as const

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
  for (const [id, preset] of AGENT_PRESET_PLUGINS) {
    table[id] = {
      component: {
        name: id,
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
