#!/usr/bin/env node
/**
 * 文档引用门禁：复算 1089 文档里的 `路径:行` / `路径:起-止` / `符号:行` 引用是否仍指向原处。
 *
 * 立项理由（1089 O-O，用户已拍板）：本需求分四批推进，渲染层锚点每批都会整体位移。
 * 第三批实测：同一份验收文档里 `regenerate` 的行号在两处相差 17 行，`startGeneration`
 * 的放行点行号在三批里从 2789 → 2817 → 2845 漂移。纯靠人肉复算不可靠，故把「引用旁标注的符号
 * 确实在那一行区间内」变成可执行检查。
 *
 * 扫描面（DEF-11 于 2026-12-06 扩面、2026-12-08 再扩面，由 targetDocs 定义）：1089 与 1091 两个五件套目录下
 * 的全部 Markdown、`docs/test-evidence` 下 1091 前缀的取证台账、`docs/变更说明-*.md` 里日期 **≥ 2026-12-04**
 * 的当前迭代周期变更说明（含 `变更说明-2026-12-08-*.md`）与测试台账 `docs/test-report.md`。为什么不覆盖
 * 1069–1090 与更早的变更说明：那些行号是**当时的取证快照**，仓内文档纪律是「历史快照只做标注、不改写」（见 AGENTS.md 文档纪律与 1089 方案验收 §7.4）；一次性拉进历史目录等于要求重写历史，也会在下一批位移后变噪声源。
 *
 * 判级：
 * - **强断言**：引用旁能识别出符号名（`符号:行` 形式由作者显式绑定；`路径:行` / `:行` 形式取同一行内
 *   **紧邻**（≤12 字符）的另一个行内代码），且该符号出现在目标区间的**可执行文本**里，且承载它的路径
 *   写法不带同名歧义 → 三条缺一即降为弱断言；区间内连符号都找不到则判失败并非 0 退出；
 * - **弱断言**：识别不出符号名 / 符号名在候选文件通篇不出现 / 符号只在注释里出现 / 尾缀写法撑起多个候选 → 只校验目标文件存在且行号区间在文件长度内；三类降级分别单列计数，作为下一步收强的清单；
 * - **简写锚**（2026-12-08 第二轮抬闸，默认开启且无总闸）：`路径:行` 只写到 basename 且仓根无同名文件 → 判失败（仓根同名者按仓根解释），判定与死路径一样排在
 *   `doc-ref:ignore` **之前**；豁免用 `<!-- doc-ref:short 全路径 原因 -->` 逐条点名，取值口径见 `shortCheck` 上方注释；
 * - **弱断言占比闸门**：弱 /（强 + 弱）> `DOC_REFS_MAX_WEAK`（默认 0.45）即整闸失败——第五批（丙-⑥）立项理由：此前只报数不判绿，"强跌弱涨"也能一直通过，闸门自身是假绿面；
 * - **死路径**（2026-12-08 抬闸，默认开启且无总闸）：书写的 `路径:行` 在本仓既不存在、也无任何尾缀匹配 → 判失败。
 *   此前 `relPath()` 末尾退回「按 basename 另指一家」，把写死目录的死路径悄悄钉到另一份同名文件上（实测 12 份面的
 *   997 条显式 `路径:行` 里 64 条书写路径不存在、扩到 14 份为 1068 条里 66 条，其中 2 条正靠该兜底被钉到仓内 22 份
 *   `index.ts` 之一）。历史锚点用 `<!-- doc-ref:dead 路径 原因 -->` **逐条点名**豁免，不给目录 / 通配 / 环境变量总闸，且判定排在 `doc-ref:ignore` **之前**——整行豁免盖不住它（否则既有 393 行豁免会把它原样埋回去）。
 * - **无法定位文件**：`符号:行` / `:行` 形式在本行及同一段落内找不到任何文件路径 → 判失败（宁可要求作者补路径，
 *   也不要让门禁静默放过）。
 *
 * 上下文取法：`符号:行` 不带路径，故按「本行内距离最近（前置优于后置）→ 本段最近出现」排候选文件，
 * 逐个尝试直到某一候选的区间内确实出现该符号。这样既不会因为同段上一个文件把引用错钉过去（实测
 * `settleDraftGeneration:2789-2804` 紧跟在 `promptDraft.ts:27` 之后），也不会让同名路径（仓内有
 * 多份 `index.ts`）直接判失败——但多候选（或只写 basename）**不再算强断言**，只算"位置大概对得上"。判失败时会把「该符号在目标文件实际所在的行」一并打出来，避免再次人肉复算。
 *
 * 已知局限与代价：符号名只取「同一行」的邻近行内代码（跨行散文式引用按弱断言计），文件上下文允许跨行（同段）；
 * `路径:行` 指向 Markdown 时按同样规则比对正文（文档互引也受检）；注释剥离按行判定（`//`、` * `、`/*`、`#`、HTML
 * 注释、引号外的行尾 `//`），故跨多行的块注释内部仍可能被判成可执行文本——够用，但别把它当解析器。豁免用 `<!-- doc-ref:ignore 原因 -->` 行内标记，
 * 缺原因的豁免直接判失败；每条豁免都会打印出来，防止用它抹平整份文档。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_EXT = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'css', 'md'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'coverage', 'build', 'release', '.vite', '.cache'])

/** 扫描面：1089 + 1091 五件套、1091 取证台账、日期 ≥ 2026-12-04 的变更说明与 `docs/test-report.md`（2026-12-08 扩面） */
const GATED_REQ_DIRS = ['1089-极简模式与分析模式', '1091-设置五层对齐与模式管理']
function targetDocs() {
  const inDirs = GATED_REQ_DIRS.flatMap((req) => {
    const dir = join(ROOT, 'docs', '02-需求', req)
    return readdirSync(dir).filter((n) => n.endsWith('.md')).map((n) => join(dir, n))
  })
  const ledgers = readdirSync(join(ROOT, 'docs', 'test-evidence')).filter((n) => /^1091-.+\.md$/.test(n)).map((n) => join(ROOT, 'docs', 'test-evidence', n))
  const notes = readdirSync(join(ROOT, 'docs')).filter((n) => n.startsWith('变更说明-') && /^\d{4}-\d{2}-\d{2}-/.test(n.slice(5)) && n.slice(5, 15) >= '2026-12-04' && n.endsWith('.md')).map((n) => join(ROOT, 'docs', n))
  return [...inDirs, ...ledgers, ...notes, join(ROOT, 'docs', 'test-report.md')].filter((p) => existsSync(p))
}

