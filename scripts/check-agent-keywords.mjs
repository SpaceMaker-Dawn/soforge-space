#!/usr/bin/env node
/**
 * 智能体分派词表防漂移门禁（1095 c+ / 设计预览帧 12 的 C-09a–d）。
 *
 * 口径来源：`docs/design-preview/1094-会话输入区交互重构-设计预览.html` 帧 10（c+ 复算表 +
 * 60 条独占词清单）与帧 12 的 C-09/C-16。词表读渲染层源码、语料出处读 `packages/harness-agent`，
 * 全程静态解析文本，**不 import 被测实现、不跨层引用、零新依赖**（与 `check-ai-constraints.mjs`
 * 的 A-05 同一条规矩：门禁不能靠 import 被测实现再自证）。
 *
 * 检查项（任一不通过即 EXIT 1）：
 * - **C-09a** 键集：`AGENT_ROUTING_KEYWORDS` 的键集必须与 `AGENT_PRESET_MANIFEST` 的 8 条
 *   `pluginId` 相等（新增/下线 preset 必须同批改词表，否则新智能体永远进不了分派）。
 * - **C-09b** 归属：表内每词要么属**单一 preset 的独占集**，要么显式登记进
 *   `AGENT_ROUTING_SHARED_WEAK_WORDS`；反向也校（登记为二级却只命中 1 份语料 = 无据降档；
 *   登记了却不在表里 = 死词条）。跨职责词未登记是 base 版 M1/M2 静默误派的根因。
 *   帧 10 删掉的 7 条属性类词（`AGENT_ROUTING_FORBIDDEN_WORDS`）不得回表。
 * - **C-09c** 溯源下限：每 preset ≥3 条「在自家语料出现且在其它 7 份语料都不出现」的独占词；
 *   帧 10 签字的 **60 条品类补齐候选必须逐条在表且逐条可溯源独占**（签字口径「60 条可溯源独占词」），
 *   一级词条槽 ≥144（帧 10：c+ 后「表内非共享词」从 84 抬到 144）。出处补不出来的词应当删而不是留。
 *   例外登记：某词只命中 1 份语料、但命中的不是声明方（帧 10 把这类记为声明方的口语别名，
 *   如 weapon 的「刀」只在 food 的「刀叉」里出现），本闸**只点数不判红**，交词表维护轮 Q-12 复核。
 * - **C-09d** 实测：18 句夹具（从测试文件静态取，单一事实源）经本脚本自己实现的
 *   R-a/R-b/R-c + 两级判据复算，必须 **误派 = 0、误回落 = 0、正确命中 = 12**，
 *   且逐句结论与测试里登记的 `expect` 四元组一致。
 *
 * 语料合并面（帧 10 复算口径）：`packages/harness-agent/agents/<id>/AGENT.md`
 * \+ `src/presets/<id>.ts` + `src/presets/data/<id>/**`（data 目录当前只有 ecommerce/food/furniture）。
 *
 * 已知局限：C-09d 复算的是本脚本内的规则镜像，不是 `resolveAgentRouting` 本体——
 * 只改实现不改规则镜像时本闸不会红，那一层由 `tests/renderer/agentRouting.test.ts` 兜。
 *
 * 退出码：0 通过；1 存在违规；2 运行错误（文件缺失/解析面为空）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROUTING_SRC = join(ROOT, 'apps/desktop/src/renderer/src/workspace/agentRouting.ts')
const FIXTURE_SRC = join(ROOT, 'apps/desktop/tests/renderer/agentRouting.test.ts')
const MANIFEST_SRC = join(ROOT, 'packages/harness-agent/src/presets/index.ts')
const AGENT_DOC_DIR = join(ROOT, 'packages/harness-agent/agents')
const PRESET_SRC_DIR = join(ROOT, 'packages/harness-agent/src/presets')
const DATA_SRC_DIR = join(PRESET_SRC_DIR, 'data')

/** 帧 10 的签字读数（18 句夹具的汇总指标） */
const EXPECTED = { correct: 12, misroute: 0, misfall: 0 }
/** C-09c 的下限（帧 10 的 c+ 签字读数，取「不低于」以免挡住合法补词） */
const TRACEABLE_FLOOR_PER_PRESET = 3
/** 帧 10：c+ 后「表内非共享词」（= 一级词条槽）从 84 抬到 144 */
const TIER1_SLOT_FLOOR = 144
/**
 * 帧 10 签字的 **60 条品类补齐独占词**（签字原文：「品类词补齐候选（60 条，逐词已复核合并语料
 * 命中数 < 2，并给出处路径）」）。这 60 条是 c+ 相对 base 的唯一增量，逐条钉住比钉总数更有用：
 * 总数可以用口语别名凑，逐条清单必须每一条都真在自家语料里。
 */
