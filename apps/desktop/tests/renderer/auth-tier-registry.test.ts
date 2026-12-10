import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import {
  AUTH_RED_LINE_KEYS,
  AUTH_TIER_CHIP_ICON,
  AUTH_TIER_IDS,
  AUTH_TIER_TABLE,
  BUILTIN_DEFAULT_TIER,
  UNGOVERNED_SURFACES,
  authTierNeedsConfirm,
  authTierOf,
  authTierPolicyOverride,
  authTierSelectableId,
  authTierTableProblem,
  authTierView,
  defaultableAuthTiers,
  selectableAuthTiers,
  type AuthTierDescriptor,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-1 / L1-2 / L1-5 的用证面：注册表形状、自检的牙、档位 → 判定核边界产品。
 *
 * 三条不许回潮的口径在这里钉住：
 * ① 内置默认档 = `auto-approve`（用户原话 2026-12-09，推翻设计预览早先「兜底取最保守」）；
 * ② `engine.start` / `engine.stop` 等 L2-① 未落码的面**不得**出现在任何档位的 `suppresses`
 *    ——写了就是「界面能选、判定核不认」的假开关，所以自检必须把它判红；
 * ③ 门面必须把注册表的导出**一名不漏**地转出去（1094 的 6 × TS2724 就栽在漏转发）。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const REGISTRY = join(ROOT, 'apps/desktop/src/renderer/src/workspace/authTiers.ts')
const FACADE = join(ROOT, 'apps/desktop/src/renderer/src/workspace/authTier.ts')
const table = AUTH_TIER_TABLE as AuthTierDescriptor[]

/** 篡改活数组用：记原值，逐条还原（不靠 `resetModules`，避免与 DOM 夹具抢模块实例） */
const snapshots = new Map<AuthTierDescriptor, AuthTierDescriptor>()

function tamper(row: AuthTierDescriptor, patch: Partial<AuthTierDescriptor>): void {
  if (!snapshots.has(row)) snapshots.set(row, { ...row })
  Object.assign(row, patch)
}

afterEach(() => {
  for (const [row, copy] of snapshots) Object.assign(row, copy)
  snapshots.clear()
})

describe('1097 L1-1 注册表 · 出厂形状', () => {
  test('自检绿灯；id 唯一且与 `AUTH_TIER_IDS` 同集；线值不越表', () => {
    expect(authTierTableProblem()).toBeUndefined()
    const ids = table.map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...AUTH_TIER_IDS].sort()).toEqual([...ids].sort())
    for (const row of table) expect(AUTH_TIER_IDS).toContain(row.wireTier)
  })

  test('内置默认档是「自动审批」，且它自己在可默认集里（默认档不可选 = 死链）', () => {
    expect(BUILTIN_DEFAULT_TIER).toBe('auto-approve')
    expect(defaultableAuthTiers().map((row) => row.id)).toContain(BUILTIN_DEFAULT_TIER)
    expect(authTierOf(BUILTIN_DEFAULT_TIER)?.policy).toBeNull()
  })

  test('每一行都写满 §2 七条红线（写「无红线」的行等于假承诺）', () => {
    for (const row of table) {
      expect([...row.redLineKeys].sort()).toEqual([...AUTH_RED_LINE_KEYS].sort())
    }
  })

  test('高危档只有 `confirmOnSelect` 为真的那一行需要行内确认（Q-05 只问表）', () => {
    for (const row of table) expect(authTierNeedsConfirm(row.id)).toBe(row.confirmOnSelect === true)
    expect(table.filter((row) => authTierNeedsConfirm(row.id))).toHaveLength(1)
  })

  test('菜单只读 `selectable`：不可选项进不了用户面', () => {
    expect(selectableAuthTiers().length).toBeGreaterThanOrEqual(2)
    expect(selectableAuthTiers().map((row) => row.order)).toEqual(
      [...selectableAuthTiers().map((row) => row.order)].sort((a, b) => a - b),
    )
    expect(authTierSelectableId('nope')).toBeNull()
  })
})

