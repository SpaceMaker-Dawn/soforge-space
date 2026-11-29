import type { HarnessContext, HarnessPluginTable } from '@spaceforge/harness-core'
import { ToolRegistry } from '@spaceforge/harness-core'
import type { AgentExecutor } from '@spaceforge/harness-agent'
import type { LlmService } from '@spaceforge/harness-llm'
import {
  HarnessMcpServer,
  HarnessRuntime,
  HarnessSkillCatalog,
  BuiltinSkillSource,
  CustomSkillSource,
  type HarnessComfyGateway,
  type McpTransportStore,
} from '@spaceforge/harness-runtime'
import { createAgentHostPlugins } from './harness-agent-host'
import { createInfrastructurePlugins, type InfrastructureBindings } from './harness-bindings'
import type { WorkspaceDb } from './workspace-db'
import type { EngineManager } from './engine-manager'
import { createModelRouter, type ModelConnectionService } from './model-connection-service'
import { effectiveComfyEndpoint } from '@spaceforge/harness-protocol'
import type { AgentRunSnapshot, ComfyEngineConfig, ComfyEngineSaveResult, ComfyEngineStatus } from '@spaceforge/harness-protocol'

export interface HarnessPluginDeps extends InfrastructureBindings {
  db: WorkspaceDb
  /** 1076：模型连接（含激活切换与回落统一配置） */
  models: ModelConnectionService
  comfy: HarnessComfyGateway
  engine: EngineManager
  transportStore: McpTransportStore
  serverVersion: string
  /** 1070：智能体步骤事件广播（窗口级） */
  broadcastStep?(payload: { agentRunId: string; step: unknown }): void
  /** 智能体运行进入终态时的宿主通知钩子。 */
  notifyRunSettled?(snapshot: AgentRunSnapshot): void
}

/** ctx.engine 的宿主端口：引擎生命周期与当前端点；sendStatus/autoStart/dispose 留在宿主。 */
export interface HarnessEngineService {
  getConfig(): ComfyEngineConfig
  getStatus(): ComfyEngineStatus
  start(): Promise<ComfyEngineStatus>
  stop(): Promise<ComfyEngineStatus>
  probe(): Promise<ComfyEngineStatus>
  saveConfig(value: unknown): Promise<ComfyEngineSaveResult>
  isRunning(): boolean
  endpoint(): string
}

declare module 'cordis' {
  interface Context {
    skills?: HarnessSkillCatalog
    harness?: HarnessRuntime
    llm?: LlmService
    /** 1076：模型连接的 CRUD/激活/探测与公共状态 */
    models?: ModelConnectionService
    mcp?: HarnessMcpServer
    comfy?: HarnessComfyGateway
    engine?: HarnessEngineService
    /** 1070：智能体执行器（注册表 + 计划执行） */
    agents?: AgentExecutor
  }
}

/**
 * Harness 运行时插件组（1068 I-04）。
 *
 * 技能目录、运行服务与 MCP 传输各自是插件；依赖通过 inject 声明，
 * 装配顺序由服务依赖决定，卸载时按逆序撤销。
 */
