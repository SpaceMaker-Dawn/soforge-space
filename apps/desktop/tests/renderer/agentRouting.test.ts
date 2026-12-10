import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  AGENT_ROUTING_FORBIDDEN_WORDS,
  AGENT_ROUTING_KEYWORDS,
  AGENT_ROUTING_PRESET_IDS,
  AGENT_ROUTING_SHARED_WEAK_WORDS,
  AGENT_ROUTING_WEIGHTS,
  AGENT_SEAT_AUTO,
  AGENT_SEAT_GENERATE,
  resolveAgentRouting,
  resolveAgentSeat,
} from '@/workspace/agentRouting'

/**
 * 1094 帧 10 / 判据 C-09、C-12、C-16：渲染层关键词分派的规则面单测。
 *
 * 这里钉三件事：**规则**（R-a 权重 / R-b 最长词优先 / R-c 同分不猜 + c+ 两级分支）、
 * **词表结构**（键集对齐 manifest、共享词登记、属性类黑名单）与
 * **帧 10 的 18 句夹具表**（逐句 `state` / 胜者 / `tier` + 汇总「误派 = 0、误回落 = 0」）。
 * 词表内容按 2026-12-08 签字口径 **c+** 定稿：删 7 条属性类共享词、14 条降二级、60 条品类补齐独占词入库。
 *
 * 防漂移的**权威闸面**是 `node scripts/check-agent-keywords.mjs`（`npm run check:docs` 第四段）：
 * 它复算 C-09a 键集、C-09b 每词登记、C-09c 每 preset ≥3 条可溯源独占词、C-09d 本夹具表。
 * 本文件里的语料扫描与它同口径（帧 12 的「二选一」裁决：**计数下限留在测试、逐词取证只在脚本**），
 * 换表时两处都要跟着改，但规则用例应当原样通过。分数与候选均为落码后实测值。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const PRESETS = 'packages/harness-agent/src/presets/index.ts'
const AGENT_PKG = 'packages/harness-agent'

/** 合并职责面语料（帧 10 口径）：`agents/<id>/AGENT.md` + `src/presets/<id>.ts` + `src/presets/data/<id>/**` */
function walk(dir: string, out: string[]): string[] {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|md)$/.test(name)) out.push(full)
  }
  return out
}

const CORPORA = new Map<string, string>(
  AGENT_ROUTING_PRESET_IDS.map((presetId) => {
    const short = presetId.replace(/^agent-/, '')
    const files = walk(join(ROOT, AGENT_PKG, 'src/presets', 'data', short), [])
    for (const one of [join(AGENT_PKG, 'agents', short, 'AGENT.md'), join(AGENT_PKG, 'src/presets', `${short}.ts`)]) {
      const abs = join(ROOT, one)
      if (existsSync(abs)) files.push(abs)
    }
    return [presetId, files.map((f) => readFileSync(f, 'utf8')).join('\n')]
  }),
)

/** 某词在几份 preset 语料里出现（≥2 即跨职责共享，帧 10 的「共享词」口径） */
function corpusOwners(word: string): string[] {
  const needle = word.toLowerCase()
  return AGENT_ROUTING_PRESET_IDS.filter((presetId) => CORPORA.get(presetId)!.toLowerCase().includes(needle))
}

