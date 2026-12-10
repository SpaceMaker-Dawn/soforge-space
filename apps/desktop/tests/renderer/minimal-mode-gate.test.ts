import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1089 的代码级门禁（AC-11 零泄漏 + Q-06 必过确认门 + Q-01 归一收口），
 * 其中 Q-03「模式芯片」一节按 1094 的座位重构重判为「芯片退场 + hero 座位就位」。
 * 用源码形状断言，与 host/tests 既有 readFileSync 做法一致，不依赖浏览器实点。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function source(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8')
}

const TEST_DIR_SEGMENTS = new Set(['test', 'tests'])

function tsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && TEST_DIR_SEGMENTS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) tsFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

/**
 * 取渲染层处理器（顶层组件内的函数固定 4 空格缩进）。
 * 形状断言的已知耦合，改动时注意：
 * 1) 收口判定取「首个 `\n    }`」，函数体内若有 4 空格缩进的独立 `}` 行会被提前截断；
 * 2) 只断言「不调用什么」时容易给出假阳性通过——同文件的**正向**锚点（如 `toContain('beginPromptDraft(')`）
 *    必须与本函数一起存在，否则整条断言等于空转；
 * 3) 本文件是源码形状门禁，真正的放行语义由 `composer-dispatch.test.ts` 的运行期用例承担。
 */
function functionBody(text: string, name: string): string {
  const start = text.search(new RegExp(`^ {4}(?:async )?function ${name}\\(`, 'm'))
  expect(start, `未找到函数 ${name}`).toBeGreaterThanOrEqual(0)
  const end = text.indexOf('\n    }', start)
  expect(end, `函数 ${name} 未闭合`).toBeGreaterThan(start)
  return text.slice(start, end)
}

/** 剥掉块注释与行注释（含尾随），保留字符串：用于判「契约值」形态 */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

/** 再去掉字符串内容（含多行模板串）：剩下的命中必然是标识符，而不是文案里的英文单词 */
function codeOnly(text: string): string {
  return withoutComments(text)
    .replace(/`[\s\S]*?`/g, "''")
    .replace(/['"][^'"\n]*['"]/g, "''")
}

/**
 * 抓组件里每一枚 `<UiSelect` 的**可访问名表达式**（属性各占一行是本仓现有写法，故从开标签
 * 扫到该标签自己的 `>`/`/>` 即为一份属性表）。
 *
 * 1095 B4 ③：替掉原来「`<UiSelect` 行号数 == 3」的写法——枚数会被无关的下拉增删打断，
 * 而真正要守的是「任何一枚下拉都必须带 `aria-label`」（读屏可达性）。返回数组只用于逐枚判空，
 * 不参与计数断言。
 */
function selectAriaLabels(text: string): string[] {
  const lines = text.split(/\r?\n/)
  const labels: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    if (!/<UiSelect\b/.test(lines[index] ?? '')) continue
    let openTag = ''
    for (let probe = index; probe < Math.min(index + 30, lines.length); probe += 1) {
      openTag += `${lines[probe] ?? ''}\n`
      if (/\/?>\s*$/.test(lines[probe] ?? '')) break
    }
    // 取 aria-label 之后的全部属性尾部（模板串会跨行），再把空白压平便于判形
    const at = openTag.indexOf('aria-label={')
    labels.push(at < 0 ? '' : openTag.slice(at).replace(/\s+/g, ' ').trim())
  }
  return labels
}

/**
 * 按选择器抓取 CSS 叶子规则块。外层 `@media (…) {` 的声明体里含花括号，不会被 `[^{}]*`
 * 命中，所以匹配到的必然是真正的规则——比「只挑含类名的那一行」能扫到声明里的颜色值。
 */
function cssBlocks(text: string, selectorPattern: RegExp): string[] {
  const blocks: string[] = []
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? '').trim()
    if (selectorPattern.test(selector)) blocks.push(`${selector}{${match[2] ?? ''}}`)
  }
  return blocks
}

/**
 * B5 收窄后的 AC-11 判定口径（原来对全部非渲染层源扫 `/\bminimal\b/i`，任何注释或
 * 文案里的英文单词 "minimal" 都会撑爆门禁）：只认两类真实泄漏形态——
 * ① 剥掉注释与字符串后仍然出现的**标识符**（`minimalMode` / `MINIMAL_*` / `minimal:` 键）；
 * ② 引号包裹的**契约值** `'minimal'`（枚举/联合取值的写法）。
 * 明确记录的代价：字符串里的英文短语（如 `'minimal setup'`）不再被拦——那是文案问题，不是协议泄漏。
 */
