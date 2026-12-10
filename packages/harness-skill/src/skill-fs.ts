import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'

/**
 * 1093 I-03：磁盘技能包的文件面。
 *
 * 形状（对齐 DSH `packages/skill/skill-filesystem`）：
 * - 目录包：`<root>/<name>/SKILL.md` + 可选附属资源；
 * - 扁平 Markdown：`<root>/<name>.md`（没有附属目录）。
 *
 * frontmatter 只做 `<key>: <value>` 的最小解析，**不引入 YAML 依赖**；键集合封闭，
 * 未知键直接报可读错误（fail closed），避免第三方字段被静默忽略后产生「看起来生效」的假象。
 * 正文装载设 128 KiB 上限：技能是给模型读的指令，不是数据文件；超限由调用方转成
 * `SKILL_BODY_TOO_LARGE`。
 */

export const SKILL_ROOT_NAMES = ['project', 'custom', 'user'] as const
export type SkillRootName = (typeof SKILL_ROOT_NAMES)[number]
export type SkillPackageSource = 'builtin' | SkillRootName

/**
 * frontmatter 闭集。内置文档的七个键（kind/id/name/tool/acceptsReference/maxCount/
 * agentCallable）必须保留；`description` 与 `version` 只增，供目录包描述自己。
 * 新增键必须同批更新本常量与 `scripts/lib/ai-doc-checks.mjs` 的检查。
 */
export const SKILL_FRONTMATTER_KEYS = [
  'kind',
  'id',
  'name',
  'description',
  'tool',
  'acceptsReference',
  'maxCount',
  'agentCallable',
  'version',
] as const

export type SkillFrontmatterKey = (typeof SKILL_FRONTMATTER_KEYS)[number]

export interface SkillFrontmatter {
  kind?: string
  id?: string
  name?: string
  description?: string
  tool?: string
  acceptsReference?: boolean
  maxCount?: number
  agentCallable?: boolean
  version?: string
}

/** 单个技能正文的上限（字节，UTF-8）。 */
export const SKILL_BODY_MAX_BYTES = 128 * 1024

export type SkillFsErrorCode =
  | 'SKILL_NOT_FOUND'
  | 'SKILL_BODY_TOO_LARGE'
  | 'SKILL_FRONTMATTER_INVALID'
  | 'SKILL_DISABLED'
  | 'SKILL_TRUST_REQUIRED'

export class SkillFsError extends Error {
  readonly code: SkillFsErrorCode

  constructor(code: SkillFsErrorCode, message: string) {
    super(message)
    this.name = 'SkillFsError'
    this.code = code
  }
}

export interface SkillPackageRecord {
  /** 稳定技能 id（frontmatter.id 优先，缺省取目录名/文件名） */
  id: string
  name: string
  description: string
  /** 磁盘包只来自三类根；builtin 由 provider 的声明面单独合成 */
  source: SkillRootName
  /** 包根路径：目录包为目录，扁平包为 Markdown 文件 */
  path: string
  /** 正文入口：目录包为 `SKILL.md`，扁平包为文件名 */
  entryPath: string
  directory: boolean
  executable: boolean
  /** 内容哈希：包内文件按相对路径排序后逐文件哈希再汇总（不含 mtime） */
  hash: string
  /** 包内文件相对路径（目录包；扁平包为空） */
  resources: string[]
  frontmatter: SkillFrontmatter
  /** frontmatter/形状错误；非空时列表仍可见但不可装载 */
  error?: string
}

export interface ParsedSkillMarkdown {
  frontmatter: SkillFrontmatter
  body: string
}

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const EXECUTABLE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.py',
  '.rb',
  '.sh',
  '.bash',
  '.zsh',
  '.ps1',
  '.bat',
  '.cmd',
  '.exe',
  '.dll',
  '.node',
  '.wasm',
  '.jar',
  '.so',
  '.dylib',
])

