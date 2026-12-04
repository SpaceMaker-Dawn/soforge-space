#!/usr/bin/env node
/**
 * 包边界检查（1068 I-02；B12 扩展客户端分层判据）。
 *
 * 规则：
 * 1. packages/* 与 ui/* 不得 import electron；
 * 2. 包之间不得深路径引用（`@soforge/<pkg>/<sub>`，更名前的 `@spaceforge/<pkg>/<sub>` 同样计；
 *    包在自身 `exports` 中公开的子路径除外——如 styles.css、manifest 与 1090 I-03 的 harness-agent/presets）；
 * 3. 每个包必须有 @soforge/ 前缀与 `type: module`，且入口文件存在；`@soforge/harness-*` 另须
 *    `private: true`（Q-01：`ui/react-ui` 是待发布组件库，不受私有约束）；
 * 4. core（客户端形态无关核心）不得引用 apps/*、host/* 或任何
 *    @desktop/* 别名——UI 形态层不得影响工程执行（DSH 原则，1068 B12）；
 * 5. host/src 不得引用 core 或渲染层（宿主与客户端只经协议交互）；
 * 6. harness-protocol 不得从 harness-domain 做**值导入**（1087 I-06）：协议只保留
 *    IPC/工作区 DTO 的 type-only 边，词表归 domain，协议不再充当全局词表桶。
 *
 * 退出码：0 通过；1 存在违规；2 运行错误。
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, relative, basename } from 'node:path'

const ROOT = process.cwd()
const PACKAGES_DIR = join(ROOT, 'packages')
const UI_DIR = join(ROOT, 'ui')
const CORE_DIR = join(ROOT, 'core')
const HOST_SRC_DIR = join(ROOT, 'host', 'src')
const SOURCE_EXT = /\.(ts|tsx|js|mjs|cjs)$/
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite'])

const violations = []

function walk(dir, visitor) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      walk(full, visitor)
    } else if (SOURCE_EXT.test(name)) {
      visitor(full)
    }
  }
}

/**
 * 顶层包目录：`packages/*` 是能力包，`ui/*` 是跨形态复用的展示库；两者同样受 electron
 * 与深路径判据约束。`packages/react-ui` 迁移到 `ui/react-ui` 后不再有分组空壳目录。
 */
function packageDirs(dir) {
  const found = []
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const full = join(dir, name)
    if (!statSync(full).isDirectory()) continue
    found.push(full)
  }
  return found
}

