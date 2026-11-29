/**
 * 1076：用户手动添加的模型连接（OpenAI 兼容）。
 *
 * 密钥字段只允许出现在 `models:save` / `models:probe` 的请求体；
 * 任何响应、事件与公共投影都不得包含密钥。
 */

export type ModelProtocol = 'openai-compatible'

export const DEFAULT_MODEL_PROTOCOL: ModelProtocol = 'openai-compatible'

export const MODEL_CONNECTION_LIMITS = {
  maxConnections: 20,
  name: 60,
  baseUrl: 2048,
  model: 200,
  apiKey: 4096,
} as const

export interface ModelConnectionInput {
  id?: string
  name: string
  protocol?: ModelProtocol
  baseUrl: string
  model: string
  /** 仅保存/探测请求携带；不进入任何响应 */
  apiKey?: string
  /** 编辑时显式清除已存密钥 */
  clearKey?: boolean
}

export interface ModelConnectionPublic {
  id: string
  name: string
  protocol: ModelProtocol
  baseUrl: string
  model: string
  hasKey: boolean
  createdAt: number
  updatedAt: number
}

export type ModelEffectiveSource = 'user' | 'config' | 'none'

export interface ModelEffective {
  source: ModelEffectiveSource
  model: string | null
  connectionId: string | null
  connectionName: string | null
}

export interface ModelState {
  connections: ModelConnectionPublic[]
  activeId: string | null
  /** 本次运行是否能持久化（系统安全存储可用且最近一次写入成功） */
  persisted: boolean
  effective: ModelEffective
}

export interface ModelProbeRequest {
  id?: string
  draft?: ModelConnectionInput
}

function trimText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 仅接受 http(s)、无查询串与锚点的地址；去掉尾部斜杠。 */
export function normalizeModelBaseUrl(value: unknown): string | null {
  const trimmed = trimText(value)
  if (!trimmed || trimmed.length > MODEL_CONNECTION_LIMITS.baseUrl) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname || url.search || url.hash) return null
  return trimmed.replace(/\/+$/, '')
}

/**
 * 校验并规范化模型连接输入；非法时抛出可直接展示的中文消息。
 * 名称缺省回落为模型 ID，方便只用预设快速添加。
 */
export function normalizeModelConnectionInput(value: unknown): ModelConnectionInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('模型连接参数不合法')
  }
  const record = value as Record<string, unknown>

  if (record.protocol !== undefined && record.protocol !== DEFAULT_MODEL_PROTOCOL) {
    throw new Error('不支持的模型协议')
  }

  const id = trimText(record.id)
  if (id.length > 100) throw new Error('模型连接标识不合法')

  const model = trimText(record.model)
  if (!model) throw new Error('请输入模型 ID')
  if (model.length > MODEL_CONNECTION_LIMITS.model) throw new Error('模型 ID 过长')

  const baseUrl = normalizeModelBaseUrl(record.baseUrl)
  if (!baseUrl) throw new Error('请输入合法的 http(s) 接口地址')

  const name = trimText(record.name) || model
  if (name.length > MODEL_CONNECTION_LIMITS.name) throw new Error('连接名称过长')

  const apiKey = trimText(record.apiKey)
  if (apiKey.length > MODEL_CONNECTION_LIMITS.apiKey) throw new Error('API Key 过长')
  const clearKey = record.clearKey === true

  return {
    ...(id ? { id } : {}),
    name,
    protocol: DEFAULT_MODEL_PROTOCOL,
    baseUrl,
    model,
    ...(apiKey ? { apiKey } : {}),
    ...(clearKey ? { clearKey: true } : {}),
  }
}
