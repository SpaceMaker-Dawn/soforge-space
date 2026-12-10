import type {
  AuditService,
  AuthService,
  ConfirmOutcome,
  ConfirmService,
  ConfirmationRequest,
  HarnessAuditEntry,
  HarnessContext,
  HarnessPluginTable,
} from '@soforge/harness-core'
import type { HarnessAuditEntry as AppAuditEntry } from '@soforge/harness-runtime'
import type { WorkspaceDb } from './workspace-db'
import type { HarnessAuditStore } from './audit-store'

export interface InfrastructureBindings {
  db: Pick<WorkspaceDb, 'listSkills' | 'listCustomSkills'>
  authStore: { currentUserId(): string | null }
  license: { requireAccess(userId: string): { userId: string } }
  auditStore: Pick<HarnessAuditStore, 'audit' | 'auditRequired'>
  confirm(request: ConfirmationRequest): Promise<ConfirmOutcome>
}

/** ctx.store 的宿主端口：技能目录消费的存储读取面；B5 接入 IPC handler 后在此加宽。 */
export type WorkspaceStoreService = Pick<WorkspaceDb, 'listSkills' | 'listCustomSkills'>

declare module 'cordis' {
  interface Context {
    store?: WorkspaceStoreService
  }
  interface Events {
    'auth/account-changed': (previousUserId: string) => void
  }
}

/**
 * 把宿主已有的 store/auth/audit/confirm 包成 Cordis 插件（1068 I-03；B2 收口）。
 *
 * 这些插件只做适配：不复制业务规则、不改变调用结果、不接管生命周期。
 * 底层连接由宿主持有：ctx.store 直接暴露宿主存储的读取面（技能目录与
 * IPC handler 消费同一形状），插件卸载只撤销服务，不关闭底层数据库。
 */
export function createInfrastructurePlugins(bindings: InfrastructureBindings): HarnessPluginTable {
  const storePlugin = {
    name: 'store-workspace-db',
    apply(ctx: HarnessContext) {
      ctx.provide('store', bindings.db)
    },
  }

  const authPlugin = {
    name: 'auth-bridge',
    apply(ctx: HarnessContext) {
      const service: AuthService = {
        currentUserId: () => bindings.authStore.currentUserId(),
        requireAccess: (userId: string) => bindings.license.requireAccess(userId),
        notifyAccountChanged: (previousUserId: string) => {
          ctx.emit('auth/account-changed', previousUserId)
        },
      }
      ctx.provide('auth', service)
    },
  }

  const auditPlugin = {
    name: 'audit-jsonl',
    apply(ctx: HarnessContext) {
      const service: AuditService = {
        write: (entry) => bindings.auditStore.audit(toAppEntry(entry)),
        writeRequired: (entry) => bindings.auditStore.auditRequired(toAppEntry(entry)),
      }
      ctx.provide('audit', service)
    },
  }

  const confirmPlugin = {
    name: 'confirm-native',
    apply(ctx: HarnessContext) {
      const service: ConfirmService = {
        request: (request: ConfirmationRequest) => bindings.confirm(request),
      }
      ctx.provide('confirm', service)
    },
  }

  return {
    'store-workspace-db': { component: storePlugin },
    'auth-bridge': { component: authPlugin },
    'audit-jsonl': { component: auditPlugin },
    'confirm-native': { component: confirmPlugin },
  }
}

function toAppEntry(entry: HarnessAuditEntry): AppAuditEntry {
  return {
    time: entry.time,
    client: entry.client,
    tool: entry.tool,
    ...(entry.skillId === undefined ? {} : { skillId: entry.skillId }),
    ...(entry.runId === undefined ? {} : { runId: entry.runId }),
    ...(entry.confirmation === undefined ? {} : { confirmation: entry.confirmation }),
    ...(entry.status === undefined ? {} : { status: entry.status }),
    ...(entry.errorCode === undefined ? {} : { errorCode: entry.errorCode as AppAuditEntry['errorCode'] }),
  }
}
