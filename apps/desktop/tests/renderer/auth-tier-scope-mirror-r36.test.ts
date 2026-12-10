import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { BUILTIN_DEFAULT_TIER } from '@/workspace/authTier'

/**
 * 1097 第 36 轮 · 作用域镜像触发面从两枚补到七枚（R-1 效力层）。
 *
 * 它与 `auth-tier-storage.test.ts` ⑤ 组的装配线源码锁**成对**：源码锁证「那七枚写点各自都挂了
 * `syncAuthTierMirror()`」，本文件证「挂上之后确实会把宿主位推到**新作用域**的生效档」——
 * 只测前者会漏掉「函数体被掏空」这一类（串还在、调用点还在、什么都不推），所以本文件刻意不读源文件，
 * 只走假件计数；反向探针共九条 P-R36a…i（五枚逐腿 + 全摘 + 顺序反钉 + 掏空函数体 + 回收面回归对照，脚本 `docs/test-evidence/1097-accept-r36/scripts/e36-00-probes.mjs`），其中 P-R36f 把 `syncAuthTierMirror()` 的函数体清空——⑤ 组源码锁（第 36 轮 N-1 加固后只在「代码面」上比）不红，本文件的效力断言必须红。
 *
 * 五枚新腿逐枚过一遍（第 34 轮 M-2 只挂了 `:824` 与 `:2443`）：
 * `:1452` 换账号重载后重设指针 / `:1565` 可见集重排后的回落（含落空成 `null`）/
 * `:2475` 新建并切入工作区 / `:2573` `reloadWorkspaceRecords` 回落 / `:2639` `selectSession` 跨工作区点会话。
 *
 * 工单让我判的语义问题（`:1452`/`:1565` 要不要排在载盘之后）在本文件里是**断言**不是散文：
 * 见「载盘无关」与「顺序源码锁」两例。结论是直接挂即可，理由是默认层读侧实时读盘且过归属闸
 * （`services/auth-tier-prefs.ts:290-294` 的 `rawWorkspaceTier()` → `ownedRow()`），
 * 而 `hydrateAuthTierMemory()` 只灌**会话**行、与默认层无关。
 *
 * 假件口径照抄 `auth-tier-storage.test.ts:31-96`（同一套 prefs / 桥面替身），只把 `readLastWorkspace`
 * 做成可控指针——本文件的「写指针」就是给 `mocks.scope` 赋值，与被冒充的 `writeLastWorkspace` 同形。
 */

const mocks = vi.hoisted(() => ({
  setExternalConfirmPolicy: vi.fn(async (_value: unknown) => null),
  writePluginValue: vi.fn(),
  uid: 'user-1',
  scope: 'ws-alpha',
  rows: new Map<string, Record<string, unknown>>(),
  other: new Map<string, Record<string, unknown>>(),
}))

const NS = 'spaceforge.authRunTier'

vi.mock('@/runtime/adapters/electron/bridge', () => ({ desktopBridge: () => mocks }))
vi.mock('@/services/auth', () => ({
  authService: { onSessionChange: () => () => undefined },
  authStore: { get: () => ({ session: mocks.uid ? { user: { id: mocks.uid } } : null }) },
}))
vi.mock('@/services/prefs', () => ({
  prefsService: {
    readPluginValue: (pluginId: string, key: string) => (pluginId === NS ? mocks.rows.get(key) : mocks.other.get(key)),
    writePluginValue: (pluginId: string, key: string, value: unknown) => {
      mocks.writePluginValue(pluginId, key, value)
      const target = pluginId === NS ? mocks.rows : mocks.other
      if (value === undefined) target.delete(key)
      else target.set(key, value as Record<string, unknown>)
    },
    pluginValues: (pluginId: string) => (pluginId === NS ? { ...Object.fromEntries(mocks.rows) } : { ...Object.fromEntries(mocks.other) }),
  },
  readLastWorkspace: () => mocks.scope,
  writeLastWorkspace: () => {},
}))

