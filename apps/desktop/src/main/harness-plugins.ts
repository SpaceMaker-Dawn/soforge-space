import type { HarnessContext, HarnessPluginId, HarnessPluginTable } from '@spaceforge/harness-core'
import { ToolRegistry } from '@spaceforge/harness-core'
import { createOpenAiCompatibleLlm, type LlmService } from '@spaceforge/harness-llm'
import {
  HarnessMcpServer,
  HarnessRuntime,
  HarnessSkillCatalog,
  type HarnessComfyGateway,
  type McpTransportStore,
} from '@spaceforge/harness-runtime'
import { createInfrastructurePlugins, type InfrastructureBindings } from './harness-bindings'
import type { WorkspaceDb } from './workspace-db'

export const HARNESS_PLUGIN_IDS: readonly HarnessPluginId[] = [
  'store-workspace-db',
  'auth-bridge',
  'audit-jsonl',
  'confirm-native',
  'llm-gateway',
  'tool-registry',
  'skill-registry',
  'runtime-core',
  'tool-comfy-image',
  'transport-mcp',
]

export interface HarnessPluginDeps extends InfrastructureBindings {
  db: WorkspaceDb
  llm?: { baseUrl?: string; apiKey?: string; model?: string }
  comfy: HarnessComfyGateway
  endpoint(): string
  transportStore: McpTransportStore
  serverVersion: string
}

declare module 'cordis' {
  interface Context {
    skills?: HarnessSkillCatalog
    harness?: HarnessRuntime
    llm?: LlmService
    mcp?: HarnessMcpServer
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
          const llm = createOpenAiCompatibleLlm(deps.llm ?? {})
          ctx.provide('llm', llm)
          console.info(
            `[harness] llm configured=${llm.configured}${llm.model ? ` model=${llm.model}` : ''}`,
          )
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
        inject: ['store', 'auth'],
        apply(ctx: HarnessContext) {
          const catalog = new HarnessSkillCatalog({
            db: deps.db,
            currentUserId: () => deps.authStore.currentUserId(),
            requireAccess: (userId: string) => deps.license.requireAccess(userId),
          })
          ctx.provide('skills', catalog)
        },
      },
    },
    'runtime-core': {
      component: {
        name: 'runtime-core',
        inject: ['skills', 'audit', 'confirm'],
        apply(ctx: HarnessContext) {
          const runtime = new HarnessRuntime({
            catalog: ctx.skills!,
            comfy: deps.comfy,
            store: {
              audit: (entry) => ctx.audit!.write(entry),
              auditRequired: (entry) => ctx.audit!.writeRequired(entry),
            },
            endpoint: deps.endpoint,
            confirm: deps.confirm,
          })
          ctx.provide('harness', runtime)
          ctx.effect(() => () => runtime.dispose())
        },
      },
    },
    'tool-comfy-image': {
      component: {
        name: 'tool-comfy-image',
        inject: ['tools'],
        apply(ctx: HarnessContext) {
          const registry = ctx.tools!
          const disposers = [
            registry.register({
              name: 'comfy.probe',
              description: '探测 ComfyUI 端点是否在线',
              invoke: () => deps.comfy.probe(deps.endpoint()),
            }),
            registry.register({
              name: 'comfy.upload',
              description: '上传参考图并返回 ComfyUI 引用',
              invoke: (input: { filename: string; mimeType: string; bytes: ArrayBuffer }) =>
                deps.comfy.upload(deps.endpoint(), input.filename, input.mimeType, input.bytes),
            }),
            registry.register({
              name: 'comfy.queue',
              description: '提交工作流并返回 promptId',
              invoke: (input: { workflow: unknown; clientId: string }) =>
                deps.comfy.queue(deps.endpoint(), input.workflow, input.clientId),
            }),
            registry.register({
              name: 'comfy.history',
              description: '读取一次 prompt 的历史结果',
              invoke: (input: { promptId: string }) => deps.comfy.history(deps.endpoint(), input.promptId),
            }),
            registry.register({
              name: 'comfy.stop',
              description: '停止指定 prompt',
              invoke: (input: { promptId: string }) => deps.comfy.stop(deps.endpoint(), input.promptId),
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
        inject: ['harness'],
        apply(ctx: HarnessContext) {
          const server = new HarnessMcpServer({
            store: deps.transportStore,
            api: ctx.harness!,
            serverVersion: deps.serverVersion,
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
  }
}
