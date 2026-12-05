import { characterPreset } from './character.ts'
import { ecommercePreset } from './ecommerce.ts'
import { foodPreset } from './food.ts'
import { furniturePreset } from './furniture.ts'
import { monsterPreset } from './monster.ts'
import { scenePreset } from './scene.ts'
import { vehiclePreset } from './vehicle.ts'
import { weaponPreset } from './weapon.ts'
import type { ProductModeId } from '@soforge/harness-mode'
import type { AgentPreset } from '../preset.ts'

/**
 * 1090 I-03 / 1092 I-06：内置智能体清单（编译期常量，Q-11=A 的 8 条）。
 *
 * 「8 个 preset × 3 档」是**一个 preset 携带三套计划**（`AgentPreset.stepsByMode`），
 * 不是 24 个预设、也不是只换 system 提示词（N-05）。本清单是宿主内置表的单一数据源，
 * 检查脚本按清单断言档位不变量（`npm run check:ai`）。
 *
 * 清单保留在子路径 `@soforge/harness-agent/presets`、不进 barrel（`src/index.ts`）：
 * 只需要 executor / registry 的消费方（宿主、测试）不应被强制加载 8 份预设数据与
 * 12 份辅助词表。1092 I-06 起 preset 与词表都是包内相对导入，文件加载顺序不再构成环。
 *
 * 顺序即界面顺序，与 `harness-mode` 的 `MODE_AGENT_IDS` 一一对应（等式由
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

// 8 份 preset 与 12 份辅助词表经公开子路径 `@soforge/harness-agent/presets` 具名转出，
// 供宿主测试与装配侧消费；不新增其他 exports 子路径。
export { characterPreset } from './character.ts'
export { scenePreset } from './scene.ts'
export { monsterPreset } from './monster.ts'
export { weaponPreset } from './weapon.ts'
export { vehiclePreset } from './vehicle.ts'
export { ecommercePreset } from './ecommerce.ts'
export { foodPreset } from './food.ts'
export { furniturePreset } from './furniture.ts'
export { ECOMMERCE_CATEGORIES } from './data/ecommerce/taxonomy.ts'
export { ECOMMERCE_PLATFORMS } from './data/ecommerce/platforms.ts'
export {
  FOOD_INGREDIENTS,
  FOOD_METHODS,
  FOOD_PORTIONS,
  FOOD_SERVING_TEMPS,
  FOOD_TASTES,
  FOOD_VESSELS,
} from './data/food/attributes.ts'
export { FOOD_CHANNELS } from './data/food/channels.ts'
export { FOOD_FLAVORS } from './data/food/flavors.ts'
export { FOOD_FORMS } from './data/food/forms.ts'
export {
  FURNITURE_AUDIENCES,
  FURNITURE_COMPOSITIONS,
  FURNITURE_HARDWARES,
  FURNITURE_INFO_FIELDS,
  FURNITURE_INSTALLS,
  FURNITURE_PALETTES,
  FURNITURE_SIZES,
} from './data/furniture/attributes.ts'
export { FURNITURE_CHANNELS } from './data/furniture/channels.ts'
export { FURNITURE_FORMS } from './data/furniture/forms.ts'
export { FURNITURE_MATERIALS } from './data/furniture/materials.ts'
export { FURNITURE_ROOMS } from './data/furniture/rooms.ts'
export { FURNITURE_STYLES } from './data/furniture/styles.ts'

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

/** 档位 → 该档有计划（非空）的智能体，等式口径见 `@soforge/harness-mode` 的 `MODE_AGENT_IDS`（AC-31）。 */
export function agentIdsWithPlan(tier: ProductModeId): string[] {
  return AGENT_PRESET_MANIFEST.filter((entry) => entry.preset.stepsByMode[tier].length > 0).map((entry) => entry.pluginId)
}
