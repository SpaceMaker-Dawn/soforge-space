#!/usr/bin/env node
/**
 * 五件套门禁：复算 `docs/02-需求/{需求号}/` 的文档结构、互链、编号闭环与断链。
 *
 * 判据来自 `.agents/skills/five-piece-writing-standard/SKILL.md` §7 与
 * `.agents/skills/new-requirement-five-piece/SKILL.md`，落实 `AGENTS.md` §1「证据收尾」。
 * 本脚本不读产品代码、不 import 任何包，只解析 Markdown。
 *
 * 检查项（任一不通过即 EXIT 1）：
 * 1. 文件齐备与命名：每个需求目录恰好 5 份，文件名 `{需求号}-{名称}-{类型}.md`，需求号/需求名与目录名一致；
 * 2. H1：`# {需求号} {名称} — {类型}`（名称按去空格比对，容忍中英文间的排版空格）；
 * 3. 文档头：`| 项 | 值 |` 表，含 `需求号`、`状态`、`关联文档` 三行，且需求号与目录一致；
 * 4. 章节编号：`## N.` 从 1 起连续；
 * 5. 互链与断链：每份文档链接同需求其余四份；所有相对 `.md` 链接指向存在的文件；
 * 6. 编号闭环：本目录内被引用的 `R-/D-/I-/AC-/FE-/E-` 编号必须在本目录某份文档里有定义处；
 *    写成 `10xx D-01` 形式（显式指明他需求）的引用豁免，跨文档编号登记在 EXTERNAL_IDS 并复算其来源；
 * 7. 已清理规划文档的引用：提到 `STD-`/`ARC-`/`ADR-` 这类本 checkout 不存在的规范/规划编号时，同一行必须给出
 *    可复算出处（链接到现存文件，或写明 git 提交 / 历史规划 / 已清理）——对应 AGENTS.md「文档纪律」不引用不存在文档。
 *
 * 已知局限：定义处靠排版特征识别（表格首列 / 标题 / 列表项 / 粗体起首）。只在正文叙述里出现的编号
 * 会被判为「无定义处」——这是有意收紧，促使作者把编号收进表格或标题。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOCS_DIR = join(ROOT, 'docs')
const REQ_DIR = join(DOCS_DIR, '02-需求')

const TYPES = ['需求清单', '方案评估', '实施方案', '方案验收', '前端对接文档']
const HEADER_ROWS = ['需求号', '状态', '关联文档']
const ID_TYPES = ['R', 'D', 'I', 'AC', 'FE', 'E']
const ID = `(?:${ID_TYPES.join('|')})-\\d{2}`

/**
 * 定义在 `docs/02-需求/` 之外、被某需求引用的编号：登记来源文档，脚本复算该文档确实定义了它。
 * 新增条目要写清为什么不属于本需求的编号体系，不要用本表掩盖漏定义。
 */
const EXTERNAL_IDS = [
  {
    req: '1087',
    ids: ['R-01', 'R-02', 'R-05', 'R-07', 'R-13'],
    source: 'docs/ARCHITECTURE-REVIEW-2026-12-02.md',
    why: '第一轮架构评审的发现清单编号，与 1087 自己的 R-01–R-12 不是同一套（1087 方案评估 §8 已声明）',
  },
]

const problems = []
const fail = (where, message) => problems.push(`${where}: ${message}`)

const isDir = (path) => existsSync(path) && statSync(path).isDirectory()

function parseFileName(name) {
  const type = TYPES.find((candidate) => name.endsWith(`-${candidate}.md`))
  if (!type) return null
  const prefix = name.slice(0, name.length - `-${type}.md`.length)
  const split = prefix.indexOf('-')
  if (split < 0) return null
  return { num: prefix.slice(0, split), name: prefix.slice(split + 1), type }
}

/** 去空格后比对名称，容忍「DSH 分层对齐纠偏」与目录名「DSH分层对齐纠偏」这类排版差异。 */
const squash = (text) => text.replace(/\s+/g, '')