const SIGNED_CANDIDATES = {
  'agent-character': '五官,角色设定,人物设定,服饰纹样',
  'agent-scene': '陈设,标志性元素,世界观设定,组图',
  'agent-monster': '辨识特征,习性,物种,体表,体型比例',
  'agent-weapon': '道具设定,机括,刃面,握柄,铭文',
  'agent-vehicle': '驾驶舱,挂载,武装,机甲,装甲,工业设计',
  'agent-ecommerce': '卖点图,投放,平台档案,竖屏,连衣裙,智能手表,空气炸锅',
  'agent-food': '套餐,器皿,菜名,断面,份量,质感特写,小碟,汤碗,竹笼蒸屉,小程序点餐,团购海报',
  'agent-furniture': '床垫,抽屉,拉手,布艺,胡桃,藤编,封边,岩板,软包,硬装,纱帘,衣柜,高低床,吧凳,适老,社媒种草图,主卧,奶油风',
}

const violations = []
/** C-09c 的例外登记（只命中别家语料 1 份的口语别名），打印但不判红 */
const advisories = []
const fail = (location, code, message) => violations.push(`${location} [${code}] ${message}`)
const locationOf = (file, text, index) => `${shortName(file)}:${text.slice(0, index).split('\n').length}`
const shortName = (path) => path.slice(ROOT.length + 1).replace(/\\/g, '/')

function read(path) {
  if (!existsSync(path)) {
    console.error(`词表门禁运行错误：缺少 ${shortName(path)}`)
    process.exit(2)
  }
  return readFileSync(path, 'utf8')
}

/** 去注释但保留行位（注释里出现的引号、括号不得影响解析）。 */
function stripComments(source) {
  let out = ''
  let i = 0
  const n = source.length
  while (i < n) {
    const ch = source[i]
    const next = source[i + 1]
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n'
        i += 1
      }
      i += 2
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch
      out += ch
      i += 1
      while (i < n) {
        if (source[i] === '\\') {
          out += source[i] + (source[i + 1] ?? '')
          i += 2
          continue
        }
        if (source[i] === '\n') out += '\n'
        out += source[i]
        if (source[i] === quote) {
          i += 1
          break
        }
        i += 1
      }
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/** 取 `anchor` 到 `until` 之间的代码段（两者都是去注释后的文本）。 */
function sliceBetween(code, anchor, until, file) {
  const start = code.indexOf(anchor)
  if (start < 0) {
    console.error(`词表门禁运行错误：${shortName(file)} 里找不到 ${anchor}`)
    process.exit(2)
  }
  const end = code.indexOf(until, start)
  if (end < 0) {
    console.error(`词表门禁运行错误：${shortName(file)} 里找不到 ${anchor} 的结束锚 ${until}`)
    process.exit(2)
  }
  return { text: code.slice(start, end), offset: start }
}

function parseStringArray(body, file, offset) {
  const items = []
  for (const m of body.matchAll(/'([^']+)'|`([^`]+)`/g)) {
    items.push({ value: m[1] ?? m[2], index: offset + m.index })
  }
  return items
}

/** 取 `const NAME: T[] = [...]` 这类声明的数组体（从 `= [` 起，避开类型标注里的 `[]`） */
function arrayLiteral(code, declAnchor, file) {
  const decl = code.indexOf(declAnchor)
  if (decl < 0) {
    console.error(`词表门禁运行错误：${shortName(file)} 里找不到 ${declAnchor}`)
    process.exit(2)
  }
  const open = code.indexOf('=', decl) + 1
  const start = code.indexOf('[', open)
  const end = code.indexOf(']', start)
  if (start < 0 || end < 0) {
    console.error(`词表门禁运行错误：${declAnchor} 的数组体解析失败`)
    process.exit(2)
  }
  return { text: code.slice(start, end + 1), offset: start }
}