function checkSource(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  if (/['"]electron['"]/.test(text)) {
    violations.push(`${rel}: 引用 electron（能力包必须经端口访问系统能力）`)
  }
  // 允许包在 exports 里显式公开的子路径（样式入口与 manifest），其余子路径视为伸进内部。
  const deep = /['"]@(soforge|spaceforge)\/([a-z0-9-]+)\/([^'"]+)['"]/g
  let match
  while ((match = deep.exec(text)) !== null) {
    if (isPublicSubpath(match[2], match[3])) continue
    violations.push(`${rel}: 深路径引用 @${match[1]}/${match[2]}/${match[3]}（只允许包入口）`)
  }
}

/**
 * 1068 I-02 的原文口径是「包在 `exports` 中公开的子路径除外」，早先实现把例外硬编码成一张名字表
 * （styles.css / theme.css / package.json），新增合法公开子路径只能改门禁。
 * 1090 I-03 起改为读包自己的 `exports` 声明（`@soforge/harness-agent/presets` 即由此放行），
 * 硬编码表保留为兜底；`type` 条件分支里的子键也算公开（同一子路径）。
 */
const PUBLIC_SUBPATHS = new Set(['package.json', 'styles.css', 'theme.css'])
function declaredSubpaths(manifest) {
  const found = new Set(PUBLIC_SUBPATHS)
  const exportsMap = manifest?.exports
  if (exportsMap && typeof exportsMap === 'object') {
    for (const key of Object.keys(exportsMap)) {
      if (key.startsWith('./')) found.add(key.slice(2))
    }
  }
  return found
}

const PUBLIC_EXPORTS = new Map()
function isPublicSubpath(pkgName, subpath) {
  const allowed = PUBLIC_EXPORTS.get(pkgName)
  if (!allowed) return PUBLIC_SUBPATHS.has(subpath)
  return allowed.has(subpath)
}

/** 扫描前先收集各包自己声明的公开子路径（`exports` 键），避免依赖目录遍历顺序。 */
function collectPublicExports() {
  for (const rootDir of [PACKAGES_DIR, UI_DIR]) {
    if (!existsSync(rootDir)) continue
    for (const dir of packageDirs(rootDir)) {
      const manifestPath = join(dir, 'package.json')
      if (!existsSync(manifestPath)) continue
      let manifest
      try {
        manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      } catch {
        continue
      }
      const allowed = declaredSubpaths(manifest)
      for (const name of new Set([basename(dir), String(manifest.name ?? '').replace(/^@[^/]+\//, '')])) {
        if (name) PUBLIC_EXPORTS.set(name, allowed)
      }
    }
  }
}

/** 客户端核心自包含：不得引用桌面投影别名、apps/*、host/*。 */
function checkClientCoreSource(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  if (/['"]@desktop\//.test(text) || /['"]@\//.test(text)) {
    violations.push(`${rel}: 引用桌面/渲染层别名（客户端核心不得依赖 UI 投影，B12）`)
  }
  if (/['"](apps|host)\//.test(text) || /['"]\.\.\/\.\.\/(apps|host)\//.test(text)) {
    violations.push(`${rel}: 引用 apps/* 或 host/*（客户端核心只依赖 packages 与自身）`)
  }
}

/** 宿主与客户端分离：宿主不得引用客户端核心或渲染层。 */
function checkHostSource(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  if (/['"]@desktop\//.test(text) || /['"]@\//.test(text) || /['"](apps|core)\//.test(text)) {
    violations.push(`${rel}: 引用桌面别名或 apps/core（宿主与客户端只经协议交互，B13）`)
  }
  if (/['"]@core[/'"]/.test(text)) {
    violations.push(`${rel}: 引用 core（宿主与客户端只经协议交互，B13）`)
  }
  if (/['"][^'"]*renderer\//.test(text)) {
    violations.push(`${rel}: 引用渲染层（宿主不得依赖任何 UI 形态层）`)
  }
}

/** 协议层只消费 domain 的类型，不做值导入（1087 I-06：协议不再充当全局词表桶）。 */
function checkProtocolSource(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  const valueImport = /import\s+(?!type\b)[^'"]*?from\s+['"]@(?:soforge|spaceforge)\/harness-domain['"]/g
  let match
  while ((match = valueImport.exec(text)) !== null) {
    violations.push(`${rel}: 从 harness-domain 值导入（协议对 domain 只允许 import type，1087 I-06）`)
  }
  const valueExport = /export\s+(?!type\b)[^'"]*?from\s+['"]@(?:soforge|spaceforge)\/harness-domain['"]/g
  while ((match = valueExport.exec(text)) !== null) {
    violations.push(`${rel}: 从 harness-domain 值再导出（协议对 domain 只允许 type-only，1087 I-06）`)
  }
}

function checkPackage(dir) {
  const manifestPath = join(dir, 'package.json')
  if (!existsSync(manifestPath)) {
    violations.push(`${relative(ROOT, dir)}: 缺少 package.json`)
    return
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const rel = relative(ROOT, dir)
  if (!String(manifest.name ?? '').startsWith('@soforge/')) {
    violations.push(`${rel}: name 必须使用 @soforge/ 前缀`)
  }
  // Q-01：Harness 能力包全部私有；react-ui 是待发布组件库，不受此条约束。
  if (String(manifest.name ?? '').startsWith('@soforge/harness-') && manifest.private !== true) {
    violations.push(`${rel}: Harness 包必须声明 "private": true（Q-01）`)
  }
  if (manifest.type !== 'module') {
    violations.push(`${rel}: 必须声明 "type": "module"`)
  }
  const entry = manifest.main ?? manifest.exports?.['.']?.import
  if (typeof entry !== 'string' || !existsSync(join(dir, entry))) {
    violations.push(`${rel}: 入口文件不存在（main/exports["."].import）`)
  }
}

if (!existsSync(PACKAGES_DIR)) {
  console.error('未找到 packages/ 目录')
  process.exit(2)
}

collectPublicExports()

for (const dir of [PACKAGES_DIR, UI_DIR]) {
  if (!existsSync(dir)) continue
  for (const pkg of packageDirs(dir)) {
    checkPackage(pkg)
    walk(pkg, checkSource)
  }
}

const PROTOCOL_SRC_DIR = join(ROOT, 'packages', 'harness-protocol', 'src')
if (existsSync(PROTOCOL_SRC_DIR)) {
  walk(PROTOCOL_SRC_DIR, checkProtocolSource)
}

if (existsSync(CORE_DIR)) {
  walk(CORE_DIR, checkClientCoreSource)
}

if (existsSync(HOST_SRC_DIR)) {
  walk(HOST_SRC_DIR, checkHostSource)
}

if (violations.length > 0) {
  console.error(`包边界检查失败（${violations.length} 项）：`)
  for (const item of violations) console.error(`  - ${item}`)
  process.exit(1)
}

console.log('包边界检查通过：packages/* 与 ui/* 无 electron 引用、无未公开深路径引用（例外=包自己在 exports 声明的子路径）；core 自包含；host 不引用客户端层；协议对 domain 零值导入。')