/** 编号定义处：表格首列、标题、列表项、粗体起首，或「编号 + 名称」的正文枚举（如 `工程交付项：E-01 …`）。 */
function definitionsIn(lines) {
  const defined = new Set()
  const leading = new RegExp(`^(?:#{2,6}\\s+|[-*]\\s+|>\\s*)?\\*{0,2}(${ID})\\*{0,2}(?=[\\s*:：、，)）]|$)`)
  const tableCell = new RegExp(`^\\|\\s*\\*{0,2}(${ID})\\*{0,2}(?=\\s*\\||\\s|$)`)
  // 枚举定义行（`工程交付项：E-01 说明 · E-02 说明`）：只在带「标签：」的行里按「编号 + 名称」识别定义，
  // 避免把正文里的「引用 D-07 与 FE-01」当成定义处。
  const labelled = new RegExp(`(?:^|[\\s·、，（(\\[|:：])(${ID})[ \\t]+(?!id)[^\\s、，。；:：|）)]`, 'g')
  lines.forEach((line) => {
    const id = line.match(leading)?.[1] ?? line.match(tableCell)?.[1]
    if (id) defined.add(id)
    if (!/^[|#\s]/.test(line) && /[：:]/.test(line)) {
      for (const match of line.matchAll(labelled)) defined.add(match[1])
    }
  })
  return defined
}

/** 把 `FE-01–FE-05`、`D-01~D-04` 这类区间引用展开成成员编号。 */
function expandRanges(text) {
  return text.replace(new RegExp(`(${ID_TYPES.join('|')})-(\\d{2})\\s*[–—~-]\\s*(?:\\1-)?(\\d{2})`, 'g'), (_all, kind, from, to) => {
    const list = []
    for (let value = Number(from); value <= Number(to); value += 1) list.push(`${kind}-${String(value).padStart(2, '0')}`)
    return list.join(' ')
  })
}

function checkDocument(file, dirName, expectedNum, expectedName) {
  const where = `${dirName}/${file}`
  const text = readFileSync(join(REQ_DIR, dirName, file), 'utf8').replace(/^/, '')
  const lines = text.split(/\r?\n/)
  const parsed = parseFileName(file)
  if (!parsed) {
    fail(where, '文件名不符合 {需求号}-{名称}-{类型}.md')
    return null
  }
  if (parsed.num !== expectedNum || squash(parsed.name) !== squash(expectedName)) {
    fail(where, `文件名需求号/需求名（${parsed.num}-${parsed.name}）与目录名（${expectedNum}-${expectedName}）不一致`)
  }

  const h1Prefix = `# ${parsed.num} `
  const h1Suffix = ` — ${parsed.type}`
  if (!lines[0].startsWith(h1Prefix) || !lines[0].endsWith(h1Suffix)) {
    fail(where, `H1 应为 "# ${parsed.num} ${parsed.name} — ${parsed.type}"，实际 "${lines[0]}"`)
  } else if (squash(lines[0].slice(h1Prefix.length, -h1Suffix.length)) !== squash(parsed.name)) {
    fail(where, `H1 的需求名（${lines[0].slice(h1Prefix.length, -h1Suffix.length).trim()}）与文件名（${parsed.name}）不一致`)
  }

  if (!/^\|\s*项\s*\|\s*值\s*\|\s*$/m.test(text)) fail(where, '缺少 `| 项 | 值 |` 文档头表')
  for (const row of HEADER_ROWS) {
    if (!new RegExp(`^\\|\\s*${row}\\s*\\|\\s*\\S`, 'm').test(text)) fail(where, `文档头缺少 | ${row} | 行`)
  }
  const numRow = text.match(/^\|\s*需求号\s*\|\s*(\d{4})/m)
  if (!numRow) fail(where, '文档头 | 需求号 | 行没有 4 位需求号')
  else if (numRow[1] !== parsed.num) fail(where, `文档头 | 需求号 | 为 ${numRow[1]}，与文件名 ${parsed.num} 不一致`)

  const sections = [...text.matchAll(/^##\s+(\d+)\./gm)].map((match) => Number(match[1]))
  sections.forEach((value, index) => {
    if (value !== index + 1) {
      fail(where, `章节编号不连续：应从 1 起逐个递增，实际 ${sections.join(', ')}`)
      return
    }
  })

  for (const other of TYPES) {
    if (other === parsed.type) continue
    if (!text.includes(`${parsed.name}-${other}.md`) && !text.includes(`${expectedName}-${other}.md`)) {
      fail(where, `未链接同需求的「${other}」`)
    }
  }

  for (const match of text.matchAll(/\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/g)) {
    if (!existsSync(resolve(join(REQ_DIR, dirName), decodeURIComponent(match[1])))) fail(where, `断链 -> ${match[1]}`)
  }

  // 引用本 checkout 不存在的规范/规划编号时，同一行要有可复算出处（AGENTS.md「文档纪律」）。
  lines.forEach((line, index) => {
    if (!/\b(?:STD|ARC)-\d{2}\b|\bADR-\d+\b/.test(line)) return
    if (/git|ceb3edb|历史|清理|不存在|不入库|\.md/.test(line)) return
    fail(where, `第 ${index + 1} 行引用了本 checkout 不存在的规范/规划编号，请写明出处（git 提交 / 历史规划 / 已清理）或链接到现存文件`)
  })

  return { text, lines, file, parsed }
}

function externalIdsFor(dirName) {
  const num = dirName.slice(0, 4)
  const ids = new Set()
  for (const entry of EXTERNAL_IDS) {
    if (entry.req !== num) continue
    const sourcePath = join(ROOT, entry.source)
    if (!existsSync(sourcePath)) {
      fail(`scripts/check-five-piece.mjs`, `${entry.req} 登记的跨文档来源不存在：${entry.source}`)
      continue
    }
    const sourceDefined = definitionsIn(readFileSync(sourcePath, 'utf8').split(/\r?\n/))
    for (const id of entry.ids) {
      if (!sourceDefined.has(id)) {
        fail(`scripts/check-five-piece.mjs`, `${entry.source} 并未定义 ${entry.req} 豁免的 ${id}，豁免登记已过期`)
        continue
      }
      ids.add(id)
    }
  }
  return ids
}

function checkIdClosure(dirName, docs) {
  const defined = new Set(externalIdsFor(dirName))
  for (const doc of docs) for (const id of definitionsIn(doc.lines)) defined.add(id)
  for (const doc of docs) {
    expandRanges(doc.lines.join('\n'))
      .split('\n')
      .forEach((line, index) => {
        if (/\b1\d{3}\b/.test(line)) return
        for (const match of line.matchAll(new RegExp(`(?:^|[^\\w-])(${ID})`, 'g'))) {
          if (!defined.has(match[1])) {
            fail(`${dirName}/${doc.file}`, `${match[1]} 无定义处（第 ${index + 1} 行；引用他需求编号请写成 10xx ${match[1]}）`)
          }
        }
      })
  }
}

function checkIndexLinks() {
  for (const file of ['README.md', 'REQUIREMENTS.md']) {
    const indexPath = join(DOCS_DIR, file)
    if (!existsSync(indexPath)) continue
    const text = readFileSync(indexPath, 'utf8')
    for (const match of text.matchAll(/\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/g)) {
      if (!existsSync(resolve(DOCS_DIR, decodeURIComponent(match[1])))) fail(`docs/${file}`, `断链 -> ${match[1]}`)
    }
    const counts = new Map()
    for (const match of text.matchAll(/02-需求\/(1\d{3})-[^\s)|]*\/([^\s)|]*-)?(需求清单|方案评估|实施方案|方案验收|前端对接文档)/g)) {
      counts.set(`${match[1]}/${match[3]}`, (counts.get(`${match[1]}/${match[3]}`) ?? 0) + 1)
    }
    for (const [key, count] of counts) {
      if (count > 2) fail(`docs/${file}`, `${key} 被链接 ${count} 次，疑似索引重复登记`)
    }
  }
}

const dirs = isDir(REQ_DIR) ? readdirSync(REQ_DIR).filter((name) => isDir(join(REQ_DIR, name))) : []
if (!dirs.length) {
  console.error(`五件套检查失败：${REQ_DIR} 下没有需求目录`)
  process.exit(1)
}

for (const dirName of dirs) {
  const split = dirName.indexOf('-')
  const expectedNum = dirName.slice(0, split)
  const expectedName = dirName.slice(split + 1)
  const files = readdirSync(join(REQ_DIR, dirName)).filter((name) => name.endsWith('.md'))
  const docs = []
  for (const file of files) {
    const doc = checkDocument(file, dirName, expectedNum, expectedName)
    if (doc) docs.push(doc)
  }
  const present = new Set(docs.map((doc) => doc.parsed.type))
  for (const type of TYPES) if (!present.has(type)) fail(dirName, `缺少「${type}」`)
  if (files.length !== TYPES.length) fail(dirName, `应有 5 份 Markdown，实际 ${files.length} 份`)
  checkIdClosure(dirName, docs)
}

checkIndexLinks()

if (problems.length) {
  console.error(`五件套检查失败（${dirs.length} 个需求目录，${problems.length} 项问题）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}

console.log(
  `五件套检查通过：${dirs.length} 个需求目录 × 5 份文档——命名、H1、文档头、章节序、`
    + `五路互链、编号闭环、相对链接与历史规划引用溯源均无问题。`,
)
