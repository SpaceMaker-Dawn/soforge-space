import type { ToolPolicy } from '@desktop/shared/ipc'

/**
 * 1097 授权档位 L1-1：**档位注册表**——「自动化任务授权」轴的渲染层唯一事实源。
 *
 * 字段与 `composerModes.ts` 的 `ComposerModeDescriptor` 逐一对齐
 * （`order / wireTier / labelKey / descKey / icon / tone / suppresses / redLineKeys / selectable /
 * defaultable / confirmOnSelect`），立项理由也是同一条：**加一个档位 = 本表加一行**。
 * 菜单行、芯片图标/色彩语义、播报正文、设置下拉选项、审计值全部从表派生，
 * 组件里不出现「点名三档」的分支链（拼串＝新档必须补分支，同模式轴帧 15 ⑤）。
 *
 * 表里另有两枚模式轴没有的字段，都是为了让「档位语义」停留在数据列而不是代码分支：
 * `policy`（本档注入判定核的策略覆盖值）与 `announceKey`（切换后的播报词条键）。
 *
 * 分层同模式轴：本文件是**纯常量 + 纯函数**，不读会话状态、不落盘
 * （会话内存态在 `services/auth-tier-prefs.ts`，门面在 `authTier.ts`）。
 * 渲染层零判定（AGENTS.md）：本表只产出**边界产品** `authTierPolicyOverride()`，
 * 真正的拦截发生在主进程 → `tool-pipeline.ts` 的 `run.policyOverride ?? resolveToolPolicy(...)`。
 */

/** 策略三值直接取协议别名（零本地字面量，同 `AgentFormMode = AgentRunInputMode` 的取法） */
export type AuthTierPolicy = ToolPolicy

/** 档位稳定标识：进会话内存态、审计与日志，不随文案变 */
export type AuthTierId = 'ask-every-time' | 'auto-approve' | 'full-access'

/**
 * 档位 id 全集。模式轴的那份取自协议元组（`AGENT_RUN_MODES`），档位轴**没有协议元组**
 * （§8 的 L2-③ 才抬枚举），故全集由本表自持；L2-③ 落地后这一枚改为读协议。
 */
export const AUTH_TIER_IDS: readonly AuthTierId[] = ['ask-every-time', 'auto-approve', 'full-access']

/** 判定核能短路的面（`suppresses` 的合法取值闭集）：新增成员属跨包变更，回到 §8 L2 重拍 */
export type AuthSurfaceId = 'tool.approval' | 'plan.gate' | 'skill.trust'

export const AUTH_SURFACES: readonly AuthSurfaceId[] = ['tool.approval', 'plan.gate', 'skill.trust']

/**
 * 本仓尚无执行入口、L2-① 未落码的面。**任何档位的 `suppresses` 都不得列它们**——
 * 写了就是一个「界面能选、判定核不认」的假开关（工单红线：`engine.start` / `engine.stop` 不得出现）。
 * 单列一份常量是为了让这条禁制可自检（见 `authTierTableProblem()`），不靠人盯。
 */
export const UNGOVERNED_SURFACES: readonly string[] = ['engine.start', 'engine.stop', 'net.agent']

/** §2 的七条红线（凭据脱敏 / 会话正文 / 迁移与 commit·push·部署 / 审批结果闭集 / 缺应答器 / 白名单不构成授权 / 规划态只读） */
export const AUTH_RED_LINE_KEYS = ['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-06', 'R-07'] as const

export type AuthRedLineKey = (typeof AUTH_RED_LINE_KEYS)[number]

/** 色彩语义：组件只按语义 token 取色（`--ui-color-danger` / `--ui-color-warning`），零硬编码色值 */
export type AuthTierTone = 'neutral' | 'warning' | 'danger'

export const AUTH_TIER_TONES: readonly AuthTierTone[] = ['neutral', 'warning', 'danger']

export interface AuthTierDescriptor {
  /** 档位稳定标识（`AUTH_TIER_IDS` 的成员） */
  id: AuthTierId
  /** 菜单与设置下拉的排序（模式轴 `order` 同位；同序时按 id 稳定排） */
  order: number
  /** 过契约的稳定线上值：进审计与（L2-③ 之后的）协议字段，不随文案变 */
  wireTier: string
  /** 档名字条键（芯片与菜单行同名——菜单不做第二套叫法） */
  labelKey: string
  /** 菜单第二行与设置下拉的一行说明词条键（Q-03 口径：只写本仓真有的执行面） */
  descKey: string
  /** 切换后的一次性播报词条键（F-05：正文自带「红线仍在」，不另拼串） */
  announceKey: string
  /**
   * 本档注入 `InvokeRuntimeOptions.policyOverride` 的策略；
   * `null` = 不覆盖（按工具自身声明 + 会话级放行解析，即现状行为）。
   */
  policy: AuthTierPolicy | null
  /** 注入 `policyReason` 的机器原因码（只在 `policy` 非空时有意义；判定核仅在 deny 分支消费它） */
  policyReason?: string
  /** sprite 名（1091 FE-04 口径：零新增 sprite） */
  icon?: string
  /** 芯片/菜单行的色彩语义档 */
  tone: AuthTierTone
  /** 本档会静默掉的面（必须落在 `AUTH_SURFACES` 内，且与 `redLineKeys` 互斥） */
  suppresses: readonly AuthSurfaceId[]
  /** 本档**不**动的红线；任何档位都不得留空（空集＝宣称「无红线」，是假话） */
  redLineKeys: readonly AuthRedLineKey[]
  /** 是否出现在档位菜单里 */
  selectable: boolean
  /** 能否被设为默认档位（设置页下拉的过滤器；L2-② 未落码 ⇒ 本批只作 UI 形状镜像，不落盘） */
  defaultable: boolean
  /** 选中前要不要一次行内确认（Q-05：完全访问；载体是行内展开，不是第二层模态） */
  confirmOnSelect?: boolean
}

