import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'yaml'
import {
  mergeAppConfigs,
  normalizeAppConfigPatch,
  toPublicAppConfig,
  type AppConfig,
  type AppConfigPatch,
  type PublicAppConfig,
} from '@spaceforge/harness-protocol'

export const CONFIG_BASE_FILE = 'config.yaml'
export const CONFIG_LOCAL_FILE = 'config.local.yaml'
export const CONFIG_DIR = 'config'

export interface ConfigLoadOptions {
  isPackaged: boolean
  resourcesPath: string
  /** 非打包态的应用目录（通常为仓库内 apps/desktop），从这里向上定位仓库根 config/ */
  appPath: string
  env: NodeJS.ProcessEnv
}

export interface ConfigFiles {
  base: string | null
  local: string | null
}

export interface LoadedAppConfig {
  config: AppConfig
  publicConfig: PublicAppConfig
  /** 实际读取的文件，供启动日志与排障；不含内容 */
  files: string[]
}

/** 从指定目录逐级向上查找仓库根的 config/config.yaml */
export function findConfigDir(startDir: string): string | null {
  let dir = resolve(startDir)
  for (;;) {
    if (existsSync(join(dir, CONFIG_DIR, CONFIG_BASE_FILE))) return join(dir, CONFIG_DIR)
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/**
 * 解析要读取的配置文件：SOFORGE_CONFIG_DIR 显式指定 > 打包态 resources 根 >
 * 非打包态从 appPath 向上定位仓库根。打包态不读本地覆盖文件（安装包不带密钥）。
 */
export function resolveConfigFiles(options: ConfigLoadOptions): ConfigFiles {
  const explicit = options.env.SOFORGE_CONFIG_DIR?.trim()
  if (explicit) {
    const dir = resolve(explicit)
    const base = join(dir, CONFIG_BASE_FILE)
    return {
      base: existsSync(base) ? base : null,
      local: options.isPackaged ? null : join(dir, CONFIG_LOCAL_FILE),
    }
  }
  if (options.isPackaged) {
    const base = join(options.resourcesPath, CONFIG_BASE_FILE)
    return { base: existsSync(base) ? base : null, local: null }
  }
  const dir = findConfigDir(options.appPath)
  if (!dir) return { base: null, local: null }
  return { base: join(dir, CONFIG_BASE_FILE), local: join(dir, CONFIG_LOCAL_FILE) }
}

/** 解析单个配置文件为补丁；文件缺失或格式非法时返回 null，不阻断启动 */
export function readConfigPatch(file: string | null): AppConfigPatch | null {
  if (!file || !existsSync(file)) return null
  try {
    return normalizeAppConfigPatch(parse(readFileSync(file, 'utf8')))
  } catch (error) {
    console.warn(`[config] ${file} 解析失败，按缺失处理: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

/** 装配期加载统一配置：内置默认 → config.yaml → config.local.yaml（仅非打包态） */
export function loadAppConfig(options: ConfigLoadOptions): LoadedAppConfig {
  const files = resolveConfigFiles(options)
  const base = readConfigPatch(files.base)
  const local = files.local ? readConfigPatch(files.local) : null
  const config = mergeAppConfigs(...[base, local].filter((patch): patch is AppConfigPatch => patch !== null))
  const read = [files.base, files.local].filter((file): file is string => {
    return typeof file === 'string' && existsSync(file)
  })
  return { config, publicConfig: toPublicAppConfig(config), files: read }
}

/** 启动日志用：只报位置与 LLM 元数据，绝不输出密钥内容 */
export function describeLoadedConfig(loaded: LoadedAppConfig): string {
  const llm = loaded.config.llm
  return [
    `files=${loaded.files.length > 0 ? loaded.files.join(', ') : '(none)'}`,
    `llm.baseUrl=${llm.baseUrl || '(unset)'}`,
    `llm.model=${llm.model || '(unset)'}`,
    `llm.apiKey=${llm.apiKey ? 'set' : 'unset'}`,
    `backend.apiBase=${loaded.config.backend.apiBase || '(unset)'}`,
  ].join(' ')
}
