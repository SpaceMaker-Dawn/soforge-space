import type { ExternalConfirmPolicy } from '@desktop/shared/ipc'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'
import {
  AUTH_TIER_IDS,
  BUILTIN_DEFAULT_TIER,
  authTierOf,
  authTierPolicyOverride,
  authTierSelectableId,
  defaultableAuthTiers,
  firstAuthTier,
  type AuthTierId,
  type AuthTierPolicyProduct,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-7 / L2-②：L2-② 授权的是**传输面**（运行载荷加字段），落库面（prefs 键）仍未授权
 * ⇒ 档位态照旧只活在本机内存里。
 *
 * 为什么不复用 `agent-context-prefs.ts` 的 prefs 命名空间：那条通道一旦写键就是持久化，
 * 而「默认档位」这件事的用户层（`ws.<id>.defaultAuthTier`）属未签字的存储形状变更。
 * 所以这里保持同一条**读链形状**（会话层 > 用户层 > 内置层 > 注册表首项）与同一套降级口径
 * （坏值只让本层不生效、带 `stale` 提示，绝不回填），把持久层换成进程内的运行期层：
 * 刷新即回默认，界面上也照这句话写（`authTier.menu.unstored`），不假装它是设置。
 *
 * 与模式轴的另一处刻意差异：档位是**授权**。L2-②（已授权 2026-12-09）后**读侧**接线已打通——
 * 生效档经 `authTierRunPolicy()` 解析成策略覆盖随运行启动载荷送宿主（`services/agents.ts` 的
 * `startAgentRun` → `agents:run`）；**写侧仍不落盘**（prefs 键 `ws.<id>.defaultAuthTier` 属未授权
 * 的存储形状变更），所以刷新即回默认档，界面也照这句话写（`authTier.menu.unstored`），不假装它是设置。
 *
 * 1097 第 18a 轮新增一条**运行期镜像**（不是落库）：写侧把档位解析出的策略值经
 * `confirm:set-external-policy` 推给宿主的进程内位，供没有会话 id 的外部技能链取档
 * （见下方 `pushExternalConfirmPolicy()`）。它同样是刷新即失效——宿主位不落盘、不进 DB，
 * 与本文件的内存态同一条承诺，`authTier.menu.unstored` 那句话对外部链同样成立——第 23b 轮起这条承诺有了接线的执行面：`App.tsx` 的挂载 `useEffect` 与 `handleLogout`、`handleAuthExpired`（第 25 轮 R-3 补的令牌过期腿）、`WorkspaceView.tsx` 的会话收敛处都会重镜像（`pruneSessionTiers()` 自己也会），宿主位不再停在刷新前的 `allow`。
 */

/** 会话层：`sessionId → 档位`，只活在本机进程内 */
const sessionTiers = new Map<string, AuthTierId>()
/** 运行期用户层（设置页写这一枚，等价于未来 `ws.<id>.defaultAuthTier` 的内存替身） */
let runtimeDefaultTier: AuthTierId | null = null; let pushedTier: AuthTierId | null = null // 最近一次推给宿主的档位：`pruneSessionTiers()` 据此判「被删掉的会话是否正是当前镜像值」，不做第二套判定

/** 生效默认值的落点层（`registry` 只在注册表把内置项删光时才走得到，与模式轴同一条四层链） */
export type EffectiveTierSource = 'session' | 'runtime' | 'builtin' | 'registry'

export interface EffectiveTierResolution {
  tier: AuthTierId
  /** 命中的层——设置页的「当前生效」徽章与芯片的说明都读这一枚 */
  source: EffectiveTierSource
  /** 存着的值被降级读过（`=true` 时 `staleValue` 有原始串）：只提示，不回填 */
  stale: boolean
  staleValue?: string
}

/** 会话层读侧：非可选档位（含表外串）按「本层没配」读 */
export function readSessionTier(sessionId: string | null | undefined): AuthTierId | null {
  if (!sessionId) return null
  return authTierSelectableId(sessionTiers.get(sessionId))
}

/** 会话层是否显式配过（未配过时「恢复默认」无意义，按钮置灰） */
export function hasSessionTier(sessionId: string | null | undefined): boolean {
  return Boolean(sessionId && sessionTiers.has(sessionId))
}

/**
 * 1097 第 18a 轮：把档位写侧的结果镜像给宿主的**外部技能链**位（MCP 等非应用内来源）。
 *
 * 为什么必须在这里推、而不是等运行载荷带过去：外部链的调用面没有会话 id
 * （`packages/harness-runtime/src/mcp.ts` 的请求上下文只有 `client / protocolVersion / signal`），
 * 生效链解析出的策略覆盖无处随载荷进宿主；且按 client 自报名分档被明文禁掉（自报名可伪造）。
 *
 * 三条口径：
 * ① **只推策略值，不推档位名**：值经 `authTierPolicyOverride()` 现算（注册表仍是唯一事实源，
 *    本函数不 switch 档名），协议面出现档名 = 词表越界，由 `protocol-auth-tier-terms` 串锁拦；
 * ② **只 `allow` 有意义**：非 `allow` 一律推 `ask`（= 逐次确认 = 现状），宿主位在 `ask` 时不注入
 *    任何覆盖值，判定核原链一字不动——`auto-approve` 那枚内置默认档因此**不会**静默外部框；
 * ③ **推送失败不记账**（第 29 轮 A2；原句「失败不改变本模块状态」在 `pushedTier` 上并不成立）：桥面缺失
 *    （非桌面环境、单测）在函数开头早退，IPC 落空则赋值不执行 ⇒ prune 按最后一次**成功**推送判镜像源。失败方向分两头（第 30 轮精确化）：**抬档**落空＝多问一次（保守，可被下一次成功推送自纠）；**回收**（推 `ask`）落空＝少问一次的 fail-open——宿主还停在 `allow`，而本模块内存与界面已回默认档，且协议面只开写侧通道（`host/src/main/bindings/ipc/app-ipc.ts:122` 的 `handle`）、无重试无读回，只能靠下一次成功推送纠正。
 *
 * 收在写侧而不在组件里推（芯片 / 设置页两处各写一次会造出第二真相源）。设置页那层也推：
 * `full-access` 的六语文案写的是「外部 AI 技能调用同样免应答」，而运行期默认层对**未单独选档的
 * 既有会话**同样生效（生效链会话层未命中即下探）——只认芯片当场会把那句文案写成假话。
 */
function pushExternalConfirmPolicy(tier: AuthTierId): void {
  const bridge = desktopBridge()
  if (!bridge) return
  const product = authTierPolicyOverride(tier)
  const value: ExternalConfirmPolicy =
    product.policyOverride === 'allow'
      ? { policyOverride: 'allow', ...(product.policyReason ? { policyReason: product.policyReason } : {}) }
      : { policyOverride: 'ask' }
  void bridge.setExternalConfirmPolicy(value).then(() => { pushedTier = tier }, () => undefined) // 1097 第 29 轮 A2：记账搬进成功分支——落空的那次推送不得冒充「宿主已经是这一档」，否则 prune 的镜像源判定会比出不等、把永久免应答留在宿主里
}

/** 传 null = 「恢复默认」：删键而非写 `null`，读侧与「从未改过」一致；同值重写**照旧镜像宿主**（理由见函数体内 R-1 那条） */
export function writeSessionTier(sessionId: string | null | undefined, tier: AuthTierId | null): void {
  if (!sessionId) return
  if (tier === null) {
    sessionTiers.delete(sessionId)
  } else {
    if (!authTierSelectableId(tier)) return
    // 1097 R-1（第 25 轮修）：这里曾有 `if (sessionTiers.get(sessionId) === tier) return` 的同值早退，已撤。宿主位是进程级单值、会被登出 / 换账号 / 删会话三条腿打回逐次确认，而本模块的会话内存与它同进程存活（只有刷新才清空）——早退把「宿主位已是该值」与「宿主位已被回收」混为一谈，令芯片上「重选同一档」这个唯一的重新授权入口不再推送：界面显示完全访问、外部技能链照旧逐次问（真机读数：判据 5(c) 的 `REPICK_SAME` 仍 ASKED，靠两跳抬档才回到 SILENT）。撤掉后同值写照旧走末尾推送：`Map.set` 本身幂等，省一次写入换不来正确性。写侧校验一字未松——表外值仍在上一行被拒收、不推。
    sessionTiers.set(sessionId, tier)
  }
  pushExternalConfirmPolicy(resolveEffectiveTier(sessionId).tier)
}

/** 原始会话层值（未过注册表）：生效链据此区分「没存」与「存了但认不出来」 */
function rawSessionTier(sessionId: string | null | undefined): unknown {
  return sessionId ? sessionTiers.get(sessionId) : undefined
}

function rawRuntimeDefault(): unknown {
  return runtimeDefaultTier
}

/** 运行期用户层读侧：非可选/不可作默认的档位按「未配置」读 */
export function readRuntimeDefaultTier(): AuthTierId | null {
  const tier = authTierSelectableId(runtimeDefaultTier)
  if (!tier) return null
  return authTierOf(tier)?.defaultable ? tier : null
}

/** 用户层是否显式配过（设置页的「恢复内置默认」置灰判据） */
export function hasRuntimeDefaultTier(): boolean {
  return runtimeDefaultTier !== null
}

/** 传 null = 「恢复内置默认」：清掉运行期层，刷新后同样回到内置默认（本批不落盘） */
export function writeRuntimeDefaultTier(tier: AuthTierId | null): void {
  if (tier === null) {
    runtimeDefaultTier = null
  } else {
    const next = authTierSelectableId(tier)
    if (!next || !authTierOf(next)?.defaultable) return
    runtimeDefaultTier = next
  }
  pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)
}

