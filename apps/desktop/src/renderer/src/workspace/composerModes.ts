import { AGENT_RUN_MODES, type AgentInputHints, type AgentRunInputMode } from '@desktop/shared/ipc'

/**
 * 1094 会话态可扩展轮（帧 16 ①／Q-13=L1）：**会话态注册表**——渲染层形态轴的唯一事实源。
 *
 * 立项理由（帧 15 ⑤ 的锁死面清单）：加一个会话态原本要同时动「枚举数组 + 图标表 + 两个拼串函数 +
 * 三处 mode 分支链 + 提交载荷三元」，且没有任何东西保证它们一致。本表把「按形态分支」的每一条
 * 语义收成一个数据字段（`payloadField` / `requiresPayload` / `labelKey` / `normalizesTo` …），
 * **新增形态 = 本表加一行**（协议元组与包内声明表各加一行是路线 (b) 的既定代价，见帧 20 ①）。
 *
 * 分层：本文件是纯常量 + 纯函数，**不读偏好**（默认值链在 `agent-context-prefs.ts`，
 * 门面在 `composerMode.ts`），否则 `composerMode → prefs → composerMode` 成环。
 * 包侧的同名概念在 `packages/harness-agent/src/run-modes.ts`（服务端执行语义），
 * 两者口径由 `composerModeTableProblem()` / `agentRunModeTableProblem()` 分别自检。
 * 不 import electron、不 import 服务端包（AGENTS.md §3 包边界）。
 */

/** 发往 `agents:run` 的合法形态：直接取协议成员，**协议元组增员即此处自动跟随**（零本地字面量） */
export type AgentFormMode = AgentRunInputMode

/** 渲染层内部标记：1093 I-06 起只作「无智能体直调链」的派发态，不进协议、不发 `agents:run` */
export type InternalComposerMode = 'minimal'

/** 注册表行的标识全集 = 协议成员 + 渲染层内部标记 */
export type ComposerModeId = AgentFormMode | InternalComposerMode

/**
 * 提交载荷的文本字段位（与包内 `AgentRunPayloadField` 同集）。
 * 要第三个文本位（如参考图 id 集）属协议变更，回到帧 18 重拍——本联合不是可随意加成员的扩展点。
 */
export type ComposerPayloadField = 'chapterText' | 'instruction'

/** 「+」菜单里的资料导入项：谁有导入项由表决定，不再在组件里点名 chapter */
export interface ComposerModeImportAction {
  /** 动作标识（组件据此挂到既有的隐藏 input 上）；属动作轴，不是形态轴 */
  id: 'chapter'
  labelKey: string
  hintKey: string
  icon: string
}

export interface ComposerModeDescriptor {
  /** 形态稳定标识：进会话记忆、审计与日志，不随文案变 */
  id: ComposerModeId
  /** 统一切换入口与设置下拉的排序（DSH `PresetDefinition.order` 同位） */
  order: number
  /** 提交时真正写进 `AgentRunInput.mode` 的值（路线 (a) 回退时也只用这一枚字段承载映射） */
  wireMode: AgentRunInputMode
  /** 输入框文本装进哪个载荷字段 */
  payloadField: ComposerPayloadField
  /** 用户面等价物：空输入即拒（服务端硬约束在包内声明表，两者可不同口径） */
  requiresPayload: boolean
  /** 模式名词条键（不拼串——拼串＝新形态必须补函数分支） */
  labelKey: string
  /** 下拉/菜单里的一行说明词条键 */
  hintKey: string
  /** 输入框占位词条键（预设自带覆盖文案排在它之前，见 `composerModePlaceholder`） */
  placeholderKey: string
  /** 空值提示词条键；`requiresPayload` 为真时必填 */
  emptyErrorKey?: string
  /** 预设 `inputHints` 里可覆盖占位串的字段（按优先级），历史别名字段留在链里 */
  placeholderHints?: readonly (keyof AgentInputHints)[]
  /** 预设 `inputHints` 里可覆盖空值提示的字段（按优先级） */
  emptyErrorHints?: readonly (keyof AgentInputHints)[]
  /** sprite 名（1091 FE-04 口径：零新增 sprite） */
  icon?: string
  /** 资料导入项（帧 19 ②：切换由数据决定，不由动作名决定） */
  importAction?: ComposerModeImportAction
  /** 该形态是否必须归属智能体；false = 直调链（内部标记 minimal） */
  runsAgent: boolean
  /** 是否出现在用户可选项里（历史别名 extract、内部值 minimal 留表但不显） */
  selectable: boolean
  /** 能否被设为默认会话态（帧 17 设置项的选项过滤器） */
  defaultable: boolean
  /** 退役别名归一目标：取代 normalizeInputForm / hydrateAgentMode 的 if 链 */
  normalizesTo?: ComposerModeId
}

