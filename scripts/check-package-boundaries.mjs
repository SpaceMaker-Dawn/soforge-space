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
 *    IPC/工作区 DTO 的 type-only 边，词表归 domain，协议不再充当全局词表桶；
 * 7. 五层依赖矩阵（1092 I-08）：mode 零出边；infra（core/protocol/llm）只允许
 *    protocol→domain 的 `import type`；全图 Kahn 环检测；其余包按允许矩阵与秩判定
 *    （rank(from) <= rank(to) 即违规，同秩也算）；
 * 8. 工作流模板隔离（1092 I-08）：apps/desktop/src/renderer 与 core 不得直接导入
 *    qwen-image-2.1 模板 JSON，也不得硬编码其模板 id 字符串。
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
const RENDERER_DIR = join(ROOT, 'apps', 'desktop', 'src', 'renderer')
const SOURCE_EXT = /\.(ts|tsx|js|mjs|cjs)$/
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite'])

const MODE_PKG = '@soforge/harness-mode'
const DOMAIN_PKG = '@soforge/harness-domain'
const TOOL_PKG = '@soforge/harness-tool'
const SKILL_PKG = '@soforge/harness-skill'
const WORKFLOW_PKG = '@soforge/harness-workflow'
const AGENT_PKG = '@soforge/harness-agent'
const RUNTIME_PKG = '@soforge/harness-runtime'
const INFRA_PACKAGES = new Set(['@soforge/harness-core', '@soforge/harness-protocol', '@soforge/harness-llm'])
/** 五层 + domain/runtime 的秩；合法依赖从高秩指向低秩（rank(from) > rank(to)）。 */
const LAYER_RANKS = new Map([
  [MODE_PKG, 1],
  [DOMAIN_PKG, 2],
  [TOOL_PKG, 3],
  [SKILL_PKG, 4],
  [WORKFLOW_PKG, 5],
  [AGENT_PKG, 6],
  [RUNTIME_PKG, 7],
])
/** 五层允许矩阵（不含业务包→infra 的通用边，见规则 7 注释）。 */
const ALLOWED_LAYER_EDGES = new Map([
  [AGENT_PKG, new Set([MODE_PKG, SKILL_PKG, TOOL_PKG])],
  [DOMAIN_PKG, new Set([MODE_PKG])],
  [SKILL_PKG, new Set([TOOL_PKG])],
  [WORKFLOW_PKG, new Set([DOMAIN_PKG, SKILL_PKG, TOOL_PKG])],
  [RUNTIME_PKG, new Set([DOMAIN_PKG, SKILL_PKG, TOOL_PKG, WORKFLOW_PKG])],
])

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

/** 规则 7/8 的源码解析只需语句级 import/export 边，先去掉注释避免文档示例误命中。 */
function stripSourceComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

/**
 * 提取 import/export…from 与副作用 import。类型边只认语句级 `import type`/`export type`；
 * 内联 `{ type X }` 不算 type-only（1092 I-08 明确口径）。
 */
