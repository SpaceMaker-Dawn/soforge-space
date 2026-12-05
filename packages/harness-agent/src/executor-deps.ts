/**
 * 执行器的跨包依赖面：技能映射与档位/模型类型。
 * 集中于此以保持 executor.ts 导入段行数与 1089 文档行锚稳定。
 */
export { builtinSkillSpecOf, skillIdOfTool } from '@soforge/harness-skill'
export { resolveLlmSlot, type ModelSlot, type ProductModeId } from '@soforge/harness-mode'