/** 仓内文件索引：basename → 仓库相对路径列表（用于把 `WorkspaceView.tsx` 补成完整路径） */
function buildIndex() {
  const index = new Map()
  const walk = (absDir) => {
    let entries = []
    try {
      entries = readdirSync(absDir)
    } catch {
      return
    }
    for (const name of entries) {
      if (name === '.' || name === '..') continue
      const abs = join(absDir, name)
      let stat
      try {
        stat = statSync(abs)
      } catch {
        continue
      }
      if (stat.isDirectory()) {
        if (SKIP_DIRS.has(name)) continue
        walk(abs)
        continue
      }
      const ext = name.split('.').pop()
      if (!ext || !SOURCE_EXT.has(ext)) continue
      const rel = relative(ROOT, abs).split(sep).join('/')
      const keys = new Set([rel, rel.split('/').pop(), ...rel.split('/').slice(1)])
      for (const key of keys) {
        const bucket = index.get(key) ?? []
        bucket.push(rel)
        index.set(key, bucket)
      }
    }
  }
  walk(ROOT)
  return index
}

const INDEX = buildIndex()
/** 全量仓库相对路径：供「尾部写法」引用（省略目录前缀）反查完整路径 */
const ALL_PATHS = [...new Set([...INDEX.values()].flat())]

const SPAN = /`([^`\n]+)`/g
const IGNORE_MARK = /<!--\s*doc-ref:ignore\b/
/** 豁免必须带原因（否则一行 `doc-ref:ignore` 就能抹平整份文档） */
const IGNORE_REASON = /<!--\s*doc-ref:ignore\s+(?<reason>\S[^>]*?)\s*-->/
/** `path/to/file.ext:12` / `:12-34` / `symbol:12-34` */
const FILE_REF = /^(?<path>[\w$.@/-]+?\.(?:ts|tsx|js|jsx|mjs|cjs|json|css|md)):(?<from>\d+)(?:-(?<to>\d+))?$/
/** 只有路径没有行号的行内代码：作为「同段文件上下文」，让后续 `符号:行` 可定位 */
const PATH_SPAN = /^[\w$.@/-]+?\.(?:ts|tsx|js|jsx|mjs|cjs|json|css|md)$/
const SYMBOL_REF = /^(?<name>[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*):(?<from>\d+)(?:-(?<to>\d+))?$/
const BARE_REF = /^:(?<from>\d+)(?:-(?<to>\d+))?$/
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$.]{2,}$/
/** 过短或与行号无关的常见噪声，不作为符号名 */
const STOP = new Set(['t', 'id', 'key', 'ref', 'css', 'json', 'md', 'tsx', 'app', 'api', 'ok', 'null', 'true', 'false'])

function relPath(text) {
  const candidates = INDEX.get(text)
  if (candidates && candidates.length && (text.includes('/') || !existsSync(join(ROOT, text)))) return [...new Set(candidates)] // 2026-12-08 第二轮抬闸：不含 `/` 且仓根确有同名文件时不在这里返回，交给下一行按「仓根即全路径」解释（`package.json:23` 的 12 份同名（现树；`packages/harness-mode` 整包已随 1093 I-06 删除，HEAD 里是 13 份）从此只认根那一份）
  if (existsSync(join(ROOT, text))) return [text]
  // 「尾部写法」兜底：`locales/zh-TW/desktop.json` 这类省略前缀的路径按后缀唯一匹配
  const tail = ALL_PATHS.filter((rel) => rel.endsWith(`/${text}`))
  if (tail.length) return tail
  return [] // 2026-12-08 抬闸：原此处退回「按 basename 另指一家」，会把写死目录的死路径钉到仓内任意同名文件（`index.ts` 一家就有 22 份），路径存在性因此永远查不出来；解析失败现在就是失败，由调用方判「死路径」
}

/** 从行内代码里取一个可判定的符号名：优先整体标识符，其次剥掉调用括号 / 点号路径的末段 */
function symbolOf(spanText) {
  const trimmed = spanText.trim()
  if (STOP.has(trimmed.toLowerCase())) return null
  // 文件名不是符号名：`WorkspaceView.tsx` 若被当成待查标识符，末段还会退化成 `tsx`，必然判失败
  if (PATH_SPAN.test(trimmed) || FILE_REF.test(trimmed) || trimmed.includes('/')) return null
  if (IDENT.test(trimmed)) {
    if (FILE_REF.test(trimmed) || SYMBOL_REF.test(trimmed) || BARE_REF.test(trimmed)) return null
    if (/\.(?:map|filter|find|includes|trim|split|join|test|exec|slice|some|every|push|replace)$/i.test(trimmed)) {
      return trimmed.split('.')[0]
    }
    return trimmed
  }
  const call = /^[A-Za-z_$][A-Za-z0-9_$.]{2,}\s*\(/.exec(trimmed)
  if (call) return call[0].replace(/\s*\($/, '').replace(/[.](?:map|filter|find|includes|trim|split|join|test|exec|slice)$/i, '')
  const quoted = /^[A-Za-z_$][A-Za-z0-9_$.]*\s*[=:]/.exec(trimmed)
  if (quoted) return quoted[0].replace(/[=:]\s*$/, '')
  return null
}

/** 命中判定：整词匹配，允许点号前缀（`draft.chain` 命中 `chain`），但不允许后缀粘连（`chainBlocked` 不算） */
function hit(text, needle) {
  return new RegExp(`(?<![\\w$])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`).test(text)
}

/** 目标文件缓存：整篇文本 + 按行数组；读不到记 null，避免同一份坏路径反复 IO */
const FILE_CACHE = new Map()
function lines(rel) {
  if (!FILE_CACHE.has(rel)) {
    try {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      FILE_CACHE.set(rel, text.split(/\r?\n/))
    } catch {
      FILE_CACHE.set(rel, null)
    }
  }
  return FILE_CACHE.get(rel)
}
/** 该文件通篇是否出现该符号（不分行区间）：用于把同名路径 / 串上下文的候选收敛到真正承载符号的文件 */
function owns(rel, needles) {
  const content = lines(rel)
  if (!content) return false
  return needles.some((needle) => hit(content.join('\n'), needle))
}

/** 符号型 / 裸行号型引用的候选路径：本行前文路径 > 本行内其它路径（近→远）> 本段路径（近→远） */
function candidatePaths(ref, linePaths, blockPaths) {
  const scored = linePaths
    .map((item) => {
      const after = item.start >= ref.span.end
      const distance = after ? item.start - ref.span.end : ref.span.start - (item.start + item.text.length + 2)
      return { text: item.text, score: distance * (after ? 1.6 : 1) }
    })
    .sort((a, b) => a.score - b.score)
    .map((item) => item.text)
  const ordered = [...new Set([ref.context, ...scored, ...[...blockPaths].reverse()].filter(Boolean))]
  return { rels: [...new Set(ordered.flatMap((text) => relPath(text)))], texts: ordered }
}

/**
 * 剥掉注释行 / 行尾注释，只留可执行文本（第五批丙-⑥）。
 * 立项理由：`// 见 settleDraftGeneration:2789` 这类**注释里的同名 token** 会让强断言假绿——
 * 引用行的区间确实"出现"了符号，但那不是代码位置。注释命中一律降为弱断言。
 */
