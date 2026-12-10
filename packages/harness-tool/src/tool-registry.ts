/**
 * 1093 I-02：能力工具的注册面。
 *
 * `ToolDefinition` 从「能力标签」扩为**可被调用的执行形状**：入参 schema 供审批与校验面
 * 展示/拒绝，`policy` 落策略三值，`available` 表示本机/本版本是否可用（不可用不是失败，
 * 而是入口可见 + 禁用 + 原因，见前端对接 §10）。
 *
 * 本注册面只做词表查询，不执行、不编译工作流、不持有账号：执行在 `harness-runtime` 的
 * `ToolExecutionPipeline`，工作流编译仍在 `harness-workflow`。秩 3 包不得反向依赖
 * `harness-skill`(4) / `harness-workflow`(5)。
 */
import type { ToolPolicy } from './tool-policy.ts'

export interface ToolDefinition {
  readonly id: string
  readonly name: string
  readonly description: string
  /** 入参形状（JSON Schema 子集）：审批面展示参数摘要、未来校验面共用一份 */
  readonly inputSchema: Readonly<Record<string, unknown>>
  readonly policy: ToolPolicy
  readonly available: boolean
}

export class ToolRegistry {
  readonly #tools: readonly ToolDefinition[]
  readonly #byId: ReadonlyMap<string, ToolDefinition>

  constructor(tools: readonly ToolDefinition[]) {
    this.#tools = [...tools]
    this.#byId = new Map(this.#tools.map((tool) => [tool.id, tool]))
  }

  get(id: string): ToolDefinition | undefined {
    return this.#byId.get(id)
  }

  list(): readonly ToolDefinition[] {
    return this.#tools
  }

  /** 可用工具：`available === false` 的条目不进可调用面，但仍在 `list()` 里可见 */
  usable(): readonly ToolDefinition[] {
    return this.#tools.filter((tool) => tool.available)
  }
}
