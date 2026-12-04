import { describe, expect, test } from 'vitest'
import {
  COMPOSER_INPUT_FORMS,
  MINIMAL_SKILL_IDS,
  agentFormOf,
  agentModeAfterPick,
  composerModeEmptyError,
  composerModeHintKey,
  composerModeLabelKey,
  composerModeName,
  composerModePlaceholder,
  composeMinimalNegative,
  composeMinimalPrompt,
  defaultComposerMode,
  hydrateAgentMode,
  isMinimalSkillId,
  normalizeInputForm,
  planComposerMode,
  resolveComposerDispatch,
  type ComposerDispatchPlan,
} from '@/workspace/composerMode'
import { PromptDraftStore, draftGenerationRequest } from '@/workspace/promptDraft'
import type { GenerationRequest } from '@/workspace/types'

/** 1089 第三批（B1）：草稿链必填——按提交面口径显式构造「未确认」链 */
function unconfirmedChain(req: GenerationRequest): ComposerDispatchPlan {
  return resolveComposerDispatch({
    mode: 'minimal',
    agentId: null,
    skillId: req.mode,
    confirmed: false,
  })
}

/** 词条桩：缺词条时按 key 回落，便于断言读取顺序 */
const dict: Record<string, string> = {
  'agents.form.analyze': '分析模式',
  'agents.form.create': '创作模式',
  'agents.form.minimal': '极简模式',
  'agents.formHint.analyze': '粘贴资料，智能体分析后出图',
  'agents.formHint.create': '写创作指令，智能体从零生成',
  'agents.formHint.minimal': '不经智能体，确认后直接调用工具',
  'agents.input.chapterPlaceholder': '粘贴待分析内容',
  'agents.input.instructionPlaceholder': '写下创作指令',
  'agents.error.needChapter': '请先粘贴内容',
  'agents.error.needInstruction': '请先写创作指令',
}
const t = (key: string) => dict[key] ?? key

function request(overrides: Partial<GenerationRequest> = {}): GenerationRequest {
  return {
    mode: 't2i',
    prompt: '少年握刀站在雪中',
    count: 1,
    ratio: '1:1',
    negative: '模糊',
    seed: '',
    steps: '',
    cfg: '',
    invocation: 'skill',
    endpoint: '',
    skillConfig: {},
    customParams: {},
    ...overrides,
  } as unknown as GenerationRequest
}

