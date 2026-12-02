import type { PromptIntent } from '@desktop/shared/ipc'
import type { GenerationRequest } from '@/workspace/types'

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
}

export type PromptDraftCommand = 'confirm' | 'cancel'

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

  begin(sessionId: string, request: GenerationRequest): PendingPromptDraft {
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