function codeOnly(rel, range) {
  const ext = rel.split('.').pop()
  const out = []
  for (const raw of range) {
    const line = raw.trimStart()
    if (ext === 'md') {
      if (line.startsWith('<!--')) continue
      out.push(raw.replace(/<!--[\s\S]*?-->/g, ''))
      continue
    }
    if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*') || line.startsWith('#')) continue
    if (ext === 'css') {
      out.push(raw.replace(/\/\*[\s\S]*?\*\//g, ''))
      continue
    }
    let quote = ''
    let cut = -1
    for (let i = 0; i < raw.length; i += 1) {
      const char = raw[i]
      if (quote) {
        if (char === quote) quote = ''
        continue
      }
      if (char === "'" || char === '"' || char === '`') {
        quote = char
        continue
      }
      if (char === '/' && (raw[i + 1] === '/' || raw[i + 1] === '*')) {
        cut = i
        break
      }
    }
    out.push(cut >= 0 ? raw.slice(0, cut) : raw)
  }
  return out.join('\n')
}

/** 判失败时顺手给出「该符号实际在哪几行」，让报错能直接用来改锚点，而不是再人工复算 */
function whereHint(content, needles, ref, rel) {
  if (!needles.length) return ''
  const hits = []
  for (let n = 0; n < content.length; n += 1) {
    if (needles.some((needle) => hit(content[n + 1], needle))) hits.push(n + 1)
  }
  if (!hits.length) return `；${rel} 通篇找不到「${needles.join(' / ')}」`
  const nearest = [...hits].sort((a, b) => Math.abs(a - ref.from) - Math.abs(b - ref.from)).slice(0, 3)
  return `；${rel} 内该符号位于 ${nearest.map((n) => `:${n}`).join('')}（与引用差 ${nearest[0] - ref.from} 行）`
}

const problems = []
let total = 0
let strong = 0
let weak = 0
let ignored = 0
let ambiguous = 0
/** 「符号名不在候选文件内」的降级条数：弱断言里单独统计的这一类，是收紧闸门的下一步 */
let mismatch = 0
/** 第五批（丙-⑥）新增的两类降级计数：强→弱，闸门不再把「假绿」记成强断言 */
let commentHit = 0
let basenameHit = 0
/** 行内代码与引用串的字符间距上限：超过则不认它是这条引用的符号标注 */
const MAX_SYMBOL_GAP = Number(process.env.DOC_REFS_GAP ?? 12)
/**
 * 弱断言占比上限（第五批丙-⑥：闸门不能只报数不判绿）。
 * 超上限即非 0 退出——否则「弱断年年涨、强断年年跌」也能一直"通过"。
 */
const MAX_WEAK_RATIO = Number(process.env.DOC_REFS_MAX_WEAK ?? 0.45)
/**
 * 2026-12-08 抬闸：死路径的**逐条**点名豁免标记 `<!-- doc-ref:dead 路径 原因 -->`。必须写到带扩展名的
 * 具体文件，不接受目录、通配或正则，也没有任何一键开关（`DOC_REFS_*` 只调阈值，关不掉路径存在校验）。
 * 与 `doc-ref:ignore` 的分工：后者逐行免掉「符号/行号」判定，前者逐条免掉「路径在本仓不存在」判定。
 */
const DEAD_MARK = /<!--\s*doc-ref:dead\s+(?<target>\S+)\s+(?<reason>[^>]*?)\s*-->/g
const DEAD_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|css|md)$/
/**
 * 2026-12-08 第二轮抬闸：简写锚（`路径:行` 只写到 basename）的逐条点名豁免 `<!-- doc-ref:short 全路径 原因 -->`。
 * 抬闸前的真实行为（不是「完全不解析文件」，比那更糟）：`relPath()` 用 INDEX 的 basename 键命中同名文件——
 * ① 仓内同名唯一时被 `pinsUniquely` 认成「唯一钉住」→ 记 **强断言**，作者少写的目录前缀反而拿不到任何提示；
 * ② 多同名时降成弱断言，只校「某一候选的行号在范围内」，靠 264 份 `index.ts` 之类的巧合也能过。
 * 实测闸内 14 份面 203 条这类引用：唯一非根 158 / 多候选 28（含 6 条 `package.json:23`——2026-12-09 按闸门面复算为 6，原记 5，由下一条口径收编）/ 仓根同名 17 / 无同名 8
 * （已随 1093 I-06 退场，那 8 条在 `deadCheck` 里就已结清）。抬闸后：不含 `/` 的写法若仓根确有同名文件（`AGENTS.md`、根 `package.json`）
 * 即按仓根解释、等价于已写全路径；其余一律判失败。
 * 豁免目标必须是**带目录前缀与扩展名的全路径**、且等于该 basename 在仓内的真实解析结果之一——写成 basename、
 * 目录、通配、正则或不写原因都判失败；同样没有一键开关（`DOC_REFS_*` 只调阈值）。
 */
const SHORT_MARK = /<!--\s*doc-ref:short\s+(?<target>\S+)\s+(?<reason>[^>]*?)\s*-->/g
/** 抬闸计数：简写锚条数、其中被逐条点名豁免的条数与清单（都进统计行，不给藏） */
let shortFound = 0
let shortExempt = 0
const shortList = []
/** 抬闸计数：书写路径不存在的条数、其中被逐条点名豁免的条数与清单（都进统计行，不给藏） */
let deadFound = 0
let deadExempt = 0
const deadList = []
/** 单行豁免允许盖住的引用条数上限（第五批丙-⑥：整行豁免粒度的假绿面） */
const MAX_IGNORE_REFS = Number(process.env.DOC_REFS_MAX_IGNORE_PER_LINE ?? 20)
/** 弱断言清单（仅 `DOC_REFS_DEBUG=1` 时打印，用于把弱项逐步收强） */
const weakList = []
/** 豁免：记条数（按引用计）与逐行清单（必须带原因，否则等于给整份文档开后门） */
const ignoreSeen = new Set()
/** 每行豁免盖住了几条引用——第五批（丙-⑥）要求把这个数暴露出来，一行盖 38 条就是「整行豁免粒度」的假绿面 */
const ignoreRefCount = new Map()
const ignoreReasons = new Map()
const ignoreList = []
const docsScanned = []

for (const docPath of targetDocs()) {
  const docRel = relative(ROOT, docPath).split(sep).join('/')
  docsScanned.push(docRel)
  const docLines = readFileSync(docPath, 'utf8').split(/\r?\n/)
  let fenced = false
  let blockPaths = []

  for (let i = 0; i < docLines.length; i += 1) {
    const line = docLines[i]
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced
      blockPaths = []
      continue
    }
    // 段落边界（空行、标题、分隔线）重置「同段路径上下文」
    if (!line.trim() || /^#{1,6}\s/.test(line)) blockPaths = []
    const spans = []
    for (const match of line.matchAll(SPAN)) {
      spans.push({ text: match[1], start: match.index, end: match.index + match[0].length })
    }
    if (fenced) continue
    /**
     * 单遍扫描：先收集本行的行内代码，再拆出「引用」与「路径上下文」。
     * `path.ext:行` 与裸 `path.ext` 都算路径上下文：符号型 / 裸行号型引用按「本行内距离最近、
     * 前置优于后置 → 本段最近出现」的顺序拿到候选文件，避免把同段前一个文件的引用错钉到它身上。
     */
    const refs = []
    const linePaths = []
    let context = null
    /**
     * 第五批（丙-⑥）：把行内代码区间遮成空格后再找豁免标记——写在反引号里的
     * `<!-- doc-ref:ignore 原因 -->` 是「讲机制」的散文（方案验收 §12 有一处），不是真标记；
     * 不遮就会把说明文字判成空转豁免。引用解析仍用原文（`span.text`）。
     */
    const maskedLine = spans.reduce(
      (acc, span) => acc.slice(0, span.start) + ' '.repeat(span.end - span.start) + acc.slice(span.end),
      line,
    )
    const hasIgnore = IGNORE_MARK.test(maskedLine)
    const ignoreReason = hasIgnore ? IGNORE_REASON.exec(maskedLine) : null
    /** 本行的逐条死路径豁免（2026-12-08 抬闸）；`used` 用于抓「点名了却没人用」的空转标记 */
    const deadMarks = [...maskedLine.matchAll(DEAD_MARK)].map((m) => ({
      target: m.groups.target,
      reason: (m.groups.reason ?? '').trim(),
      used: false,
    }))
    for (const mark of deadMarks) {
      if (!mark.reason) {
        problems.push(`${docRel}:${i + 1} 的 \`doc-ref:dead\` 没有写原因（形如 \`<!-- doc-ref:dead 路径 已随 1093 I-06 退场 -->\`）`)
        mark.bad = true
      }
      if (/[*?|\\[\]]/.test(mark.target) || !DEAD_EXT.test(mark.target)) {
        problems.push(
          `${docRel}:${i + 1} 的 \`doc-ref:dead\` 点名对象「${mark.target}」不是具体文件`
            + '——只允许逐条点名带扩展名的路径，不接受目录、通配或正则（抬闸的意义上没有总闸）',
        )
        mark.bad = true
      }
    }
    /** 本行的逐条简写锚豁免（2026-12-08 第二轮抬闸） */
    const shortMarks = [...maskedLine.matchAll(SHORT_MARK)].map((m) => ({
      target: m.groups.target,
      reason: (m.groups.reason ?? '').trim(),
      used: false,
    }))
    for (const mark of shortMarks) {
      if (!mark.reason) {
        problems.push(`${docRel}:${i + 1} 的 \`doc-ref:short\` 没有写原因（形如 \`<!-- doc-ref:short 全路径 台账按 locale 目录引用 -->\`）`)
        mark.bad = true
      }
      if (/[*?|\\[\]]/.test(mark.target) || !DEAD_EXT.test(mark.target) || !mark.target.includes('/')) {
        problems.push(
          `${docRel}:${i + 1} 的 \`doc-ref:short\` 点名对象「${mark.target}」不是带目录前缀的全路径`
            + '——简写锚的抬闸就是要补目录前缀，豁免写回 basename / 目录 / 通配 / 正则都没有意义',
        )
        mark.bad = true
      }
    }
    for (const span of spans) {
      const text = span.text.trim()
      const file = FILE_REF.exec(text)
      if (file) {
        refs.push({ span, kind: 'file', path: file.groups.path, from: Number(file.groups.from), to: Number(file.groups.to ?? file.groups.from) })
        linePaths.push({ text: file.groups.path, start: span.start })
        blockPaths.push(file.groups.path)
        context = file.groups.path
        continue
      }
      if (PATH_SPAN.test(text)) {
        linePaths.push({ text, start: span.start })
        blockPaths.push(text)
        context = text
        continue
      }
      const symbol = SYMBOL_REF.exec(text)
      if (symbol && !/^\d+$/.test(symbol.groups.name)) {
        refs.push({ span, kind: 'symbol', context, name: symbol.groups.name, from: Number(symbol.groups.from), to: Number(symbol.groups.to ?? symbol.groups.from) })
        continue
      }
      const bare = BARE_REF.exec(text)
      if (bare) {
        refs.push({ span, kind: 'bare', context, from: Number(bare.groups.from), to: Number(bare.groups.to ?? bare.groups.from) })
      }
    }
    if (!refs.length) {
      // 第五批（丙-⑥）：豁免标记必须落在真实引用行上——挂在没有引用的行上只会在统计里
      // 冒充"这里已经人工复核过"，属闸门的假绿面（实测 44 行里有 7 行是空转豁免）。
      if (hasIgnore) {
        problems.push(
          `${docRel}:${i + 1} 的 \`doc-ref:ignore\` 没有覆盖任何引用（本行没有 \`路径:行\` / \`符号:行\` / \`:行\`）`
            + (ignoreReason ? '' : '，且未写原因'),
        )
      }
      for (const mark of deadMarks) {
        if (!mark.used && !mark.bad) problems.push(`${docRel}:${i + 1} 的 \`doc-ref:dead ${mark.target}\` 是空转豁免（本行没有引用）`)
      }
      for (const mark of shortMarks) {
        if (!mark.used && !mark.bad) problems.push(`${docRel}:${i + 1} 的 \`doc-ref:short ${mark.target}\` 是空转豁免（本行没有引用）`)
      }
      continue
    }

    /**
     * 死路径判定（2026-12-08 抬闸）**排在 `doc-ref:ignore` 之前**：整行豁免只免「符号/行号」判定，
     * 免不掉「路径在本仓根本不存在」——否则 393 行既有豁免会把 64 条死跳原样埋回去，抬闸就成了纸面改动。
     * 返回 true 表示这条引用已在此结清。
     */
    const deadCheck = (ref, lineNumber) => {
      if (ref.kind !== 'file' || relPath(ref.path).length) return false
      deadFound += 1
      // 一枚点名标记可覆盖本行内对**同一路径**的多次引用；换路径就得再写一枚（逐条点名的意义在此）
      const mark = deadMarks.find((m) => !m.bad && m.target === ref.path)
      if (mark) {
        mark.used = true
        deadExempt += 1
        deadList.push(`${docRel}:${lineNumber} \`${ref.span.text}\`（点名豁免：${mark.reason}）`)
        return true
      }
      problems.push(
        `${docRel}:${lineNumber} 引用 \`${ref.span.text}\` 的书写路径 \`${ref.path}\` 在本仓不存在`
          + '（现树既无该文件、也没有任何文件以它作尾缀；本条不受同行 `doc-ref:ignore` 覆盖）——'
          + `改锚到真实文件，或确属历史快照时就地逐条加 \`<!-- doc-ref:dead ${ref.path} 原因 -->\``,
      )
      return true
    }

    /**
     * 简写锚判定（2026-12-08 第二轮抬闸）：`路径:行` 只写到 basename 就判失败，理由见 `SHORT_MARK` 上方注释——
     * 这类写法在旧版里要么被当成强断言（仓内同名唯一）、要么被当成弱断言（多同名靠运气命中），都不追问作者指哪一份。
     * 排在 `deadCheck` 之后：无同名的 basename 已经是死路径，不该再被算成两条问题。
     * 返回 true 表示这条引用已在此结清（豁免或判失败）。
     */
    const shortCheck = (ref, lineNumber) => {
      if (ref.kind !== 'file' || ref.path.includes('/')) return false
      const rels = relPath(ref.path)
      if (rels.length === 1 && rels[0] === ref.path) return false // 仓根同名文件（`AGENTS.md`、根 `package.json`）：relPath 已按仓根解释，等价于写全
      shortFound += 1
      const mark = shortMarks.find((m) => !m.bad && rels.includes(m.target))
      if (mark) {
        mark.used = true
        shortExempt += 1
        shortList.push(`${docRel}:${lineNumber} \`${ref.span.text}\`（点名豁免 → ${mark.target}：${mark.reason}）`)
        return true
      }
      const tail = ref.to === ref.from ? `${ref.from}` : `${ref.from}-${ref.to}`
      const hint = rels.length === 1
        ? `改写为 \`${rels[0]}:${tail}\``
        : `从 ${rels.length} 份同名文件里写定其一并复算行号（候选 ${rels.slice(0, 4).map((rel) => `\`${rel}\``).join(' / ')}${rels.length > 4 ? ' …' : ''}）`
      problems.push(
        `${docRel}:${lineNumber} 引用 \`${ref.span.text}\` 只写到 basename（书写里没有目录前缀，现树按该 basename 命中 ${rels.length} 份）`
          + `——${hint}；确需保留历史写法就地逐条加 \`<!-- doc-ref:short ${rels[0] ?? '全路径'} 原因 -->\``
          + '（本条不受同行 `doc-ref:ignore` 覆盖，也没有总闸可以关）',
      )
      return true
    }

    for (const ref of refs) {
      total += 1
      const lineNumber = i + 1
      if (deadCheck(ref, lineNumber)) continue
      if (shortCheck(ref, lineNumber)) continue
      if (hasIgnore) {
        if (!ignoreReason) {
          problems.push(`${docRel}:${lineNumber} 用了 \`doc-ref:ignore\` 却没写原因（形如 \`<!-- doc-ref:ignore 历史快照 -->\`）`)
          continue
        }
        ignored += 1
        const key = `${docRel}:${lineNumber}`
        ignoreRefCount.set(key, (ignoreRefCount.get(key) ?? 0) + 1)
        if (!ignoreSeen.has(key)) {
          ignoreSeen.add(key)
          ignoreList.push(key)
          ignoreReasons.set(key, ignoreReason.groups.reason)
        }
        continue
      }
      // 文件定位：显式路径 > 本行其它行内代码（按距离，前置优先）> 本段历史路径
      let target = null
      let pathTexts = []
      if (ref.kind === 'file') {
        target = relPath(ref.path)
        pathTexts = [ref.path]
        // 死路径已在 `deadCheck` 里结清（判失败或逐条豁免），走到这里必然可解析
      } else {
        const found = candidatePaths(ref, linePaths, blockPaths)
        target = found.rels
        pathTexts = found.texts
        if (!target.length) {
          const deadTexts = [...new Set(pathTexts.filter((text) => !relPath(text).length))]
          problems.push(
            deadTexts.length
              ? `${docRel}:${lineNumber} 引用 \`${ref.span.text}\` 的候选路径 ${deadTexts.map((t) => `\`${t}\``).join(' / ')} 在本仓都不存在`
                + '——补成真实的 `路径:行`，确属历史快照则逐条加 `<!-- doc-ref:dead 路径 原因 -->`'
              : `${docRel}:${lineNumber} 引用 \`${ref.span.text}\` 无法定位文件（本行与本段都没有路径），请补成 \`路径:行\``,
          )
          continue
        }
      }
      /**
       * 作者写下的路径文字里，是否存在**唯一钉住**某个候选文件的写法（第五批丙-⑥）。
       * 全是多候选写法（`index.ts`、`desktop.json` 这类 basename / 尾缀）时，命中的那一行
       * 可能属于仓内另一份同名文件——不算强断言。原先按「同段候选数 > 1」计歧义虚指到 ~533 条，
       * 因为同段提了三个文件也会被算进来；这里改成按真正承载命中的那条写法判。
       */
      const pinsUniquely = (rel) => pathTexts.some((text) => {
        const rels = relPath(text)
        return rels.length === 1 && rels[0] === rel
      })

      // 符号定位：ref 自带符号（`符号:行` 形式由作者显式绑定）> 同一行内**紧邻**的符号型行内代码
      let symbol = ref.kind === 'symbol' ? ref.name : null
      let symbolGap = 0
      if (!symbol) {
        let best = null
        let bestGap = Infinity
        for (const span of spans) {
          if (span === ref.span) continue
          const candidate = symbolOf(span.text)
          if (!candidate) continue
          const gap = span.start >= ref.span.end ? span.start - ref.span.end : ref.span.start - span.end
          if (gap >= 0 && gap < bestGap) {
            bestGap = gap
            best = candidate
          }
        }
        // 只在紧邻时采信：隔得太远的行内代码属于同句另一处引用，硬配对会把好文档判成坏引用
        if (best !== null && bestGap <= MAX_SYMBOL_GAP) {
          symbol = best
          symbolGap = bestGap
        }
      }

      const needles = symbol
        ? [...new Set([symbol, symbol.includes('.') ? symbol.split('.').pop() : null].filter(Boolean))]
        : []

      // 候选文件收敛：有符号名时只保留「通篇确含该符号」的候选——同名路径（仓内有 264 个 `index.ts`）
      // 与串了上下文的标注都在这一步分诊掉，报错也就只会落在真正该改的文件上。
      let scoped = target
      if (needles.length) {
        const owners = target.filter((rel) => owns(rel, needles))
        if (!owners.length) {
          weak += 1
          mismatch += 1
          weakList.push(`${docRel}:${lineNumber} \`${ref.span.text}\`（符号「${symbol}」不在候选文件内，降级为仅校行存在）`)
          continue
        }
        scoped = owners
      }

      let matched = false
      let lastError = ''
      for (const rel of scoped) {
        const content = lines(rel)
        if (!content) {
          lastError = `${docRel}:${lineNumber} 读不到 ${rel}`
          continue
        }
        if (ref.from < 1 || ref.from > content.length) {
          lastError = `${docRel}:${lineNumber} \`${ref.span.text}\` 的起始行超出 ${rel}（实际 ${content.length} 行）${whereHint(content, needles, ref, rel)}`
          continue
        }
        if (ref.to < ref.from || ref.to > content.length) {
          lastError = `${docRel}:${lineNumber} \`${ref.span.text}\` 的结束行超出 ${rel}（实际 ${content.length} 行）${whereHint(content, needles, ref, rel)}`
          continue
        }
        const slice = content.slice(ref.from - 1, ref.to).join('\n')
        if (!symbol) {
          matched = true
          weak += 1
          weakList.push(`${docRel}:${lineNumber} \`${ref.span.text}\` ← ${rel}:${ref.from}-${ref.to}（无符号名）`)
          break
        }
        if (!hit(slice, symbol) && !needles.some((needle) => hit(slice, needle))) {
          lastError =
            `${docRel}:${lineNumber} \`${ref.span.text}\` 与 ${rel}:${ref.from}-${ref.to} 不符`
            + `（要找「${needles.join(' / ')}」${symbolGap ? `，符号取自同行 ${symbolGap} 字符外的行内代码` : ''}）${whereHint(content, needles, ref, rel)}`
            + `\n      实际内容：${slice.split('\n').join(' ⏎ ').slice(0, 220)}`
          continue
        }
        // 强断言的两道附加条件（第五批丙-⑥）：符号必须落在**可执行文本**里，且路径不得靠同名歧义撑起
        const inCode = needles.some((needle) => hit(codeOnly(rel, content.slice(ref.from - 1, ref.to)), needle))
        if (!inCode) {
          matched = true
          weak += 1
          commentHit += 1
          weakList.push(`${docRel}:${lineNumber} \`${ref.span.text}\` ← ${rel}:${ref.from}-${ref.to}（符号只在注释里，降为弱）`)
          break
        }
        if (!pinsUniquely(rel)) {
          matched = true
          weak += 1
          basenameHit += 1
          ambiguous += 1
          weakList.push(`${docRel}:${lineNumber} \`${ref.span.text}\`（路径写法未唯一钉住 ${rel}，同名歧义降为弱：请写全目录前缀）`)
          break
        }
        matched = true
        strong += 1
        break
      }
      if (!matched && lastError) problems.push(lastError)
    }
    // 抬闸（2026-12-08）：逐条点名标记同样必须落在真实死路径上，点名仍可解析的路径＝空转豁免
    for (const mark of deadMarks) {
      if (!mark.used && !mark.bad) {
        problems.push(`${docRel}:${i + 1} 的 \`doc-ref:dead ${mark.target}\` 没有覆盖任何死路径（本行未以该写法出现此路径，或它现树可解析）`)
      }
    }
    // 第二轮抬闸：`doc-ref:short` 同理必须落在真实简写锚上——本行没有 basename 写法、或点名的路径并非该
    // basename 的解析结果，说明豁免挂错了地方（挂在这里也不会被用到），一律判失败
    for (const mark of shortMarks) {
      if (!mark.used && !mark.bad) {
        problems.push(`${docRel}:${i + 1} 的 \`doc-ref:short ${mark.target}\` 没有覆盖任何简写锚（本行没有以 basename 写法引用它）`)
      }
    }
  }
}

