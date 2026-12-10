import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS, skillToolId } from '@desktop/shared/workspace'
import type { GenerationRequest } from '@desktop/shared/workspace'
import {
  COMPOSER_INPUT_FORMS,
  MINIMAL_SKILL_IDS,
  confirmComposerDispatch,
  isDispatchReleasable,
  resolveComposerDispatch,
  resolveReplayDispatch,
  type ComposerDispatchPlan,
} from '@/workspace/composerMode'
import { PromptDraftStore, draftGenerationRequest } from '@/workspace/promptDraft'

/**
 * 1089 第二批（O-B）：「模式 → 智能体 → 技能 → 工具」唯一决策链的**运行时**断言。
 * 覆盖 三态 × （未确认 / 已确认 / 链已断）× `mayInvoke`，并复算链形状；
 * `vitest` 跑在 `environment: 'node'`，因此只测纯函数与提交面的消费顺序。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function request(skillId: string, prompt = '银发少女，汉服，庭院逆光'): GenerationRequest {
  return {
    mode: skillId,
    prompt,
    count: 1,
    ratio: { ratio: '1:1', aspect: '1 / 1', css: '1 / 1', res: '1024x1024' },
    negative: '',
    seed: '',
    steps: '',
    cfg: '',
    invocation: 'local',
    endpoint: '',
  }
}

/**
 * 1089 第三批（B1）：链必填后测试自己复刻提交面的「未确认」解析，
 * 生产代码不再提供缺省链（旧缺省把形态硬编成 minimal 并推定确认即放行）。
 */
function unconfirmedChain(req: GenerationRequest): ComposerDispatchPlan {
  return resolveComposerDispatch({
    mode: 'minimal',
    agentId: null,
    skillId: req.mode,
    confirmed: false,
  })
}

/** 取渲染层处理器体（与 minimal-mode-gate 同一口径：顶层组件内函数固定 4 空格缩进） */
function functionBody(text: string, name: string): string {
  const start = text.search(new RegExp(`^ {4}(?:async )?function ${name}\\(`, 'm'))
  expect(start, `未找到函数 ${name}`).toBeGreaterThanOrEqual(0)
  const end = text.indexOf('\n    }', start)
  expect(end, `函数 ${name} 未闭合`).toBeGreaterThan(start)
  return text.slice(start, end)
}

const AGENT_SKILLS = ['t2i', 'edit', 'archive', 'custom-xxx', 'nope-skill', '', null, undefined]

describe('1089 O-B：未确认一律不得放行 harness:invoke', () => {
  test('两态 × 有无智能体 × 全部技能位，confirmed 缺省/false 时 mayInvoke 恒为 false', () => {
    const seen = new Set<string>()
    for (const mode of COMPOSER_INPUT_FORMS) {
      for (const agentId of [null, 'agent-ecommerce']) {
        for (const skillId of AGENT_SKILLS) {
          for (const confirmed of [undefined, false]) {
            const plan = resolveComposerDispatch({ mode, agentId, skillId, confirmed })
            const key = `${mode}/${agentId}/${skillId}/${confirmed}`
            seen.add(key)
            expect(plan.mayInvoke, `${key} 未确认却放行`).toBe(false)
          }
        }
      }
    }
    /**
     * 组合数由用例按轴复算（形态数 × 2 归属 × 8 技能位 × 2 未确认写法），防「矩阵缩水式」通过。
     * 1094 C-17 改判：原先这里还跟着一条 `toBe(64)` 的字面总数——注入第三枚可选会话态时它必红，
     * 而红得没有信息量（派生链没坏，只是矩阵多了一行）。改为再乘一遍同因子的**下限**断言：
     * 形态数掉到注册表下限以下（表被删空）时仍然红。
     */
    expect(seen.size).toBe(COMPOSER_INPUT_FORMS.length * 2 * AGENT_SKILLS.length * 2)
    expect(COMPOSER_INPUT_FORMS.length).toBeGreaterThanOrEqual(2)
  })

  test('B1：链是草稿的必填组成，缺链即抛错而不是默认放行', () => {
    const store = new PromptDraftStore()
    const req = request('t2i')
    expect(() => (store as unknown as { begin(id: string, r: GenerationRequest): unknown }).begin('s1', req)).toThrow(
      /决策链/,
    )
    expect(store.get('s1')).toBeUndefined()
    const draft = store.begin('s1', req, unconfirmedChain(req))
    expect(draft.chain).toEqual(unconfirmedChain(req))
    expect(draft.chain.mayInvoke).toBe(false)
    expect(confirmComposerDispatch(draft.chain).mayInvoke).toBe(true)
  })
})

