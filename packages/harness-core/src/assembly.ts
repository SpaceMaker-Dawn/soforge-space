/**
 * Harness 内核装配契约（I-02 空壳）。
 *
 * 本文件只做纯计算：Profile → Bundle 选择、插件去重、Patch 覆盖与问题收集。
 * 不依赖 Cordis、Electron 或任何系统能力；Cordis 根上下文在 I-03 接入。
 */

export const HARNESS_PLUGIN_IDS = [
  'runtime-core',
  'store-workspace-db',
  'auth-bridge',
  'audit-jsonl',
  'confirm-native',
  'llm-gateway',
  'comfy-gateway',
  'engine-comfyui',
  'skill-registry',
  'skill-provider-builtin',
  'skill-provider-custom',
  'skill-provider-extension',
  'tool-registry',
  'tool-comfy-image',
  'tool-llm-text',
  'agent-runtime',
  'agent-character',
  // 1078：场景/怪物/武器/载具四个内置视觉创作智能体预设插件
  'agent-scene',
  'agent-monster',
  'agent-weapon',
  'agent-vehicle',
  // 1084：电商智能体预设插件（平台档案 × 类目范式）
  'agent-ecommerce',
  // 1085：食品智能体预设插件（形态范式 × 风味区 × 点餐渠道）
  'agent-food',
  // 1086：家具智能体预设插件（形态 × 空间 × 风格 × 材质 × 发布渠道）
  'agent-furniture',
  'transport-mcp',
  'transport-ipc',
  'policy-approval',
  'policy-quota',
  'policy-egress',
  'dev-hmr',
] as const

export type HarnessPluginId = (typeof HARNESS_PLUGIN_IDS)[number]

export type HarnessProfile = 'desktop' | 'mcp-only' | 'dev'

export const HARNESS_PROFILES: readonly HarnessProfile[] = ['desktop', 'mcp-only', 'dev']

export interface PluginEntry {
  id: HarnessPluginId
  enabled?: boolean
  config?: Readonly<Record<string, unknown>>
}

export interface HarnessBundle {
  id: string
  plugins: readonly PluginEntry[]
}

export interface HarnessPatchEntry {
  id: string
  enabled?: boolean
  config?: Readonly<Record<string, unknown>>
}

export interface HarnessPatch {
  entries: readonly HarnessPatchEntry[]
}

export type AssemblyIssueCode =
  | 'unknown_bundle'
  | 'duplicate_plugin'
  | 'unknown_patch_target'
  | 'patch_id_mismatch'
  | 'plugin_missing'
  | 'plugin_failed'
  | 'plugin_pending'

export interface AssemblyIssue {
  code: AssemblyIssueCode
  pluginId?: string
  message: string
}

export interface AssemblyResult {
  profile: HarnessProfile
  plugins: readonly PluginEntry[]
  issues: readonly AssemblyIssue[]
  ok: boolean
}

/** Profile 只决定装哪些 bundle；bundle 顺序即装配顺序。 */
export const PROFILE_BUNDLES: Readonly<Record<HarnessProfile, readonly string[]>> = {
  'desktop': ['desktop-core', 'comfy', 'llm', 'agents', 'transport-desktop'],
  'mcp-only': ['mcp-core', 'comfy', 'transport-mcp'],
  'dev': ['desktop-core', 'comfy', 'llm', 'agents', 'transport-desktop', 'dev-tools'],
}

export function isHarnessPluginId(value: unknown): value is HarnessPluginId {
  return typeof value === 'string' && (HARNESS_PLUGIN_IDS as readonly string[]).includes(value)
}

export function isHarnessProfile(value: unknown): value is HarnessProfile {
  return value === 'desktop' || value === 'mcp-only' || value === 'dev'
}

/**
 * 纯函数装配：不加载模块、不执行插件。
 * - bundle 缺失记为 unknown_bundle，继续装配其余；
 * - 同一插件出现两次记为 duplicate_plugin，保留先出现者；
 * - patch 指向未装配的插件记为 unknown_patch_target，不新增插件。
 */
export function resolveAssembly(
  profile: HarnessProfile,
  bundles: readonly HarnessBundle[],
  patch: HarnessPatch = { entries: [] },
): AssemblyResult {
  const issues: AssemblyIssue[] = []
  const byId = new Map(bundles.map((bundle) => [bundle.id, bundle]))
  const ordered: PluginEntry[] = []
  const seen = new Set<HarnessPluginId>()

  for (const bundleId of PROFILE_BUNDLES[profile]) {
    const bundle = byId.get(bundleId)
    if (!bundle) {
      issues.push({ code: 'unknown_bundle', message: `bundle 未提供：${bundleId}` })
      continue
    }
    for (const entry of bundle.plugins) {
      if (seen.has(entry.id)) {
        issues.push({
          code: 'duplicate_plugin',
          pluginId: entry.id,
          message: `插件重复装配：${entry.id}（来自 ${bundleId}）`,
        })
        continue
      }
      seen.add(entry.id)
      ordered.push({ ...entry, config: entry.config ? { ...entry.config } : undefined })
    }
  }

  const patched = ordered.map((entry) => ({ ...entry }))
  for (const update of patch.entries) {
    const index = patched.findIndex((entry) => entry.id === update.id)
    if (index < 0) {
      issues.push({
        code: 'unknown_patch_target',
        pluginId: update.id,
        message: `patch 指向未装配的插件：${update.id}`,
      })
      continue
    }
    const current = patched[index]!
    patched[index] = {
      ...current,
      ...(update.enabled === undefined ? {} : { enabled: update.enabled }),
      config: update.config ? { ...current.config, ...update.config } : current.config,
    }
  }

  return { profile, plugins: patched, issues, ok: issues.length === 0 }
}

export function formatAssemblyIssues(issues: readonly AssemblyIssue[]): string {
  return issues.map((issue) => `[${issue.code}] ${issue.message}`).join('\n')
}

/** 只启用被显式关闭以外的插件；默认启用。 */
export function enabledPlugins(result: AssemblyResult): readonly PluginEntry[] {
  return result.plugins.filter((entry) => entry.enabled !== false)
}