/** 会话删除 / 换账号后收敛（与 `pruneAgentContext` 同一条诚实口径：靠 prune，不靠「ULID 不相撞」搪塞）。第 23b 轮补一条：宿主位是**进程级单值**，若被删掉的会话正是当前镜像那一档，删完必须重镜像生效链默认层——否则唯一选了 `full-access` 的会话被删后，外部链会一直免应答下去。第 29 轮 B1 把这条例收严成「删完仍有存活会话持同一档就不重镜像」，B2/A2 之后镜像源按最后一次**成功**推送认定。 */
export function pruneSessionTiers(validSessionIds: Iterable<string>): void {
  const valid = new Set(validSessionIds)
  let droppedMirror = false
  for (const sessionId of [...sessionTiers.keys()]) if (!valid.has(sessionId)) { if (sessionTiers.get(sessionId) === pushedTier) droppedMirror = true; sessionTiers.delete(sessionId) }
  if (droppedMirror && ![...sessionTiers.values()].some((survivor) => survivor === pushedTier)) pushExternalConfirmPolicy(resolveEffectiveTier(null).tier) // 1097 第 29 轮 B1：删掉的那会话之外若仍有存活会话正持同一档，宿主位就不是被删空的，此时重镜像会把存活会话的档位冲掉（界面显示完全访问、外部链照旧逐次问）
}