// ---------------------------------------------------------------- 词表解析

const routingRaw = read(ROUTING_SRC)
const routingCode = stripComments(routingRaw)
const routingRel = shortName(ROUTING_SRC)

const tableSlice = sliceBetween(
  routingCode,
  'export const AGENT_ROUTING_KEYWORDS',
  'export const AGENT_ROUTING_SHARED_WEAK_WORDS',
  ROUTING_SRC,
)
/** presetId -> { object: [{value,index}], context: [...] } */
const table = new Map()
const keyMatches = [...tableSlice.text.matchAll(/^\s{2}'(agent-[a-z-]+)':\s*\{/gm)]
for (const [k, m] of keyMatches.entries()) {
  const presetId = m[1]
  const blockStart = m.index
  const blockEnd = keyMatches[k + 1]?.index ?? tableSlice.text.length
  const block = tableSlice.text.slice(blockStart, blockEnd)
  const entry = {}
  for (const kind of ['object', 'context']) {
    const arr = block.match(new RegExp(`${kind}:\\s*\\[([\\s\\S]*?)\\]`))
    if (!arr) {
      fail(locationOf(ROUTING_SRC, tableSlice.offset + blockStart), 'C-09a', `${presetId} 缺 ${kind}[] 数组`)
      entry[kind] = []
      continue
    }
    entry[kind] = parseStringArray(arr[1], ROUTING_SRC, tableSlice.offset + blockStart + arr.index + arr[0].indexOf(arr[1]))
  }
  table.set(presetId, entry)
}
if (table.size === 0) {
  console.error(`词表门禁运行错误：${routingRel} 解析出的键集为空（解析面失效？）`)
  process.exit(2)
}

const weakArray = arrayLiteral(routingCode, 'export const AGENT_ROUTING_SHARED_WEAK_WORDS', ROUTING_SRC)
const weakEntries = parseStringArray(weakArray.text, ROUTING_SRC, weakArray.offset)
const weakWords = new Set(weakEntries.map((item) => item.value.toLowerCase()))

const forbiddenArray = arrayLiteral(routingCode, 'export const AGENT_ROUTING_FORBIDDEN_WORDS', ROUTING_SRC)
const forbiddenEntries = parseStringArray(forbiddenArray.text, ROUTING_SRC, forbiddenArray.offset)
const forbiddenWords = new Set(forbiddenEntries.map((item) => item.value))

/** 表内出现（word -> 声明它的 preset 列表 + 首次出现位置 + 首声明方） */const declared = new Map()
let weakSlots = 0
for (const [presetId, entry] of table) {
  for (const kind of ['object', 'context']) {
    for (const item of entry[kind]) {
      const word = item.value.toLowerCase()
      if (weakWords.has(word)) weakSlots += 1
      const hit = declared.get(word) ?? { presets: [], first: item.index, raw: item.value, owner: presetId }
      hit.presets.push(presetId)
      declared.set(word, hit)
    }
  }
}

const slotTotal = [...declared.values()].reduce((sum, info) => sum + info.presets.length, 0)

// ---------------------------------------------------------------- 语料面

function walkFiles(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walkFiles(full))
    else if (/\.(ts|tsx|md|json)$/.test(name)) out.push(full)
  }
  return out
}

/** presetId -> 合并语料（小写）；缺失即运行错误（C-09 的证据面必须齐备） */
const corpora = new Map()
for (const presetId of table.keys()) {
  const id = presetId.replace(/^agent-/, '')
  const pieces = []
  const doc = join(AGENT_DOC_DIR, id, 'AGENT.md')
  const preset = join(PRESET_SRC_DIR, `${id}.ts`)
  for (const path of [doc, preset]) {
    if (!existsSync(path)) {
      console.error(`词表门禁运行错误：${presetId} 的语料出处缺失 ${shortName(path)}`)
      process.exit(2)
    }
    pieces.push(read(path).toLowerCase())
  }
  if (existsSync(join(DATA_SRC_DIR, id))) {
    for (const path of walkFiles(join(DATA_SRC_DIR, id))) pieces.push(read(path).toLowerCase())
  }
  corpora.set(presetId, pieces.join('\n'))
}
const ownersOf = (word) => [...corpora].filter(([, text]) => text.includes(word)).map(([id]) => id)