// 第五批（丙-⑥）：一行豁免盖住几十条引用＝整段内容移出闸门视野，属「整行豁免粒度」的假绿面。
for (const [key, count] of ignoreRefCount) {
  if (count > MAX_IGNORE_REFS) {
    problems.push(
      `${key} 的 \`doc-ref:ignore\` 一行盖住 ${count} 条引用，超过单行上限 ${MAX_IGNORE_REFS} 条`
        + `（原因「${ignoreReasons.get(key)}」）——请拆成逐条豁免，或把该处改写成不含行号的历史叙述。`,
    )
  }
}

/** 弱断言按「文档 + 目标文件」聚合，用于观察收强空间；`DOC_REFS_DEBUG=1` 时打印明细 */
function summarizeWeak() {
  const byDoc = new Map()
  for (const item of weakList) {
    const doc = item.split(':')[0]
    byDoc.set(doc, (byDoc.get(doc) ?? 0) + 1)
  }
  const spread = [...byDoc].map(([doc, n]) => `${doc} ${n}`).join('，')
  if (process.env.DOC_REFS_DEBUG) for (const item of weakList) console.log('WEAK | ' + item)
  return `弱断言分布：${spread}`
}

function summarizeIgnore() {
  if (!ignoreList.length) return '豁免 0 处'
  const withCount = ignoreList.map((item) => `${item}（盖住 ${ignoreRefCount.get(item) ?? 0} 条）`)
  const max = Math.max(...ignoreRefCount.values())
  const heavy = [...ignoreRefCount.values()].filter((n) => n > MAX_IGNORE_REFS).length
  return (
    `豁免 ${ignoreList.length} 行（共 ${ignored} 条引用；单行最多盖 ${max} 条，超过 ${MAX_IGNORE_REFS} 条的有 ${heavy} 行）：\n      `
    + withCount.join('\n      ')
  )
}