/**
 * 内置兜底档（2026-12-09 用户原话拍板）：「开始实施自动化任务授权，期望默认为**自动审批**」。
 * 它覆写了设计预览 §3 早先「兜底取最保守档」的旧口径，后果按 §3「默认档改判的后果」记账：
 * `auto-approve` 的 `policy: null` 与**当前已上线的行为逐字相同**（声明 `allow` 不弹、声明 `ask` 弹），
 * 所以首帧起真正少弹的是 L2-① 之后的命令/网络面，本批不是零变化也不是新放行面。
 */
export const BUILTIN_DEFAULT_TIER: AuthTierId = 'auto-approve'

/** 表行数下限（防空转：注册表被删空时所有派生断言都会真空通过） */
export const AUTH_TIER_MIN_COUNT = 2

const ALL_RED_LINES: readonly AuthRedLineKey[] = AUTH_RED_LINE_KEYS

export const AUTH_TIERS: readonly AuthTierDescriptor[] = [
  {
    // 每次都问：把策略抬成 `ask`，连工具自己声明 `allow` 的也要问，且**不读会话级放行**（同工具二次调用仍弹）
    id: 'ask-every-time',
    order: 1,
    wireTier: 'ask-every-time',
    labelKey: 'authTier.ask-every-time.label',
    descKey: 'authTier.ask-every-time.desc',
    announceKey: 'authTier.ask-every-time.announce',
    policy: 'ask',
    policyReason: 'auth.tier.ask-every-time',
    icon: 'i-shield',
    tone: 'neutral',
    suppresses: [],
    redLineKeys: ALL_RED_LINES,
    selectable: true,
    defaultable: true,
  },
  {
    // 内置默认档：不注入覆盖值 ⇒ 判定核走 `resolveToolPolicy(declared, …)` 的原链
    id: 'auto-approve',
    order: 2,
    wireTier: 'auto-approve',
    labelKey: 'authTier.auto-approve.label',
    descKey: 'authTier.auto-approve.desc',
    announceKey: 'authTier.auto-approve.announce',
    policy: null,
    icon: 'i-play',
    tone: 'neutral',
    suppresses: [],
    redLineKeys: ALL_RED_LINES,
    selectable: true,
    defaultable: true,
  },
  {
    // 最高档：只短路「本次工具调用是否要问」这一件事；计划确认门（Q-02）与技能信任（L2）不在其内
    id: 'full-access',
    order: 3,
    wireTier: 'full-access',
    labelKey: 'authTier.full-access.label',
    descKey: 'authTier.full-access.desc',
    announceKey: 'authTier.full-access.announce',
    policy: 'allow',
    policyReason: 'auth.tier.full-access',
    icon: 'i-alert',
    tone: 'danger',
    suppresses: ['tool.approval'],
    redLineKeys: ALL_RED_LINES,
    selectable: true,
    defaultable: true,
    confirmOnSelect: true,
  },
]

export function authTierOf(idOrAlias: unknown): AuthTierDescriptor | null {
  if (typeof idOrAlias !== 'string') return null
  return AUTH_TIERS.find((item) => item.id === idOrAlias || item.wireTier === idOrAlias) ?? null
}

