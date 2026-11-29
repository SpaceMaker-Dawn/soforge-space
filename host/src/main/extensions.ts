import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { isPluginPermission } from '@spaceforge/harness-protocol'
import type { PluginDescriptor, PluginPermission } from '@spaceforge/harness-protocol'

const MANIFEST_FILE = 'plugin.json'
const MANIFEST_LIMIT = 64 * 1024
const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{1,63}$/
const ENTRY_EXTENSIONS = new Set(['.js', '.mjs'])
const ASSET_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.json', '.png', '.jpg', '.jpeg', '.webp'])

export function pluginsRoot(userData: string): string {
  return join(userData, 'plugins')
}

function isInside(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}${sep}`)
}

function hasHiddenSegment(path: string): boolean {
  return path
    .split(/[\\/]+/)
    .filter(Boolean)
    .some((segment) => segment.startsWith('.'))
}

function invalid(id: string, error: string, manifest?: Record<string, unknown>): PluginDescriptor {
  const permissions = Array.isArray(manifest?.permissions)
    ? manifest.permissions.filter(isPluginPermission)
    : []
  return {
    id,
    name: typeof manifest?.name === 'string' ? manifest.name : id,
    version: typeof manifest?.version === 'string' ? manifest.version : '0.0.0',
    apiVersion: typeof manifest?.apiVersion === 'number' ? manifest.apiVersion : 0,
    main: typeof manifest?.main === 'string' ? manifest.main : '',
    description: typeof manifest?.description === 'string' ? manifest.description : undefined,
    permissions,
    status: 'invalid',
    error,
  }
}

function validateManifest(
  root: string,
  directory: string,
  manifest: Record<string, unknown>,
): PluginDescriptor {
  const id = String(manifest.id ?? '')
  if (!PLUGIN_ID.test(id)) return invalid(id || directory, 'id 必须为 2–64 位小写字母、数字或连字符')
  if (id !== directory) return invalid(id, 'id 必须与目录名一致')

  const name = manifest.name
  const version = manifest.version
  if (typeof name !== 'string' || !name.trim()) return invalid(id, 'name 必须为非空字符串')
  if (typeof version !== 'string' || !version.trim()) return invalid(id, 'version 必须为非空字符串')
  if (manifest.apiVersion !== 1) return invalid(id, 'apiVersion 只支持 1')
  if (manifest.description !== undefined && typeof manifest.description !== 'string') {
    return invalid(id, 'description 必须为字符串')
  }

  const main = manifest.main
  if (typeof main !== 'string' || !main || main.startsWith('/') || main.startsWith('..')) {
    return invalid(id, 'main 必须是扩展目录内的相对路径')
  }
  const normalizedMain = normalize(main)
  if (normalizedMain !== main || hasHiddenSegment(normalizedMain)) {
    return invalid(id, 'main 不得包含隐藏段或路径归一化字符')
  }
  if (!ENTRY_EXTENSIONS.has(extname(main))) return invalid(id, 'main 只允许 .js 或 .mjs')

  const permissions = manifest.permissions
  if (!Array.isArray(permissions)) return invalid(id, 'permissions 必须为数组')
  if (permissions.some((item) => !isPluginPermission(item))) return invalid(id, 'permissions 含未知能力')
  if (new Set(permissions).size !== permissions.length) return invalid(id, 'permissions 不得重复')

  const pluginRoot = realpathSync(join(root, directory))
  const entry = resolve(pluginRoot, normalizedMain)
  if (!existsSync(entry)) return invalid(id, 'main 文件不存在')
  const realEntry = realpathSync(entry)
  if (!isInside(pluginRoot, realEntry) || hasHiddenSegment(normalizedMain)) {
    return invalid(id, 'main 解析后越出扩展目录')
  }
  if (!statSync(realEntry).isFile()) return invalid(id, 'main 必须是文件')

  return {
    id,
    name: name.trim(),
    version: version.trim(),
    apiVersion: 1,
    main: normalizedMain,
    description: typeof manifest.description === 'string' ? manifest.description : undefined,
    permissions: permissions as PluginPermission[],
    status: 'ready',
  }
}

function readDescriptor(root: string, directory: string): PluginDescriptor {
  const manifestPath = join(root, directory, MANIFEST_FILE)
  if (!existsSync(manifestPath)) return invalid(directory, '缺少 plugin.json')
  let size = 0
  try {
    size = statSync(manifestPath).size
  } catch {
    return invalid(directory, '无法读取 plugin.json')
  }
  if (size > MANIFEST_LIMIT) return invalid(directory, 'plugin.json 超过 64 KiB')
  let manifest: Record<string, unknown>
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
  } catch {
    return invalid(directory, 'plugin.json 不是合法 JSON')
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return invalid(directory, 'plugin.json 顶层必须是对象')
  }
  try {
    return validateManifest(root, directory, manifest)
  } catch (error) {
    return invalid(directory, error instanceof Error ? error.message : '清单校验失败', manifest)
  }
}

/** 扫描扩展目录；单个扩展的错误只影响该描述，不阻断其余扩展 */
export function scanPlugins(userData: string): PluginDescriptor[] {
  const root = pluginsRoot(userData)
  if (!existsSync(root)) return []
  let entries: string[]
  try {
    entries = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
  return entries.map((directory) => readDescriptor(root, directory))
}

/** 解析扩展静态资源；只返回扩展目录内白名单扩展名的真实文件 */
export function resolvePluginAsset(
  userData: string,
  pluginId: string,
  relativePath: string,
): string | null {
  if (!PLUGIN_ID.test(pluginId)) return null
  if (!relativePath || relativePath.startsWith('/') || hasHiddenSegment(relativePath)) return null
  if (!ASSET_EXTENSIONS.has(extname(relativePath).toLowerCase())) return null
  const root = pluginsRoot(userData)
  if (!existsSync(root)) return null
  const pluginDir = join(root, pluginId)
  if (!existsSync(pluginDir)) return null
  try {
    const realRoot = realpathSync(pluginDir)
    const target = resolve(pluginDir, relativePath)
    if (!isInside(pluginDir, target)) return null
    if (!existsSync(target)) return null
    const realTarget = realpathSync(target)
    if (!isInside(realRoot, realTarget) || !statSync(realTarget).isFile()) return null
    return realTarget
  } catch {
    return null
  }
}

/** 静态资源 MIME；不服务 HTML 与未知类型 */
export function pluginAssetMime(path: string): string | null {
  switch (extname(path).toLowerCase()) {
    case '.js':
    case '.mjs':
      return 'text/javascript'
    case '.css':
      return 'text/css'
    case '.json':
      return 'application/json'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    default:
      return null
  }
}