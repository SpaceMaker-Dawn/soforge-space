import type { HarnessBundle, HarnessPluginId } from '@spaceforge/harness-core'

const entries = (ids: readonly HarnessPluginId[]) => ids.map((id) => ({ id }))

/**
 * 编译期 Bundle 事实源。Profile 只选择 bundle；具体成员在这里维护，
 * 宿主启动时不再另传一份插件 id 列表。
 */
export const HARNESS_BUNDLES: readonly HarnessBundle[] = [
  {
    id: 'desktop-core',
    plugins: entries([
      'store-workspace-db',
      'auth-bridge',
      'audit-jsonl',
      'confirm-native',
      'skill-registry',
      'skill-provider-builtin',
      'skill-provider-custom',
      'runtime-core',
      'tool-registry',
    ]),
  },
  { id: 'comfy', plugins: entries(['comfy-gateway', 'engine-comfyui', 'tool-comfy-image']) },
  { id: 'llm', plugins: entries(['llm-gateway']) },
  {
    id: 'agents',
    plugins: entries([
      'agent-runtime',
      'agent-character',
      'agent-scene',
      'agent-monster',
      'agent-weapon',
      'agent-vehicle',
      'agent-ecommerce',
      'agent-food',
      'agent-furniture',
    ]),
  },
  // 桌面宿主同时提供 IPC 与 MCP 传输；保留既有 MCP 启动行为。
  { id: 'transport-desktop', plugins: entries(['transport-ipc', 'transport-mcp']) },
  { id: 'transport-mcp', plugins: entries(['transport-mcp']) },
  {
    id: 'mcp-core',
    plugins: entries([
      'store-workspace-db',
      'auth-bridge',
      'audit-jsonl',
      'confirm-native',
      'skill-registry',
      'skill-provider-builtin',
      'skill-provider-custom',
      'runtime-core',
      'tool-registry',
    ]),
  },
  { id: 'dev-tools', plugins: entries(['dev-hmr']) },
]