describe('1089 O-B：极简链只经技能落工具', () => {
  test('极简 + 已确认 + 白名单技能才放行，工具由领域唯一映射派生', () => {
    expect(resolveComposerDispatch({ mode: 'minimal', skillId: 't2i', confirmed: true })).toEqual({
      mode: 'minimal',
      agentId: null,
      skillId: 't2i',
      toolId: IMAGE_TOOL_IDS.t2i,
      face: 'submit',
      mayInvoke: true,
    })
    expect(resolveComposerDispatch({ mode: 'minimal', skillId: 'edit', confirmed: true })).toEqual({
      mode: 'minimal',
      agentId: null,
      skillId: 'edit',
      toolId: IMAGE_TOOL_IDS.edit,
      face: 'submit',
      mayInvoke: true,
    })
  })

  test('极简态越界技能（归档 / 自定义 / 未注册）在环 3 断开，绝不直落工具', () => {
    for (const skillId of ['archive', 'custom-xxx', 'nope-skill', '', ' ']) {
      const plan = resolveComposerDispatch({ mode: 'minimal', skillId, confirmed: true })
      expect(plan.skillId, `${skillId} 不该出现在极简链上`).toBeNull()
      expect(plan.toolId, `${skillId} 越界却落了工具`).toBeNull()
      expect(plan.mayInvoke).toBe(false)
    }
  })

  test('链路不跳环：无技能即无工具，也即无放行', () => {
    for (const skillId of [null, undefined]) {
      const plan = resolveComposerDispatch({ mode: 'minimal', skillId, confirmed: true })
      expect(plan).toEqual({
        mode: 'minimal',
        agentId: null,
        skillId: null,
        toolId: null,
        face: 'submit',
        mayInvoke: false,
      })
    }
  })

  test('极简按定义不带智能体：传入 agentId 仍走同一函数、结果同形', () => {
    const withoutAgent = resolveComposerDispatch({ mode: 'minimal', skillId: 't2i', confirmed: true })
    const withAgent = resolveComposerDispatch({
      mode: 'minimal',
      agentId: '  agent-ecommerce  ',
      skillId: 't2i',
      confirmed: true,
    })
    expect(withAgent).toEqual(withoutAgent)
    expect(withAgent.agentId).toBeNull()
  })
})

describe('1089 O-B：智能体形态的链完整但出口不是 harness:invoke', () => {
  test('分析/创作 + 智能体 + 技能 + 工具：链形状齐备，mayInvoke 恒 false', () => {
    for (const mode of ['analyze', 'create'] as const) {
      const plan = resolveComposerDispatch({ mode, agentId: 'agent-ecommerce', skillId: 't2i', confirmed: true })
      expect(plan).toEqual({
        mode,
        agentId: 'agent-ecommerce',
        skillId: 't2i',
        toolId: IMAGE_TOOL_IDS.t2i,
        face: 'submit',
        mayInvoke: false,
      })
    }
  })

  test('分析/创作缺智能体：链断在环 2，技能与工具一并解析不出来', () => {
    for (const mode of ['analyze', 'create'] as const) {
      for (const agentId of [null, undefined, '', '   ']) {
        const plan = resolveComposerDispatch({ mode, agentId, skillId: 't2i', confirmed: true })
        expect(plan.agentId, `${mode}/${agentId} 不该带上智能体`).toBeNull()
        expect(plan.mayInvoke).toBe(false)
      }
    }
  })

  test('技能位去空白；未注册技能 fail closed', () => {
    expect(
      resolveComposerDispatch({ mode: 'analyze', agentId: 'agent-food', skillId: ' edit ', confirmed: true })
        .skillId,
    ).toBe('edit')
    const unknown = resolveComposerDispatch({
      mode: 'analyze',
      agentId: 'agent-food',
      skillId: 'nope-skill',
      confirmed: true,
    })
    expect(unknown.skillId).toBeNull()
    expect(unknown.toolId).toBeNull()
    expect(unknown.mayInvoke).toBe(false)
  })
})