/** 解析技能 Markdown：返回 frontmatter 与正文；未知键/类型错误抛可读错误。 */
export function parseSkillMarkdown(text: string): ParsedSkillMarkdown {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized)
  if (!match) {
    throw new SkillFsError('SKILL_FRONTMATTER_INVALID', '缺少 frontmatter（文件必须以 --- 开头并以 --- 结束）')
  }
  const frontmatter: SkillFrontmatter = {}
  const seen = new Set<string>()
  const lines = match[1]!.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index]!
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf(':')
    if (separator <= 0) {
      throw new SkillFsError('SKILL_FRONTMATTER_INVALID', `frontmatter 第 ${index + 2} 行不是 key: value`)
    }
    const key = line.slice(0, separator).trim()
    if (!(SKILL_FRONTMATTER_KEYS as readonly string[]).includes(key)) {
      throw new SkillFsError(
        'SKILL_FRONTMATTER_INVALID',
        `未知 frontmatter 键 ${key}；允许：${SKILL_FRONTMATTER_KEYS.join(', ')}`,
      )
    }
    if (seen.has(key)) {
      throw new SkillFsError('SKILL_FRONTMATTER_INVALID', `frontmatter 键 ${key} 重复`)
    }
    seen.add(key)
    const value = parseFrontmatterValue(line.slice(separator + 1).trim())
    assignFrontmatter(frontmatter, key as SkillFrontmatterKey, value)
  }
  validateFrontmatter(frontmatter)
  return {
    frontmatter,
    body: normalized.slice(match[0].length).replace(/^\n/, ''),
  }
}

/**
 * 入口本身是否为符号链接。
 *
 * `readdirSync({withFileTypes})` 只报**根级**条目的链接位；目录包里的 `SKILL.md` 被换成
 * 指向根外的链接时，`existsSync`/`readFileSync` 仍会跟随，而 `packageFiles()` 又会把它
 * 当作链接跳过——哈希与可执行面看不到入口，信任面却放行根外正文。故在扫描与读取两处
 * 都用 `lstat` 复核入口，链接一律拒绝。
 */
function isSymlinkEntry(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

/** 装载正文；正文按 UTF-8 字节计，超过 `SKILL_BODY_MAX_BYTES` 抛错。 */
export function readSkillBody(record: Pick<SkillPackageRecord, 'entryPath' | 'error'>): string {
  if (record.error) throw new SkillFsError('SKILL_FRONTMATTER_INVALID', record.error)
  if (isSymlinkEntry(record.entryPath)) {
    throw new SkillFsError('SKILL_NOT_FOUND', `技能入口是符号链接，已拒绝：${record.entryPath}`)
  }
  let text: string
  try {
    text = readFileSync(record.entryPath, 'utf8')
  } catch {
    throw new SkillFsError('SKILL_NOT_FOUND', `技能入口不存在：${record.entryPath}`)
  }
  const parsed = parseSkillMarkdown(text)
  const bytes = Buffer.byteLength(parsed.body, 'utf8')
  if (bytes > SKILL_BODY_MAX_BYTES) {
    throw new SkillFsError(
      'SKILL_BODY_TOO_LARGE',
      `技能正文 ${bytes} 字节，超过上限 ${SKILL_BODY_MAX_BYTES} 字节`,
    )
  }
  return parsed.body
}

/**
 * 扫描一个根：目录包 + 根级扁平 Markdown。符号链接跳过（不跟随到根外）；
 * 根不存在返回空列表，不把「尚未放技能」当错误。
 */
export function scanSkillRoot(source: SkillRootName, rootPath: string): SkillPackageRecord[] {
  const root = resolve(rootPath)
  if (!existsSync(root)) return []
  const records: SkillPackageRecord[] = []
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.isSymbolicLink()) continue
    const absolute = join(root, entry.name)
    if (entry.isDirectory()) {
      const entryPath = join(absolute, 'SKILL.md')
      // 断链的入口也要进记录（由 readSkillPackage 标错），不能静默当作「没放技能」。
      if (!existsSync(entryPath) && !isSymlinkEntry(entryPath)) continue
      records.push(readSkillPackage(source, absolute, entryPath, true, entry.name))
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && entry.name.toLowerCase() !== 'skill.md') {
      records.push(readSkillPackage(source, absolute, absolute, false, basename(entry.name, extname(entry.name))))
    }
  }
  return records.sort((left, right) => left.id.localeCompare(right.id))
}