describe('1094 C-09a：词表结构与 preset manifest 对齐', () => {
  const manifestIds = [
    ...new Set(
      [...readFileSync(join(ROOT, PRESETS), 'utf8').matchAll(/pluginId:\s*'(agent-[a-z-]+)'/g)].map((m) => m[1]),
    ),
  ]

  test('键集与 AGENT_PRESET_MANIFEST 的 pluginId 完全相等（不多不少不改名）', () => {
    expect(Object.keys(AGENT_ROUTING_KEYWORDS).sort()).toEqual([...manifestIds].sort())
    expect([...AGENT_ROUTING_PRESET_IDS].sort()).toEqual([...manifestIds].sort())
  })

  test('manifest 恰为 8 条（复算：grep -c "pluginId: \'agent-" packages/harness-agent/src/presets/index.ts）', () => {
    expect(manifestIds).toHaveLength(8)
  })

  test('每个 preset 两类词齐备、无空表、无重复词、长度≥1 且已小写化可用', () => {
    for (const presetId of AGENT_ROUTING_PRESET_IDS) {
      const entry = AGENT_ROUTING_KEYWORDS[presetId]
      expect(entry, `${presetId} 缺词表`).toBeTruthy()
      for (const kind of ['object', 'context'] as const) {
        const words = entry![kind]
        expect(words.length, `${presetId}.${kind} 是空表`).toBeGreaterThan(0)
        expect(new Set(words).size, `${presetId}.${kind} 有重复词`).toBe(words.length)
        for (const word of words) {
          expect(word.trim(), `${presetId}.${kind} 有空串`).not.toBe('')
        }
      }
      // 两类词不得互相认领同一枚词（否则权重轴失效，R-a 变成随机 2/1）
      const overlap = entry!.object.filter((word) => entry!.context.includes(word))
      expect(overlap, `${presetId} 的 object/context 重叠`).toEqual([])
    }
  })

  test('R-a 权重固定为对象 2 / 语境 1', () => {
    expect(AGENT_ROUTING_WEIGHTS).toEqual({ object: 2, context: 1 })
  })
})

describe('1095 C-09b/C-09c：c+ 的词表登记与溯源下限', () => {
  /** 表内全部词（含二级），按词归组到声明它的 preset */
  const tableWords: Array<{ word: string; presetId: string }> = AGENT_ROUTING_PRESET_IDS.flatMap((presetId) =>
    (['object', 'context'] as const).flatMap((kind) =>
      AGENT_ROUTING_KEYWORDS[presetId]![kind].map((word) => ({ word, presetId })),
    ),
  )

  test('弱词集 14 条与签字稿一致，且每条都确实在表内（登记≠凭空加词）', () => {
    expect(AGENT_ROUTING_SHARED_WEAK_WORDS).toEqual([
      '角色', '主角', '场景', '怪物', '武器', '剑', '载具', '主图', '京东', '亚马逊', '菜品', '家具', '沙发', '床',
    ])
    for (const word of AGENT_ROUTING_SHARED_WEAK_WORDS) {
      const owners = tableWords.filter((item) => item.word === word)
      expect(owners.length, `${word} 登记为弱词但不在表内`).toBe(1)
      expect(corpusOwners(word).length, `${word} 实测并非跨职责共享（无需降二级）`).toBeGreaterThan(1)
    }
  })

  test('C-09b：表内每词的合并语料命中数 ≤1，或已显式登记进弱词集（未登记共享词 = 0）', () => {
    const weak = new Set(AGENT_ROUTING_SHARED_WEAK_WORDS)
    const unregistered = tableWords
      .filter((item) => !weak.has(item.word) && corpusOwners(item.word).length > 1)
      .map((item) => `${item.word}(${item.presetId})`)
    expect(unregistered, `未登记的跨职责共享词：${unregistered.join(' ')}`).toEqual([])
  })

  test('C-09c：每 preset ≥3 条可溯源独占词（语料唯一命中自身），实测逐档下限', () => {
    const counts: Record<string, number> = {}
    for (const presetId of AGENT_ROUTING_PRESET_IDS) counts[presetId] = 0
    for (const { word, presetId } of tableWords) {
      const owners = corpusOwners(word)
      if (owners.length === 1 && owners[0] === presetId) counts[presetId] += 1
    }
    for (const presetId of AGENT_ROUTING_PRESET_IDS) {
      expect(counts[presetId], `${presetId} 的可溯源独占词只有 ${counts[presetId]} 条（<3）`).toBeGreaterThanOrEqual(3)
    }
    // 复算：node scripts/check-agent-keywords.mjs 会打印逐档读数
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(8 * 3)
  })

  test('c+ 黑名单：7 条属性类共享词在表内出现数 = 0（按整词等值，不按子串）', () => {
    expect(AGENT_ROUTING_FORBIDDEN_WORDS).toEqual(['人物', '环境', '氛围', '世界观', '体型', '空间', '材质'])
    const declared = new Set(tableWords.map((item) => item.word))
    for (const word of AGENT_ROUTING_FORBIDDEN_WORDS) {
      expect(declared.has(word), `${word} 回流到词表`).toBe(false)
    }
  })

  test('c+ 入库规模按签字稿定稿：一级 144 + 二级 14 = 158 条表内词位', () => {
    expect(tableWords.length).toBe(158)
    expect(tableWords.filter((item) => AGENT_ROUTING_SHARED_WEAK_WORDS.includes(item.word)).length).toBe(14)
  })
})

