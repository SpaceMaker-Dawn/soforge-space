import { characterPreset } from '@soforge/harness-agent-character'
import { ecommercePreset } from '@soforge/harness-agent-ecommerce'
import { foodPreset } from '@soforge/harness-agent-food'
import { furniturePreset } from '@soforge/harness-agent-furniture'
import { monsterPreset } from '@soforge/harness-agent-monster'
import { scenePreset } from '@soforge/harness-agent-scene'
import { vehiclePreset } from '@soforge/harness-agent-vehicle'
import { weaponPreset } from '@soforge/harness-agent-weapon'
import type { ProductModeId } from '@soforge/harness-domain'
import type { AgentPreset } from '../preset.ts'

/**
 * 1090 I-03：内置智能体清单（编译期常量，Q-11=A 的 8 条）。
 *
 * 「8 个 preset × 3 档」是**一个 preset 携带三套计划**（`AgentPreset.stepsByMode`），
 * 不是 24 个预设、也不是只换 system 提示词（N-05）。本清单把宿主内置表从
 * 「`['agent-<id>', preset]` 手写八行」改为单一数据源：宿主按 `pluginId` 展开，
 * 检查脚本按清单断言档位不变量（`npm run check:ai`）。
 *
 * 为什么从子路径 `@soforge/harness-agent/presets` 暴露、不进 barrel（`src/index.ts`）：
 * 本文件按设计要 import 八个 `harness-agent-*` 内容包，而它们反过来 import
 * `@soforge/harness-agent`。挂在 barrel 上会让「内容包先被加载」的入口顺序触发 ESM
 * 循环里的未初始化访问（内容包的预设常量是顶层 `const`）；留在子路径上时
 * 内容包 → barrel → 各 kit 这条链不再回指本文件，模块图保持无环。
 * 包级依赖方向仍是 `harness-agent-* → harness-agent`，故本文件**不**在
 * `package.json` 里声明这八个包（声明即在 npm 依赖图上落一个环）；
 * I-09/I-11 把八包并入 `harness-agents` 后，本清单随之降为包内相对导入，环自然消失。
 *
 * 顺序即界面顺序，与 `harness-domain` 的 `BUILTIN_AGENT_PRESET_IDS` 一一对应（等式由
 * `packages/harness-agent/scripts/check.mjs` 与 `apps/desktop/tests/domain/agent-preset-manifest.test.ts` 复算）。
 */

/** 清单条目：宿主内置插件表键 + 该智能体的编译期预设。 */
export interface AgentPresetManifestEntry {
  /** 宿主 `createAgentHostPlugins` 表键。实测与 `descriptor.presetId` 同值，等式由 `check:ai` 断言。 */
  pluginId: string
  preset: AgentPreset
}

/** 内置智能体的插件表键（自清单字面量派生，与 `harness-core` 的 `HarnessPluginId` 同集，等式由 `check:ai` 断言）。 */
export type AgentPluginId = (typeof AGENT_PRESET_MANIFEST)[number]['pluginId']

export const AGENT_PRESET_MANIFEST = [
  // 1078：五个视觉创作智能体共用五步骨架，差异只在字段词表与比例
  { pluginId: 'agent-character', preset: characterPreset },
  { pluginId: 'agent-scene', preset: scenePreset },
  { pluginId: 'agent-monster', preset: monsterPreset },
  { pluginId: 'agent-weapon', preset: weaponPreset },
  { pluginId: 'agent-vehicle', preset: vehiclePreset },
  // 1084：电商智能体（平台档案 × 类目范式，与视觉创作骨架不同）
  { pluginId: 'agent-ecommerce', preset: ecommercePreset },
  // 1085：食品智能体（形态范式 × 风味区 × 点餐渠道，面向点餐系统配图）
  { pluginId: 'agent-food', preset: foodPreset },
  // 1086：家具智能体（形态 × 空间 × 风格 × 材质 × 渠道，面向家具商品系统配图）
  { pluginId: 'agent-furniture', preset: furniturePreset },
] as const satisfies readonly AgentPresetManifestEntry[]

/** 档位 → 该档有计划（非空）的智能体，等式口径见 `harness-domain/product-mode.ts` 的 `MODE_AGENT_IDS`（AC-31）。 */
export function agentIdsWithPlan(tier: ProductModeId): string[] {
  return AGENT_PRESET_MANIFEST.filter((entry) => entry.preset.stepsByMode[tier].length > 0).map((entry) => entry.pluginId)
}