// ---------------------------------------------------------------- C-09a

const manifestText = read(MANIFEST_SRC)
const manifestIds = [...manifestText.matchAll(/pluginId:\s*'(agent-[a-z-]+)'/g)].map((m) => m[1])
if (manifestIds.length === 0) {
  console.error('词表门禁运行错误：AGENT_PRESET_MANIFEST 未解析出 pluginId')
  process.exit(2)
}
const missing = manifestIds.filter((id) => !table.has(id))
const extra = [...table.keys()].filter((id) => !manifestIds.includes(id))
if (missing.length || extra.length) {
  fail(routingRel, 'C-09a', `键集与 manifest 不等：缺 ${missing.join('/') || '-'}，多 ${extra.join('/') || '-'}（manifest ${manifestIds.length} 条 / 表 ${table.size} 条）`)
}

// ---------------------------------------------------------------- C-09b

for (const [word, info] of declared) {
  const owners = ownersOf(word)
  const isWeak = weakWords.has(word)
  if (info.presets.length > 1 && !isWeak) {
    fail(locationOf(ROUTING_SRC, routingRaw, info.first), 'C-09b', `「${info.raw}」被 ${info.presets.length} 个 preset 同时声明（${info.presets.join('/')}）却未登记进 AGENT_ROUTING_SHARED_WEAK_WORDS`)
  }
  if (!isWeak && owners.length > 1) {
    fail(locationOf(ROUTING_SRC, routingRaw, info.first), 'C-09b', `「${info.raw}」是跨职责词（命中 ${owners.length} 份语料：${owners.join('/')}），必须降二级并登记进 AGENT_ROUTING_SHARED_WEAK_WORDS`)
  }
  if (!isWeak && owners.length === 1 && owners[0] !== info.owner) {
    // 帧 10 把这类词记为该 preset 的「非共享词」（如 weapon 的 刀 只在 food 的「刀叉」里出现 1 次），
    // 属口语别名的正常形态，不作红线；单独点数供词表维护轮（Q-12）复核。
    advisories.push(`「${info.raw}」挂在 ${info.owner}，语料只在 ${owners[0]}`)
  }
}
for (const word of weakWords) {
  const owners = ownersOf(word)
  const info = declared.get(word)
  if (!info) {
    const dead = weakEntries.find((entry) => entry.value.toLowerCase() === word)
    fail(locationOf(ROUTING_SRC, routingRaw, dead ? dead.index : weakArray.offset), 'C-09b', `二级词「${word}」在词表里已无声明（死词条）`)
    continue
  }
  if (owners.length < 2) {
    fail(locationOf(ROUTING_SRC, routingRaw, info.first), 'C-09b', `二级词「${word}」实测只命中 ${owners.length} 份语料，无跨职责证据，应升回一级独占`)
  }
}
for (const word of forbiddenWords) {
  const info = declared.get(word.toLowerCase())
  if (info) fail(locationOf(ROUTING_SRC, routingRaw, info.first), 'C-09b', `退役属性类词「${word}」回表（帧 10 c+ 已删）`)
}

// ---------------------------------------------------------------- C-09c