/** 抬闸（2026-12-08）：逐条点名豁免同样要打印出来——不给总闸，但也不许让豁免变成看不见的暗账 */
function summarizeDead() {
  if (!deadList.length) return '死路径点名豁免 0 条'
  return `死路径点名豁免 ${deadList.length} 条：\n      ${deadList.join('\n      ')}`
}

/** 第二轮抬闸（2026-12-08）：简写锚的逐条点名豁免同样必须打印，不给暗账 */
function summarizeShort() {
  if (!shortList.length) return '简写锚点名豁免 0 条'
  return `简写锚点名豁免 ${shortList.length} 条：\n      ${shortList.join('\n      ')}`
}

/**
 * N-1（2026-12-09 第 4 轮）：`FILE_REF` 与 `PATH_SPAN` 都是「全匹配 + ASCII 字符类 + 固定扩展名集」，
 * 于是**看着像 `路径:行` 却整类进不了判定**的写法既不记强/弱、也不算死路径或简写锚——静默漏判。现树两类：
 * ① 目标名含非 ASCII 字符（本仓变更说明与需求文档基本是中文名，24 条），② 扩展名不在集内（`html` 2 条等）。
 * 这里只清点、不扩判定集：扩判定集会把第 ① 类存量一次性引爆（要扩得先按数字单独拍板）。
 * 口径与三条豁免一致：给条数也给逐条清单，不留暗账；本数不进阈值判定，永不因此非 0 退出。
 */
