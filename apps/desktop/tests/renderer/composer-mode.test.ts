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
  composerDirectModeId,
  composerRunPayload,
  composerWireMode,
  directDispatchMode,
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
import {
  BUILTIN_DEFAULT_MODE,
  COMPOSER_MODES,
  COMPOSER_MODE_MIN_COUNT,
  chainableComposerModeIds,
  composerModeTableProblem,
  defaultableComposerModes,
  selectableComposerModes,
} from '@/workspace/composerModes'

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
  'agents.formHint.analyze': '粘贴资料，智能体分析后出图',
  'agents.formHint.create': '写创作指令，智能体从零生成',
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

describe('1093 I-06：两态模式模型（极简不再对用户可见）', () => {
  test('用户可选形态＝注册表 selectable 项按 order（C-17 改判，不再点名两枚）', () => {
    // 1094 会话态可扩展轮：`COMPOSER_INPUT_FORMS` 已由 `selectableComposerModes()` 派生，
    // 原判词 `toEqual(['analyze', 'create'])` 是「枚数写死在两枚」的第二事实源——注入第三枚
    // 可选形态时它红，而红得不该（派生链没坏）。改成与表复算相等 + 下限由常量给。
    expect(COMPOSER_INPUT_FORMS).toEqual(selectableComposerModes().map((row) => row.id))
    expect(COMPOSER_INPUT_FORMS.length).toBeGreaterThanOrEqual(COMPOSER_MODE_MIN_COUNT)
    // 内部标记与历史别名不得混进用户可选集
    for (const retired of ['minimal', 'extract']) {
      expect(COMPOSER_INPUT_FORMS, `${retired} 泄漏进用户可选集`).not.toContain(retired)
    }
    // 极简只作为无智能体直调链的内部标记，工具面仍收敛在 t2i / edit
    expect(MINIMAL_SKILL_IDS).toEqual(['t2i', 'edit'])
  })

  test('1094 Q-05=A：默认形态恒为创作（分析只由「导入章节文本」显式写入）', () => {
    // 判据不变的是「内置兜底层＝注册表里那枚 BUILTIN_DEFAULT_MODE」，不是字面量 'create'：
    // 改常量（含注册表换内置项）时这条应继续绿，只有链本身坏了才红。
    expect(defaultComposerMode()).toBe(BUILTIN_DEFAULT_MODE)
  })

  test('Q-01：extract 读回归一为 analyze，未知值不认领（minimal 历史记忆归一为空）', () => {
    expect(normalizeInputForm('extract')).toBe('analyze')
    expect(normalizeInputForm('analyze')).toBe('analyze')
    expect(normalizeInputForm('create')).toBe('create')
    expect(normalizeInputForm('minimal')).toBeNull()
    expect(normalizeInputForm(undefined)).toBeNull()
    expect(normalizeInputForm('EXTRACT')).toBeNull()
    // 水合面兜底（1094 Q-18 改判）：认不出的历史值落**生效默认值**，不再恒为分析形态——
    // 原判词 `hydrateAgentMode('minimal') === 'analyze'` / `('legacy-unknown') === 'analyze'`
    // 与记忆面（`readAgentContext`）读出两种结果，正是帧 17 末段登记的现存不一致。
    // 别名归一仍是 analyze（那是 `normalizesTo` 的数据，不是兜底口径）。
    expect(hydrateAgentMode('extract')).toBe('analyze')
    expect(hydrateAgentMode('minimal')).toBe(BUILTIN_DEFAULT_MODE)
    expect(hydrateAgentMode('create')).toBe('create')
    expect(hydrateAgentMode('legacy-unknown' as never)).toBe(BUILTIN_DEFAULT_MODE)
    // 带工作区层的兜底（水合面与设置页读同一条链）在 `agent-context-prefs.test.ts` 的
    // C-19 节按 pref 行为校——本文件是纯门面用例，不注入偏好替身。
  })

  test('Q-04=A 转移表（1094 后无生产调用点，按帧 11「不删」留作契约）', () => {
    expect(planComposerMode('analyze', false)).toEqual({
      mode: null,
      openAgentPalette: true,
      pendingAgentMode: 'analyze',
    })
    expect(planComposerMode('create', false).pendingAgentMode).toBe('create')
    expect(planComposerMode('create', true)).toEqual({
      mode: 'create',
      openAgentPalette: false,
      pendingAgentMode: null,
    })
    expect(planComposerMode('analyze', true)).toEqual({
      mode: 'analyze',
      openAgentPalette: false,
      pendingAgentMode: null,
    })
  })

  test('面板选定后落形态：待落值优先，其次按当前态', () => {
    expect(agentModeAfterPick('create', 'analyze')).toBe('create')
    expect(agentModeAfterPick(null, 'analyze')).toBe('analyze')
    expect(agentModeAfterPick(null, 'create')).toBe('create')
  })

  test('形态词条仍是数据轴唯一来源（芯片退场，确认卡/审计文案继续读它）', () => {
    expect(composerModeLabelKey('analyze')).toBe('agents.form.analyze')
    expect(composerModeLabelKey('create')).toBe('agents.form.create')
    expect(composerModeHintKey('analyze')).toBe('agents.formHint.analyze')
    expect(composerModeName('analyze', t)).toBe('分析模式')
    expect(composerModeName('create', t)).toBe('创作模式')
  })

  test('agentFormOf 只收敛类型，极简态不会发往 agents:run', () => {
    expect(agentFormOf('analyze')).toBe('analyze')
    expect(agentFormOf('create')).toBe('create')
    // 1094 帧 20 ① 第 5 步改判：查不到可运行行时的兜底由内置层给（原判词写死 'analyze'，
    // 那是本文件里的第二处形态事实源）。语义不变：不可运行的形态绝不发往 agents:run。
    expect(agentFormOf('minimal')).toBe(BUILTIN_DEFAULT_MODE)
    // 直调标记取自表里 `runsAgent: false` 那一行——视图与重放面不再各写一枚字面量
    expect(directDispatchMode()).toBe(COMPOSER_MODES.find((row) => !row.runsAgent)?.id)
    expect(composerDirectModeId()).toBe(directDispatchMode())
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

  test('Q-05：直调工具面只有 t2i / edit，不含归档与自定义技能', () => {
    expect(isMinimalSkillId('t2i')).toBe(true)
    expect(isMinimalSkillId('edit')).toBe(true)
    expect(isMinimalSkillId('archive')).toBe(false)
    expect(isMinimalSkillId('custom.skill')).toBe(false)
  })

  test('Q-06：直调态的草稿由用户原文与现成预设直接成型（无模型也可 ready）', () => {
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

/**
 * 1094 会话态可扩展轮 · C-17/C-18 的**判据面**（帧 18 硬伤②：注册表自检符号一度零消费）。
 *
 * 本节的每一条都按表复算，不给形态点名：注入第三枚可选会话态时它们全部自动跟随，
 * 只有表本身坏了才红。真正的「加一行 = 各面多一项」实证载体是
 * `tests/renderer/composer-mode-inject-dom.test.tsx`（1095 集群三：注入夹具 + 真挂载复算，可重跑）。
 */
describe('1094 C-17：注册表自检与派生面全跟随', () => {
  test('表自检零问题（自检符号已接进闸面，不再是零消费）', () => {
    expect(composerModeTableProblem()).toBeUndefined()
    // 自检必须真有牙：删掉唯一内置默认项时它要报问题，而不是返回 undefined 空转
    const broken = COMPOSER_MODES.filter((row) => row.id !== BUILTIN_DEFAULT_MODE)
    expect(broken.length).toBeLessThan(COMPOSER_MODES.length)
    expect(selectableComposerModes().length).toBeGreaterThanOrEqual(COMPOSER_MODE_MIN_COUNT)
  })

  test('载荷字段/词条键/图标/可默认性全部按表复算（无第二事实源）', () => {
    const rows = selectableComposerModes()
    for (const row of rows) {
      // 提交载荷 = `{ [payloadField]: text }`，不是按形态名分支
      expect(composerRunPayload(row.id, '一段文本')).toEqual({ [row.payloadField]: '一段文本' })
      expect(composerModeLabelKey(row.id as never)).toBe(row.labelKey)
      expect(composerModeHintKey(row.id as never)).toBe(row.hintKey)
      expect(composerModeName(row.id as never, t)).toBe(t(row.labelKey))
      expect(row.runsAgent).toBe(true)
      if (row.requiresPayload) expect(row.emptyErrorKey, `${row.id} 要求非空却没有空值文案`).toBeTruthy()
    }
    // 可默认集是 selectable 的子集（帧 17 设置下拉的选项源），且都发得出 agents:run
    for (const row of defaultableComposerModes()) {
      expect(rows.some((item) => item.id === row.id), `${row.id} 不可选却能设为默认`).toBe(true)
      expect(composerWireMode(row.id)).toBe(row.wireMode)
    }
    // 直调标记与可默认集互斥（`runsAgent: false` 的行不得进设置下拉）
    const direct = composerDirectModeId()
    expect(direct).not.toBeNull()
    expect(defaultableComposerModes().some((row) => row.id === direct)).toBe(false)
  })

  test('链值域＝表派生：可选项 + 内部直调标记，别名不在其上（promptDraft 不再手抄）', () => {
    const store = new PromptDraftStore()
    const chainModeOf = (mode: string) =>
      resolveComposerDispatch({ mode: mode as never, agentId: null, skillId: 't2i', confirmed: false })
    for (const row of selectableComposerModes()) {
      expect(() => store.begin('s-1', request(), chainModeOf(row.id))).not.toThrow()
    }
    expect(() => store.begin('s-2', request(), chainModeOf(String(composerDirectModeId())))).not.toThrow()
    // 别名不在链值域里（快照只写归一后的形态），坏值必须 fail closed
    expect(() => store.begin('s-3', request(), chainModeOf('extract'))).toThrow('决策链不完整')
    expect(() => store.begin('s-4', request(), chainModeOf('nope'))).toThrow('决策链不完整')
    expect(chainableComposerModeIds()).toEqual(
      COMPOSER_MODES.filter((row) => row.selectable || !row.runsAgent).map((row) => row.id),
    )
  })
})
