import type { PromptIntent } from '@desktop/shared/ipc'
import type { GenerationRequest } from '@/workspace/types'
import type { ComposerDispatchFace, ComposerDispatchPlan, ComposerInputForm } from '@/workspace/composerMode'
import { chainableComposerModeIds } from '@/workspace/composerModes'

/** 1080：会话内待确认的提示词草稿；只存在于渲染层内存，不落库、不同步。 */
export interface PendingPromptDraft {
  sessionId: string
  /** 每会话递增；旧整理响应按序号丢弃 */
  seq: number
  status: 'organizing' | 'ready' | 'failed'
  /** 用户原文（直接生成使用） */
  source: string
  /** 整理结果（ready 时有效） */
  prompt: string
  /** 2026-12-02：整理后的反向提示词；空值回落输入框已有值 */
  negative: string
  /** 2026-12-02：意图分析，仅用于确认前展示 */
  intent?: PromptIntent
  model?: string
  error?: { code: string; message: string }
  /** 提交时的参数快照；确认生成时不再读取输入框 */
  request: GenerationRequest
  /**
   * 1089 第二批（O-B）：提交时解析出的「模式 → 智能体 → 技能 → 工具」决策链快照（**必填**）。
   * 确认放行只在这条链上把 `confirmed` 翻成 true 复算（见 `confirmComposerDispatch`）；
   * 第三批（B1）取消缺省链：漏传链属于会放行未确认生成的错误。
   * 第五批（R-09）改准口径：`tests/**` 不在 `tsconfig.web.json` 的 include 内，所以拦截是
   * 「**生产调用点由类型层拦**」+「**未类型检查面由 `assertDraftChain` 运行期 fail closed**」两条，不是全仓编译期保证。
   */
  chain: ComposerDispatchPlan
}

/**
 * 1089 第三批（B1）：链是草稿的必填组成——缺省链会让「未确认即放行」在类型层失去拦截。
 * 1089 第五批（R-09）：**只校 `mayInvoke` 是 boolean 太弱**——一个缺 `face` 的对象能通过，
 * 而 `confirmComposerDispatch` 会拿 `plan.face === undefined` 回落成**提交面**的环 3 极简白名单，
 * 于是历史 `archive` / `custom-*` 的重放卡变成「点确认永远只提示链路已变化」的死卡。
 * 因此这里逐字段断言（含 `face` 只能是 submit / replay），缺任何一项即抛错、不落卡。
 */
const CHAIN_FACES: readonly ComposerDispatchFace[] = ['submit', 'replay']

function assertDraftChain(chain: ComposerDispatchPlan): ComposerDispatchPlan {
  const missing: string[] = []
  if (!chain || typeof chain !== 'object') {
    missing.push('chain')
  } else {
    if (typeof chain.mayInvoke !== 'boolean') missing.push('mayInvoke')
    if (!CHAIN_FACES.includes(chain.face)) missing.push('face')
    if (!CHAIN_MODES.includes(chain.mode)) missing.push('mode')
    if (chain.agentId !== null && typeof chain.agentId !== 'string') missing.push('agentId')
    if (chain.skillId !== null && typeof chain.skillId !== 'string') missing.push('skillId')
    if (chain.toolId !== null && typeof chain.toolId !== 'string') missing.push('toolId')
  }
  if (missing.length) {
    // 未类型检查的调用面（测试、后续 JS 入口）漏传链或漏 face 时 fail closed，绝不静默降级成提交面
    throw new Error(`PromptDraftStore.begin 的决策链不完整（缺 ${missing.join(' / ')}）：必须携带完整的「模式→智能体→技能→工具→入口面」链`)
  }
  return chain
}

export type PromptDraftCommand = 'confirm' | 'cancel'

/**
 * 链的形态取值域：由注册表回答（`selectable` 项 + 不进智能体的内部直调标记），
 * 不再在本文件手抄第二份值集——1094 会话态可扩展轮的判据是「加一行注册表，这里自动多一项」。
 * 历史别名（`extract`）不在值域里：链快照落的是归一后的形态，见 `composerCanonicalMode`。
 */
const CHAIN_MODES: readonly ComposerInputForm[] = chainableComposerModeIds()