describe('1089 O-B：工具层始终经技能，映射与领域单源逐格相等', () => {
  test('内置技能声明表逐格复核（渲染层没有第二份映射）', () => {
    for (const spec of BUILTIN_SKILL_SPECS) {
      const mode = (MINIMAL_SKILL_IDS as readonly string[]).includes(spec.skillId) ? 'minimal' : 'analyze'
      const plan = resolveComposerDispatch({
        mode,
        agentId: mode === 'minimal' ? null : 'agent-scene',
        skillId: spec.skillId,
        confirmed: true,
      })
      expect(plan.toolId, `${spec.skillId} 的工具与领域映射不一致`).toBe(skillToolId(spec.skillId))
      expect(plan.toolId).toBe(spec.toolId)
      // 白名单内的技能在极简链上可见，归档只在智能体链上解析（Q-05）
      expect(plan.skillId).toBe(spec.skillId)
    }
  })

  test('极简可见集与放行集相同：只有 MINIMAL_SKILL_IDS', () => {
    const invoked = BUILTIN_SKILL_SPECS.filter(
      (spec) => resolveComposerDispatch({ mode: 'minimal', skillId: spec.skillId, confirmed: true }).mayInvoke,
    ).map((spec) => spec.skillId)
    expect(invoked).toEqual([...MINIMAL_SKILL_IDS])
  })
})

describe('1089 O-B：确认卡只翻转 confirmed，不改链形', () => {
  test('confirmComposerDispatch 保持环 1–4，把未确认链翻成放行', () => {
    const unconfirmed = resolveComposerDispatch({ mode: 'minimal', skillId: 'edit', confirmed: false })
    const confirmed = confirmComposerDispatch(unconfirmed)
    expect(confirmed.mode).toBe(unconfirmed.mode)
    expect(confirmed.agentId).toBe(unconfirmed.agentId)
    expect(confirmed.skillId).toBe(unconfirmed.skillId)
    expect(confirmed.toolId).toBe(unconfirmed.toolId)
    expect(unconfirmed.mayInvoke).toBe(false)
    expect(confirmed.mayInvoke).toBe(true)
  })

  test('断过的链确认后仍然 false（确认不能补环）', () => {
    for (const input of [
      { mode: 'minimal' as const, skillId: 'archive' },
      { mode: 'minimal' as const, skillId: null },
      { mode: 'analyze' as const, agentId: 'agent-scene', skillId: 't2i' },
      { mode: 'create' as const, skillId: 'edit' },
    ]) {
      const broken = resolveComposerDispatch({ ...input, confirmed: false })
      expect(confirmComposerDispatch(broken).mayInvoke, JSON.stringify(input)).toBe(false)
    }
  })

  test('草稿三态 × 链：确认放行只看链，整理在途/失败由状态机另拦一道', () => {
    const store = new PromptDraftStore()
    const organizing = store.begin('s1', request('t2i'), unconfirmedChain(request('t2i')))
    expect(organizing.status).toBe('organizing')
    expect(confirmComposerDispatch(organizing.chain).mayInvoke).toBe(true)

    store.begin('s2', request('t2i'), unconfirmedChain(request('t2i')))
    expect(store.succeed('s2', 1, { prompt: '整理后的提示词', model: 'qwen-plus' })).toBe(true)
    const ready = store.get('s2')!
    expect(ready.status).toBe('ready')
    expect(ready.chain).toEqual(organizing.chain)
    expect(confirmComposerDispatch(ready.chain).mayInvoke).toBe(true)

    store.begin('s3', request('t2i'), unconfirmedChain(request('t2i')))
    expect(store.fail('s3', 1, { code: 'desktop_error', message: '模型不可用' })).toBe(true)
    const failed = store.get('s3')!
    expect(failed.status).toBe('failed')
    expect(failed.chain).toEqual(organizing.chain)
    // 链本身仍是放行态：拦下「整理失败」的是 confirmDraft 的 status 门禁，两道门禁互不替代
    expect(confirmComposerDispatch(failed.chain).mayInvoke).toBe(true)

    const retried = store.begin(failed.sessionId, failed.request, failed.chain)
    expect(retried.chain).toBe(failed.chain)
    expect(retried.chain.mayInvoke).toBe(false)
  })
})