/**
 * 内置兜底层（帧 17 已拍 Q-18）：仍是常量，但语义从「恒为创作」降为
 * 「该工作区没配默认会话态时的兜底」——用户层与偏好链见 `agent-context-prefs.ts` 的 `resolveEffectiveMode`。
 */
export const BUILTIN_DEFAULT_MODE: AgentFormMode = 'create'

/** 表行数下限（防空转：注册表被删空时所有派生断言都会真空通过） */
export const COMPOSER_MODE_MIN_COUNT = 2

export const COMPOSER_MODES: readonly ComposerModeDescriptor[] = [
  {
    id: 'analyze',
    order: 1,
    wireMode: 'analyze',
    payloadField: 'chapterText',
    requiresPayload: true,
    labelKey: 'agents.form.analyze',
    hintKey: 'agents.formHint.analyze',
    placeholderKey: 'agents.input.chapterPlaceholder',
    emptyErrorKey: 'agents.error.needChapter',
    placeholderHints: ['analyzePlaceholder', 'extractPlaceholder'],
    emptyErrorHints: ['analyzeEmptyError', 'extractEmptyError'],
    icon: 'i-eye',
    importAction: {
      id: 'chapter',
      labelKey: 'composer.addMenu.chapter',
      hintKey: 'composer.addMenu.chapterHint',
      icon: 'i-file',
    },
    runsAgent: true,
    selectable: true,
    defaultable: true,
  },
  {
    id: 'create',
    order: 2,
    wireMode: 'create',
    payloadField: 'instruction',
    requiresPayload: true,
    labelKey: 'agents.form.create',
    hintKey: 'agents.formHint.create',
    placeholderKey: 'agents.input.instructionPlaceholder',
    emptyErrorKey: 'agents.error.needInstruction',
    placeholderHints: ['instructionPlaceholder'],
    icon: 'i-sparkles',
    runsAgent: true,
    selectable: true,
    defaultable: true,
  },
  {
    // 1089 的历史别名：留表但不显，读回即归一（不迁移、不改写已存值，与宿主 :16 同一条口径）
    id: 'extract',
    order: 8,
    wireMode: 'extract',
    payloadField: 'chapterText',
    requiresPayload: true,
    labelKey: 'agents.form.analyze',
    hintKey: 'agents.formHint.analyze',
    placeholderKey: 'agents.input.chapterPlaceholder',
    emptyErrorKey: 'agents.error.needChapter',
    placeholderHints: ['analyzePlaceholder', 'extractPlaceholder'],
    emptyErrorHints: ['analyzeEmptyError', 'extractEmptyError'],
    icon: 'i-eye',
    runsAgent: true,
    selectable: false,
    defaultable: false,
    normalizesTo: 'analyze',
  },
  {
    // 1093 I-06 退场的档位值：只作直调链标记留在表里（菜单/设置都不列，`normalizeInputForm` 读成 null）
    id: 'minimal',
    order: 9,
    wireMode: 'create',
    payloadField: 'instruction',
    requiresPayload: false,
    labelKey: 'agents.form.create',
    hintKey: 'agents.formHint.create',
    placeholderKey: 'agents.input.instructionPlaceholder',
    placeholderHints: ['instructionPlaceholder'],
    runsAgent: false,
    selectable: false,
    defaultable: false,
  },
]

/** 按协议元组顺序补齐的 id 全集（表漏一行、或多一行都会在这里显形，不靠人眼比表） */
const PROTOCOL_MODE_IDS: readonly ComposerModeId[] = [...AGENT_RUN_MODES, 'minimal']