const traceableByPreset = new Map()
const ownCorpusByPreset = new Map()
for (const [presetId, entry] of table) {
  let traceable = 0
  let ownCorpus = 0
  for (const kind of ['object', 'context']) {
    for (const item of entry[kind]) {
      const word = item.value.toLowerCase()
      if (weakWords.has(word)) continue
      const owners = ownersOf(word)
      if (owners.includes(presetId)) ownCorpus += 1
      if (owners.length === 1 && owners[0] === presetId) traceable += 1
    }
  }
  traceableByPreset.set(presetId, traceable)
  ownCorpusByPreset.set(presetId, ownCorpus)
  if (traceable < TRACEABLE_FLOOR_PER_PRESET) {
    fail(routingRel, 'C-09c', `${presetId} 只有 ${traceable} 条可溯源独占词（下限 ${TRACEABLE_FLOOR_PER_PRESET}）——补不出出处就删词，别留口语别名`)
  }
}
const traceableTotal = [...traceableByPreset.values()].reduce((a, b) => a + b, 0)
const ownCorpusTotal = [...ownCorpusByPreset.values()].reduce((a, b) => a + b, 0)
let signedCandidates = 0
for (const [presetId, list] of Object.entries(SIGNED_CANDIDATES)) {
  for (const word of list.split(',')) {
    signedCandidates += 1
    const key = word.toLowerCase()
    const info = declared.get(key)
    if (!info || !info.presets.includes(presetId)) {
      fail(routingRel, 'C-09c', `帧 10 签字的补齐词「${word}」没挂在 ${presetId} 的表里（漏入库或被删）`)
      continue
    }
    const where = locationOf(ROUTING_SRC, routingRaw, info.first)
    if (weakWords.has(key)) {
      fail(where, 'C-09c', `签字补齐词「${word}」被降进了二级，一级不再参与定胜`)
      continue
    }
    const owners = ownersOf(key)
    if (owners.length !== 1 || owners[0] !== presetId) {
      fail(where, 'C-09c', `签字补齐词「${word}」出处不再成立：命中语料 ${owners.join('/') || '（无）'}`)
    }
  }
}
if (signedCandidates !== 60) {
  fail(routingRel, 'C-09c', `签字补齐清单本身读到 ${signedCandidates} 条，应为 60 条`)
}
if (slotTotal - weakSlots < TIER1_SLOT_FLOOR) {
  fail(routingRel, 'C-09c', `一级词条槽 ${slotTotal - weakSlots} 条 < 帧 10 签字的 ${TIER1_SLOT_FLOOR} 条（表内非共享词被削减）`)
}

// ---------------------------------------------------------------- C-09d

const WEIGHTS = { object: 2, context: 1 }
/** 规则镜像：按 c+ 拆两级、R-b 最长优先扣词、R-c 唯一胜者 */
const GROUPS = { 1: [], 2: [] }
for (const [presetId, entry] of table) {
  for (const kind of ['object', 'context']) {
    for (const item of entry[kind]) {
      const word = item.value.toLowerCase()
      const tier = weakWords.has(word) ? 2 : 1
      const groups = GROUPS[tier]
      const existing = groups.find((g) => g.word === word && g.weight === WEIGHTS[kind])
      if (existing) {
        if (!existing.presetIds.includes(presetId)) existing.presetIds.push(presetId)
      } else {
        groups.push({ word, weight: WEIGHTS[kind], presetIds: [presetId] })
      }
    }
  }
}
for (const tier of [1, 2]) GROUPS[tier].sort((a, b) => b.word.length - a.word.length)

function resolveMirror(text) {
  let rest = String(text ?? '').trim().toLowerCase()
  if (!rest) return { state: 'miss', presetId: null, tier: 0, score: 0 }
  for (const tier of [1, 2]) {
    const scores = new Map()
    let buffer = rest
    for (const group of GROUPS[tier]) {
      const hits = buffer.split(group.word).length - 1
      if (hits <= 0) continue
      for (const presetId of group.presetIds) scores.set(presetId, (scores.get(presetId) ?? 0) + group.weight * hits)
      buffer = buffer.split(group.word).join('')
    }
    if (scores.size === 0) continue
    const max = Math.max(...scores.values())
    const winners = [...scores].filter(([, score]) => score === max).map(([id]) => id)
    if (winners.length === 1) return { state: 'hit', presetId: winners[0], tier, score: max }
    return { state: 'ambiguous', presetId: null, tier, score: max }
  }
  return { state: 'miss', presetId: null, tier: 0, score: 0 }
}