/** 清空气味：登出/切账号与单测复位用（运行期层一并清掉，回到「刷新即回默认」的承诺） */
export function resetAuthTierMemory(): void {
  sessionTiers.clear()
  runtimeDefaultTier = null
  pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)
}

/** 内存态规模（只在单测与取证里读，不参与判定） */
export function authTierMemorySize(): number {
  return sessionTiers.size
}

/**
 * 生效档位的唯一取数入口（会话层 > 运行期用户层 > 内置层 > 注册表首项）。
 * 纯读、无副作用；芯片、菜单、设置页与后续接线批一律经它，不各自拼链。
 *
 * `stale` 的口径与模式轴同一条（1089 B6）：「**存着值但这一层认不出来**」才提示，
 * 命中即降级到下一层，绝不改写内存里的原值。
 */
export function resolveEffectiveTier(sessionId: string | null | undefined): EffectiveTierResolution {
  const sessionRaw = rawSessionTier(sessionId)
  if (typeof sessionRaw === 'string' && sessionRaw) {
    const tier = authTierSelectableId(sessionRaw)
    if (tier) return { tier, source: 'session', stale: false }
    return { ...lowerTierLayers(), stale: true, staleValue: sessionRaw }
  }
  return lowerTierLayers()
}

/** 会话层以下三层（运行期用户层 > 内置层 > 注册表首项） */
function lowerTierLayers(): EffectiveTierResolution {
  const runtimeRaw = rawRuntimeDefault()
  if (typeof runtimeRaw === 'string' && runtimeRaw) {
    const tier = authTierSelectableId(runtimeRaw)
    if (tier && authTierOf(tier)?.defaultable) return { tier, source: 'runtime', stale: false }
    return { ...builtinTierLayer(), stale: true, staleValue: runtimeRaw }
  }
  return builtinTierLayer()
}

function builtinTierLayer(): EffectiveTierResolution {
  const builtin = authTierSelectableId(BUILTIN_DEFAULT_TIER)
  if (builtin && authTierOf(builtin)?.defaultable) return { tier: builtin, source: 'builtin', stale: false }
  const first = firstAuthTier()
  if (first) return { tier: first, source: 'registry', stale: false }
  return { tier: BUILTIN_DEFAULT_TIER, source: 'builtin', stale: true }
}

/** 设置页下拉的选项源（注册表 `defaultable` 项，加一行注册表 = 这里自动多一项） */
export function tierDefaultOptions(): AuthTierId[] {
  return defaultableAuthTiers().map((row) => row.id)
}

/**
 * 表外值的记账口径（单测与取证用）：`AUTH_TIER_IDS` 是本批的 id 全集，
 * 内存里出现集合外的值只可能是改表后的残值——读侧降级，写侧拒收（见 `writeSessionTier`）。
 */
export function isKnownAuthTier(value: unknown): boolean {
  return typeof value === 'string' && (AUTH_TIER_IDS as readonly string[]).includes(value)
}

/**
 * 1097 L2-②（已授权）：运行启动载荷用的边界产品——**会话生效档 → 策略覆盖**。
 *
 * 只出策略值与机器码 reason，档位名不出本文件、更不进协议（协议包出现档名 = 越界，串锁用例拦）。
 * 内置默认档 `auto-approve` 无覆盖值 ⇒ 产物是空对象 ⇒ 载荷零字段 ⇒ 判定核原链一字不动，
 * 这正是「未选档 = 行为与接线前完全一致」的反证依据。
 * 规划态的 `deny` 不从这里来：宿主 `planReadOnly()` 每调用现取规划态，R-07 优先级压过任何档位。
 */
export function authTierRunPolicy(sessionId: string | null | undefined): AuthTierPolicyProduct {
  return authTierPolicyOverride(resolveEffectiveTier(sessionId).tier)
}