describe('1094 R-a/R-b/R-c：三条匹配规则各自可测', () => {
  test('R-a 对象词一枚顶语境词两枚（语境词单独出现也够落位）', () => {
    expect(resolveAgentRouting('末世')).toMatchObject({ state: 'hit', presetId: 'agent-scene', score: 1, tier: 1 })
    expect(resolveAgentRouting('定妆图')).toMatchObject({ state: 'hit', presetId: 'agent-character', score: 2, tier: 1 })
    // 口径③的代价：一枚语境词就能定胜负，「天气」这类日常用语会把纯生成需求拽到场景位——
    // 词表面由 c+ 收敛（帧 10），规则面仍是「一枚语境词可落位」，本批只记录规则后果。
    expect(resolveAgentRouting('今天天气怎么样')).toMatchObject({ state: 'hit', presetId: 'agent-scene', score: 1 })
  })

  test('R-b 最长词优先，命中后扣分母：「女性角色」只计一次', () => {
    const long = resolveAgentRouting('女性角色')
    const short = resolveAgentRouting('角色')
    expect(long).toMatchObject({ state: 'hit', presetId: 'agent-character', score: 2, tier: 1 })
    expect(long.words).toEqual(['女性角色'])
    // 短词（角色）在一级已被排除，二级单独出现才计一次；两种口径下都不会变 4
    expect(short).toMatchObject({ state: 'hit', presetId: 'agent-character', score: 2, tier: 2 })
    expect(resolveAgentRouting('女性角色的定妆图')).toMatchObject({ score: 4, words: ['女性角色', '定妆图'] })
    // R-b 同样管住补齐词的父子串：「服饰纹样」吃掉「纹样」，不重复计分
    expect(resolveAgentRouting('服饰纹样')).toMatchObject({ score: 1, words: ['服饰纹样'] })
  })

  test('R-b 大小写不敏感（英文词按小写比对）', () => {
    expect(resolveAgentRouting('BOSS 战的敌兵')).toMatchObject({
      state: 'hit',
      presetId: 'agent-monster',
      score: 4,
    })
    expect(resolveAgentRouting('SKU 上新图')).toMatchObject({ state: 'hit', presetId: 'agent-ecommerce', score: 4 })
  })

  test('R-c 零分＝未命中（一级与二级皆零命中才算，帧 6）', () => {
    for (const text of ['', '   ', '帮我把这张图换个纯色背景', '帮我把底色调浅一点', '这段说明再精简些']) {
      const result = resolveAgentRouting(text)
      expect(result.state, `「${text}」不应命中`).toBe('miss')
      expect(result.presetId).toBeNull()
      expect(result.score).toBe(0)
      expect(result.tier).toBe(0)
      expect(result.candidates).toEqual([])
      expect(result.hits).toEqual([])
    }
  })

  test('R-c 同分＝待定，候选按词表声明序给出，胜者字段留空', () => {
    // 帧 7 原句（设计稿订正后的口径）：c+ 下是**二级**并列，机制变了、结论没变
    const tie = resolveAgentRouting('这张沙发的场景怎么搭')
    expect(tie.state).toBe('ambiguous')
    expect(tie.presetId).toBeNull()
    expect(tie.tier).toBe(2)
    expect(tie.score).toBe(2)
    expect(tie.candidates).toEqual(['agent-scene', 'agent-furniture'])
    // 待定态不产出命中词（提示条只列候选，不假装解释胜负）
    expect(tie.words).toEqual([])
  })

  test('R-c 唯一胜者带得上命中词，供提示条解释「为什么是它」', () => {
    const hit = resolveAgentRouting('给末世世界观下的女性角色出定妆图')
    expect(hit).toMatchObject({ state: 'hit', presetId: 'agent-character', score: 4, tier: 1 })
    expect(hit.words).toEqual(['女性角色', '定妆图'])
    // 被压住的候选仍在 hits 里可查（帧 5 的可解释性，不当作胜者）。
    // c+ 下「世界观」已随属性类黑名单退场，场景侧只剩「末世」——与帧 5 的 c+ 读数一致。
    expect(hit.hits.filter((item) => item.presetId === 'agent-scene').map((item) => item.word)).toEqual(['末世'])
  })
})