const OUTSIDE_REF = /^(?<p>[^\s`(]+?)\.(?<ext>[A-Za-z][A-Za-z0-9]{0,4}):\d+(?:-\d+)?$/
let outsideRefs = 0
let outsideBasename = 0
const outsideList = []
for (const docRel of docsScanned) {
  const outsideLines = readFileSync(join(ROOT, docRel), 'utf8').split(/\r?\n/)
  let outsideFenced = false
  for (let i = 0; i < outsideLines.length; i += 1) {
    if (/^\s*(```|~~~)/.test(outsideLines[i])) {
      outsideFenced = !outsideFenced
      continue
    }
    if (outsideFenced) continue
    for (const match of outsideLines[i].matchAll(SPAN)) {
      const text = match[1].trim()
      if (FILE_REF.test(text)) continue
      const shape = OUTSIDE_REF.exec(text)
      if (!shape) continue
      outsideRefs += 1
      if (!shape.groups.p.includes('/')) {
        outsideBasename += 1
        outsideList.push(`${docRel}:${i + 1} \`${text}\``)
      }
    }
  }
}

/** 判定集外的写法必须可见：总条数进统计行，basename 写法逐条点名 */
function summarizeOutside() {
  if (!outsideList.length) return `判定集外 ${outsideRefs} 条（其中 basename 写法 0 条）`
  return `判定集外 ${outsideRefs} 条，其中 basename 写法逐条点名：\n      ${outsideList.join('\n      ')}`
}

