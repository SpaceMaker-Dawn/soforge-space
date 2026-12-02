import type { AgentPresetDescriptor } from './ipc'

/** 1082：面板只列启用中的智能体；设置未记录时默认启用（与设置页口径一致）。 */
export function enabledAgentEntries(
  agents: readonly AgentPresetDescriptor[],
  settings: Readonly<Record<string, boolean>>,
): AgentPresetDescriptor[] {
  return agents.filter((agent) => settings[agent.presetId] ?? true)
}

/** 1082：打开运行弹窗时的预选——指定智能体仍在目录则优先，否则回落首个。 */
export function pickInitialAgentId(
  agents: readonly AgentPresetDescriptor[],
  preferred?: string | null,
): string {
  if (preferred && agents.some((agent) => agent.presetId === preferred)) return preferred
  return agents[0]?.presetId ?? ''
}