function collectPackageImports(text) {
  const cleaned = stripSourceComments(text)
  const statements = []
  const fromRe = /(?:^|\n)[ \t]*(import|export)\s+([\w\s{},*$]+?)\s+from\s*(['"])([^'"]+)\3/g
  let match
  while ((match = fromRe.exec(cleaned)) !== null) {
    const clause = match[2].trim()
    statements.push({
      kind: match[1],
      typeOnly: /^type\b/.test(clause),
      specifier: match[4],
    })
  }
  const sideEffectRe = /(?:^|\n)[ \t]*import\s*(['"])([^'"]+)\1/g
  while ((match = sideEffectRe.exec(cleaned)) !== null) {
    statements.push({ kind: 'import', typeOnly: false, specifier: match[2] })
  }
  return statements
}

function collectPackageManifests() {
  const packages = new Map()
  for (const dir of packageDirs(PACKAGES_DIR)) {
    const manifestPath = join(dir, 'package.json')
    if (!existsSync(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const name = String(manifest.name ?? '')
    if (!name) continue
    packages.set(name, dir)
  }
  return packages
}

function packageNameOfSpecifier(specifier, packageNames) {
  for (const name of packageNames) {
    if (specifier === name || specifier.startsWith(`${name}/`)) return name
  }
  return null
}

/** 收集 packages/<pkg>/src 下的包间依赖边（含类型边）。 */
function collectLayerEdges(packages) {
  const names = [...packages.keys()]
  const edges = []
  for (const [name, dir] of packages) {
    const srcDir = join(dir, 'src')
    if (!existsSync(srcDir)) continue
    walk(srcDir, (file) => {
      if (!/\.(ts|tsx|mjs)$/.test(file)) return
      for (const statement of collectPackageImports(readFileSync(file, 'utf8'))) {
        const to = packageNameOfSpecifier(statement.specifier, names)
        if (!to || to === name) continue
        edges.push({
          from: name,
          to,
          file: relative(ROOT, file),
          kind: statement.kind,
          typeOnly: statement.typeOnly,
        })
      }
    })
  }
  return edges
}

/** Kahn 缩点后若仍有剩余节点，再在剩余子图上找一条实际环路径用于报错。 */
function findCyclePath(names, edges) {
  const adjacency = new Map(names.map((name) => [name, new Set()]))
  const indegree = new Map(names.map((name) => [name, 0]))
  for (const { from, to } of edges) {
    if (from === to) continue
    if (adjacency.get(from).has(to)) continue
    adjacency.get(from).add(to)
    indegree.set(to, indegree.get(to) + 1)
  }
  const remaining = new Set(names)
  const queue = names.filter((name) => indegree.get(name) === 0)
  while (queue.length > 0) {
    const name = queue.shift()
    remaining.delete(name)
    for (const next of adjacency.get(name)) {
      const nextIndegree = indegree.get(next) - 1
      indegree.set(next, nextIndegree)
      if (nextIndegree === 0) queue.push(next)
    }
  }
  if (remaining.size === 0) return null

  const state = new Map()
  const stack = []
  const visit = (name) => {
    state.set(name, 1)
    stack.push(name)
    for (const next of [...adjacency.get(name)].sort()) {
      if (!remaining.has(next)) continue
      const nextState = state.get(next) ?? 0
      if (nextState === 1) {
        const start = stack.indexOf(next)
        return [...stack.slice(start), next]
      }
      if (nextState === 0) {
        const found = visit(next)
        if (found) return found
      }
    }
    stack.pop()
    state.set(name, 2)
    return null
  }
  for (const name of [...remaining].sort()) {
    if ((state.get(name) ?? 0) === 0) {
      const found = visit(name)
      if (found) return found
    }
  }
  return [...remaining].sort()
}

/** 规则 7：mode 零出边、infra 白名单、全图环、允许矩阵与秩。 */
function checkLayerGraph() {
  const packages = collectPackageManifests()
  const names = [...packages.keys()]
  const edges = collectLayerEdges(packages)

  for (const edge of edges) {
    if (edge.from === MODE_PKG) {
      violations.push(`${edge.file}: harness-mode 必须零出边，发现 → ${edge.to}（1092 I-08）`)
    }
  }

  for (const edge of edges) {
    if (!INFRA_PACKAGES.has(edge.from)) continue
    if (edge.from === '@soforge/harness-protocol' && edge.to === DOMAIN_PKG) {
      if (edge.kind !== 'import' || !edge.typeOnly) {
        violations.push(`${edge.file}: harness-protocol → harness-domain 只允许 import type（内联 { type X } 不计，1092 I-08）`)
      }
      continue
    }
    violations.push(`${edge.file}: 基础设施包 ${edge.from} 的出边只允许 protocol→domain 的 import type，发现 → ${edge.to}（1092 I-08）`)
  }

  const cycle = findCyclePath(names, edges)
  if (cycle) {
    violations.push(`包依赖图存在环：${cycle.join(' → ')}（1092 I-08）`)
  }

  for (const edge of edges) {
    const fromRank = LAYER_RANKS.get(edge.from)
    const toRank = LAYER_RANKS.get(edge.to)
    if (fromRank === undefined || toRank === undefined) continue
    const allowed = ALLOWED_LAYER_EDGES.get(edge.from)
    if (!allowed?.has(edge.to)) {
      violations.push(`${edge.file}: 非法依赖边 ${edge.from} → ${edge.to}（五层允许矩阵，1092 I-08）`)
    }
    if (fromRank <= toRank) {
      violations.push(`${edge.file}: 依赖方向违规 ${edge.from}(${fromRank}) → ${edge.to}(${toRank})：rank(from) <= rank(to)（1092 I-08）`)
    }
  }
}

/** 规则 8：渲染层与 core 不得直连 qwen-image-2.1 模板 JSON 或硬编码模板 id。 */
function checkTemplateIsolation(file) {
  const text = stripSourceComments(readFileSync(file, 'utf8'))
  const rel = relative(ROOT, file)
  const reported = new Set()
  const moduleRe = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g
  let match
  while ((match = moduleRe.exec(text)) !== null) {
    const specifier = match[2]
    if (!specifier.includes('qwen-image-2.1') || !specifier.endsWith('.json')) continue
    const message = `${rel}: 直接导入 qwen-image-2.1 工作流模板 JSON（渲染层与 core 只能经 @soforge/harness-workflow，1092 I-08）`
    if (reported.has(message)) continue
    reported.add(message)
    violations.push(message)
  }
  const constantRe = /(['"`])([^'"`\n]*qwen-image-2\.1-(?:t2i|edit|character)[^'"`\n]*)\1/g
  while ((match = constantRe.exec(text)) !== null) {
    const message = `${rel}: 硬编码 qwen-image-2.1 模板 id "${match[2]}"（渲染层与 core 只能经 @soforge/harness-workflow，1092 I-08）`
    if (reported.has(message)) continue
    reported.add(message)
    violations.push(message)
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

checkLayerGraph()

if (existsSync(RENDERER_DIR)) {
  walk(RENDERER_DIR, checkTemplateIsolation)
}
if (existsSync(CORE_DIR)) {
  walk(CORE_DIR, checkTemplateIsolation)
}

if (violations.length > 0) {
  console.error(`包边界检查失败（${violations.length} 项）：`)
  for (const item of violations) console.error(`  - ${item}`)
  process.exit(1)
}

console.log('包边界检查通过：packages/* 与 ui/* 无 electron 引用、无未公开深路径引用（例外=包自己在 exports 声明的子路径）；core 自包含；host 不引用客户端层；协议对 domain 零值导入；五层依赖矩阵、秩与全图环检测通过；渲染层与 core 无 qwen-image-2.1 模板直连。')
