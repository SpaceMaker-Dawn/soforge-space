import {
  createOpenAiCompatibleLlm,
  type LlmProbeResult,
  type LlmService,
} from '@soforge/harness-llm'
import {
  normalizeModelConnectionInput,
  type ModelConnectionInput,
  type ModelEffective,
  type ModelProbeRequest,
  type ModelState,
} from '@soforge/harness-protocol'
import type { ModelConnectionStore, StoredModelConnection } from './model-connection-store'

export interface ModelFallbackConfig {
  baseUrl?: string
  apiKey?: string
  model?: string
}

export interface ModelConnectionServiceOptions {
  store: ModelConnectionStore
  fallback: ModelFallbackConfig
}

interface ResolvedModel {
  source: 'user' | 'config'
  baseUrl: string
  apiKey: string
  model: string
  connectionId: string | null
  connectionName: string | null
}

function adapterOf(config: { baseUrl: string; model: string; apiKey: string }): LlmService {
  return createOpenAiCompatibleLlm(config)
}

function resolveFromConnection(connection: StoredModelConnection): ResolvedModel {
  return {
    source: 'user',
    baseUrl: connection.baseUrl,
    apiKey: connection.apiKey,
    model: connection.model,
    connectionId: connection.id,
    connectionName: connection.name,
  }
}

/**
 * 生效模型解析与探测：激活连接优先，其次统一配置三元组；两者不混用字段。
 * 每次调用都按当前状态新建适配器，保证「激活即生效」。
 */
export class ModelConnectionService {
  private readonly store: ModelConnectionStore
  private readonly fallback: ModelFallbackConfig

  constructor(options: ModelConnectionServiceOptions) {
    this.store = options.store
    this.fallback = options.fallback
  }

  state(): ModelState {
    const snapshot = this.store.snapshot()
    const active = this.store.active()
    const fallbackModel = this.fallback.model?.trim() ?? ''
    const fallbackBaseUrl = this.fallback.baseUrl?.trim() ?? ''
    let effective: ModelEffective
    if (active) {
      effective = {
        source: 'user',
        model: active.model || null,
        connectionId: active.id,
        connectionName: active.name,
      }
    } else if (fallbackBaseUrl && fallbackModel) {
      effective = {
        source: 'config',
        model: fallbackModel,
        connectionId: null,
        connectionName: null,
      }
    } else {
      effective = { source: 'none', model: null, connectionId: null, connectionName: null }
    }
    return { ...snapshot, effective }
  }

  save(input: ModelConnectionInput): ModelState {
    this.store.save(input)
    return this.state()
  }

  remove(id: string): ModelState {
    this.store.remove(id)
    return this.state()
  }

  activate(id: string | null): ModelState {
    this.store.activate(id)
    return this.state()
  }

  /** 审计脱敏名单：已配置的连接密钥 + 统一配置回落密钥（只读，永不打印）。 */
  secretApiKeys(): string[] {
    const fallback = this.fallback.apiKey?.trim() ?? ''
    const keys = this.store.secretApiKeys()
    return fallback ? [...keys, fallback] : keys
  }

  /** 当前生效的连接参数；无可用配置时返回 null。 */
  resolved(): ResolvedModel | null {
    const active = this.store.active()
    if (active) return resolveFromConnection(active)
    const baseUrl = this.fallback.baseUrl?.trim() ?? ''
    const model = this.fallback.model?.trim() ?? ''
    if (!baseUrl || !model) return null
    return {
      source: 'config',
      baseUrl,
      model,
      apiKey: this.fallback.apiKey?.trim() ?? '',
      connectionId: null,
      connectionName: null,
    }
  }

  /** 供 `ctx.llm` 使用的当前生效适配器。 */
  adapter(): LlmService {
    const resolved = this.resolved()
    return resolved
      ? adapterOf({ baseUrl: resolved.baseUrl, model: resolved.model, apiKey: resolved.apiKey })
      : createOpenAiCompatibleLlm({})
  }

  async probe(request: ModelProbeRequest | null | undefined, signal?: AbortSignal): Promise<LlmProbeResult> {
    const target = request && typeof request === 'object' ? request : {}
    if (target.draft) {
      const draft = normalizeModelConnectionInput(target.draft)
      let apiKey = draft.clearKey ? '' : draft.apiKey ?? ''
      if (!apiKey && draft.id) apiKey = this.store.find(draft.id)?.apiKey ?? ''
      return adapterOf({ baseUrl: draft.baseUrl, model: draft.model, apiKey }).testConnection(signal)
    }
    const id = typeof target.id === 'string' ? target.id.trim() : ''
    if (id) {
      const connection = this.store.find(id)
      if (!connection) throw new Error('模型连接不存在')
      return adapterOf({
        baseUrl: connection.baseUrl,
        model: connection.model,
        apiKey: connection.apiKey,
      }).testConnection(signal)
    }
    return this.adapter().testConnection(signal)
  }
}

/** 委托型 LlmService：每次读写都解析当前生效连接，激活切换无需重载插件。 */
export function createModelRouter(service: ModelConnectionService): LlmService {
  const adapter = () => service.adapter()
  return {
    get configured() {
      return adapter().configured
    },
    get model() {
      return adapter().model
    },
    complete: (request) => adapter().complete(request),
    testConnection: (signal) => adapter().testConnection(signal),
  }
}