function statsLine() {
  const judged = strong + weak
  const ratio = judged ? (weak / judged) * 100 : 0
  const allRefs = strong + weak + ignored
  const ratioAll = allRefs ? ((weak + ignored) / allRefs) * 100 : 0
  return (
    `统计：强断言 ${strong} 条 / 弱断言 ${weak} 条（占已判定引用 ${ratio.toFixed(1)}%，上限 ${(MAX_WEAK_RATIO * 100).toFixed(0)}%；`
    + `含豁免口径 (弱+豁免) ${weak + ignored}/${allRefs} = ${ratioAll.toFixed(1)}%）`
    + `——降级明细：符号只在注释里 ${commentHit} 条、尾缀写法或同名歧义 ${basenameHit} 条、`
    + `符号不在候选文件内 ${mismatch} 条 / 豁免 ${ignored} 条 / 同名路径歧义 ${ambiguous} 条`
    + `；死路径 ${deadFound} 条（其中逐条点名豁免 ${deadExempt} 条、判失败 ${deadFound - deadExempt} 条）`
    + `；简写锚 ${shortFound} 条（其中逐条点名豁免 ${shortExempt} 条、判失败 ${shortFound - shortExempt} 条）`
    + `；判定集外 basename 写法 ${outsideBasename} 处（判定集外行锚 ${outsideRefs} 条，FILE_REF 不认非 ASCII 名与 html 等扩展名，不计入上面任何一类）`
  )
}