describe('1095 C-16：两级匹配（一级独占词优先，二级弱词只在一级零命中时参与）', () => {
  test('一级有命中时，共享弱词完全不进分母（原 KNOWN-GAP 句现在判得准）', () => {
    // base 下「主图」把这句拖成 character 2 = ecommerce 2 的假并列
    expect(resolveAgentRouting('定妆图和主图一起出')).toMatchObject({
      state: 'hit',
      presetId: 'agent-character',
      score: 2,
      tier: 1,
    })
    expect(resolveAgentRouting('定妆图和主图一起出').hits.map((item) => item.word)).toEqual(['定妆图'])
    // 帧 10 的 M3：详情页（独占）定胜，角色（共享）不再拖后腿
    expect(resolveAgentRouting('给这个角色做一张详情页')).toMatchObject({
      state: 'hit',
      presetId: 'agent-ecommerce',
      score: 2,
      tier: 1,
    })
  })

  test('一级零命中时二级才投票：唯一弱线索落位并标 tier=2', () => {
    expect(resolveAgentRouting('给这个商品出一张主图')).toMatchObject({
      state: 'hit',
      presetId: 'agent-ecommerce',
      score: 2,
      tier: 2,
      words: ['主图'],
    })
    expect(resolveAgentRouting('角色')).toMatchObject({ tier: 2, presetId: 'agent-character' })
  })

  test('二级并列仍不猜：两句皆弱词时落待定，候选给全（帧 7）', () => {
    expect(resolveAgentRouting('给这个角色出一张主图')).toMatchObject({
      state: 'ambiguous',
      tier: 2,
      score: 2,
      candidates: ['agent-character', 'agent-ecommerce'],
    })
  })

  test('帧 10 的 M1/M2 型误派不再成立：属性类词已退表，弱词也不再压过独占词', () => {
    // base 下这两句都被「环境 2 + 氛围 1 = 3」静默派给场景，会直接出错图类型
    expect(resolveAgentRouting('给这个菜单加环境氛围')).toMatchObject({
      state: 'hit',
      presetId: 'agent-food',
      tier: 1,
      score: 2,
    })
    expect(resolveAgentRouting('给这张床加环境氛围')).toMatchObject({
      state: 'hit',
      presetId: 'agent-furniture',
      tier: 2,
      score: 2,
    })
  })

  test('座位把 tier 带出去（手选/锁定/未判定一律 0，不冒充线索强度）', () => {
    expect(resolveAgentSeat({ source: 'auto', presetId: null, text: '给这个商品出一张主图', locked: false })).toMatchObject({
      state: 'hit',
      presetId: 'agent-ecommerce',
      tier: 2,
      badge: 'auto',
      runsAgent: true,
    })
    expect(resolveAgentSeat({ source: 'auto', presetId: null, text: '画一个女性角色的立绘', locked: false }).tier).toBe(1)
    for (const input of [
      { source: 'manual' as const, presetId: 'agent-food', text: '给这个商品出一张主图', locked: false },
      { source: 'manual' as const, presetId: null, text: '给这个商品出一张主图', locked: false },
      { source: 'auto' as const, presetId: 'agent-food', text: '给这个商品出一张主图', locked: true },
      { source: 'auto' as const, presetId: null, text: '', locked: false },
    ]) {
      expect(resolveAgentSeat(input).tier, JSON.stringify(input)).toBe(0)
    }
  })
})

/**
 * 帧 10 的 18 句夹具表（判据 C-16②）：14 句应命中（含 4 句误派探针 M1–M4）+ 2 句应回落 + 2 句应待定。
 * `want` 是签字稿的期望归属；`expect` 是 c+ 的实测读数（落码后实测，非计划值）。
 * S9 与 M4 两句本身即跨域双意图，落「待定 → 请选」属设计内产物（不计误派、不计误回落）。
 */