describe('1097 L1-1 注册表 · 自检的牙（把表改成假话必须当场红）', () => {
  const danger = table.find((row) => row.tone === 'danger')!

  test('把未落码的 `engine.start` 写进 suppresses → 自检点名该面（工单红线）', () => {
    tamper(danger, { suppresses: ['engine.start' as AuthTierDescriptor['suppresses'][number]] })
    const problem = authTierTableProblem() ?? ''
    expect(problem).toContain('engine.start')
    expect(UNGOVERNED_SURFACES).toContain('engine.start')
    expect(UNGOVERNED_SURFACES).toContain('engine.stop')
  })

  test('抑制计划确认门 → 自检红（Q-02 未签，本批不动门语义）', () => {
    tamper(danger, { suppresses: ['plan.gate'] })
    expect(authTierTableProblem() ?? '').toContain('plan.gate')
  })

  test('suppresses 与红线集相交 → 自检红（工单硬断言：高危面不许被档位短路）', () => {
    const row = table.find((item) => item.suppresses.length > 0)!
    expect(row.suppresses).toContain('tool.approval')
    tamper(row, { redLineKeys: ['tool.approval'] as unknown as AuthTierDescriptor['redLineKeys'] })
    expect(authTierTableProblem() ?? '').toContain('相交')
  })

  test('两档共用同一覆盖值 → 自检红（矩阵必须一对一，否则「切档等于没切」）', () => {
    const [a, b] = selectableAuthTiers()
    tamper(b, { policy: a.policy ?? 'ask' })
    expect(authTierTableProblem() ?? '').not.toBe('')
  })

  test('内置默认档被踢出可默认集 → 自检红', () => {
    const builtin = authTierOf(BUILTIN_DEFAULT_TIER)!
    tamper(builtin, { defaultable: false })
    expect(authTierTableProblem() ?? '').not.toBe('')
  })

  test('红线集清空 → 自检红（R-01…R-07 不许被档位带走）', () => {
    tamper(danger, { redLineKeys: [] })
    expect(authTierTableProblem() ?? '').not.toBe('')
  })
})

describe('1097 L1-5 档位 → 判定核边界产品', () => {
  test('三档 × 覆盖矩阵：无覆盖的档返回空对象，宿主展开即「不注入」', () => {
    expect(authTierPolicyOverride('auto-approve')).toEqual({})
    expect(authTierPolicyOverride('ask-every-time')).toEqual({
      policyOverride: 'ask',
      policyReason: 'auth.tier.ask-every-time',
    })
    expect(authTierPolicyOverride('full-access')).toEqual({
      policyOverride: 'allow',
      policyReason: 'auth.tier.full-access',
    })
    expect(authTierPolicyOverride('nope')).toEqual({})
  })

  test('R-07：来值已是 deny（规划态只读）时原样退回，档位不得放宽', () => {
    const incoming = { policyOverride: 'deny' as const, policyReason: 'workspace.plan.readonly' }
    for (const id of AUTH_TIER_IDS) {
      expect(authTierPolicyOverride(id, incoming)).toEqual(incoming)
    }
  })

  test('产品里的 reason 是机器码，不是文案（审计与界面各自本地化）', () => {
    for (const id of AUTH_TIER_IDS) {
      const product = authTierPolicyOverride(id)
      if (!product.policyReason) continue
      expect(product.policyReason).toMatch(/^[a-z][\w.-]*$/)
      expect(product.policyReason).toBe(authTierOf(id)?.policyReason)
    }
  })
})

describe('1097 L1-2 门面 · 转发清单与注册表一一对应', () => {
  test('注册表每一个导出都能在门面里找到同名转发', () => {
    const source = readFileSync(REGISTRY, 'utf8')
    const exported = [...source.matchAll(/^export (?:const|function|interface|type) (\w+)/gm)].map(
      (match) => match[1],
    )
    expect(exported.length).toBeGreaterThanOrEqual(12)
    const facade = readFileSync(FACADE, 'utf8')
    for (const name of exported) {
      const forwarded = new RegExp(`^\\s*(?:type\\s+)?${name},?$`, 'm').test(facade)
      expect(facade, `门面漏转发 ${name}`).toContain(name)
      expect(forwarded, `门面没有把 ${name} 列进入口清单`).toBe(true)
    }
  })

  test('界面侧只经门面取档位（注册表文件不被组件直接 import）', () => {
    const faces = [
      'components/workspace/AuthTierChip.tsx',
      'components/workspace/AuthTierMenu.tsx',
      'components/settings/SettingsAuthTierSection.tsx',
      'services/auth-tier-prefs.ts',
    ]
    for (const face of faces) {
      const code = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src', face), 'utf8')
      expect(code, `${face} 直连了注册表文件`).not.toContain("from '@/workspace/authTiers'")
    }
  })

  test('芯片箭头沿用既有 sprite，档位图标只读表（1091 FE-04 零新增图标）', () => {
    expect(AUTH_TIER_CHIP_ICON).toBe('i-chevron-down')
    const sprites = new Set(
      readFileSync(join(ROOT, 'apps/desktop/src/renderer/index.html'), 'utf8').match(/id="i-[\w-]+"/g) ?? [],
    )
    for (const row of selectableAuthTiers()) {
      expect(sprites.has(`id="${row.icon}"`), `注册表里的图标 ${row.icon} 不在 sprite 集`).toBe(true)
      expect(authTierView(row.id).icon).toBe(row.icon)
      expect(authTierView(row.id).labelKey).toBe(row.labelKey)
    }
    expect(authTierView('nope').tone).toBe(authTierView(BUILTIN_DEFAULT_TIER).tone)
  })
})
