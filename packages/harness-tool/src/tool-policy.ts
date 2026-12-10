/**
 * 1093 I-02：工具策略三取值与**纯函数**解析（对齐 DSH `policy → approval → guard` 的首段）。
 *
 * - `allow`：直接执行，不问；
 * - `ask`：进入 approval 段，等待调用方应答；
 * - `deny`：直接拒绝（抛 `TOOL_APPROVAL_REJECTED`），不进 approval、不执行。
 *
 * 「按作用域」的部分只有一类：会话级放行（`allow-session` 决策的产物）。它是
 * **作用域内的显式授予**，不是把 `ask` 改写成 `allow` 的静态配置——解析结果仍是三值，
 * 由管道决定「已授予 = 本次不问」。纯函数不持有状态，授予集合由调用方传入。
 */

export type ToolPolicy = 'allow' | 'ask' | 'deny'

export interface ToolPolicyScope {
  /** 会话级放行集合；键 = 作用域名 + 工具 id（见 `sessionGrantKey`） */
  sessionGrants?: ReadonlySet<string>
  /** 会话级放行的作用域名（无会话时由调用方给 client 级作用域） */
  sessionScope?: string
}

export function sessionGrantKey(scope: string, toolId: string): string {
  return `${scope}\u0000${toolId}`
}

/**
 * 解析本次调用真正生效的策略。
 *
 * 声明为 `ask` 且作用域内已有会话级放行 → 返回 `allow`（本次不再弹）；
 * 其余原样返回。`allow-session` 只影响它被授予的那个作用域与工具，不跨会话、
 * 不跨工具、也不把声明改为 `allow`（纯函数的输入输出都只有本次调用）。
 */
export function resolveToolPolicy(
  declared: ToolPolicy,
  toolId: string,
  scope: ToolPolicyScope = {},
): ToolPolicy {
  if (declared !== 'ask') return declared
  if (!scope.sessionGrants || !scope.sessionScope) return 'ask'
  return scope.sessionGrants.has(sessionGrantKey(scope.sessionScope, toolId)) ? 'allow' : 'ask'
}

/** 会话级放行的可变登记表；管道与运行时共用一份，账号切换时由运行时清空。 */
export class ToolSessionGrants {
  readonly #granted = new Set<string>()

  /** 只读键视图：供 `resolveToolPolicy` 的纯函数入参使用 */
  get keys(): ReadonlySet<string> {
    return this.#granted
  }

  has(scope: string, toolId: string): boolean {
    return this.#granted.has(sessionGrantKey(scope, toolId))
  }

  grant(scope: string, toolId: string): void {
    this.#granted.add(sessionGrantKey(scope, toolId))
  }

  clear(): void {
    this.#granted.clear()
  }
}