function sortedByOrder(rows: readonly AuthTierDescriptor[]): AuthTierDescriptor[] {
  return [...rows].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

/** 用户可选项（芯片与菜单只读这一枚，菜单行数 = 本函数长度） */
export function selectableAuthTiers(): AuthTierDescriptor[] {
  return sortedByOrder(AUTH_TIERS.filter((item) => item.selectable))
}

/** 可设为默认的项（设置页下拉的选项源，`defaultable` 是唯一的过滤器） */
export function defaultableAuthTiers(): AuthTierDescriptor[] {
  return sortedByOrder(AUTH_TIERS.filter((item) => item.defaultable))
}

/** 可读作档位的值（芯片/下拉/存储读侧共用）：非可选项与未知值一律 null，由调用方按「未配置」处理 */
export function authTierSelectableId(value: unknown): AuthTierId | null {
  const row = authTierOf(value)
  return row && row.selectable ? row.id : null
}

/** 注册表首项 = 默认值链的最后一层兜底（内置项被删光时才走得到） */
export function firstAuthTier(): AuthTierId | null {
  const first = selectableAuthTiers()[0]
  return first ? first.id : null
}

/** 判定核消费的形状（与 `InvokeRuntimeOptions` 的同名两枚字段一致，宿主侧 `{...options, ...产品}` 即可） */
export interface AuthTierPolicyProduct {
  policyOverride?: AuthTierPolicy
  policyReason?: string
}

/**
 * 档位 → 边界产品（唯一映射点，菜单与宿主接线批都经它，不各自 switch 档位名）。
 *
 * `incoming` 是**已经在手上**的覆盖值（规划态只读给的是 `deny`）：
 * 红线 R-07 要求规划态压过任何档位，故来值是 `deny` 时原样返回、绝不改写。
 * 无覆盖的档（内置默认）返回空对象——宿主侧展开后等价于「不注入」，
 * 判定核因此仍按工具自身声明与会话级放行解析。
 */
export function authTierPolicyOverride(tier: unknown, incoming?: AuthTierPolicyProduct): AuthTierPolicyProduct {
  if (incoming?.policyOverride === 'deny') return incoming
  const row = authTierOf(tier)
  if (!row || !row.policy) return {}
  return { policyOverride: row.policy, ...(row.policyReason ? { policyReason: row.policyReason } : {}) }
}

/**
 * 注册表自检（形状学 `composerModeTableProblem()`：返回**首个问题串**，不抛错）。
 * 供单测与判据脚本调用；表被改成假话（红线集为空、抑制了未落码的面、两档共用同一覆盖值）
 * 时这里先红，而不是等到界面上少弹一次。
 */
export function authTierTableProblem(): string | undefined {
  const seen = new Set<string>()
  for (const row of AUTH_TIERS) {
    if (seen.has(row.id)) return `注册表档位重复: ${row.id}`
    seen.add(row.id)
    if (typeof row.wireTier !== 'string' || !row.wireTier) return `档位 ${row.id} 没有稳定线上值`
    if (AUTH_TIERS.filter((item) => item.wireTier === row.wireTier).length > 1) {
      return `档位线上值重复: ${row.wireTier}`
    }
    if (!Number.isFinite(row.order)) return `档位 ${row.id} 没有排序值`
    if (!AUTH_TIER_TONES.includes(row.tone)) return `档位 ${row.id} 的色彩语义不在取值集里: ${row.tone}`
    if (row.policy !== null && !['allow', 'ask', 'deny'].includes(row.policy)) {
      return `档位 ${row.id} 的策略覆盖值非法: ${String(row.policy)}`
    }
    if (row.policy && row.policy !== 'deny' && !row.policyReason) {
      return `档位 ${row.id} 覆盖了策略却没有机器原因码`
    }
    if (row.policy && AUTH_TIERS.filter((item) => item.policy === row.policy).length > 1) {
      return `同一策略覆盖值被两档声明: ${row.policy}`
    }
    if (row.selectable && (!row.labelKey || !row.descKey || !row.announceKey || !row.icon)) {
      return `可选项 ${row.id} 缺少词条键或图标（菜单会露原始键名）`
    }
    if (row.defaultable && !row.selectable) return `档位 ${row.id} 不可选却能设为默认`
    // 红线互斥（工单硬断言）+ 面闭集 + L2-① 假开关禁列 + Q-02 计划门语义不动
    if (row.redLineKeys.length === 0) return `档位 ${row.id} 没有声明红线（等于宣称无红线）`
    for (const key of row.redLineKeys) {
      // 工单硬断言 `suppresses ∩ redLineKeys = ∅` 放在越界检查之前：相交串往往正是被误填进红线集的面名
      if ((row.suppresses as readonly string[]).includes(key)) {
        return `档位 ${row.id} 的 suppresses 与 redLineKeys 相交: ${key}`
      }
      if (!(AUTH_RED_LINE_KEYS as readonly string[]).includes(key)) {
        return `档位 ${row.id} 的红线键不在 §2 集合里: ${key}`
      }
    }
    for (const surface of row.suppresses) {
      if (!AUTH_SURFACES.includes(surface)) return `档位 ${row.id} 抑制了未注册的面: ${surface}`
      if (UNGOVERNED_SURFACES.includes(surface)) return `档位 ${row.id} 抑制了本批未管辖的面: ${surface}`
      if (surface === 'plan.gate') return `档位 ${row.id} 抑制了计划确认门 plan.gate（Q-02 未授权）`
    }
  }
  const missing = AUTH_TIER_IDS.find((id) => !AUTH_TIERS.some((row) => row.id === id))
  if (missing) return `档位 ${missing} 缺少注册表行`
  if (AUTH_TIERS.length < AUTH_TIER_MIN_COUNT) return '注册表行数低于下限'
  if (selectableAuthTiers().length < 2) return '用户可选档位少于两枚'
  if (!defaultableAuthTiers().some((row) => row.id === BUILTIN_DEFAULT_TIER)) {
    return `内置兜底档 ${BUILTIN_DEFAULT_TIER} 不在可设为默认的项里`
  }
  return undefined
}
