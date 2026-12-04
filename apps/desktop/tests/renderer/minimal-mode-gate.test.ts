import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1089 的代码级门禁（AC-11 零泄漏 + Q-06 必过确认门 + Q-03 芯片形态 + Q-01 归一收口）。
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
 * B5 收窄后的 AC-11 判定口径（原来对全部非渲染层源扫 `/\bminimal\b/i`，任何注释或
 * 文案里的英文单词 "minimal" 都会撑爆门禁）：只认两类真实泄漏形态——
 * ① 剥掉注释与字符串后仍然出现的**标识符**（`minimalMode` / `MINIMAL_*` / `minimal:` 键）；
 * ② 引号包裹的**契约值** `'minimal'`（枚举/联合取值的写法）。
 * 明确记录的代价：字符串里的英文短语（如 `'minimal setup'`）不再被拦——那是文案问题，不是协议泄漏。
 */
const CONTRACT_VALUE = /['"`]minimal['"`]/i
const IDENTIFIER = /[A-Za-z0-9_$]*minimal[A-Za-z0-9_$]*/i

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
      // 1090 I-06（P-20）：豁免按「轴声明证据 + 档位符号白名单」判（见文件末尾 TIER_AXIS_*），扫描面与两条正则未动。
      for (const file of tsFiles(join(ROOT, dir))) {
        const text = readFileSync(file, 'utf8')
        const identifiers = new Set([...codeOnly(text).matchAll(TIER_IDENTIFIER_ALL)].map((match) => match[0]))
        const leak = [...identifiers].find((name) => !TIER_AXIS_SYMBOLS.has(name))
        const contractValue = CONTRACT_VALUE.exec(withoutComments(text))?.[0]
        if ((!identifiers.size && !contractValue) || (TIER_AXIS_DECLARATIONS.some((pattern) => pattern.test(text)) && !leak)) continue
        const rel = file.slice(ROOT.length + 1).split(sep).join('/')
        const tag = [leak && `[标识符 ${leak}]`, contractValue && `[取值 ${contractValue}]`]
          .filter(Boolean)
          .join(' ')
        hits.push(`${rel}${tag ? ` ${tag}` : ''}`)
      }
    }
    expect(hits).toEqual([])
  })

  test('协议侧 AgentRunInputMode 按 Q-12=A 只增极简态，别名取值仍保留', () => {
    const protocol = source('packages/harness-protocol/src/index.ts')
    const line = protocol.split(/\r?\n/).find((item) => item.includes('AgentRunInputMode ='))
    expect(line, '未找到 AgentRunInputMode 定义').toBeDefined()
    expect(line).toContain("'analyze'")
    expect(line).toContain("'create'")
    expect(line).toContain("'extract'")
    expect(line).toContain("'minimal'") // 1090 I-06：形态轴含极简态，档位轴仍是 ProductModeId（B-19 不合并）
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
    // 形态只可能是 analyze/create，且字段映射沿用既有 chapterText / instruction 语义
    expect(runner).toContain("mode: AgentFormMode")
    expect(runner).toContain("mode === 'analyze' ? { chapterText: input } : { instruction: input }")
    expect(source('apps/desktop/src/renderer/src/services/agents.ts')).not.toMatch(/secret/i)
  })
})