const fixtureCode = stripComments(read(FIXTURE_SRC))
const fixtures = [...fixtureCode.matchAll(
  /\{\s*id:\s*'([^']+)'\s*,\s*text:\s*'([^']+)'\s*,\s*want:\s*(?:'([^']+)'|null)\s*,\s*expect:\s*\{\s*state:\s*'([^']+)'\s*,\s*presetId:\s*(?:'([^']+)'|null)\s*,\s*tier:\s*(\d+)\s*,\s*score:\s*(\d+)\s*\}/g,
)].map((m) => ({
  id: m[1],
  text: m[2],
  want: m[3],
  expect: { state: m[4], presetId: m[5] ?? null, tier: Number(m[6]), score: Number(m[7]) },
}))
if (fixtures.length !== 18) {
  fail(shortName(FIXTURE_SRC), 'C-09d', `夹具解析到 ${fixtures.length} 句，应为 18 句（帧 10 的应命中 14 + 应待定 2 + 应回落 2）`)
}
let correct = 0
let misroute = 0
let misfall = 0
let tier1 = 0
let tier2 = 0
for (const fixture of fixtures) {
  const result = resolveMirror(fixture.text)
  const shouldHit = fixture.want && fixture.want !== 'miss' && fixture.want !== 'tie'
  if (result.state === 'hit') {
    if (result.tier === 1) tier1 += 1
    else tier2 += 1
  }
  if (shouldHit && result.state === 'miss') {
    misfall += 1
    fail(shortName(FIXTURE_SRC), 'C-09d', `${fixture.id}「${fixture.text}」误回落：期望 ${fixture.want}，词表复算两级皆零`)
  }
  if (shouldHit && result.state === 'hit' && result.presetId === fixture.want) correct += 1
  if (shouldHit && result.state === 'hit' && result.presetId !== fixture.want) {
    misroute += 1
    fail(shortName(FIXTURE_SRC), 'C-09d', `${fixture.id}「${fixture.text}」误派：期望 ${fixture.want}，词表复算得 ${result.presetId}（${result.score} 分）`)
  }
  if (result.state !== fixture.expect.state || result.presetId !== fixture.expect.presetId || result.tier !== fixture.expect.tier || result.score !== fixture.expect.score) {
    fail(shortName(FIXTURE_SRC), 'C-09d', `${fixture.id}「${fixture.text}」与测试登记不符：复算 ${result.state}/${result.presetId}/tier${result.tier}/${result.score} 分，测试写 ${fixture.expect.state}/${fixture.expect.presetId}/tier${fixture.expect.tier}/${fixture.expect.score} 分`)
  }
}
if (misroute !== EXPECTED.misroute) fail(routingRel, 'C-09d', `误派 ${misroute} ≠ ${EXPECTED.misroute}`)
if (misfall !== EXPECTED.misfall) fail(routingRel, 'C-09d', `误回落 ${misfall} ≠ ${EXPECTED.misfall}（有句子两级皆零，检查是否把独占词误降成二级或删漏）`)
if (correct !== EXPECTED.correct) fail(routingRel, 'C-09d', `正确命中 ${correct} ≠ ${EXPECTED.correct}（一级 ${tier1} / 二级 ${tier2}）`)

// ---------------------------------------------------------------- 输出

if (violations.length > 0) {
  console.error(`智能体词表门禁失败（${violations.length} 项）：`)
  for (const item of violations) console.error(`  - ${item}`)
  console.error('\n判据出处：docs/design-preview/1094-会话输入区交互重构-设计预览.html 帧 10 / 帧 12（C-09a–d）。')
  process.exit(1)
}

console.log(
  `智能体词表门禁通过：C-09a 键集 ${table.size} == manifest ${manifestIds.length}；` +
    `C-09b 词条槽 ${slotTotal}（一级 ${slotTotal - weakSlots} + 二级 ${weakSlots}，弱词登记 ${weakWords.size} 条），黑名单 ${forbiddenWords.size} 条未回表；` +
    `C-09c 签字补齐 ${signedCandidates}/60 条逐条可溯源独占；一级词条槽 ${slotTotal - weakSlots}（下限 ${TIER1_SLOT_FLOOR}）；严格可溯源独占 ${traceableTotal} 条 / 自家语料命中 ${ownCorpusTotal} 条（${[...traceableByPreset].map(([id, n]) => `${id.replace(/^agent-/, '')} ${n}`).join(' / ')}）；` +
    `C-09d ${fixtures.length} 句夹具正确命中 ${correct}（一级 ${tier1} / 二级 ${tier2}）、误派 ${misroute}、误回落 ${misfall}。`,
)
if (advisories.length > 0) {
  console.log(`  待观察（不计违规）：${advisories.length} 条词只命中别家语料 1 份 —— ${advisories.join('；')}`)
}
