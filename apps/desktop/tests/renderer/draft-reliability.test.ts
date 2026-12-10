import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import type { GenerationRequest } from '@desktop/shared/workspace'
import {
  confirmComposerDispatch,
  resolveComposerDispatch,
  resolveReplayDispatch,
  type ComposerDispatchPlan,
} from '@/workspace/composerMode'
import { PromptDraftStore } from '@/workspace/promptDraft'

/**
 * 1089 第五批（甲组）：确认卡可靠性的必修项。
 * `vitest` 跑在 `environment: 'node'`（不引入 DOM 环境），因此分两类断言：
 * ① `PromptDraftStore` / `composerMode` 是纯模块，直接跑行为（R-09 / R-11）；
 * ② `WorkspaceView` 的接线在函数体内，按既有口径断言「顺序 + 唯一写入点」（R-08 / R-10 / R-12）。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const VIEW = readFileSync(
  join(ROOT, 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'),
  'utf8',
)

function functionBody(text: string, name: string): string {
  const start = text.search(new RegExp(`^ {4}(?:async )?function ${name}\\(`, 'm'))
  expect(start, `未找到函数 ${name}`).toBeGreaterThanOrEqual(0)
  const end = text.indexOf('\n    }', start)
  expect(end, `函数 ${name} 未闭合`).toBeGreaterThan(start)
  return text.slice(start, end)
}

/**
 * 只按可执行文本判定（与 `composer-dispatch.test.ts` 的 A1 同一口径）：
 * 第五批将「取消即无残值」的设计意图写进了注释，若连注释一起匹配，"不出现 X" 的断言会被自己的说明打穿。
 */
function codeOf(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => {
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
    })
    .join('\n')
}

