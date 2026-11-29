/**
 * 统一运行时配置（config/config.yaml + config/config.local.yaml）。
 *
 * 分层：内置默认 → config.yaml（基线/生产，入库，永不含密钥）→ config.local.yaml
 * （本地/开发覆盖，已 gitignore，可含密钥）。加载在宿主主进程完成；渲染层只能拿到
 * `PublicAppConfig` 投影（剥离 llm 密钥与 dev 专属配置）。字段只增不改，改义走 schema 递增。
 */

export interface AppBackendConfig {
  /** 业务后端 API 前缀 */
  apiBase: string
  /** 站点根地址（外链入口） */
  siteUrl: string
  /** 媒体基址；空串表示同源 */
  mediaBase: string
}

export interface AppLlmConfig {
  baseUrl: string
  model: string
  /** 本地密钥；只经主进程注入模型网关，不进渲染层、协议消息与日志 */
  apiKey: string
}

export interface AppComfyConfig {
  /** ComfyUI 默认端点（engine.json 未覆盖时生效） */
  endpoint: string
  /** 托管模式默认端口 */
  managedPort: number
}

export interface AppDevProxyConfig {
  account?: string
  oauth2?: string
  business?: string
}

export interface AppConfig {
  schema: number
  backend: AppBackendConfig
  llm: AppLlmConfig
  comfy: AppComfyConfig
  /** 仅本地/开发层使用，基线不携带 */
  dev: { proxy: AppDevProxyConfig }
}

/** 渲染层可见投影：剥离密钥与 dev 专属配置，只保留模型名展示 */
export interface PublicAppConfig {
  schema: number
  backend: AppBackendConfig
  comfy: AppComfyConfig
  /** 已配置模型名；空串表示未配置。baseUrl/apiKey 永不进入投影 */
  llm: { model: string }
}

export const APP_CONFIG_SCHEMA = 1

export const DEFAULT_APP_CONFIG: AppConfig = {
  schema: APP_CONFIG_SCHEMA,
  backend: {
    apiBase: 'https://api.krado.cn/api/v1',
    siteUrl: 'https://spaceforge.krado.cn',
    mediaBase: '',
  },
  llm: {
    // 默认留空：基线不含模型配置，llm 三元组（含密钥）只进 config.local.yaml 或环境变量；
    // 留空保持网关 not_configured，与「打包态不带密钥」的口径一致。
    baseUrl: '',
    model: '',
    apiKey: '',
  },
  comfy: {
    endpoint: 'http://127.0.0.1:8188',
    managedPort: 18188,
  },
  dev: { proxy: {} },
}

export interface AppConfigPatch {
  schema?: number
  backend?: Partial<AppBackendConfig>
  llm?: Partial<AppLlmConfig>
  comfy?: Partial<AppComfyConfig>
  dev?: { proxy?: AppDevProxyConfig }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function trimSlashes(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : undefined
}

function trimText(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined
}

function portValue(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : undefined
}

function pickRecord(source: Record<string, unknown>, key: string): Record<string, unknown> {
  return isRecord(source[key]) ? (source[key] as Record<string, unknown>) : {}
}

/**
 * 归一化一层配置载荷（yaml 解析结果或 JSON 注入值）；只认已知字段，缺失与非法字段
 * 返回 undefined，由合并层决定回落值。未知键忽略。
 */
export function normalizeAppConfigPatch(value: unknown): AppConfigPatch {
  if (!isRecord(value)) return {}
  const backendSource = pickRecord(value, 'backend')
  const llmSource = pickRecord(value, 'llm')
  const comfySource = pickRecord(value, 'comfy')
  const devSource = pickRecord(value, 'dev')
  const proxySource = pickRecord(devSource, 'proxy')
  const patch: AppConfigPatch = {}
  const schema = portValue(value.schema)
  if (schema !== undefined) patch.schema = schema
  const backend: Partial<AppBackendConfig> = {}
  const apiBase = trimSlashes(backendSource.apiBase)
  if (apiBase) backend.apiBase = apiBase
  const siteUrl = trimSlashes(backendSource.siteUrl)
  if (siteUrl) backend.siteUrl = siteUrl
  if (typeof backendSource.mediaBase === 'string') backend.mediaBase = trimSlashes(backendSource.mediaBase) ?? ''
  if (Object.keys(backend).length > 0) patch.backend = backend
  const llm: Partial<AppLlmConfig> = {}
  const baseUrl = trimSlashes(llmSource.baseUrl)
  if (baseUrl) llm.baseUrl = baseUrl
  const model = trimText(llmSource.model)
  if (model) llm.model = model
  const apiKey = trimText(llmSource.apiKey)
  if (apiKey) llm.apiKey = apiKey
  if (Object.keys(llm).length > 0) patch.llm = llm
  const comfy: Partial<AppComfyConfig> = {}
  const endpoint = trimText(comfySource.endpoint)
  if (endpoint) comfy.endpoint = endpoint
  const managedPort = portValue(comfySource.managedPort)
  if (managedPort !== undefined) comfy.managedPort = managedPort
  if (Object.keys(comfy).length > 0) patch.comfy = comfy
  const proxy: AppDevProxyConfig = {}
  const proxyFields = ['account', 'oauth2', 'business'] as const
  for (const field of proxyFields) {
    const origin = trimSlashes(proxySource[field])
    if (origin) proxy[field] = origin
  }
  if (Object.keys(proxy).length > 0) patch.dev = { proxy }
  return patch
}

/** 依序叠加补丁（内置默认 → 基线 → 本地），后写者覆盖已定义字段 */
export function mergeAppConfigs(...patches: AppConfigPatch[]): AppConfig {
  const config: AppConfig = {
    schema: DEFAULT_APP_CONFIG.schema,
    backend: { ...DEFAULT_APP_CONFIG.backend },
    llm: { ...DEFAULT_APP_CONFIG.llm },
    comfy: { ...DEFAULT_APP_CONFIG.comfy },
    dev: { proxy: { ...DEFAULT_APP_CONFIG.dev.proxy } },
  }
  for (const patch of patches) {
    if (patch.schema !== undefined) config.schema = patch.schema
    Object.assign(config.backend, patch.backend)
    Object.assign(config.llm, patch.llm)
    Object.assign(config.comfy, patch.comfy)
    if (patch.dev?.proxy) Object.assign(config.dev.proxy, patch.dev.proxy)
  }
  return config
}

/** 渲染层投影：backend/comfy 与模型名；密钥与 dev 配置永不进入 */
export function toPublicAppConfig(config: AppConfig): PublicAppConfig {
  return {
    schema: config.schema,
    backend: { ...config.backend },
    comfy: { ...config.comfy },
    llm: { model: config.llm.model },
  }
}

/** 校验经 preload 注入的公共配置；非法输入回落到内置默认 */
export function normalizePublicAppConfig(value: unknown): PublicAppConfig {
  return toPublicAppConfig(mergeAppConfigs(normalizeAppConfigPatch(value)))
}
