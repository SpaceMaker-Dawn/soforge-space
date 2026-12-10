/**
 * 执行器的跨包依赖面：运行期自主循环入口。
 * 集中于此以保持 executor.ts 导入段行数与 1089 文档行锚稳定。
 *
 * 1093 I-06：档位轴与 `resolveLlmSlot` / `ModelSlot` 引用随档位表退场，
 * `ModelSlot` 类型改由协议层提供；本文件不再转出档位相关符号。
 */
export { runAgentLoop } from './loop.ts'
