import type { AgentPresetDescriptor } from './ipc'

/** 1082：面板只列启用中的智能体；设置未记录时默认启用（与设置页口径一致）。 */
export function enabledAgentEntries(
  agents: readonly AgentPresetDescriptor[],
  settings: Readonly<Record<string, boolean>>,
): AgentPresetDescriptor[] {
  return agents.filter((agent) => settings[agent.presetId] ?? true)
}