export function composerModeOf(id: unknown): ComposerModeDescriptor | null {
  if (typeof id !== 'string') return null
  return COMPOSER_MODES.find((item) => item.id === id) ?? null
}

function sortedByOrder(rows: readonly ComposerModeDescriptor[]): ComposerModeDescriptor[] {
  return [...rows].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

/** 用户可选项（菜单/芯片/下拉只读这一枚，不再有点名两态的数组） */
export function selectableComposerModes(): ComposerModeDescriptor[] {
  return sortedByOrder(COMPOSER_MODES.filter((item) => item.selectable))
}

/** 可设为默认的项（帧 17 设置下拉的选项源，`defaultable` 是唯一的过滤器） */
export function defaultableComposerModes(): ComposerModeDescriptor[] {
  return sortedByOrder(COMPOSER_MODES.filter((item) => item.defaultable))
}

/** 注册表首项 = 默认值链的第四层兜底 */
export function firstComposerMode(): AgentFormMode | null {
  const first = selectableComposerModes()[0]
  return first && first.runsAgent ? (first.id as AgentFormMode) : null
}

/**
 * 别名归一（`normalizesTo` 的数据化实现）：返回可发往 `agents:run`、可写进会话记忆的形态。
 * `extract` → `analyze`；内部标记与未知值一律 null（由调用方按「未记忆」处理）。
 */
export function composerCanonicalMode(value: unknown): AgentFormMode | null {
  const row = composerModeOf(value)
  if (!row || !row.runsAgent) return null
  if (!row.normalizesTo) return row.id as AgentFormMode
  const target = composerModeOf(row.normalizesTo)
  return target && target.runsAgent && !target.normalizesTo ? (target.id as AgentFormMode) : null
}

/** 提交时写进 `AgentRunInput.mode` 的值（归一后取 `wireMode`，帧 18 路线 (a) 的唯一映射点） */
export function composerWireMode(value: unknown): AgentRunInputMode | null {
  const canonical = composerCanonicalMode(value)
  return canonical ? (composerModeOf(canonical)?.wireMode ?? null) : null
}

/**
 * 提交面的**取值版**（1095 评审建议 2）：`composerWireMode() ?? mode` 会把表外值原样发给宿主，
 * 而宿主 `agents:run` 只认协议元组——表外值到此是「发出去必被拒」，不是「兜住」。
 * 本函数把兜底交给内置层：表里查不到（或该行不进智能体）就落 `BUILTIN_DEFAULT_MODE` 那行的
 * `wireMode`，调用点不再持有 `?? mode` 这条「把未知值当协议值」的尾巴。
 */
export function composerSubmitWireMode(value: unknown): AgentRunInputMode {
  const canonical = composerCanonicalMode(value) ?? BUILTIN_DEFAULT_MODE
  const builtinWire = composerModeOf(BUILTIN_DEFAULT_MODE)?.wireMode ?? BUILTIN_DEFAULT_MODE
  return composerModeOf(canonical)?.wireMode ?? builtinWire
}

/** 提交载荷 `{ [payloadField]: text }`——替掉 `WorkspaceView` 的载荷三元（帧 15 ⑤ 第 5 行） */
export function composerRunPayload(value: unknown, text: string): Partial<AgentRunInputPayload> {
  const row = composerModeOf(composerCanonicalMode(value) ?? value)
  if (!row) return { instruction: text }
  return { [row.payloadField]: text }
}

/** `AgentRunInput` 的载荷子集（只声明本表会用到的两枚文本位，避免把协议 DTO 抄进渲染层） */
export type AgentRunInputPayload = { chapterText: string; instruction: string }

/**
 * 提交面解析：形态 → 载荷字段，并处理 1095 B2 的实况——
 * 记忆写着 `chapterText` 而框里此刻没挂正文时，落回**表里能承载这段文本的默认形态**，
 * 而不是在组件里点名 `create`。返回 null 表示表里没有可承载的形态（调用方按现状发）。
 */
export function composerSubmitPlan(
  value: unknown,
  opts: { chapterLoaded: boolean },
): { mode: AgentFormMode; payloadField: ComposerPayloadField } | null {
  const canonical = composerCanonicalMode(value)
  if (!canonical) return null
  const row = composerModeOf(canonical)
  if (!row) return null
  const hasChapter = row.payloadField === 'chapterText' && opts.chapterLoaded
  if (row.payloadField !== 'chapterText' || hasChapter) {
    return { mode: canonical, payloadField: row.payloadField }
  }
  // 正文没挂上：改用表里第一个以指令位承载文本的可选项（不点名 id，也不依赖内置兜底那枚常量）
  const fallbackId = composerInstructionMode()
  const fallback = fallbackId ? composerModeOf(fallbackId) : null
  if (!fallback || !fallback.runsAgent) return null
  return { mode: fallback.id as AgentFormMode, payloadField: fallback.payloadField }
}

/**
 * 资料导入项对应的目标形态（帧 19 ②：切换由数据决定、不由动作名决定）。
 * 组件只把 `importAction.id` 传回来，「导入之后落哪个形态」由表回答——加一个吃新载荷字段的
 * 导入项时，视图层不必再补 `setComposerMode('analyze')` 这类字面量。
 */
export function composerImportMode(importId: string): AgentFormMode | null {
  const row = sortedByOrder(COMPOSER_MODES).find(
    (item) => item.selectable && item.runsAgent && item.importAction?.id === importId,
  )
  return row ? composerCanonicalMode(row.id) : null
}

/**
 * 第一个「不吃资料文本位」的可选项（`clearChapter` 与提交面回退共用这一枚读法）。
 * 表里没有这种形态时返回 null，由调用方保持现状——不在这里点名任何 id。
 */
export function composerInstructionMode(): AgentFormMode | null {
  const row = selectableComposerModes().find(
    (item) => item.runsAgent && item.payloadField !== 'chapterText',
  )
  return row ? composerCanonicalMode(row.id) : null
}

/**
 * 切换会话态（帧 19 ②：两个方向共用这一枚纯函数）。只在**真的变化**时落值并记账，
 * 已是目标态就只是把焦点给输入框（避免每次导入都重写会话记忆行）。
 */
/** 撤销条要恢复的原状态（C-20 ③：撤销一次即回原形态与原载荷字段） */
export interface ComposerModeUndo {
  /** 撤销目标：切**前**那一档（按钮动作与载荷回滚读它） */
  mode: AgentFormMode
  /**
   * 播报对象：切**后**那一档（1095 D-02）。撤销条的文案是「已切到 {{name}}」，
   * 只喂 `mode` 会把方向说反（切到分析却播报创作），而回滚动作又必须用旧档——两件事分开承载。
   */
  switchedTo: AgentFormMode
  chapterLoaded: boolean
}

export interface ComposerModeSwitch {
  /** 要落的目标形态；null = 已是目标态，调用方只需聚焦输入框 */
  mode: AgentFormMode | null
  /** 落值后框里是否仍算「挂着资料正文」 */
  chapterLoaded: boolean
  /** 撤销载荷（原形态 + 原载荷字段位）；null = 没有可撤销的变化 */
  undo: ComposerModeUndo | null
}

export function applyComposerMode(
  next: unknown,
  from: { mode: unknown; chapterLoaded: boolean },
): ComposerModeSwitch {
  const target = composerCanonicalMode(next)
  const current = composerCanonicalMode(from.mode)
  if (!target || !current || target === current) {
    return { mode: null, chapterLoaded: from.chapterLoaded, undo: null }
  }
  const targetRow = composerModeOf(target)
  // 正文只跟着「资料文本位」走：切到仍吃 chapterText 的形态且此刻挂着正文 → 保持；否则不带
  // 1096 第 3 轮 N3-06：这里刻意不再另发一枚 `carryText`——它与本行同一个判定、且零消费者，
  // 留着像是注册表还能单独表达「把框内文本搬去别的载荷字段」，而 C-20 ② 定的语义恰恰相反：
  // 切档只换提交落点、永不搬走文本，故「正文带不带」由 `payloadField === 'chapterText'` 唯一决定。
  const carries = Boolean(targetRow?.payloadField === 'chapterText')
  return {
    mode: target,
    chapterLoaded: carries ? from.chapterLoaded : false,
    undo: { mode: current, switchedTo: target, chapterLoaded: from.chapterLoaded },
  }
}

/**
 * 决策链可承载的形态标识（`promptDraft.assertDraftChain` 的值域来源）：
 * 用户可选项 + 不进智能体的内部直调标记；历史别名（`normalizesTo`）不在链上出现，
 * 链里只写归一后的值。**加一行注册表即自动跟随**，不必再手抄第二份值集。
 */
export function chainableComposerModeIds(): ComposerModeId[] {
  return COMPOSER_MODES.filter((row) => row.selectable || !row.runsAgent).map((row) => row.id)
}

/**
 * 无智能体时的派发标记（表里 `runsAgent: false` 那一行）：提交面用它替掉视图里的形态字面量，
 * 「不进 agents:run」这条禁制的载体就是表字段本身（`composerModeTableProblem()` 校其唯一性）。
 */
export function composerDirectModeId(): ComposerModeId | null {
  const row = sortedByOrder(COMPOSER_MODES).find((item) => !item.runsAgent && !item.normalizesTo)
  return row ? row.id : null
}

/**
 * 注册表自检（形状学 DSH `definition.ts` 的 `entryListProblem()`：返回**首个问题串**，不抛错）。
 * 供单测与判据脚本调用——帧 15 ② 记过「注册表符号零消费」这个毛病，自检必须接进闸面。
 */
export function composerModeTableProblem(): string | undefined {
  const seen = new Set<string>()
  for (const row of COMPOSER_MODES) {
    if (seen.has(row.id)) return `注册表形态重复: ${row.id}`
    seen.add(row.id)
    if (!(AGENT_RUN_MODES as readonly string[]).includes(row.wireMode)) {
      return `形态 ${row.id} 的 wireMode 不在协议元组里: ${row.wireMode}`
    }
    if (!PROTOCOL_MODE_IDS.includes(row.id)) return `注册表含协议与内部标记之外的形态: ${row.id}`
    if (!Number.isFinite(row.order)) return `形态 ${row.id} 没有排序值`
    if (row.selectable || row.defaultable) {
      if (!row.runsAgent) return `形态 ${row.id} 不进 agents:run 却对用户可见`
      if (!row.normalizesTo && (!row.labelKey || !row.hintKey)) {
        return `可选项 ${row.id} 缺少词条键（菜单会露原始键名）`
      }
    }
    if (row.defaultable && !row.selectable) return `形态 ${row.id} 不可选却能设为默认`
    if (row.requiresPayload && !row.emptyErrorKey) {
      return `形态 ${row.id} 要求非空载荷却没有空值文案`
    }
    if (!row.placeholderKey) return `形态 ${row.id} 没有占位词条键`
    if (row.normalizesTo) {
      const target = composerModeOf(row.normalizesTo)
      if (!target || !target.selectable) return `别名 ${row.id} 的归一目标不是可选项: ${row.normalizesTo}`
    }
  }
  const missing = PROTOCOL_MODE_IDS.find((id) => !seen.has(id))
  if (missing) return `协议形态 ${missing} 缺少注册表行`
  if (COMPOSER_MODES.length < COMPOSER_MODE_MIN_COUNT) return '注册表行数低于下限'
  const selectable = selectableComposerModes()
  if (selectable.length < 2) return '用户可选形态少于两枚'
  // 直调标记必须唯一：两枚 `runsAgent: false` 会让 `composerDirectModeId()` 按 order 猜一个，
  // 提交面无从判断「这一轮到底走不走智能体」。
  const direct = COMPOSER_MODES.filter((row) => !row.runsAgent && !row.normalizesTo)
  if (direct.length !== 1) return `不进 agents:run 的内部标记应有且仅有一枚，实有 ${direct.length} 枚`
  if (!defaultableComposerModes().some((row) => row.id === BUILTIN_DEFAULT_MODE)) {
    return `内置兜底 ${BUILTIN_DEFAULT_MODE} 不在可设为默认的项里`
  }
  return undefined
}