describe('1089 A1：重放链（卡片「重新生成」）也走模式→智能体→技能→工具', () => {
  test('历史 archive / custom-* 重放链齐备：面为 replay，工具仍由领域单源派生', () => {
    const cases: Array<[string, string]> = [
      ['t2i', IMAGE_TOOL_IDS.t2i],
      ['edit', IMAGE_TOOL_IDS.edit],
      ['archive', IMAGE_TOOL_IDS.archive],
      ['custom-xxx', IMAGE_TOOL_IDS.custom],
    ]
    for (const [skillId, toolId] of cases) {
      const plan = resolveReplayDispatch({ skillId })
      expect(plan, `${skillId} 重放链解析不一致`).toEqual({
        mode: 'minimal',
        agentId: null,
        skillId,
        toolId,
        face: 'replay',
        // 第四批（O-P）：落卡时未确认 ⇒ 一律不放行，重放与提交同等待遇
        mayInvoke: false,
      })
      expect(isDispatchReleasable(plan), `${skillId} 重放链确认前就被判为可放行`).toBe(true)
    }
  })

  test('O-P：重放确认后仍放行——历史归档卡与自定义技能卡不会被极简白名单变成"永不可生成"', () => {
    for (const skillId of ['t2i', 'edit', 'archive', 'custom-xxx']) {
      const chain = resolveReplayDispatch({ skillId })
      expect(confirmComposerDispatch(chain).mayInvoke, `${skillId} 重放确认后未放行`).toBe(true)
      // 同一条技能位放在提交面上仍受 Q-05 白名单约束（对照，证明放宽只发生在重放面）
      const submit = resolveComposerDispatch({ mode: 'minimal', skillId, confirmed: false })
      expect(submit.face).toBe('submit')
      expect(
        confirmComposerDispatch(submit).mayInvoke,
        `${skillId} 提交面不该越过极简白名单`,
      ).toBe(skillId === 't2i' || skillId === 'edit')
    }
  })

  test('环 3 只放宽白名单：未注册、空值、纯空白既不放行也不可放行', () => {
    for (const skillId of ['nope-skill', '', '   ', null, undefined]) {
      const plan = resolveReplayDispatch({ skillId })
      expect(plan.skillId, `${String(skillId)} 不该出现在重放链上`).toBeNull()
      expect(plan.toolId).toBeNull()
      expect(plan.mayInvoke).toBe(false)
      // 死卡拦截：链没走到工具时，落卡前自检必须判为不可放行（regenerate 据此提示并留在原地）
      expect(isDispatchReleasable(plan), `${String(skillId)} 会落一张点不动的死卡`).toBe(false)
      expect(confirmComposerDispatch(plan).mayInvoke).toBe(false)
    }
  })

  test('重放不跳环：环 2 恒无智能体，面标记随链一起进草稿', () => {
    const plan = resolveReplayDispatch({ skillId: 'archive' })
    expect(plan.agentId).toBeNull()
    expect(plan.toolId).toBe(skillToolId('archive'))
    expect(plan.toolId).toBe(BUILTIN_SKILL_SPECS.find((spec) => spec.skillId === 'archive')?.toolId ?? null)
    const store = new PromptDraftStore()
    const draft = store.begin('s-replay', request('archive'), plan)
    expect(draft.chain.face).toBe('replay')
    // 复算必须沿原面：换成提交面归档就会被拦（这正是本批要防的回归）
    expect(confirmComposerDispatch(draft.chain).mayInvoke).toBe(true)
    expect(
      confirmComposerDispatch({ ...draft.chain, face: 'submit' }).mayInvoke,
      '确认复算丢了 face 就会把归档重放拦死',
    ).toBe(false)
  })

  test('O-P：重放卡内容是原始请求回放——提示词逐字沿用、不追加预设、不产生模型行', () => {
    const original = {
      ...request('archive', '少年握刀\n\n【1079 预设：硬朗画风，厚涂】'),
      negative: '水印，模糊',
      seed: '12345',
    }
    const store = new PromptDraftStore()
    const draft = store.begin(
      's-replay',
      original,
      resolveReplayDispatch({ skillId: original.mode }),
    )
    // seedDraftFromSource 的等价复刻（渲染层同款入参）：model 为空 ⇒ 卡片无模型行、不计用量
    expect(
      store.succeed(draft.sessionId, draft.seq, {
        prompt: original.prompt,
        negative: original.negative,
        model: '',
      }),
    ).toBe(true)
    const ready = store.get('s-replay')!
    expect(draftGenerationRequest(ready, 'organized')).toEqual({
      ...original,
      prompt: original.prompt,
      negative: original.negative,
    })
    // 「直接生成」（原文）与「确认生成」在重放卡上同解：都不重拼、不清洗
    expect(draftGenerationRequest(ready, 'source')).toEqual(original)
    expect(ready.prompt).not.toMatch(/硬朗画风.*硬朗画风/)
    expect(ready.model).toBe('')
  })
})