describe('1089 三态模式模型', () => {
  test('顺序固定为分析 / 创作 / 极简', () => {
    expect(COMPOSER_INPUT_FORMS).toEqual(['analyze', 'create', 'minimal'])
    expect(MINIMAL_SKILL_IDS).toEqual(['t2i', 'edit'])
  })

  test('Q-02：未选智能体默认落极简，选了智能体不会是极简', () => {
    expect(defaultComposerMode(false)).toBe('minimal')
    expect(defaultComposerMode(true)).toBe('analyze')
  })

  test('Q-01：extract 读回归一为 analyze，未知值不认领', () => {
    expect(normalizeInputForm('extract')).toBe('analyze')
    expect(normalizeInputForm('analyze')).toBe('analyze')
    expect(normalizeInputForm('create')).toBe('create')
    expect(normalizeInputForm('minimal')).toBeNull()
    expect(normalizeInputForm(undefined)).toBeNull()
    expect(normalizeInputForm('EXTRACT')).toBeNull()
    // 水合面兜底：历史未知值按分析形态展示，不出现空模式
    expect(hydrateAgentMode('extract')).toBe('analyze')
    expect(hydrateAgentMode('create')).toBe('create')
    expect(hydrateAgentMode('legacy-unknown' as never)).toBe('analyze')
  })

  test('Q-04=A：无智能体时选分析/创作先唤起面板并记住待落形态', () => {
    expect(planComposerMode('analyze', false)).toEqual({
      mode: null,
      clearAgent: false,
      openAgentPalette: true,
      pendingAgentMode: 'analyze',
    })
    expect(planComposerMode('create', false).pendingAgentMode).toBe('create')
    expect(planComposerMode('create', true)).toEqual({
      mode: 'create',
      clearAgent: false,
      openAgentPalette: false,
      pendingAgentMode: null,
    })
    // 极简要解除智能体归属，且不需要面板
    expect(planComposerMode('minimal', true)).toEqual({
      mode: 'minimal',
      clearAgent: true,
      openAgentPalette: false,
      pendingAgentMode: null,
    })
    expect(planComposerMode('minimal', false).clearAgent).toBe(false)
  })

  test('面板选定后落形态：待落值优先，其次按当前态', () => {
    expect(agentModeAfterPick('create', 'minimal')).toBe('create')
    expect(agentModeAfterPick(null, 'minimal')).toBe('analyze')
    expect(agentModeAfterPick(null, 'create')).toBe('create')
    // 陈旧待落值不可能是 minimal（类型面已收敛为 analyze/create）
    expect(agentModeAfterPick(null, 'analyze')).toBe('analyze')
  })

  test('芯片文案取六语词条，不取预设自带的输入位描述', () => {
    expect(composerModeLabelKey('minimal')).toBe('agents.form.minimal')
    expect(composerModeHintKey('analyze')).toBe('agents.formHint.analyze')
    expect(composerModeName('analyze', t)).toBe('分析模式')
    expect(composerModeName('minimal', t)).toBe('极简模式')
  })

  test('agentFormOf 只收敛类型，极简态不会发往 agents:run', () => {
    expect(agentFormOf('analyze')).toBe('analyze')
    expect(agentFormOf('create')).toBe('create')
    expect(agentFormOf('minimal')).toBe('analyze')
  })

  test('占位符与空值提示：analyze* 优先，回落 extract*，再回落通用词条', () => {
    expect(composerModePlaceholder('analyze', undefined, t)).toBe('粘贴待分析内容')
    expect(composerModePlaceholder('analyze', { extractPlaceholder: '粘贴章节' }, t)).toBe('粘贴章节')
    expect(
      composerModePlaceholder('analyze', { analyzePlaceholder: '粘贴资料', extractPlaceholder: '粘贴章节' }, t),
    ).toBe('粘贴资料')
    expect(composerModePlaceholder('minimal', undefined, t)).toBe('写下创作指令')
    expect(composerModeEmptyError('analyze', { extractEmptyError: '先粘章节' }, t)).toBe('先粘章节')
    expect(composerModeEmptyError('analyze', { analyzeEmptyError: '先给资料' }, t)).toBe('先给资料')
    expect(composerModeEmptyError('create', undefined, t)).toBe('请先写创作指令')
  })

  test('Q-05：极简态工具面只有 t2i / edit，不含归档与自定义技能', () => {
    expect(isMinimalSkillId('t2i')).toBe(true)
    expect(isMinimalSkillId('edit')).toBe(true)
    expect(isMinimalSkillId('archive')).toBe(false)
    expect(isMinimalSkillId('custom.skill')).toBe(false)
  })

  test('Q-06：极简态的草稿由用户原文与现成预设直接成型（无模型也可 ready）', () => {
    expect(composeMinimalPrompt('少年握刀', '硬朗画风')).toBe('少年握刀\n\n硬朗画风')
    expect(composeMinimalPrompt('少年握刀', '')).toBe('少年握刀')
    expect(composeMinimalPrompt('   ', '硬朗画风')).toBe('硬朗画风')
    expect(composeMinimalNegative('模糊', '水印')).toBe('模糊，水印')
    expect(composeMinimalNegative('模糊', '')).toBe('模糊')
    expect(composeMinimalNegative('', ' 水印 ')).toBe('水印')

    // 模型不可用（model 空）也要停在确认卡上：begin 后直接 succeed 成 ready
    const store = new PromptDraftStore()
    const draft = store.begin('session-1', request(), unconfirmedChain(request()))
    expect(draft.status).toBe('organizing')
    expect(store.succeed('session-1', draft.seq, { prompt: draft.source, negative: draft.negative, model: '' })).toBe(true)
    const ready = store.get('session-1')
    expect(ready?.status).toBe('ready')
    expect(ready?.model).toBe('')
    expect(ready?.intent).toBeUndefined()
    // 确认走整理结果，直接生成走用户原文
    expect(draftGenerationRequest(ready!, 'organized').prompt).toBe('少年握刀站在雪中')
    expect(draftGenerationRequest(ready!, 'source').prompt).toBe('少年握刀站在雪中')
    // 过期/重复响应不能把已就绪的草稿改回整理中
    expect(store.succeed('session-1', draft.seq, { prompt: 'x', model: 'm' })).toBe(false)
  })
})