const FIXTURES: Array<{
  id: string
  text: string
  want: string | 'miss' | 'tie'
  expect: { state: 'hit' | 'miss' | 'ambiguous'; presetId: string | null; tier: 1 | 2 | 0; score: number }
}> = [
  { id: 'S1', text: '给这位女性角色出一张定妆图', want: 'agent-character', expect: { state: 'hit', presetId: 'agent-character', tier: 1, score: 4 } },
  { id: 'S2', text: '画一个末世里的废墟集市场景', want: 'agent-scene', expect: { state: 'hit', presetId: 'agent-scene', tier: 1, score: 3 } },
  { id: 'S3', text: '设计一只潜伏在沼泽的巨兽怪物', want: 'agent-monster', expect: { state: 'hit', presetId: 'agent-monster', tier: 1, score: 2 } },
  { id: 'S4', text: '设计一把会发蓝光的法杖', want: 'agent-weapon', expect: { state: 'hit', presetId: 'agent-weapon', tier: 1, score: 2 } },
  { id: 'S5', text: '画一辆在沙漠里抛锚的越野车', want: 'agent-vehicle', expect: { state: 'hit', presetId: 'agent-vehicle', tier: 1, score: 2 } },
  { id: 'S6', text: '给这件连衣裙出一张天猫主图', want: 'agent-ecommerce', expect: { state: 'hit', presetId: 'agent-ecommerce', tier: 1, score: 3 } },
  { id: 'S7', text: '给这家店的招牌菜品出一张点餐图', want: 'agent-food', expect: { state: 'hit', presetId: 'agent-food', tier: 1, score: 2 } },
  { id: 'S8', text: '给这张沙发出一张原木风单品图', want: 'agent-furniture', expect: { state: 'hit', presetId: 'agent-furniture', tier: 1, score: 3 } },
  { id: 'S9', text: '给这个角色出一张主图', want: 'agent-character', expect: { state: 'ambiguous', presetId: null, tier: 2, score: 2 } },
  { id: 'S10', text: '帮我把这张图换成纯色背景', want: 'miss', expect: { state: 'miss', presetId: null, tier: 0, score: 0 } },
  { id: 'S11', text: '帮我把这张图的分辨率提高一点', want: 'miss', expect: { state: 'miss', presetId: null, tier: 0, score: 0 } },
  { id: 'S12', text: '这张沙发的场景怎么搭', want: 'tie', expect: { state: 'ambiguous', presetId: null, tier: 2, score: 2 } },
  { id: 'S13', text: '画一张怪物出现的场景', want: 'tie', expect: { state: 'ambiguous', presetId: null, tier: 2, score: 2 } },
  { id: 'S14', text: '给这个商品出一张主图', want: 'agent-ecommerce', expect: { state: 'hit', presetId: 'agent-ecommerce', tier: 2, score: 2 } },
  { id: 'M1', text: '给这个菜单加环境氛围', want: 'agent-food', expect: { state: 'hit', presetId: 'agent-food', tier: 1, score: 2 } },
  { id: 'M2', text: '给这张床加环境氛围', want: 'agent-furniture', expect: { state: 'hit', presetId: 'agent-furniture', tier: 2, score: 2 } },
  { id: 'M3', text: '给这个角色做一张详情页', want: 'agent-ecommerce', expect: { state: 'hit', presetId: 'agent-ecommerce', tier: 1, score: 2 } },
  { id: 'M4', text: '给这个场景加一件家具', want: 'agent-scene', expect: { state: 'ambiguous', presetId: null, tier: 2, score: 2 } },
]