export function createHarnessPlugins(deps: HarnessPluginDeps): HarnessPluginTable {
  return {
    ...createInfrastructurePlugins(deps),
    'llm-gateway': {
      component: {
        name: 'llm-openai',
        apply(ctx: HarnessContext) {
          const llm = createModelRouter(deps.models)
          ctx.provide('llm', llm)
          ctx.provide('models', deps.models)
          const state = deps.models.state()
          console.info(
            `[harness] llm source=${state.effective.source} configured=${llm.configured}`
            + `${state.effective.model ? ` model=${state.effective.model}` : ''}`
            + ` connections=${state.connections.length} persisted=${state.persisted}`,
          )
        },
      },
    },
    'comfy-gateway': {
      component: {
        name: 'comfy-gateway',
        apply(ctx: HarnessContext) {
          ctx.provide('comfy', deps.comfy)
        },
      },
    },
    'engine-comfyui': {
      component: {
        name: 'engine-comfyui',
        apply(ctx: HarnessContext) {
          const service: HarnessEngineService = {
            getConfig: () => deps.engine.getConfig(),
            getStatus: () => deps.engine.getStatus(),
            start: () => deps.engine.start(),
            stop: () => deps.engine.stop(),
            probe: () => deps.engine.probe(),
            saveConfig: (value) => deps.engine.saveConfig(value),
            isRunning: () => deps.engine.isRunning(),
            endpoint: () => effectiveComfyEndpoint(deps.engine.getConfig()),
          }
          ctx.provide('engine', service)
        },
      },
    },
    'tool-registry': {
      component: {
        name: 'tool-registry',
        apply(ctx: HarnessContext) {
          ctx.provide('tools', new ToolRegistry())
        },
      },
    },
    'skill-registry': {
      component: {
        name: 'skill-registry',
        inject: ['auth'],
        apply(ctx: HarnessContext) {
          const catalog = new HarnessSkillCatalog({
            currentUserId: () => ctx.auth!.currentUserId(),
            requireAccess: (userId: string) => ctx.auth!.requireAccess(userId),
          })
          ctx.provide('skills', catalog)
        },
      },
    },
    'skill-provider-builtin': {
      component: {
        name: 'skill-provider-builtin',
        inject: ['store', 'skills'],
        apply(ctx: HarnessContext) {
          const unregister = ctx.skills!.registerSource(new BuiltinSkillSource(ctx.store!))
          ctx.effect(() => unregister)
        },
      },
    },
    'skill-provider-custom': {
      component: {
        name: 'skill-provider-custom',
        inject: ['store', 'skills'],
        apply(ctx: HarnessContext) {
          const unregister = ctx.skills!.registerSource(new CustomSkillSource(ctx.store!))
          ctx.effect(() => unregister)
        },
      },
    },
    'runtime-core': {
      component: {
        name: 'runtime-core',
        inject: ['skills', 'audit', 'confirm', 'comfy', 'engine'],
        apply(ctx: HarnessContext) {
          const runtime = new HarnessRuntime({
            catalog: ctx.skills!,
            comfy: ctx.comfy!,
            store: {
              audit: (entry) => ctx.audit!.write(entry),
              auditRequired: (entry) => ctx.audit!.writeRequired(entry),
            },
            endpoint: () => ctx.engine!.endpoint(),
            confirm: (request) => ctx.confirm!.request(request),
          })
          ctx.on('auth/account-changed', (previousUserId: string) => {
            runtime.cancelOwner(previousUserId)
          })
          ctx.provide('harness', runtime)
          ctx.effect(() => () => runtime.dispose())
        },
      },
    },
    'tool-comfy-image': {
      component: {
        name: 'tool-comfy-image',
        inject: ['tools', 'comfy', 'engine'],
        apply(ctx: HarnessContext) {
          const registry = ctx.tools!
          const comfy = ctx.comfy!
          const endpoint = () => ctx.engine!.endpoint()
          const disposers = [
            registry.register({
              name: 'comfy.probe',
              description: '探测 ComfyUI 端点是否在线',
              invoke: () => comfy.probe(endpoint()),
            }),
            registry.register({
              name: 'comfy.upload',
              description: '上传参考图并返回 ComfyUI 引用',
              invoke: (input: { filename: string; mimeType: string; bytes: ArrayBuffer }) =>
                comfy.upload(endpoint(), input.filename, input.mimeType, input.bytes),
            }),
            registry.register({
              name: 'comfy.queue',
              description: '提交工作流并返回 promptId',
              invoke: (input: { workflow: unknown; clientId: string }) =>
                comfy.queue(endpoint(), input.workflow, input.clientId),
            }),
            registry.register({
              name: 'comfy.history',
              description: '读取一次 prompt 的历史结果',
              invoke: (input: { promptId: string }) => comfy.history(endpoint(), input.promptId),
            }),
            registry.register({
              name: 'comfy.stop',
              description: '停止指定 prompt',
              invoke: (input: { promptId: string }) => comfy.stop(endpoint(), input.promptId),
            }),
          ]
          ctx.effect(() => () => {
            for (const dispose of disposers) dispose()
          })
        },
      },
    },
    'transport-mcp': {
      component: {
        name: 'transport-mcp',
        inject: ['harness', 'audit'],
        apply(ctx: HarnessContext) {
          const server = new HarnessMcpServer({
            store: deps.transportStore,
            api: ctx.harness!,
            serverVersion: deps.serverVersion,
            audit: (entry) => ctx.audit!.write(entry),
          })
          ctx.provide('mcp', server)
          ctx.effect(() => {
            void server.listen().catch((error) => {
              console.error('Harness MCP startup failed', error)
            })
            return () => server.close()
          })
        },
      },
    },
    ...createAgentHostPlugins({
      db: deps.db,
      license: deps.license,
      broadcastStep: deps.broadcastStep ?? (() => undefined),
      ...(deps.notifyRunSettled ? { notifyRunSettled: deps.notifyRunSettled } : {}),
    }),
  }
}
