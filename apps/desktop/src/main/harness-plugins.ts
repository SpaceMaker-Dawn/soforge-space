import type { HarnessContext, HarnessPluginId, HarnessPluginTable } from '@spaceforge/harness-core'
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
  'skill-registry',
  'runtime-core',
  'transport-mcp',
]

export interface HarnessPluginDeps extends InfrastructureBindings {
  db: WorkspaceDb
  comfy: HarnessComfyGateway
  endpoint(): string
  transportStore: McpTransportStore
  serverVersion: string
}

declare module 'cordis' {
  interface Context {
    skills?: HarnessSkillCatalog
    harness?: HarnessRuntime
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