describe('1095 C-16②：帧 10 的 18 句夹具逐句对账', () => {
  test.each(FIXTURES)('$id「$text」', ({ text, expect: want }) => {
    const result = resolveAgentRouting(text)
    expect(result.state).toBe(want.state)
    expect(result.presetId).toBe(want.presetId)
    expect(result.tier).toBe(want.tier)
    expect(result.score).toBe(want.score)
  })

  /**
   * C-16③ 的汇总读数（与帧 10 的 c+ 行逐项相等）：
   * 正确命中 12/14、假并列 2（S9/M4，设计内）、误派 0、误回落 0、应待定 2/2、应回落 2/2。
   * 用户口径里的「一级正确命中 = 12」是帧 10「正确命中/14」那一列，其中一级 10、二级 2（S14/M2），
   * 这里把两档分别钉死，避免把「12」误读成全是一级。
   */
  test('汇总：误派 = 0、误回落 = 0、正确命中 = 12（一级 10 / 二级 2）', () => {
    let correct = 0
    let tier1 = 0
    let tier2 = 0
    let misroute = 0
    let misfall = 0
    let designedTie = 0
    for (const fixture of FIXTURES) {
      const result = resolveAgentRouting(fixture.text)
      const shouldHit = fixture.want !== 'miss' && fixture.want !== 'tie'
      if (result.state === 'hit') {
        if (result.tier === 1) tier1 += 1
        else tier2 += 1
      }
      if (shouldHit && result.state === 'miss') misfall += 1
      if (shouldHit && result.state === 'hit' && result.presetId === fixture.want) correct += 1
      if (shouldHit && result.state === 'hit' && result.presetId !== fixture.want) misroute += 1
      if (fixture.want === 'tie' && result.state === 'ambiguous') designedTie += 1
    }
    expect({ correct, tier1, tier2, misroute, misfall }).toEqual({ correct: 12, tier1: 10, tier2: 2, misroute: 0, misfall: 0 })
    expect(misroute, '误派必须为 0（帧 10 的主指标）').toBe(0)
    expect(misfall, '误回落必须为 0（帧 10 的主指标）').toBe(0)
    expect(FIXTURES.filter((f) => f.want === 'tie').length).toBe(2)
    expect(designedTie).toBe(2)
    expect(FIXTURES.filter((f) => f.want === 'miss').every((f) => resolveAgentRouting(f.text).state === 'miss')).toBe(true)
    // S9/M4：期望有胜者但设计内落待定，两者都不得被记成误派或误回落
    for (const id of ['S9', 'M4']) {
      const fixture = FIXTURES.find((item) => item.id === id)!
      const result = resolveAgentRouting(fixture.text)
      expect([result.state, result.tier], `${id} 应为二级待定`).toEqual(['ambiguous', 2])
    }
  })
})

describe('1094 C-12：八个 preset 各有正例与反例', () => {
  const POSITIVE: Record<string, string> = {
    'agent-character': '画一个女性角色的立绘',
    'agent-scene': '生成一张废墟场景的概念图',
    'agent-monster': '一只狂暴的巨兽怪物',
    'agent-weapon': '一把附魔的长枪武器',
    'agent-vehicle': '一辆涂装的越野车',
    'agent-ecommerce': '京东的直通车活动图',
    'agent-food': '一道摆盘的菜品外卖图',
    'agent-furniture': '北欧户型的沙发单品图',
  }

  test('正例：每个 preset 至少一句能唯一命中，且走一级独占词', () => {
    expect(Object.keys(POSITIVE)).toEqual([...AGENT_ROUTING_PRESET_IDS])
    for (const [presetId, text] of Object.entries(POSITIVE)) {
      const result = resolveAgentRouting(text)
      expect(result.state, `「${text}」应命中 ${presetId}`).toBe('hit')
      expect(result.presetId, `「${text}」命中了 ${result.presetId}`).toBe(presetId)
      expect(result.tier, `「${text}」只靠弱词命中，该档缺一级正例`).toBe(1)
      expect(result.candidates).toEqual([presetId])
    }
  })

  test('反例：任一 preset 的正例句都不会误命中其它 7 个 preset', () => {
    for (const [owner, text] of Object.entries(POSITIVE)) {
      const result = resolveAgentRouting(text)
      for (const other of AGENT_ROUTING_PRESET_IDS) {
        if (other === owner) continue
        expect(result.presetId, `「${text}」误命中 ${other}`).not.toBe(other)
      }
    }
  })

  test('空表与纯标点一律 miss（座位此时显「自动」而非「纯生成」）', () => {
    expect(resolveAgentRouting('！！！').state).toBe('miss')
    const seat = resolveAgentSeat({ source: 'auto', presetId: null, text: '！！！', locked: false })
    expect(seat.state).toBe('miss')
    expect(seat.badge).toBe('unassigned')
    expect(seat.runsAgent).toBe(false)
  })
})