const CONFIRM_WORDS: readonly string[] = [
  '确认',
  '確認',
  '确认生成',
  '確認生成',
  '继续',
  '繼續',
  '继续生成',
  '繼續生成',
  '开始执行',
  '開始執行',
  '开始生成',
  '開始生成',
  '开始生图',
  '開始生圖',
  '生成',
  '可以',
  '好',
  '好的',
  'confirm',
  'proceed',
  'go ahead',
  'generate',
  '확인',
  'bestätigen',
  'generieren',
]
const CANCEL_WORDS: readonly string[] = [
  '取消',
  '放弃',
  '放棄',
  'cancel',
  'discard',
  '취소',
  'abbrechen',
]

/** trim 后整句匹配，允许一个结尾标点；未命中返回 null（按普通创作要求提交）。 */
export function parsePromptDraftCommand(text: string): PromptDraftCommand | null {
  const value = text.trim().replace(/[\s!！。.,，]+$/g, '')
  const normalized = value.toLowerCase()
  if (CONFIRM_WORDS.includes(normalized)) return 'confirm'
  if (CANCEL_WORDS.includes(normalized)) return 'cancel'
  return null
}

/** 生成请求：确认使用整理后的正/反向提示词，直接生成保留用户原文。 */
export function draftGenerationRequest(
  draft: PendingPromptDraft,
  kind: 'organized' | 'source',
): GenerationRequest {
  if (kind === 'source') return { ...draft.request }
  return {
    ...draft.request,
    prompt: draft.prompt,
    negative: draft.negative.trim() || draft.request.negative,
  }
}

export class PromptDraftStore {
  private drafts = new Map<string, PendingPromptDraft>()
  private seqs = new Map<string, number>()

  /**
   * 1089 第五批（R-11）：同会话是否已有一张「还在用」的卡（整理中 / 已成型）。
   * `begin` 一直无条件覆盖槽位，第四批后重放也会落卡，于是「点重新生成」会静默顶掉
   * 一张刚整理好的提交卡（反之亦然）。调用方据此**先提示再替换**（已选口径：不拒绝，
   * 拒绝会让用户以为按钮坏了；`failed` 态不提示——重算是它的正常出路）。
   */
  hasOccupiedSlot(sessionId: string): boolean {
    const draft = this.drafts.get(sessionId)
    return Boolean(draft && (draft.status === 'ready' || draft.status === 'organizing'))
  }

  begin(
    sessionId: string,
    request: GenerationRequest,
    chain: ComposerDispatchPlan,
  ): PendingPromptDraft {
    // 先校链再动状态：坏链必须「无副作用地」被拒（不占序号、不顶掉当前卡）
    const checked = assertDraftChain(chain)
    const seq = (this.seqs.get(sessionId) ?? 0) + 1
    this.seqs.set(sessionId, seq)
    const draft: PendingPromptDraft = {
      sessionId,
      seq,
      status: 'organizing',
      source: request.prompt,
      prompt: '',
      negative: request.negative,
      request,
      chain: checked,
    }
    this.drafts.set(sessionId, draft)
    return draft
  }

  get(sessionId: string | null | undefined): PendingPromptDraft | undefined {
    if (!sessionId) return undefined
    return this.drafts.get(sessionId)
  }

  /** 只接受当前序号且仍在整理中的结果；过期响应返回 false，不改动新草稿。 */
  succeed(
    sessionId: string,
    seq: number,
    result: { prompt: string; negative?: string; intent?: PromptIntent; model: string },
  ): boolean {
    const draft = this.currentOrganizing(sessionId, seq)
    if (!draft) return false
    draft.status = 'ready'
    draft.prompt = result.prompt
    draft.negative = result.negative?.trim() || draft.request.negative
    draft.intent = result.intent
    draft.model = result.model
    draft.error = undefined
    return true
  }

  fail(sessionId: string, seq: number, error: { code: string; message: string }): boolean {
    const draft = this.currentOrganizing(sessionId, seq)
    if (!draft) return false
    draft.status = 'failed'
    draft.prompt = ''
    draft.error = error
    return true
  }

  remove(sessionId: string): PendingPromptDraft | undefined {
    const draft = this.drafts.get(sessionId)
    this.drafts.delete(sessionId)
    return draft
  }

  clearAll(): void {
    this.drafts.clear()
    this.seqs.clear()
  }

  private currentOrganizing(sessionId: string, seq: number): PendingPromptDraft | null {
    const draft = this.drafts.get(sessionId)
    if (!draft || draft.seq !== seq || draft.status !== 'organizing') return null
    return draft
  }
}
