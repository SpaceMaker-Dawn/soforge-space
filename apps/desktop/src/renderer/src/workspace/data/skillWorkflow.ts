// 工作流分析规则已下沉到核心；保留本模块作为过渡入口。
export {
  WorkflowImportError,
  parseSkillWorkflow,
  skillDefaultsFromAnalysis,
} from '@/core'
export type { ParsedSkillWorkflow, WorkflowImportErrorCode } from '@/core'