describe('1089 Q-01：别名归一收口在两处', () => {
  test('渲染层只在水合面归一，其它渲染模块不再各自判 extract', () => {
    const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')
    expect(view).toContain('mode: hydrateAgentMode(doc.mode)')
    expect(view).not.toMatch(/===\s*'extract'/)
    const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')
    expect(composer).not.toMatch(/'extract'/)
  })

  test('宿主 agents:run 入口把 extract 改写为 analyze，白名单按 Q-12=A 含极简', () => {
    const ipc = source('host/src/main/bindings/ipc/agent-ipc.ts')
    expect(ipc).toContain("const VALID_MODES = new Set(['analyze', 'create', 'extract', 'minimal'])")
    expect(ipc).toContain("if (input.mode === 'extract') return { ...input, mode: 'analyze' }")
    expect(ipc).toContain('运行输入形态不合法')
    // 归一分支仍只有 extract 一条：极简值原样进执行器定档，两个分支不得合并
    expect(ipc.match(/input\.mode === '/g)).toHaveLength(1)
  })
})

describe('1089 Q-03：模式选择器是一枚芯片', () => {
  const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')
  const css = [
    source('apps/desktop/src/renderer/src/styles/workspace.css'),
    source('apps/desktop/src/renderer/src/styles/desktop.css'),
  ].join('\n')

  test('复用 UiSelect，不再有并排胶囊', () => {
    expect(composer).toContain('<UiSelect')
    expect(composer).toContain('composer-mode-select')
    expect(composer).not.toContain('composer-agent-modes')
    expect(css).not.toContain('.composer-agent-mode')
  })

  test('下拉三行含图标、名称与一行说明', () => {
    expect(composer).toContain('COMPOSER_INPUT_FORMS.map')
    expect(composer).toContain('COMPOSER_RUN_MODE_ICONS[item]')
    expect(composer).toContain('description: t(composerModeHintKey(item))')
  })

  /**
   * 1089 第四批（B3，用户授权跨包修）：原先这条断言把「aria-label 空传」钉成契约，
   * 现改为验真链路——UiSelect 侧收下并落到触发器，调用方三处都把「控件用途 + 当前值」写进名字。
   * 浏览器侧的可访问名由 `ui/react-ui/src/interactions.test.tsx` 的 jsdom 用例负责（本包是 node 环境）。
   */
  test('B3 收口：UiSelect 透传 aria-label，三枚芯片都带当前值', () => {
    const select = source('ui/react-ui/src/components/UiSelect.tsx')
    const types = source('ui/react-ui/dist/components/UiSelect.d.ts')
    // ① 类型白名单已含 aria-label（源码与已构建的 dist 声明都要在，否则调用方拿不到该 prop）
    expect(select).toMatch(/Pick<\s*AriaAttributes,\s*'aria-describedby'\s*\|\s*'aria-invalid'\s*\|\s*'aria-label'\s*>/)
    expect(types).toContain("'aria-label'")
    // ② 解构后只落在 role="combobox" 的触发器上（不多处透传、不 spread 到根节点）
    expect(select).toContain("'aria-label': ariaLabel")
    expect(select).toMatch(/role="combobox"[\s\S]{0,400}?aria-label=\{ariaLabel\}/)
    expect(select).not.toMatch(/\{\s*\.\.\.(rest|props)\s*\}/)
    // ③ 三处调用方：模式芯片 / 工具位 / 模型芯片，均带「词条 · 当前值」
    const modeChip = composer.slice(composer.indexOf('composer-mode-select'), composer.indexOf('composer-tool-select'))
    expect(modeChip).toContain("aria-label={`${t('agents.card.formTitle')} · ${composerModeName(agentMode, t)}`}")
    const toolChip = composer.slice(composer.indexOf('composer-tool-select'), composer.indexOf('composer-model-select'))
    expect(toolChip).toContain("aria-label={`${t('agents.minimal.toolTitle')} · ${skillTitle(minimalTool)}`}")
    expect(composer).toContain("aria-label={`${t('composer.model.label')} · ${")
    // 全仓只有这三处给 UiSelect 传 aria-label（改动面没有外溢）
    const ariaSites = composer
      .split(/\r?\n/)
      .filter((line) => /^\s*aria-label=\{`/.test(line) && line.includes(' · ${'))
    expect(ariaSites).toHaveLength(3)
  })

  test('窄屏先收「高级」文字与附件，模式芯片不折叠', () => {
    expect(css).toMatch(/\.composer-advanced-label\s*\{[^}]*display:\s*none/)
    expect(css).toMatch(/\.attach-btn\s*\{[^}]*display:\s*none/)
    expect(css).not.toMatch(/\.composer-mode-shell\s*\{[^}]*display:\s*none/)
    expect(css).not.toMatch(/\.composer-mode-select\s*\{[^}]*display:\s*none/)
  })

  test('芯片样式沿用既有语义 token，不引入新颜色与字号', () => {
    const lines = css
      .split(/\r?\n/)
      .filter(
        (line) =>
          line.includes('composer-mode-shell') ||
          line.includes('composer-mode-select') ||
          line.includes('composer-tool-select') ||
          line.includes('composer-mode-option'),
      )
    expect(lines.length).toBeGreaterThan(0)
    const joined = lines.join('\n')
    expect(joined).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(joined).not.toMatch(/\brgba?\(\s*\d/)
    expect(joined).not.toMatch(/\bfont-size:\s*\d/)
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
    // 全量枚举 setMode( 调用点：除声明外必须只剩 applySkillSlot 里那一处
    const callSites = view
      .split(/\r?\n/)
      .filter((line) => /setMode\(/.test(line) && !/const \[mode, setMode/.test(line))
      .map((line) => line.trim())
    expect(callSites).toEqual(['setMode(clamped)'])
    expect(functionBody(view, 'applySkillSlot')).toContain('clampSkillSlot(id)')
    expect(functionBody(view, 'clampSkillSlot')).toContain(
      "composerModeRef.current === 'minimal' && !isMinimalSkillId(id) ? 't2i' : id",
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

describe('1089 第三批 B2：`/` 面板取消要清掉待落形态', () => {
  const view = source('apps/desktop/src/renderer/src/components/WorkspaceView.tsx')
  const composer = source('apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx')

  test('视图提供取消回调并接到组件上，回调只清 pendingAgentMode', () => {
    expect(functionBody(view, 'cancelAgentPalette')).toContain('setPendingAgentMode(null)')
    expect(view).toContain('onAgentPaletteCancel={cancelAgentPalette}')
  })

  test('组件按面板开启态的翻转触发，选定路径与取消路径共用同一处清理', () => {
    // 派生开启态（value 以 / 开头 || 强制开）而非命令式开关，故 Esc / 再点芯片 / 删斜杠三条路径都能覆盖
    expect(composer).toContain('if (paletteWasOpen.current && !paletteOpen) onAgentPaletteCancel?.()')
    expect(composer).toContain('paletteWasOpen.current = paletteOpen')
    expect(composer).toContain('[paletteOpen, onAgentPaletteCancel]')
  })

  test('选定与解除归属两条既有路径仍各自清 pending（与取消路径互不替代）', () => {
    const selectAgent = functionBody(view, 'selectAgent')
    expect(selectAgent).toContain('setPendingAgentMode(null)')
    expect(selectAgent.match(/setPendingAgentMode\(null\)/g)).toHaveLength(2)
    expect(functionBody(view, 'selectComposerMode')).toContain('setPendingAgentMode(plan.pendingAgentMode)')
  })
})

/**
 * 1090 I-06 销账 P-20：AC-11 的豁免面由「按文件路径点名」换成「按轴 + 按符号」——
 * 路径名单随接线面漂移（I-02 声明面 → I-03 计划表 → I-06 执行面 / 协议 / 宿主 IPC 各要加一批），
 * 而真正的不变量是：**`minimal` 在非渲染层只能作为档位轴（`ProductModeId`）或输入形态轴
 * （`AgentRunInputMode` / `VALID_MODES` / `descriptor.inputModes`）的取值出现**。
 * 两条判据都要成立：① 文件含下列轴声明证据之一；② 命中的标识符都在档位符号白名单里（漏一条即红）。
 * 1089 的两条扫描正则（`IDENTIFIER` / `CONTRACT_VALUE`）与 `NON_RENDERER_TREES` 扫描面都未放宽。
 */
const TIER_IDENTIFIER_ALL = new RegExp(IDENTIFIER.source, 'gi')
/** 档位轴（`ProductModeId`）允许成形的标识符；新增档位符号须显式登记，否则用例转红 */
const TIER_AXIS_SYMBOLS = new Set([
  'minimal', // stepsByMode / MODE_AGENT_IDS / 形态联合里的档位键名本体
  'minimalPlan', 'MINIMAL_TIER', 'MINIMAL_FORM', 'MINIMAL_TOOL_REF', 'MINIMAL_SKILL_TIMEOUT_MS',
  'isMinimalForm', 'resolveRunTier', 'createMinimalPlan',
])
/** 轴声明证据符号：档位轴与输入形态轴各自的唯一定义 / 消费面（按符号判，不按路径判） */
const TIER_AXIS_DECLARATIONS = [
  /\bProductModeId\b/, /\bPRODUCT_MODES\b/, /\bMODE_AGENT_IDS\b/, /\bstepsByMode\b/,
  /\bAgentRunInputMode\b/, /\bVALID_MODES\b/, /\binputModes\b/, /\bresolveRunTier\b/,
]

// 自检口径：本文件自身不参与扫描（tsFiles 跳过 tests 目录）；
// 负探针见实施方案 §10 P-20 —— 在任意非豁免面临时加 `export const PROBE_MINIMAL_TIER = 'minimal'` 必须转红。