describe('1089 O-P：重放落卡的接线（原始请求回放、不开 LLM、复用同一张卡）', () => {
  const view = readFileSync(
    join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'),
    'utf8',
  )
  const card = readFileSync(
    join(ROOT, 'apps/desktop/src/renderer/src/components/workspace/WorkspacePromptDraftCard.tsx'),
    'utf8',
  )
  const thread = readFileSync(
    join(ROOT, 'apps/desktop/src/renderer/src/components/workspace/WorkspaceThread.tsx'),
    'utf8',
  )

  test('重放卡只复刻请求：不重拼 1079 预设、不调 LLM、不计 AI 用量', () => {
    const body = functionBody(view, 'beginReplayDraft')
    expect(body).toContain('draftsRef.current.begin(session.id, request, chain)')
    expect(body).toContain('seedDraftFromSource(draft)')
    for (const token of ['organizeIntoDraft(', 'organizePromptDraft(', 'recordAiUsage(', 'composeMinimal']) {
      expect(body, `重放路径出现了 ${token}`).not.toContain(token)
    }
    // 提示词取自登记表请求（regenerate 已用 message.prompt 覆写），不经输入框再组一次
    expect(functionBody(view, 'regenerate')).toContain('{ ...request, prompt: message.prompt }')
    expect(functionBody(view, 'regenerate')).not.toContain('composeMinimal')
  })

  test('重放不是新一轮输入：不追加用户气泡、不清空输入框', () => {
    const body = functionBody(view, 'beginReplayDraft')
    for (const token of ['thread.push(', "setPrompt('')", 'clearAfterSend()']) {
      expect(body, `重放落卡出现了 ${token}`).not.toContain(token)
    }
    const begin = functionBody(view, 'beginPromptDraft')
    expect(begin).toContain('thread.push(')
    expect(begin).toContain('begin(session.id, request, chain)')
  })

  test('三道前置守卫留在 regenerate 原处（运行中 / 参数已释放 / edit 缺参考图）', () => {
    const body = functionBody(view, 'regenerate')
    for (const key of [
      "t('workspace.toasts.running')",
      "t('workspace.toasts.paramsReleased')",
      "t('workspace.toasts.regenerateNeedsReference')",
    ]) {
      expect(body, `缺少守卫 ${key}`).toContain(key)
    }
    expect(body.indexOf("t('workspace.toasts.running')")).toBeLessThan(body.indexOf('beginReplayDraft('))
  })

  test('复用同一张确认卡：卡片与线程都不认识"重放"，按钮文案未改', () => {
    expect(card).not.toMatch(/replay/i)
    expect(card).not.toMatch(/\bface\b/i)
    expect(thread).not.toMatch(/replay/i)
    expect(card).toContain('msg-draft')
    expect(card).toContain("t('workspace.draft.start')")
    expect(card).toContain("t('workspace.draft.cancel')")
    // 卡片仍只有一个渲染出口（不因重放另开一套视觉）
    const mounts = thread.split(/\r?\n/).filter((line) => line.includes('<WorkspacePromptDraftCard'))
    expect(mounts).toHaveLength(1)
  })

  test('阶段文案跟入口面走：重放仍显示「重新生成中」', () => {
    const body = functionBody(view, 'settleDraftGeneration')
    expect(body).toContain("draft.chain.face === 'replay'")
    expect(body).toContain("'workspace.stageState.regenerating'")
    expect(body).toContain("'workspace.stageState.generating'")
  })
})

describe('1089 O-B：提交路径确实消费这条链', () => {
  const view = readFileSync(
    join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'),
    'utf8',
  )

  test('handleSubmit 以未确认态解析链并随草稿带走，自身不触达生成调用', () => {
    const body = functionBody(view, 'handleSubmit')
    expect(body).toContain('resolveComposerDispatch({')
    expect(body).toContain('confirmed: false')
    expect(body).toContain('beginPromptDraft(request, organizePrompt, chain)')
    expect(body).not.toContain('startGeneration(')
    expect(body).not.toContain('runSkillInvocation(')
  })

  test('settleDraftGeneration 先过 mayInvoke 门禁再起生成（顺序可判定）', () => {
    const body = functionBody(view, 'settleDraftGeneration')
    const gate = body.indexOf('confirmComposerDispatch(draft.chain).mayInvoke')
    const invoke = body.indexOf('startGeneration(')
    expect(gate).toBeGreaterThanOrEqual(0)
    expect(invoke).toBeGreaterThan(gate)
    expect(body).toContain("showToast(t('workspace.draft.chainBlocked'))")
  })

  test('重试沿用同一条链，不按当前输入框状态重解析', () => {
    expect(functionBody(view, 'retryDraft')).toContain('begin(draft.sessionId, draft.request, draft.chain)')
    expect(functionBody(view, 'beginPromptDraft')).toContain('begin(session.id, request, chain)')
  })
})