/** 目录包/扁平包的统一读取：先解析 frontmatter，再算资源面、可执行面与内容哈希。 */
function readSkillPackage(
  source: SkillRootName,
  path: string,
  entryPath: string,
  directory: boolean,
  fallbackId: string,
): SkillPackageRecord {
  let frontmatter: SkillFrontmatter = {}
  let error: string | undefined
  if (isSymlinkEntry(entryPath)) {
    // 与 readSkillBody 同口径：入口链接一律不可装载，正文永不跟随到包外。
    error = `技能入口不得是符号链接：${entryPath}`
  } else {
    try {
      frontmatter = parseSkillMarkdown(readFileSync(entryPath, 'utf8')).frontmatter
    } catch (cause) {
      error = cause instanceof Error ? cause.message : '技能 frontmatter 不合法'
    }
  }
  const id = frontmatter.id ?? fallbackId
  if (!ID_PATTERN.test(id)) {
    error ??= `技能 id 不合法：${id}`
  }
  const name = frontmatter.name ?? id
  if (!frontmatter.name) error ??= 'frontmatter 缺少 name'
  const files = directory ? packageFiles(path) : [entryPath]
  const resources = directory
    ? files.map((file) => relative(path, file).split(sep).join('/')).filter((file) => file !== 'SKILL.md')
    : []
  return {
    id,
    name,
    description: frontmatter.description ?? '',
    source,
    path,
    entryPath,
    directory,
    executable: files.some((file) => isExecutableFile(file)),
    hash: contentHashOf(files, directory ? path : dirname(path)),
    resources,
    frontmatter,
    ...(error ? { error } : {}),
  }
}

/** 递归收集包内文件；跳过符号链接、隐藏文件与 node_modules。 */
function packageFiles(directory: string): string[] {
  const files: string[] = []
  const walk = (current: string) => {
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.isSymbolicLink()) continue
      const absolute = join(current, entry.name)
      if (entry.isDirectory()) walk(absolute)
      else if (entry.isFile()) files.push(absolute)
    }
  }
  walk(directory)
  return files.sort((left, right) => left.localeCompare(right))
}

/**
 * 内容哈希口径：对排序后的 `相对路径 + 文件字节` 逐文件 SHA-256，再对清单做一次 SHA-256。
 * 只覆盖包内容（文件路径与字节），不含 mtime；同包同版本重复启用时据此免二次确认。
 */
function contentHashOf(files: readonly string[], base: string): string {
  const manifest = files
    .map((file) => relative(base, file).split(sep).join('/'))
    .map((relativePath, index) => {
      const digest = createHash('sha256').update(readFileSync(files[index]!)).digest('hex')
      return `${relativePath}:${digest}`
    })
    .sort()
    .join('\n')
  return createHash('sha256').update(manifest).digest('hex')
}

function isExecutableFile(file: string): boolean {
  const extension = extname(file).toLowerCase()
  if (EXECUTABLE_EXTENSIONS.has(extension)) return true
  let descriptor: number | undefined
  try {
    if ((statSync(file).mode & 0o111) !== 0) return true
    const head = Buffer.alloc(2)
    descriptor = openSync(file, 'r')
    const read = readSync(descriptor, head, 0, head.length, 0)
    return read === 2 && head[0] === 0x23 && head[1] === 0x21 // `#!`
  } catch {
    return false
  } finally {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor)
      } catch {
        // 读取失败已按不可执行处理
      }
    }
  }
}

function parseFrontmatterValue(raw: string): string | number | boolean {
  if (!raw) return ''
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1)
  }
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (/^-?\d+$/.test(raw)) return Number(raw)
  return raw
}

function assignFrontmatter(
  frontmatter: SkillFrontmatter,
  key: SkillFrontmatterKey,
  value: string | number | boolean,
): void {
  switch (key) {
    case 'kind':
    case 'id':
    case 'name':
    case 'description':
    case 'tool':
    case 'version':
      if (typeof value !== 'string') throw new SkillFsError('SKILL_FRONTMATTER_INVALID', `${key} 必须是字符串`)
      frontmatter[key] = value
      return
    case 'acceptsReference':
    case 'agentCallable':
      if (typeof value !== 'boolean') throw new SkillFsError('SKILL_FRONTMATTER_INVALID', `${key} 必须是布尔值`)
      frontmatter[key] = value
      return
    case 'maxCount':
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'maxCount 必须是整数')
      }
      frontmatter.maxCount = value
      return
  }
}

function validateFrontmatter(frontmatter: SkillFrontmatter): void {
  if (frontmatter.kind !== undefined && frontmatter.kind !== 'skill') {
    throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'kind 必须是 skill')
  }
  if (frontmatter.id !== undefined && !ID_PATTERN.test(frontmatter.id)) {
    throw new SkillFsError('SKILL_FRONTMATTER_INVALID', `id 不合法：${frontmatter.id}`)
  }
  if (frontmatter.name !== undefined && !frontmatter.name.trim()) {
    throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'name 不能为空')
  }
}