describe('1094 帧 6/7：座位视图模型折出六态，提交链路由 runsAgent 唯一决定', () => {
  test('auto：新会话未判定——不显徽章、不显工具位、不走 agents:run', () => {
    const seat = resolveAgentSeat({ source: 'auto', presetId: null, text: '', locked: false })
    expect(seat).toMatchObject({
      state: 'auto',
      value: AGENT_SEAT_AUTO,
      presetId: null,
      badge: null,
      runsAgent: false,
      showToolSlot: false,
      locked: false,
    })
  })

  test('hit：自动命中即上智能体链，工具位让位', () => {
    const seat = resolveAgentSeat({ source: 'auto', presetId: null, text: '画一个女性角色的立绘', locked: false })
    expect(seat).toMatchObject({ state: 'hit', presetId: 'agent-character', badge: 'auto', runsAgent: true })
    expect(seat.showToolSlot).toBe(false)
  })

  test('ambiguous：同分待定，候选交给提示条，落位由用户决定', () => {
    const seat = resolveAgentSeat({ source: 'auto', presetId: null, text: '这张沙发的场景怎么搭', locked: false })
    expect(seat).toMatchObject({ state: 'ambiguous', presetId: null, badge: null, runsAgent: false })
    expect(seat.candidates).toEqual(['agent-scene', 'agent-furniture'])
    expect(seat.showToolSlot).toBe(true)
  })

  test('manualPreset / manualGenerate：手选一律记「手动改选」，含手动压成纯生成', () => {
    const manual = resolveAgentSeat({ source: 'manual', presetId: 'agent-food', text: '', locked: false })
    expect(manual).toMatchObject({
      state: 'manualPreset',
      value: 'agent-food',
      presetId: 'agent-food',
      badge: 'manual',
      runsAgent: true,
      showToolSlot: false,
    })
    const generate = resolveAgentSeat({ source: 'manual', presetId: null, text: '画一个女性角色的立绘', locked: false })
    expect(generate).toMatchObject({
      state: 'manualGenerate',
      value: AGENT_SEAT_GENERATE,
      presetId: null,
      badge: 'manual',
      runsAgent: false,
      showToolSlot: true,
    })
    // 手选压住关键词预测：同一句文本，auto 会命中，manual 则不认领
    const sameText = '画一个女性角色的立绘'
    expect(resolveAgentRouting(sameText).presetId).toBe('agent-character')
    expect(resolveAgentSeat({ source: 'manual', presetId: null, text: sameText, locked: false }).presetId).toBeNull()
    expect(resolveAgentSeat({ source: 'auto', presetId: null, text: sameText, locked: false }).presetId).toBe(
      'agent-character',
    )
  })

  test('锁定态不再读输入框：有 preset 归 auto 徽章，无 preset 记「未分派」', () => {
    const locked = resolveAgentSeat({ source: 'auto', presetId: 'agent-scene', text: '画一个女性角色的立绘', locked: true })
    expect(locked).toMatchObject({ state: 'hit', presetId: 'agent-scene', badge: 'auto', locked: true, runsAgent: true, showToolSlot: false })
    // 锁定后新输入的关键词不改变归属（帧 6 值域表：锁定读的是已落位的 presetId）
    expect(locked.words).toEqual([])

    const lockedPure = resolveAgentSeat({ source: 'auto', presetId: null, text: '', locked: true })
    expect(lockedPure).toMatchObject({
      state: 'miss',
      value: AGENT_SEAT_GENERATE,
      badge: 'unassigned',
      runsAgent: false,
      locked: true,
    })
  })

  test('评审口径：锁定态仍渲染工具位（本轮工具输入≠会话归属），但没有任何写回座位的入口', () => {
    const lockedPure = resolveAgentSeat({ source: 'auto', presetId: null, text: '', locked: true })
    expect(lockedPure.showToolSlot).toBe(true)
    // 手选态锁定同样保留工具位；runsAgent=false 时提交走 GenerationRequest，不经 agents:run
    const lockedManual = resolveAgentSeat({ source: 'manual', presetId: null, text: '', locked: true })
    expect(lockedManual).toMatchObject({ badge: 'manual', showToolSlot: true, runsAgent: false })
  })

  test('越界 presetId 折算：空串与 undefined 都按「未认领」处理', () => {
    for (const presetId of ['', undefined, null] as const) {
      const seat = resolveAgentSeat({ source: 'manual', presetId: presetId ?? null, text: '', locked: false })
      expect(seat.presetId, `presetId=${String(presetId)} 不应被认领`).toBeNull()
      expect(seat.state).toBe('manualGenerate')
    }
  })
})
