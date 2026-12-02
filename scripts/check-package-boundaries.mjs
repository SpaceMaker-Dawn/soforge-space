#!/usr/bin/env node
/**
 * 包边界检查（1068 I-02；B12 扩展客户端分层判据）。
 *
 * 规则：
 * 1. packages/* 不得 import electron；
 * 2. 包之间不得深路径引用（@soforge/<pkg>/<sub>，package.json 除外）；
 * 3. 每个包必须有 @soforge/ 前缀、private、type=module，且入口文件存在；
 * 4. core（客户端形态无关核心）不得引用 apps/*、host/* 或任何
 *    @desktop/* 别名——UI 形态层不得影响工程执行（DSH 原则，1068 B12）；
 * 5. host/src 不得引用 core 或渲染层（宿主与客户端只经协议交互）；
 * 6. harness-protocol 不得从 harness-domain 做**值导入**（1087 I-06）：协议只保留
 *    IPC/工作区 DTO 的 type-only 边，词表归 domain，协议不再充当全局词表桶。
 *
 * 退出码：0 通过；1 存在违规；2 运行错误。
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const PACKAGES_DIR = join(ROOT, 'packages')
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

function checkSource(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(ROOT, file)
  if (/['"]electron['"]/.test(text)) {
    violations.push(`${rel}: 引用 electron（能力包必须经端口访问系统能力）`)
  }
  const deep = /['"](@spaceforge\/[a-z0-9-]+)\/([^'"]+)['"]/g
  let match
  while ((match = deep.exec(text)) !== null) {
    if (match[2] === 'package.json') continue
    violations.push(`${rel}: 深路径引用 ${match[1]}/${match[2]}（只允许包入口）`)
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
  const valueImport = /import\s+(?!type\b)[^'"]*?from\s+['"]@spaceforge\/harness-domain['"]/g
  let match
  while ((match = valueImport.exec(text)) !== null) {
    violations.push(`${rel}: 从 harness-domain 值导入（协议对 domain 只允许 import type，1087 I-06）`)
  }
  const valueExport = /export\s+(?!type\b)[^'"]*?from\s+['"]@spaceforge\/harness-domain['"]/g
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

for (const name of readdirSync(PACKAGES_DIR)) {
  const dir = join(PACKAGES_DIR, name)
  if (!statSync(dir).isDirectory()) continue
  checkPackage(dir)
  walk(dir, checkSource)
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

console.log('包边界检查通过：packages/* 无 electron 引用、无深路径引用；core 自包含；host 不引用客户端层；协议对 domain 零值导入。')