const weakRatio = strong + weak ? weak / (strong + weak) : 0
const ratioFailed = weakRatio > MAX_WEAK_RATIO

if (problems.length || ratioFailed) {
  if (problems.length) {
    console.error(`文档引用检查失败（${docsScanned.length} 份文档，${total} 条引用，${problems.length} 项不符）：`)
    for (const problem of problems) console.error('  - ' + problem)
  }
  if (ratioFailed) {
    console.error(
      `弱断言占比超限：${(weakRatio * 100).toFixed(1)}% > ${(MAX_WEAK_RATIO * 100).toFixed(0)}%`
        + `（强 ${strong} / 弱 ${weak}）。收强办法：给引用串补上紧邻的符号名、把 basename 路径写全目录前缀、`
        + '别把锚点只写在注释里。上限可用 `DOC_REFS_MAX_WEAK` 临时放宽，但放宽本身要写进文档。',
    )
  }
  console.error('  ' + statsLine())
  console.error(`  ${summarizeWeak()}`)
  console.error('  ' + summarizeIgnore())
  console.error('  ' + summarizeDead())
  console.error('  ' + summarizeShort())
  console.error('  ' + summarizeOutside())
  process.exit(1)
}

console.log(
  `文档引用检查通过：${docsScanned.length} 份文档（1089 + 1091 五件套、1091 取证台账、日期 ≥ 2026-12-04 的变更说明、docs/test-report.md），`
    + `共 ${total} 条 路径:行 / 符号:行 引用——强断言判「区间内可执行文本确现符号名」，`
    + `另校「书写路径在本仓确实存在」与「路径不得只写 basename」（死路径 ${deadFound} 条、简写锚 ${shortFound} 条，未逐条点名豁免即非 0 退出）`,
)
console.log('  ' + statsLine())
console.log(summarizeWeak())
console.log(summarizeIgnore())
console.log(summarizeDead())
console.log(summarizeShort())
console.log('  ' + summarizeOutside())