/**
 * 1089 第三批（A1）新增、第四批（O-P）收紧的不变量守卫：**枚举** `startGeneration(` 的全部调用点
 * 并逐个验链。前两批只盯两个函数体，`regenerate` 这条链外入口因此漏网；改成"调用点集合固定 +
 * 每个调用点前必有链复算"后，新增入口会直接失败。第四批把重放也收进确认卡，集合随之收敛为 1。
 */
describe('1089 A1：startGeneration 的全部调用点都在链上', () => {
  const path = join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx')
  const rawLines = readFileSync(path, 'utf8').split(/\r?\n/)

  /** 剥掉行注释（跳过引号内的 //，如 URL），只按可执行文本判定 */
  function stripLineComment(line: string): string {
    if (line.trimStart().startsWith('//')) return ''
    let quote = ''
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i]
      if (quote) {
        if (char === quote) quote = ''
        continue
      }
      if (char === "'" || char === '"' || char === '`') {
        quote = char
        continue
      }
      if (char === '/' && line[i + 1] === '/') return line.slice(0, i)
    }
    return line
  }

  const codeLines = rawLines.map(stripLineComment)

  /** 向上找所属处理器（顶层组件内函数固定 4 空格缩进） */
  function enclosingFunction(index: number): string {
    for (let i = index; i >= 0; i -= 1) {
      const match = /^ {4}(?:async )?function (\w+)\(/.exec(codeLines[i])
      if (match) return match[1]
    }
    return ''
  }

  const definition = rawLines.filter((line) => /function startGeneration\(/.test(line))
  const callLines = codeLines
    .map((line, index) => ({ line, index }))
    .filter((item) => /startGeneration\(/.test(item.line) && !/function startGeneration\(/.test(item.line))

  test('O-P：调用点收敛为 1 个——确认卡放行是渲染层唯一的生成入口', () => {
    expect(definition, 'startGeneration 定义应只有一处').toHaveLength(1)
    expect(callLines.map((item) => enclosingFunction(item.index))).toEqual(['settleDraftGeneration'])
    expect(callLines).toHaveLength(1)
  })

  test('唯一调用点所在处理器先沿链复算 mayInvoke 再起生成（顺序可判定）', () => {
    const chainCalls = ['confirmComposerDispatch(']
    for (const item of callLines) {
      const owner = enclosingFunction(item.index)
      const body = functionBody(readFileSync(path, 'utf8'), owner)
      const invokeAt = body.indexOf('startGeneration(')
      const gated = chainCalls
        .map((token) => ({ token, at: body.indexOf(token) }))
        .filter((entry) => entry.at >= 0 && entry.at < invokeAt)
      expect(gated.length, `${owner} 的 startGeneration 之前没有链复算`).toBeGreaterThan(0)
      expect(body.slice(0, invokeAt)).toContain('.mayInvoke')
      expect(body.slice(0, invokeAt)).toContain("showToast(t('workspace.draft.chainBlocked'))")
    }
  })

  test('O-P：重放面取用者唯一——regenerate 只解析链并落卡，自身不再起生成', () => {
    const owners = codeLines
      .map((line, index) => ({ line, index }))
      .filter((item) => /resolveReplayDispatch\(|isDispatchReleasable\(/.test(item.line))
      .map((item) => enclosingFunction(item.index))
    expect([...new Set(owners)].sort(), '重放链的解析与自检应只出现在 regenerate 里').toEqual(['regenerate'])
    const body = functionBody(readFileSync(path, 'utf8'), 'regenerate')
    expect(body).toContain('beginReplayDraft(')
    expect(body).not.toContain('startGeneration(')
    // 自检在落卡之前：链没走到工具就提示并留在原地，不落死卡
    expect(body.indexOf('isDispatchReleasable(')).toBeLessThan(body.indexOf('beginReplayDraft('))
  })

  test('mayInvoke 的取用点唯一：其它处理器不得直接取 mayInvoke 起生成', () => {
    const owners = codeLines
      .map((line, index) => ({ line, index }))
      .filter((item) => /\.mayInvoke\b/.test(item.line))
      .map((item) => enclosingFunction(item.index))
    expect([...new Set(owners)].sort()).toEqual(['settleDraftGeneration'])
  })
})