const CONTRACT_VALUE = /['"`]minimal['"`]/i
const IDENTIFIER = /[A-Za-z0-9_$]*minimal[A-Za-z0-9_$]*/i
const IDENTIFIER_ALL = new RegExp(IDENTIFIER.source, 'gi')

/** AC-11 扫描面：协议/领域/内核包、宿主、客户端核心、UI 包、桌面的共享契约与预加载 */
const NON_RENDERER_TREES = [
  'packages',
  'host/src',
  'core',
  'ui',
  'apps/desktop/src/shared',
  'apps/desktop/src/preload',
]

describe('1089 AC-11：minimal 只存在于渲染层运行上下文', () => {
  test('协议/领域/宿主/核心/UI 的非测试 TS 源没有 minimal 标识符或契约值', () => {
    const hits: string[] = []
    for (const dir of NON_RENDERER_TREES) {
      for (const file of tsFiles(join(ROOT, dir))) {
        const text = readFileSync(file, 'utf8')
        const identifiers = new Set([...codeOnly(text).matchAll(IDENTIFIER_ALL)].map((match) => match[0]))
        const contractValue = CONTRACT_VALUE.exec(withoutComments(text))?.[0]
        if (!identifiers.size && !contractValue) continue
        const rel = file.slice(ROOT.length + 1).split(sep).join('/')
        const tag = [
          identifiers.size && `[标识符 ${[...identifiers].join(', ')}]`,
          contractValue && `[取值 ${contractValue}]`,
        ]
          .filter(Boolean)
          .join(' ')
        hits.push(`${rel} ${tag}`)
      }
    }
    expect(hits).toEqual([])
  })

  test('协议形态值域仍是三值且字面量只剩元组一处：minimal 随档位轴退场（D-08=A／1094 路线 (b)）', () => {
    // 1094 会话态可扩展轮改判：三值原先直接写在 `AgentRunInputMode` 的 union 行上，本批把值集
    // 收进唯一增员点 `AGENT_RUN_MODES` 元组、union 改为派生。断言对象随之从「union 行含三值」
    // 变成①元组含三值且不含 minimal ②union 确由元组派生 ③全文件只有一处形态字面量声明
    // （第三件才是这条锁真正要守的：出现第二处＝又分叉出一个事实源，加形态会漏改）。
    const protocol = source('packages/harness-protocol/src/index.ts')
    const lines = protocol.split(/\r?\n/)
    const tuple = lines.find((item) => item.includes('AGENT_RUN_MODES = ['))
    expect(tuple, '未找到 AGENT_RUN_MODES 元组').toBeDefined()
    expect(tuple).toContain("'analyze'")
    expect(tuple).toContain("'create'")
    expect(tuple).toContain("'extract'")
    expect(tuple, '1093 I-06 后形态轴不再有极简值').not.toContain("'minimal'")
    const alias = lines.find((item) => item.includes('type AgentRunInputMode ='))
    expect(alias, '未找到 AgentRunInputMode 定义').toBeDefined()
    expect(alias).toContain('(typeof AGENT_RUN_MODES)[number]')
    const declared = lines.filter((item) => /^\s*(?:export\s+)?(?:const|type)\s.*['"]analyze['"]/.test(item))
    expect(declared.map((item) => item.trim()), '形态值域出现第二处字面量声明').toEqual([tuple.trim()])
    // 桌面侧共享契约整体复用协议，不含本地附加的形态值
    expect(source('apps/desktop/src/shared/ipc.ts')).toContain("export * from '@soforge/harness-protocol'")
  })

  test('渲染层发往 agents:run 的服务面与卡片映射不带极简值', () => {
    expect(source('apps/desktop/src/renderer/src/services/agents.ts')).not.toMatch(/\bminimal\b/)
    expect(source('apps/desktop/src/renderer/src/workspace/agentCard.ts')).not.toMatch(/\bminimal\b/)
  })
})

describe('1089 Q-06：极简态未确认不得发起生成调用', () => {
  const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')

  test('composer 提交只开草稿，不直接起生成', () => {
    const body = functionBody(view, 'handleSubmit')
    expect(body).toContain('beginPromptDraft(request, organizePrompt, chain)')
    expect(body).not.toContain('startGeneration(')
    expect(body).not.toContain('runSkillInvocation(')
  })

  test('生成只在确认路径上启动，且确认前必须 ready', () => {
    const settle = functionBody(view, 'settleDraftGeneration')
    expect(settle).toContain('startGeneration(')
    expect(settle).toContain('draftsRef.current.remove')
    const confirm = functionBody(view, 'confirmDraft')
    expect(confirm).toContain("draft.status !== 'ready'")
    expect(confirm).toContain('settleDraftGeneration(draft,')
    // settleDraftGeneration 只有「确认」与「直接生成」两个调用点，提交路径拿不到它
    // 判定对象：`WorkspaceView.tsx` 里对 `settleDraftGeneration(` 的**调用行**枚数（已排除函数声明行）。
    // 这是 Q-06 的结构不变量（放行点唯一），不是计数偏好：新增第三处调用＝新开一条绕过确认卡的通道。
    // 何时必须变：只有把「直接生成」并入确认路径（调用点降为 1）这类设计改动才允许改数字。
    const callSites = view
      .split(/\r?\n/)
      .filter((line) => line.includes('settleDraftGeneration(') && !line.includes('function settleDraftGeneration'))
    expect(callSites).toHaveLength(2)
    for (const line of callSites) expect(line.trim().startsWith('settleDraftGeneration(')).toBe(true)
  })

  test('LLM 关闭时草稿仍成型：seedDraftFromSource 不调模型、不计用量', () => {
    const begin = functionBody(view, 'beginPromptDraft')
    expect(begin).toContain('if (organize) void organizeIntoDraft(draft)')
    expect(begin).toContain('else seedDraftFromSource(draft)')
    const seed = functionBody(view, 'seedDraftFromSource')
    expect(seed).toContain("model: ''")
    expect(seed).toContain('draftsRef.current.succeed')
    expect(seed).not.toContain('organizePromptDraft(')
    expect(seed).not.toContain('recordAiUsage(')
  })

  test('红线复核：渲染层不把 llm/comfy/secrets 交给智能体运行面', () => {
    const runner = functionBody(view, 'startAgentFromComposer')
    expect(runner).not.toMatch(/\bllm\b/)
    expect(runner).not.toMatch(/comfy/i)
    expect(runner).not.toMatch(/secret/i)
    // 形态只可能是可发往 agents:run 的值；载荷字段改判如下——
    // 1094 帧 15 ⑤ 第 5 行 / 帧 16 注册表：原先本行钉的是那条
    // `mode === 'analyze' ? { chapterText: input } : { instruction: input }` 三元，
    // 而三元正是「加形态要改的第 5 处」。现载荷由 `composerRunPayload(mode, input)` 按
    // `payloadField` 生成，锁的方向跟着翻：出现按形态名分支的三元即回潮。
    expect(runner).toContain('mode: AgentFormMode')
    expect(runner).toContain('composerRunPayload(mode, input)')
    // 1095 评审建议 2 改判：原判词 `composerWireMode(mode) ?? mode` 的右腿是「把表外值原样发出去」，
    // 宿主 `VALID_MODES` 收到只会整条拒——那不是兜底。现在锁的是「取值版」：查不到行就落内置层。
    expect(runner).toContain('mode: composerSubmitWireMode(mode)')
    expect(runner, '提交面又拿原始值当协议值').not.toMatch(/\?\?\s+mode/)
    expect(runner, '载荷映射又变成按形态名分支').not.toMatch(/mode === '/)
    expect(runner).not.toMatch(/['"](?:analyze|create|extract|minimal)['"]/)
    expect(source('apps/desktop/src/renderer/src/services/agents.ts')).not.toMatch(/secret/i)
  })
})

describe('1089 Q-01：别名归一收口在两处', () => {
  test('渲染层只在水合面归一，其它渲染模块不再各自判 extract', () => {
    // 1094 帧 17 改判：水合面的兜底从「恒为 analyze」换成「生效默认值」后，签名多了工作区一枚参数，
    // 整行串比对的原文此已变（判定对象不变：归一仍只发生在水合这一处，视图不各写一份）。
    const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')
    expect(view).toContain('mode: hydrateAgentMode(doc.mode, activeWorkspaceIdRef.current)')
    expect(view).not.toMatch(/===\s*'extract'/)
    const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')
    expect(composer).not.toMatch(/'extract'/)
  })

  test('宿主 agents:run 入口把 extract 改写为 analyze，白名单由协议元组派生', () => {
    const ipc = source('host/src/main/bindings/ipc/agent-ipc.ts')
    // 1094 路线 (b) 改判：本行原写整行源码串比 `new Set(['analyze', 'create', 'extract'])`——
    // 那把「宿主自己抄了一份值集」当成了契约，恰恰是本批要消灭的副本。现断言**派生关系**：
    // 值集来自 `AGENT_RUN_MODES`，宿主侧不再出现形态字面量（协议增员即白名单自动跟随）。
    expect(ipc).toContain('const VALID_MODES = new Set<string>(AGENT_RUN_MODES)')
    expect(ipc).toContain("import { AGENT_RUN_MODES, IPC } from '@soforge/harness-protocol'")
    // `'create'` 在本文件只可能来自手抄值集（归一分支只谈 extract→analyze）：命中即副本回来了。
    expect(ipc, '宿主白名单仍在手抄形态值集').not.toContain("'create'")
    expect(ipc).toContain("if (input.mode === 'extract') return { ...input, mode: 'analyze' }")
    expect(ipc).toContain('运行输入形态不合法')
    // 归一分支只有 extract 一条（1093 I-06：极简值随档位轴退场，不再有其他分支）。
    // 判定对象：宿主入口里 `input.mode === '…'` 形式的**别名归一分支条件**枚数。
    // 何时必须变：协议再新增一个历史别名时同步加一；值集本身已由元组接管，这里不再计数三值。
    expect(ipc.match(/input\.mode === '/g)).toHaveLength(1)
  })
})

describe('1094 Q-03：hero 行座位取代形态芯片，工具位收在座位右端', () => {
  const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')
  const css = [
    source('apps/desktop/src/renderer/src/styles/workspace.css'),
    source('apps/desktop/src/renderer/src/styles/desktop.css'),
  ].join('\n')

  test('旧形态芯片与并排胶囊彻底退场，座位改用同一枚 UiSelect', () => {
    expect(composer).toContain('<UiSelect')
    expect(composer).toContain('composer-seat-select')
    expect(composer).not.toContain('composer-mode-select')
    expect(composer).not.toContain('composer-mode-shell')
    expect(composer).not.toContain('composer-agent-modes')
    // 形态下拉的行内图标表随芯片一起退场（数据轴仍由 composerMode.ts 服务确认卡/审计）
    expect(composer).not.toContain('COMPOSER_RUN_MODE_ICONS')
    /**
     * 1094 帧 19 改判：本行原锁 `not.toContain('composerModeName')`。当年它是「芯片文案」的证据，
     * 但同一个函数一度是撤销条的唯一取名入口，点名函数名会误伤合法用法——
     * 芯片退场的真证据由上面三行类名锁 + 下一行 icon 锁承载。
     *
     * 1095 D-05 复位（按帧 12 C-08 的原判据）：撤销条改名后**不再需要**那个函数，
     * 所以本文件对 `composerModeName` 的计数回到 0；守的仍是「文案只能取表」——
     * 组件里出现拼出来的 `agents.form.*` 键即硬编码，撤销条必须喂注册表行的 `labelKey`。
     * 1095 D-02 的载体在同一条锁里：播报对象是 `switchedTo`（切后那档），不是 `mode`（切前那档）。
     */
    expect(composer).not.toContain('composerModeName')
    expect(composer).toContain('composerModeOf(modeUndo.switchedTo)')
    expect(composer).toContain("{ name: t(modeUndoRow.labelKey) }")
    expect(composer).not.toMatch(/['"]agents\.form\./)
    expect(composer).toContain('t(row.labelKey)')
    expect(css).not.toContain('.composer-agent-mode')
  })

  test('座位取值域＝自动 + preset 名单 + 纯生成，逐项带一行说明', () => {
    expect(composer).toContain('value: AGENT_SEAT_AUTO')
    expect(composer).toContain('seatAgents.map((agent) => ({')
    expect(composer).toContain('value: AGENT_SEAT_GENERATE')
    expect(composer).toContain("description: t('composer.agentSeat.autoHint')")
    expect(composer).toContain("description: t('composer.agentSeat.generateHint')")
    expect(composer).toContain("description: agent.disabled ? agent.description : t('composer.agentSeat.pickManual')")
    // 名单外的历史 preset 补一枚只读项，保证受控值恒在表内（UiSelect 的 renderValue 前提）
    expect(composer).toContain('if (seat.presetId && !listed.has(seat.presetId))')
  })

  /**
   * 1089 第四批（B3）的可访问名链路收口，1094 把「三枚芯片」换成「座位 / 工具位 / 模型」三枚下拉。
   *
   * 1095 B4 ③：本节不再数「`<UiSelect` 出现的行有几处」「模板串 aria-label 有几处」——
   * 那两类数字在下拉增删或属性换行时必然漂移，与被守的契约（每枚下拉都可读）无关。
   * 现在的判定对象是「**逐枚抓出的 aria-label 表达式**」：每枚必须有名、且三枚的身份
   * （座位派生常量 / 工具位词条 / 模型位词条）都能在对应用例里被认出来。
   */
  test('B3 收口：UiSelect 透传 aria-label，三枚下拉都带「用途 · 当前值」', () => {
    const select = source('ui/react-ui/src/components/UiSelect.tsx')
    const types = source('ui/react-ui/dist/components/UiSelect.d.ts')
    // ① 类型白名单已含 aria-label（源码与已构建的 dist 声明都要在，否则调用方拿不到该 prop）
    expect(select).toMatch(/Pick<\s*AriaAttributes,\s*'aria-describedby'\s*\|\s*'aria-invalid'\s*\|\s*'aria-label'\s*>/)
    expect(types).toContain("'aria-label'")
    // ② 解构后只落在 role="combobox" 的触发器上（不多处透传、不 spread 到根节点）
    expect(select).toContain("'aria-label': ariaLabel")
    expect(select).toMatch(/role="combobox"[\s\S]{0,400}?aria-label=\{ariaLabel\}/)
    expect(select).not.toMatch(/\{\s*\.\.\.(rest|props)\s*\}/)
    // ③ composer 的每枚下拉都必须带可访问名（1095 B4 ③ 由「行号数 == 3」改判为逐枚判名）。
    //    座位走派生常量、工具位与模型位直写模板串——三枚的**身份**才是契约，枚数不是。
    const labels = selectAriaLabels(composer)
    expect(labels.length, '组件里已不存在 <UiSelect，本用例空转').toBeGreaterThan(0)
    for (const [index, label] of labels.entries()) {
      expect(label, `第 ${index + 1} 枚 <UiSelect 没有 aria-label`).not.toBe('')
      // 有名但 `aria-label={}` 这类空表达式不算通过（跨行模板串的收尾在属性尾部，故只判开头与闭合）
      expect(label, `第 ${index + 1} 枚 aria-label 表达式为空`).toMatch(/^aria-label=\{\s*[^}\s]/)
      expect(label, `第 ${index + 1} 枚 aria-label 未闭合`).toContain('}')
    }
    const joined = labels.join('\n')
    expect(joined, '座位下拉失去可访问名').toContain('seatAriaLabel')
    expect(joined, '工具位下拉失去「用途 · 当前值」可访问名').toContain("t('agents.minimal.toolTitle')")
    expect(joined, '模型位下拉失去可访问名').toContain("t('composer.model.label')")
    // 座位可访问名仍由「词条 · 当前值 · 来源徽章」三段派生（段数不钉死，缺值即断言失败）
    expect(composer).toMatch(
      /const seatAriaLabel[\s\S]{0,200}t\('composer\.agentSeat\.label'\)[\s\S]{0,120}seatLabel[\s\S]{0,120}seatBadgeText/,
    )
    // 模板串里的「用途 · 当前值」分隔口径：新增的下拉若漏写当前值，上面逐枚判名会放它过去，
    // 故这里只要求**已识别的**两枚直写站点各自带上 ` · ${` 插值，不再数站点枚数。
    for (const site of ['agents.minimal.toolTitle', 'composer.model.label']) {
      expect(labels.some((label) => label.includes(site) && label.includes(' · ${')), `${site} 的下拉可访问名未带当前值`).toBe(
        true,
      )
    }
  })

  test('窄屏让位次序＝高级文案 → 工作区名 → 来源徽章；座位与「+」永不折叠', () => {
    expect(css).toMatch(/\.composer-advanced-label\s*\{[^}]*display:\s*none/)
    expect(css).toMatch(/\.composer-hero-workspace\s*\{[^}]*display:\s*none/)
    expect(css).toMatch(/\.composer-seat-badge\s*\{[^}]*display:\s*none/)
    for (const keep of [
      'composer-add',
      'composer-add-shell',
      'composer-agent-seat',
      'composer-seat-select',
      'composer-seat-label',
      'composer-tool-select',
    ]) {
      expect(css, `窄屏收掉了 .${keep}（唯一入口不能丢）`).not.toMatch(
        new RegExp(`\\.${keep}\\s*\\{[^}]*display:\\s*none`),
      )
    }
    // 附件入口已收进「+」菜单，旧按钮不再存在，也就不需要它的折叠规则
    expect(composer).not.toContain('attach-btn')
    expect(css).not.toContain('.attach-btn')
  })

  test('新增样式只用既有语义 token：颜色走 var()，数字 rgba 只允许落在阴影里', () => {
    const blocks = cssBlocks(css, /composer-(hero|agent-seat|seat-|add|routing|tool-slot)/)
    // 判定对象：本批新增选择器在两份样式表里命中的**规则块数**——只作防空转下限（扫不到块时
    // 后面三条断言全都会真空通过）。何时必须变：样式重构把规则合并进更少的块时才可下调，
    // 且必须仍覆盖 hero/座位/菜单/提示条/工具位五族。
    expect(blocks.length).toBeGreaterThan(10)
    const joined = blocks.join('\n')
    expect(joined).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    // 允许 rgba(var(--cyan-rgb), 0.14) 这类「语义通道 + 透明度」；裸数字只留给 box-shadow（既有惯例）
    const rawColors = joined
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /rgba?\(\s*[\d.]/.test(line) && !line.startsWith('box-shadow'))
    expect(rawColors, `非阴影的裸色值：${rawColors.join(' | ')}`).toEqual([])
    expect(joined).toMatch(/var\(--/)
  })
})

describe('1089 Q-05：极简态工具面收敛到 t2i / edit', () => {
  const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')
  const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')

  test('工具下拉逐项来自 MINIMAL_SKILL_IDS，不含归档与自定义技能', () => {
    expect(composer).toContain('MINIMAL_SKILL_IDS.map')
    expect(composer).toContain("const minimalTool: MinimalSkillId = mode === 'edit' ? 'edit' : 't2i'")
    expect(composer).toContain('onModeChange(target)')
    expect(composer).not.toMatch(/MINIMAL_SKILL_IDS[^\n]*archive/)
  })

  test('A2：技能位只有一个写入者，越界值在落位前被夹回 t2i', () => {
    // 判定对象：`WorkspaceView.tsx` 全部 `setMode(` 调用行的**文本集合**（排除 useState 声明行）。
    // 这是「技能位唯一写入者」不变量（Q-05 A2）：集合多出一行＝出现第二个绕过 clampSkillSlot 的写点。
    // 何时必须变：只有把夹取拆成两处、且两处各自先 clamp 时才允许扩集合；改措辞或换行位置都不该影响它。
    const callSites = view
      .split(/\r?\n/)
      .filter((line) => /setMode\(/.test(line) && !/const \[mode, setMode/.test(line))
      .map((line) => line.trim())
    expect(callSites).toEqual(['setMode(clamped)'])
    expect(functionBody(view, 'applySkillSlot')).toContain('clampSkillSlot(id)')
    expect(functionBody(view, 'clampSkillSlot')).toContain(
      "!activeAgentIdRef.current && !isMinimalSkillId(id) ? 't2i' : id",
    )
    // 夹取封装之外不存在第二处裸写入
    expect(view).not.toMatch(/setMode\(\s*(?!clamped)/)
  })

  test('A2：所有技能位入口都经夹取（切极简 / 首个技能兜底 / 远端刷新 / 会话复原 / 两处重置）', () => {
    // selectMode 是工具下拉与 ✕ 复位芯片的共同入口，先 clamp 再写
    const select = functionBody(view, 'selectMode')
    expect(select).toContain('const clamped = clampSkillSlot(id)')
    expect(select).toContain('applySkillSlot(clamped)')
    // 切到极简时的就地兜底（环 3 已越界则立刻拉回）
    expect(view).toContain("if (!isMinimalSkillId(modeRef.current)) selectMode('t2i')")
    // `/` 面板首个技能可能是 archive/custom-*，交由 selectMode 夹取
    expect(view).toContain('selectMode(entries[0]!.id)')
    // 会话复原与远端刷新都走 applySkillSlot，不再各自内联三元
    expect(view).toContain('applySkillSlot(current.mode)')
    expect(view).toContain('applySkillSlot(session.mode)')
    // 自查补上的两处：解除智能体归属（重置工作区 / 清空线程）后形态变极简，技能位必须同步夹取
    // 判定对象：`applySkillSlot(modeRef.current)` 这一**固定语句**的出现次数（不是任意 clamp 调用）。
    // 语义：解除智能体归属的两个出口（重置工作区 / 清空线程）都必须自愈技能位。
    // 何时必须变：两个出口合并成一个（降为 1）或再增一处「解除归属」出口（升为 3）时同步改数字。
    const selfReclamp = view.split('applySkillSlot(modeRef.current)').length - 1
    expect(selfReclamp, 'resetWorkspaceState 与 clearThreadState 各需一处自夹取').toBe(2)
    expect(functionBody(view, 'resetWorkspaceState')).toContain('applySkillSlot(modeRef.current)')
    expect(functionBody(view, 'clearThreadState')).toContain('applySkillSlot(modeRef.current)')
    expect(view).not.toMatch(/setMode\(\s*(current|session)\.mode/)
  })

  test('A2：工具下拉不再以「已是当前工具」吞掉点击，越界态可自愈', () => {
    // 原先 handler 里的 `target === minimalTool` 提前 return 会让「芯片显示 t2i、位上却是 archive」时点不动。
    // 只判函数体：注释里保留了这次删除的说明，不能被当成命中。
    const body = functionBody(composer, 'onToolSelect')
    expect(body).not.toContain('minimalTool')
    expect(body).toContain('const target = MINIMAL_SKILL_IDS.find((id) => id === next)')
    expect(body).toContain('if (!target) return')
    expect(body).toContain('onModeChange(target)')
  })
})

describe('1094 帧 4/8 + Q-08：`/` 面板取消链退场，来源记账接管座位', () => {
  const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')
  const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')

  test('两段式落形态的状态与回调整条退出源码', () => {
    for (const dead of [
      'pendingAgentMode',
      'setPendingAgentMode',
      'cancelAgentPalette',
      'planComposerMode',
      'agentModeAfterPick',
      'onAgentPaletteCancel',
      'onSelectAgent',
      'onAgentModeChange',
    ]) {
      expect(view, `视图仍留着 ${dead}`).not.toContain(dead)
      expect(composer, `组件仍留着 ${dead}`).not.toContain(dead)
    }
    // 1095 B4 ③ 改判：原先的 `expect(composer).not.toMatch(/palette/i)` 把注释与词条里的
    // 英文单词 "palette" 也算泄漏（一句说明就能假红）。改成只扫**剥掉注释与字符串后的代码**，
    // 命中面收窄为「标识符复生」这一件真事；面板退场的正向证据同时留在下面。
    const composerCode = codeOnly(composer)
    for (const dead of ['palette', 'Palette']) {
      expect(
        [...composerCode.matchAll(new RegExp(`[A-Za-z0-9_$]*${dead}[A-Za-z0-9_$]*`, 'g'))].map((m) => m[0]),
        `组件仍有 ${dead} 标识符`,
      ).toEqual([])
    }
    // 正向锚点：接管「+」菜单与座位的就是这两处，缺了它们上面三条等于空转
    expect(composer).toContain('className="composer-add-menu"')
    expect(composer).toContain('data-testid="agent-seat"')
  })

  test('键盘面：「+」菜单 Esc 关闭并把焦点还给按钮，不再抢 ↑/↓', () => {
    expect(composer).toContain("if (event.key !== 'Escape') return")
    expect(composer).toContain('addBtnRef.current?.focus()')
    expect(composer).toContain('if (!composerBox.current?.contains(event.target as Node | null)) setAddOpen(false)')
    // 判定用的 ref 必须真挂上（只声明不挂载＝点外即关的假动作）
    expect(composer).toContain('ref={composerBox}')
    expect(composer).toContain('ref={addBtnRef}')
    // 面板 ↑/↓/Enter 拦截随面板退场：契约是「输入框键盘面不抢方向键」，故只判 textarea 处理器。
    // 1095 B4 ③ 改判：原写法对**整份组件源码**扫 ArrowUp|ArrowDown，将来给「+」菜单补方向键
    // （合法的可访问性改进）也会转红，而真缺陷（textarea 又抢键）反而被淹没在措辞命中里。
    const textareaKeys = functionBody(composer, 'onTextareaKeydown')
    expect(textareaKeys).not.toMatch(/ArrowUp|ArrowDown/)
    // 正向锚点：Enter 发送仍在——否则「没有方向键」只是因为整个处理器被删了
    expect(textareaKeys).toContain("event.key === 'Enter'")
  })

  test('Q-08：来源随本轮上抛并落库；座位一动记 manual，回自动清记录', () => {
    expect(composer).toContain('source: seatSource')
    const runner = functionBody(view, 'startAgentFromComposer')
    expect(runner).toContain("source: AgentSeatSource = 'manual'")
    /**
     * 1094 帧 19 ③ 改判：原先整行串比 `writeAgentContext(session.id, { presetId, mode, source })`——
     * 本批给它加了第四个字段（`modeSource`）并换行，整行串必然断，而契约从来不是「写成一行」。
     * 现按落账对象的**字段集**校（多一字段少一字段都红），顺序与换行不再参与判定。
     */
    const writeAt = runner.indexOf('writeAgentContext(session.id, {')
    expect(writeAt, 'runner 里找不到 writeAgentContext 调用').toBeGreaterThanOrEqual(0)
    const written = runner.slice(writeAt, runner.indexOf('})', writeAt))
    expect(written.replace(/\s+/g, ' ')).toContain('presetId,')
    expect(written.replace(/\s+/g, ' ')).toContain('mode,')
    expect(written.replace(/\s+/g, ' ')).toContain('source,')
    // 提交不是用户改态：形态来源只能原样透传，不得在这里写 manual
    expect(written).toContain('modeSource: readAgentModeSource(session.id)')
    expect(written).not.toMatch(/modeSource:\s*'manual'/)
    /**
     * 1095 B1（必修 1）：**记账必须排在运行成功之后**。
     * 判定对象是同一函数体内两个语句的先后，不是文案——原先顺序相反，运行失败只弹提示直接 return，
     * 偏好里却已留下一条该会话从未采纳过的 `presetId`，水合出来的徽章与投影互相矛盾且不自愈。
     * 何时必须变：只有改成「失败也保留归属」这类有意的设计（须同时补回滚）才允许颠倒顺序。
     */
    const runAt = runner.indexOf('await startAgentRun(')
    expect(runAt, 'runner 里找不到 startAgentRun 调用').toBeGreaterThanOrEqual(0)
    expect(writeAt, 'runner 里找不到 writeAgentContext 调用').toBeGreaterThan(runAt)
    // 两者之间必须是失败出口：catch 里只提示、不改账
    const between = runner.slice(runAt, writeAt)
    const catchAt = runner.indexOf('catch (cause)', runAt)
    expect(catchAt, 'startAgentRun 之后没有 catch').toBeGreaterThan(runAt)
    expect(catchAt, 'catch 必须排在记账之前').toBeLessThan(writeAt)
    expect(between).toContain('catch (cause)')
    expect(between).toContain('showToast(describeError(cause))')
    expect(between).toContain('return')
    expect(between).not.toContain('writeAgentContext(')
    /**
     * 1095 B4 的回归替代面：`WorkspaceView` 没有挂载用例面（见 `session-lock-view.test.ts` 头注），
     * 所以「模拟运行失败后 `readAgentContext` 不得出现从未成功运行过的 presetId」这条只能按
     * **失败出口零副作用**守：catch 段内既不得记账，也不得落用户消息 / 触发投影刷新（那会让
     * `seatLocked` 与徽章同时指向一条没跑成的归属）。存储侧的等价行为断言见
     * `agent-context-prefs.test.ts` 的 Q-08 节；真实的失败注入留给测试工程师的挂载用例面。
     */
    const catchBlock = runner.slice(catchAt, runner.indexOf('\n      }', catchAt))
    expect(catchBlock, '未找到 startAgentRun 的 catch 段').not.toBe('')
    expect(catchBlock).toContain('setAgentRunStarting(null)')
    expect(catchBlock).toContain('showToast(describeError(cause))')
    expect(catchBlock).not.toMatch(/writeAgentContext|thread\.push|setPrompt\(|bump\(/)
    // 在途窗口（请求已发、首条用户消息未落）自我防重 + 供 seatLocked 读取
    expect(runner).toContain('if (agentRunStartingRef.current === session.id) {')
    expect(runner).toContain('setAgentRunStarting(session.id)')
    expect(runner).toContain('setAgentRunStarting(null)')
    expect(functionBody(view, 'selectAgent')).toContain("setSeatSource('manual')")
    /**
     * 1094 帧 19 ③ 改判：回「自动」原先无条件 `clearAgentContext(sessionId)`——那是跨轴写
     * （把用户手选的会话态一起忘掉）。现改为只写归属轴：`source: 'auto'` + 形态来源原样透传，
     * 存储面的等价证据见 `agent-context-prefs.test.ts`（清行只在「auto + 空 presetId + 未手选形态」时发生）。
     */
    const pick = functionBody(view, 'pickSeat')
    const autoBranch = pick.slice(0, pick.indexOf('}', pick.indexOf("value === AGENT_SEAT_AUTO")))
    expect(autoBranch).toContain("source: 'auto'")
    expect(autoBranch).toContain('modeSource: readAgentModeSource(sessionId)')
    expect(autoBranch).not.toContain('clearAgentContext(')
    expect(pick).toContain("setSeatSource('auto')")
    // 水合面：历史记录缺 source 读成 manual，无记录才是 auto
    expect(source('apps/desktop/src/renderer/src/services/agent-context-prefs.ts')).toContain(
      'return entry ? seatSourceOf(entry) : \'auto\'',
    )
  })

  test('锁定标记改由消息流决定（首条用户消息即锁），不再由投影绑定推导', () => {
    const lines = view.split(/\r?\n/)
    const at = lines.findIndex((line) => line.includes('const seatLocked ='))
    // 判锁语句本身跨行，取声明起的三行当断言面（第四行起已是下一条语句）
    const lockLine = lines.slice(at, at + 3).join('\n')
    expect(lockLine).toContain("messages.some((item) => item.kind === 'user')")
    // 1095 B1（漏锁的那半秒）：`agents:run` 在途窗口里首条用户消息还没落库，
    // 只看消息流会让座位在「已发出、未回显」之间保持可编辑——改选或二次 Enter 即写假账。
    // 1095 D-07 改判：原判词只校 `agentRunStarting === activeSessionId`，等于把 D-01 的错误表达式
    // 锁死（欢迎态两侧同为 `null` → 恒真 → 首帧即锁）。现在两侧都必须在：在途比对 + null 排除。
    expect(lockLine).toContain('agentRunStarting === activeSessionId')
    expect(lockLine).toMatch(/agentRunStarting\s*!==\s*null/)
    expect(view).toContain('seatLocked={seatLocked}')
    // `lockedAgentOf()` 只留给「投影复原出已绑定 preset」那一条路（syncLockedAgent），
    // 它表达的是「绑定了谁」，表达不了「会话已开始」，不能拿来当座位锁。
    expect(lockLine).not.toContain('lockedAgentOf')
    expect(functionBody(view, 'syncLockedAgent')).toContain('const source = readAgentSeatSource(sessionId)')
    // 1094 帧 19 ③ 改判：原判词 `'source })'` 是把「归属轴单独落账」的写法当锚点，
    // 本批同一行加了 `modeSource` 透传（锁值水合只纠归属，不改形态来源），锚点随之失效。
    // 守的仍是那件事：来源来自记忆行，且形态来源不被这次写入改动。
    const lockedWrite = functionBody(view, 'syncLockedAgent').match(/writeAgentContext\(sessionId, \{[^}]*\}/)
    expect(lockedWrite, 'syncLockedAgent 不再写归属行').not.toBeNull()
    expect(lockedWrite![0]).toContain('source,')
    expect(lockedWrite![0]).toContain('modeSource: readAgentModeSource(sessionId)')
    expect(lockedWrite![0]).not.toMatch(/modeSource:\s*'manual'/)
  })
})

// 1093 I-06：档位轴退场后非渲染层不再有 minimal 的合法落点，1090 P-20 的「轴声明 + 符号白名单」
// 豁免面随之删除——任何一棵非渲染层树重新出现 minimal 标识符或契约值都直接转红。
// 自检口径：本文件自身不参与扫描（tsFiles 跳过 tests 目录）。
