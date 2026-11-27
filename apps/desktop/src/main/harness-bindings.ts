import type {
  AuditService,
  AuthService,
  ConfirmService,
  ConfirmationRequest,
  CustomSkillBinding,
  HarnessAuditEntry,
  HarnessContext,
  HarnessPluginTable,
  SkillBinding,
  StoreService,
} from '@spaceforge/harness-core'
import type { HarnessAuditEntry as AppAuditEntry } from '@spaceforge/harness-runtime'
import type { WorkspaceDb } from './workspace-db'
import type { HarnessStore } from './harness-store'

export interface InfrastructureBindings {
  db: Pick<WorkspaceDb, 'listSkills' | 'listCustomSkills'>
  authStore: { currentUserId(): string | null }
  license: { requireAccess(userId: string): { userId: string } }
  auditStore: Pick<HarnessStore, 'audit' | 'auditRequired'>
  confirm(request: ConfirmationRequest): Promise<boolean>
}

/**
 * 把宿主已有的 store/auth/audit/confirm 包成 Cordis 插件（1068 I-03）。
 *
 * 这些插件只做适配：不复制业务规则、不改变调用结果、不接管生命周期。
 * 底层连接由宿主持有，因此 `store.close()` 是空操作。
 */
export function createInfrastructurePlugins(bindings: InfrastructureBindings): HarnessPluginTable {
  const storePlugin = {
    name: 'store-workspace-db',
    apply(ctx: HarnessContext) {
      const service: StoreService = {
        listSkillBindings(ownerId: string): readonly SkillBinding[] {
          return bindings.db.listSkills(ownerId).map((row) => ({
            skillId: row.skillId,
            enabled: row.enabled,
            updatedAt: row.updatedAt,
          }))
        },
        listCustomSkills(ownerId: string): readonly CustomSkillBinding[] {
          return bindings.db.listCustomSkills(ownerId).map((row) => ({
            skillId: row.skillId,
            name: row.name,
            description: row.description,
            enabled: row.enabled,
            acceptsReference: Boolean(row.analysis.imageInputId),
            params: row.analysis.params.map((field) => ({
              id: field.id,
              kind: field.kind,
              label: field.label,
              ...(field.min === undefined ? {} : { min: field.min }),
              ...(field.max === undefined ? {} : { max: field.max }),
              ...(field.step === undefined ? {} : { step: field.step }),
              ...(field.suggestions === undefined ? {} : { suggestions: field.suggestions }),
            })),
            updatedAt: row.updatedAt,
          }))
        },
        close() {
          // 底层 WorkspaceDb 由主进程持有，插件卸载不关闭它。
        },
      }
      ctx.provide('store', service)
    },
  }

  const authPlugin = {
    name: 'auth-bridge',
    apply(ctx: HarnessContext) {
      const service: AuthService = {
        currentUserId: () => bindings.authStore.currentUserId(),
        requireAccess: (userId: string) => bindings.license.requireAccess(userId),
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