function request(prompt = '银发少女，汉服，庭院逆光'): GenerationRequest {
  return {
    mode: 't2i',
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

const FULL_CHAIN: ComposerDispatchPlan = resolveComposerDispatch({
  mode: 'minimal',
  agentId: null,
  skillId: 't2i',
  confirmed: false,
})

describe('1089 R-09：草稿链必须逐字段完整（缺面不得静默降级成提交面）', () => {
  test('完整链可落卡，face 两面都收', () => {
    const store = new PromptDraftStore()
    const submit = store.begin('s1', request(), FULL_CHAIN)
    expect(submit.chain.face).toBe('submit')
    const replay = resolveReplayDispatch({ skillId: 'archive', confirmed: false })
    expect(store.begin('s2', request(), replay).chain.face).toBe('replay')
  })

  test('缺 face 的链必须抛错——否则确认时按提交面环 3 白名单复算，历史 archive 重放卡永不可放行', () => {
    const store = new PromptDraftStore()
    const { face: _omitted, ...noFace } = FULL_CHAIN
    expect(() => store.begin('s1', request(), noFace as ComposerDispatchPlan)).toThrow(/face/)
    expect(store.get('s1'), '抛错后不得留下半条链的卡').toBeUndefined()
  })

  test('缺其它形态字段（mayInvoke / mode / 技能位类型错）同样 fail closed', () => {
    const store = new PromptDraftStore()
    const broken: Array<[string, unknown]> = [
      ['mayInvoke', { ...FULL_CHAIN, mayInvoke: undefined }],
      ['mode', { ...FULL_CHAIN, mode: 'extract' }],
      ['agentId', { ...FULL_CHAIN, agentId: 1 }],
      ['face', { ...FULL_CHAIN, face: 'history' }],
      ['chain', null],
    ]
    for (const [field, chain] of broken) {
      expect(() => store.begin('s1', request(), chain as ComposerDispatchPlan), `缺 ${field} 应抛错`).toThrow(
        /决策链不完整/,
      )
    }
    expect(store.get('s1')).toBeUndefined()
  })

  test('抛错不占用序号也不顶掉当前卡：坏链不落卡，好链仍可落', () => {
    const store = new PromptDraftStore()
    const ready = store.begin('s1', request(), FULL_CHAIN)
    store.succeed('s1', ready.seq, { prompt: '整理结果', model: 'm' })
    const { agentId: _a, ...noAgent } = FULL_CHAIN
    expect(() => store.begin('s1', request(), noAgent as ComposerDispatchPlan)).toThrow(/agentId/)
    expect(store.get('s1'), '坏链不该顶掉已成型的卡').toBe(ready)
    expect(store.get('s1')?.prompt).toBe('整理结果')
    const ok = store.begin('s1', request(), FULL_CHAIN)
    expect(ok.seq).toBe(ready.seq + 1)
    expect(confirmComposerDispatch(ok.chain)).toBeTruthy()
  })
})

describe('1089 R-11：同会话槽位占用要先提示再替换（不静默吞掉整理成果）', () => {
  test('organizing / ready 算占用；failed 与空槽不算', () => {
    const store = new PromptDraftStore()
    expect(store.hasOccupiedSlot('s1')).toBe(false)
    const draft = store.begin('s1', request(), FULL_CHAIN)
    expect(store.hasOccupiedSlot('s1')).toBe(true)
    store.succeed('s1', draft.seq, { prompt: 'p', model: 'm' })
    expect(store.hasOccupiedSlot('s1')).toBe(true)
    store.fail('s1', store.begin('s1', request(), FULL_CHAIN).seq, { code: 'timeout', message: '超时' })
    expect(store.hasOccupiedSlot('s1'), '重算是 failed 卡的正路，不该提示').toBe(false)
    store.remove('s1')
    expect(store.hasOccupiedSlot('s1')).toBe(false)
  })

  test('占用时 begin 仍替换（已选口径：拒绝会让用户以为按钮坏了），序号继续递增', () => {
    const store = new PromptDraftStore()
    const first = store.begin('s1', request('第一版'), FULL_CHAIN)
    store.succeed('s1', first.seq, { prompt: '整理结果', model: 'm' })
    expect(store.hasOccupiedSlot('s1')).toBe(true)
    const second = store.begin('s1', request('第二版'), FULL_CHAIN)
    expect(second.seq).toBe(first.seq + 1)
    expect(store.get('s1')?.status).toBe('organizing')
  })

  test('两面落卡前都问占用位，并把提示接到词条（不是硬编码）', () => {
    for (const name of ['beginPromptDraft', 'beginReplayDraft']) {
      const body = functionBody(VIEW, name)
      const at = body.indexOf('hasOccupiedSlot(session.id)')
      expect(at, `${name} 未检查槽位占用`).toBeGreaterThanOrEqual(0)
      expect(body.slice(at, at + 120)).toContain("t('workspace.draft.replaced')")
      expect(body.indexOf('hasOccupiedSlot')).toBeLessThan(body.indexOf('draftsRef.current.begin('))
    }
  })
})

describe('1089 R-10：重放落卡不再提前写会话技能位', () => {
  test('beginReplayDraft 体内无任何会话写入（mode / touchSession / queueSave）', () => {
    const body = codeOf(functionBody(VIEW, 'beginReplayDraft'))
    for (const token of ['session.mode =', 'touchSession(', 'queueSave(']) {
      expect(body, `重放落卡仍出现 ${token}`).not.toContain(token)
    }
    expect(body).toContain('draftsRef.current.begin(session.id, request, chain)')
  })

  test('锁定载体迁到事件面后，起 run 不再读写消息内嵌锁定值（1093 I-06）', () => {
    const body = codeOf(functionBody(VIEW, 'startGeneration'))
    const guard = body.indexOf('runStartBlocker(request)')
    expect(guard, '起 run 守卫被挪走，R-10 的顺序约束失效').toBeGreaterThanOrEqual(0)
    expect(body).not.toMatch(/session\.(mode|productMode|agentPresetId) = /)
    // 1093 I-06：锁定值是 `agent/select` 事件，用户消息不再内嵌 productMode / agentPresetId
    expect(body).not.toMatch(/productMode:/)
    expect(body).not.toMatch(/agentPresetId:/)
  })

  test('提交面同样只定格不改写：落卡的消息带会话锁定值（1090 I-07 R-07）', () => {
    const body = codeOf(functionBody(VIEW, 'beginPromptDraft'))
    expect(body).not.toMatch(/session\.(mode|productMode|agentPresetId) = /)
  })
})

describe('1089 R-12：起 run 被静默早退时确认卡不得消失', () => {
  test('守卫抽成可先问的查询函数，startGeneration 复用同一份判定', () => {
    expect(functionBody(VIEW, 'startGeneration')).toContain('const blocker = runStartBlocker(request)')
    const blocker = functionBody(VIEW, 'runStartBlocker')
    for (const token of [
      'authStore.get().session',
      'memberActiveRef.current',
      "request.mode === 'edit'",
      'checkRunStart(',
    ]) {
      expect(blocker, `守卫漏了 ${token}`).toContain(token)
    }
  })

  test('settleDraftGeneration：先问守卫，被拦即 return，然后才 remove 卡片', () => {
    const body = functionBody(VIEW, 'settleDraftGeneration')
    const gate = body.indexOf('confirmComposerDispatch(draft.chain).mayInvoke')
    const asked = body.indexOf('runStartBlocker(request)')
    const removed = body.indexOf('draftsRef.current.remove(draft.sessionId)')
    const invoke = body.indexOf('startGeneration(')
    expect(gate).toBeGreaterThanOrEqual(0)
    expect(asked, '确认前未问守卫').toBeGreaterThan(gate)
    expect(removed, '收卡早于守卫').toBeGreaterThan(asked)
    expect(invoke).toBeGreaterThan(removed)
    expect(body.slice(asked, removed)).toContain('reportRunStartBlock(blocked)')
  })

  test('确认面的空提示词必须说话（提交面才可静默），反馈走 reportRunStartBlock', () => {
    const report = functionBody(VIEW, 'reportRunStartBlock')
    expect(report).toContain("t('workspace.draft.emptyBlocked')")
    expect(report).toContain('onLoginRequired()')
    expect(report).toContain('onMembershipRequired()')
    const settle = functionBody(VIEW, 'settleDraftGeneration')
    expect(settle.slice(settle.indexOf('runStartBlocker'), settle.indexOf('remove'))).toContain('return')
  })
})

describe('1089 R-08：水合时悬空 presetId 回退生效默认态', () => {
  test('selectSession 夹一次目录命中判断，未命中即清记忆并回默认形态', () => {
    const body = functionBody(VIEW, 'selectSession')
    const stale = body.indexOf('const staleAgent =')
    expect(stale, '水合处缺少悬空 presetId 判断').toBeGreaterThanOrEqual(0)
    expect(body).toContain('agentCatalog.some((item) => item.presetId === remembered?.presetId)')
    expect(body.indexOf('clearAgentContext(session.id)')).toBeGreaterThan(stale)
    /**
     * 1094 帧 17 改判：清行后的回落值原先由 `defaultComposerMode()` 恒给（无参＝内置层），
     * 本批把取数收进唯一入口 `resolveEffectiveMode(sessionId, workspaceId)`——判据跟着换成
     * 「清行之后才取生效值」这条顺序，而不是继续钉一个函数名（函数改名不该让锁变红）。
     */
    const resolveAt = body.indexOf('resolveEffectiveMode(session.id, workspaceId)')
    expect(resolveAt, '水合处未走生效默认值唯一入口').toBeGreaterThan(stale)
    expect(body.indexOf('setComposerMode(restoredMode)')).toBeGreaterThan(resolveAt)
    // 目录未加载时不动，避免首屏误清用户的选择
    expect(body.slice(stale, stale + 260)).toContain('agentCatalog.length > 0')
  })
})