import { authTierMemorySize, pruneSessionTiers, resetAuthTierMemory, resolveEffectiveTier, syncAuthTierMirror, writeSessionTier, writeWorkspaceDefaultTier } from '@/services/auth-tier-prefs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 第 36 轮 N-4：本件「顺序源码锁」的四枚 needle 走代码面（剔 trimStart 后以 // 开头的整行，不剥「// 到行尾」），与 `auth-tier-storage.test.ts` 的读侧同口径。整行注释化后旧口径仍命中 ⇒ 顺序锁会替一条已被摘掉的接线作证；跨行 needle 还顺带得到行尾统一（`join('\n')`）
const SRC = 'apps/desktop/src/renderer/src'
const WORKSPACE = `${SRC}/components/WorkspaceView.tsx`
const PREFS = `${SRC}/services/auth-tier-prefs.ts`
const pushes = (): unknown[] => mocks.setExternalConfirmPolicy.mock.calls.map((call) => call[0])
const flushPushes = (): Promise<void> => new Promise((resolvePromise) => void setTimeout(resolvePromise, 0))

beforeEach(() => {
  mocks.rows.clear()
  mocks.other.clear()
  mocks.uid = 'user-1'
  mocks.scope = 'ws-alpha'
  resetAuthTierMemory()
  mocks.setExternalConfirmPolicy.mockClear()
  mocks.writePluginValue.mockClear()
})

afterEach(() => {
  resetAuthTierMemory()
  mocks.rows.clear()
  mocks.other.clear()
})

describe('1097 第 36 轮 · R-1 效力层：五枚新增指针写点各自「写指针 ⇒ 推镜像」', () => {
  test('五枚腿逐枚过一遍：指针挪完那一刻生效链已变但宿主位不动，`syncAuthTierMirror()` 才跟上——漏挂即停在 `allow`', async () => {
    writeWorkspaceDefaultTier('full-access') // 配在当下作用域 `ws-alpha`（写侧自身就推一次 allow）
    mocks.scope = 'ws-raised'; writeWorkspaceDefaultTier('full-access') // 再配一枚「抬档方向」的目标区，给 `:2573` 那枚腿用
    mocks.scope = 'ws-alpha'
    await flushPushes()
    expect(pushes().at(-1), '起点：A 区配了 full-access，宿主位是 allow').toMatchObject({ policyOverride: 'allow' })
    mocks.setExternalConfirmPolicy.mockClear()
    const LEGS: Array<[string, string | null, 'allow' | 'ask']> = [
      [':1452 换账号重载后重设指针 → 新账号名下没配过的区', 'ws-fresh', 'ask'],
      [':1565 可见集重排后的回落 → 落空（无作用域，读进程内标量）', null, 'ask'],
      [':2475 新建并切入工作区 → 必然没有 `ws.<id>` 行', 'ws-new', 'ask'],
      [':2573 reloadWorkspaceRecords 回落 → 另一枚配过 full-access 的区', 'ws-raised', 'allow'],
      [':2639 selectSession 跨工作区点会话 → 未配过的区', 'ws-bare', 'ask'],
    ]
    for (const [leg, scope, want] of LEGS) {
      mocks.scope = scope // 这一行就是那一枚写点写下去之后的状态
      expect(resolveEffectiveTier(null).tier, `${leg}：生效链当场就该随指针变（不然不需要重镜像）`).toBe(want === 'allow' ? 'full-access' : BUILTIN_DEFAULT_TIER)
      await flushPushes()
      expect(pushes(), `${leg}：只挪指针不重镜像时宿主位不该已经变——这条钉的是缺陷形状本身`).toHaveLength(0)
      syncAuthTierMirror() // 写点上挂的正是这一句
      await flushPushes()
      expect(pushes(), `${leg}：一次指针写点只该推一次`).toHaveLength(1)
      expect(pushes().at(0), leg).toMatchObject({ policyOverride: want }) // 只锁策略值：`allow` 那枚还带 `policyReason` 消息键（`authTierPolicyOverride` 的形制，见 `tests/renderer/auth-tier-registry.test.ts:136`），档名不进结构字段由那条锁管
      expect(Object.keys(pushes().at(0) as Record<string, unknown>).sort(), `${leg}：载荷只增策略两枚键`).toEqual(want === 'allow' ? ['policyOverride', 'policyReason'] : ['policyOverride'])
      mocks.scope = 'ws-alpha'; syncAuthTierMirror(); await flushPushes(); mocks.setExternalConfirmPolicy.mockClear() // 复位到起点，下一枚腿同条件出发
    }
  })

  test('收严：两枚都配了同一档的区之间挪指针，`syncAuthTierMirror()` 照推一次（不把「值没变」当成「不用推」）', async () => {
    writeWorkspaceDefaultTier('full-access')
    mocks.scope = 'ws-twin'; writeWorkspaceDefaultTier('full-access')
    mocks.scope = 'ws-alpha'
    await flushPushes()
    expect(resolveEffectiveTier(null).tier).toBe('full-access')
    mocks.setExternalConfirmPolicy.mockClear()
    mocks.scope = 'ws-twin' // A → 同档的另一枚区：生效档字符串没变
    expect(resolveEffectiveTier(null).tier).toBe('full-access')
    syncAuthTierMirror()
    await flushPushes()
    expect(pushes(), '宿主位是进程级单值、可被别的腿打回 ask，「同值」不等于「已推过」——吞掉这次推送就把 R-1 那条撤掉的早退从另一头写了回来').toHaveLength(1)
    expect(pushes().at(0)).toMatchObject({ policyOverride: 'allow' })
  })
})

