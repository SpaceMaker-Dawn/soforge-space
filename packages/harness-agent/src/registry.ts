import type { AgentListResult, AgentPresetDescriptor } from '@spaceforge/harness-protocol'
import { AgentError, type AgentPreset } from './preset.ts'

/**
 * 智能体注册表（ARC-07 §6 模式）：提供方贡献预设，注册表聚合；
 * 插件卸载时撤销注册（ctx.effect）。
 */
export class AgentRegistry {
  private readonly sources = new Set<{ list(): AgentPreset[] }>()

  registerSource(source: { list(): AgentPreset[] }): () => void {
    this.sources.add(source)
    return () => {
      this.sources.delete(source)
    }
  }

  list(): AgentPreset[] {
    const presets: AgentPreset[] = []
    const seen = new Set<string>()
    for (const source of this.sources) {
      for (const preset of source.list()) {
        if (seen.has(preset.descriptor.presetId)) continue
        seen.add(preset.descriptor.presetId)
        presets.push(preset)
      }
    }
    return presets
  }

  get(presetId: string): AgentPreset {
    const preset = this.list().find((item) => item.descriptor.presetId === presetId)
    if (!preset) throw new AgentError('invalid_arguments', `智能体不存在: ${presetId}`)
    return preset
  }

  descriptors(): AgentListResult['agents'] {
    return this.list().map((preset) => preset.descriptor)
  }

  descriptorOf(presetId: string): AgentPresetDescriptor {
    return this.get(presetId).descriptor
  }
}
