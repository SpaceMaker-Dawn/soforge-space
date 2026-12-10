import { AGENT_RUN_MODES, type AgentRunInputMode } from '@soforge/harness-protocol'

/**
 * 1094 会话态可扩展轮（路线 (b) 第 3 行）：执行器侧的**形态声明表**。
 *
 * 立项理由：形态校验原本在协议 union、宿主 `VALID_MODES`、执行器 if 链三处各写一遍字面量，
 * 加一个形态要同步改三处且没有任何东西保证它们一致。本批把协议收成 `AGENT_RUN_MODES` 元组
 * （唯一增员点）、宿主白名单改为从元组派生、执行器改为读下面这张表——新形态 = 元组加一项 +
 * 本表加一行，三处不再各自分叉。
 *
 * 表放在包内而非协议：载荷字段与「空值是否算错」属执行语义，不是客户端可见契约；渲染层的
 * 同名概念在 `apps/desktop/src/renderer/src/workspace/composerModes.ts`（含词条键、图标等 UI 轴）。
 * 包不 import electron、不 import 客户端（AGENTS.md §3 包边界）。
 */

/** 形态承载用户文本的 `AgentRunInput` 字段位（执行器只认这两个文本位） */
export type AgentRunPayloadField = 'chapterText' | 'instruction'

export interface AgentRunModeSpec {
  /** 协议枚举成员（`AGENT_RUN_MODES` 的值） */
  mode: AgentRunInputMode
  /** 提交载荷取哪个字段 */
  payloadField: AgentRunPayloadField
  /** 载荷为空即拒——`executor.ts` 的原「analyze 需要文本」硬约束的数据化表达 */
  requiresPayload: boolean
  /** `requiresPayload` 为真时的用户面错误串（保持既有措辞，不因数据化而改文案） */
  emptyPayloadError?: string
}

/**
 * 三值与协议元组同集（`agentRunModeTableProblem()` 复算，缺一即返回问题串）。
 * `extract` 是 `@deprecated` 历史别名：宿主边界已归一为 `analyze`，这里仍留一行是为了
 * 让**不经 IPC 的包 API 直调**（含历史测试与快照回放）也按同一载荷口径校验。
 * `create` 的 `requiresPayload` 记 **false**——那是执行器今天的实况（空指令不在服务端拦），
 * 本批只把判定数据化，不趁机收紧校验语义。
 */
export const AGENT_RUN_MODE_SPECS: readonly AgentRunModeSpec[] = [
  { mode: 'analyze', payloadField: 'chapterText', requiresPayload: true, emptyPayloadError: '分析模式需要提供待分析的文本内容' },
  { mode: 'extract', payloadField: 'chapterText', requiresPayload: true, emptyPayloadError: '分析模式需要提供待分析的文本内容' },
  { mode: 'create', payloadField: 'instruction', requiresPayload: false },
]

export function agentRunModeSpecOf(mode: unknown): AgentRunModeSpec | null {
  if (typeof mode !== 'string') return null
  return AGENT_RUN_MODE_SPECS.find((spec) => spec.mode === mode) ?? null
}

/**
 * 注册表自检：返回「首个问题串」，无问题返回 undefined（形状学 DSH `definition.ts` 的
 * 条目校验纯函数，供判据脚本/单测调用，不抛错）。
 * 校两件事：① 表与协议元组同集（新形态只加元组会在这里暴露）；② 声明要载荷的形态必须带文案。
 */
export function agentRunModeTableProblem(): string | undefined {
  const listed = new Set<string>(AGENT_RUN_MODES)
  for (const spec of AGENT_RUN_MODE_SPECS) {
    if (!listed.has(spec.mode)) return `声明表含协议未认领的形态: ${spec.mode}`
    listed.delete(spec.mode)
    if (spec.requiresPayload && !spec.emptyPayloadError) {
      return `形态 ${spec.mode} 声明了 requiresPayload 却没有空值文案`
    }
  }
  const missing = [...listed][0]
  return missing ? `协议形态 ${missing} 缺少执行器声明行` : undefined
}