describe('1097 第 36 轮 · R-1 语义判定：`:1452`/`:1565` 排在载盘之前还是之后', () => {
  test('默认层镜像与会话载盘无关：盘上有区行而内存未载 ⇒ `syncAuthTierMirror()` 推的就是盘上那档', async () => {
    mocks.rows.set('ws.ws-alpha', { defaultAuthTier: 'full-access', owner: 'user-1' }) // 直接铺盘（绕开写侧），模拟「行已在盘上、这一轮还没载进内存」
    mocks.rows.set('session.sess-late', { tier: 'full-access', owner: 'user-1' }) // 同上：会话行落盘但未载
    expect(authTierMemorySize(), '前置条件：会话内存工作集确实是空的（未载盘）').toBe(0)
    syncAuthTierMirror()
    await flushPushes()
    expect(pushes(), '默认层读侧实时读盘（`rawWorkspaceTier` → `ownedRow`），不等 hydrate 也能推出正确值 ⇒ 直接挂是安全的').toEqual([{ policyOverride: 'allow', policyReason: 'auth.tier.full-access' }])
    expect(resolveEffectiveTier(null).source).toBe('workspace') // 生效链落在工作区（用户）层，不是内置兜底
  })

  test('换账号后同一枚 sync 只收不抬：盘上行 `owner` 不命中当下 uid ⇒ 落回内置层并推 ask', async () => {
    writeWorkspaceDefaultTier('full-access') // user-1 名下 ws-alpha
    await flushPushes()
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })
    mocks.uid = 'user-2' // 同机换账号不登出（WV `:1100` 那条腿的场景）：指针尚未挪动，行还是上一账号的
    expect(resolveEffectiveTier(null).tier, '别人的区不是我的档位作用域').toBe(BUILTIN_DEFAULT_TIER)
    mocks.scope = 'ws-alpha'; syncAuthTierMirror() // `:1452` 那枚形制：重设指针 + 同批重镜像
    await flushPushes()
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'ask' })
    expect(row('ws.ws-alpha'), '本例只判镜像方向，不得顺手把上一账号的行删掉（M-1 归属闸）').toBeDefined()
    writeSessionTier('sess-live', 'full-access'); mocks.setExternalConfirmPolicy.mockClear() // 回收面同批对照：新账号自己的会话档
    pruneSessionTiers([])
    await flushPushes()
    expect(pushes(), 'S-2 护栏：空名单整轮跳过，不该有任何镜像动作').toHaveLength(0)
  })

  test('顺序源码锁：`resetAuthTierMemory()` 同步跑在 `loadSessions()` 之前，且复位体内是「清标量 → 载盘 → 推镜像」', () => {
    const workspace = read(WORKSPACE)
    const prefs = read(PREFS)
    expect(workspace).toContain('resetAuthTierMemory(); void handlersRef.current?.loadSessions()') // `:1100`：先复位再重载 ⇒ `:1452`/`:1565` 天然排在载盘之后
    expect(prefs).toContain('runtimeDefaultTier = null; hydrateAuthTierMemory()') // `:151`：标量清零与载盘同一行，下一行才是推镜像
    expect(prefs).toContain('function tierScopeId(): string | null {\n  return readLastWorkspace(currentUid())\n}') // `:247-249`：作用域是实时解析，不是缓存值
    expect(prefs).toContain('return ownedRow(WS_PREFIX + scope)?.[DEFAULT_TIER_FIELD]') // `:293`：默认层每次读盘并过归属闸
  })
})

const row = (key: string): Record<string, unknown> | undefined => mocks.rows.get(key)
