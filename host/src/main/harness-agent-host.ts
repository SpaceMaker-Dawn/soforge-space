import { BrowserWindow } from 'electron'
import type { HarnessContext, HarnessPluginTable } from '@spaceforge/harness-core'
import { AgentExecutor, AgentRegistry, type AgentGateway, type AgentPreset } from '@spaceforge/harness-agent'
import { ipCharacterPreset } from '@spaceforge/harness-agent-ip-character'
import { AgentError } from '@spaceforge/harness-agent'
import { IPC } from '@desktop/shared/ipc'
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
  broadcastStep(payload: { agentRunId: string; step: unknown }): void
}

type ExecutorGateway = AgentGateway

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
      // 取消传播由 wait() 轮询负责：外层 signal 中止即取消底层技能运行
      const context = { client: 'agent', signal: new AbortController().signal }
      try {
        const snapshot = await runtime.invoke(
          {
            skillId: args.skillId,
            prompt: args.prompt,
            ...(args.negativePrompt ? { negativePrompt: args.negativePrompt } : {}),
            count: args.count ?? 1,
            ...(args.ratio ? { ratio: args.ratio } : {}),
            ...(args.reference ? { reference: args.reference } : {}),
          },
          context,
        )
        const wait = async () => {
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
        }
        return { runId: snapshot.runId, wait }
      } catch (error) {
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
  return status === 'queued' || status === 'running'
}

/** 预设来源包装：把常量预设暴露给注册表 */
function presetSource(presets: readonly AgentPreset[]): { list(): AgentPreset[] } {
  return { list: () => [...presets] }
}

export function createAgentHostPlugins(deps: AgentHostDeps): HarnessPluginTable {
  const registry = new AgentRegistry()
  return {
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
          const executor = new AgentExecutor({ gateway, registry })
          ctx.on('auth/account-changed', (previousUserId: string) => {
            executor.cancelOwner(previousUserId)
          })
          ctx.provide('agents', executor)
          ctx.effect(() => () => void executor.dispose())
        },
      },
    },
    'agent-ip-character': {
      component: {
        name: 'agent-ip-character',
        inject: ['agents'],
        apply(ctx: HarnessContext) {
          // 卸载本插件即撤销预设来源；注册表在本文件插件表闭包内共享
          const unregister = registry.registerSource(presetSource([ipCharacterPreset]))
          ctx.effect(() => unregister)
        },
      },
    },
  }
}

export function broadcastAgentStep(payload: { agentRunId: string; step: unknown }): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.agentStepEvent, payload)
  }
}
