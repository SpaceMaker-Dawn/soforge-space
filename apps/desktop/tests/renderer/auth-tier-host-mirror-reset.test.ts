import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  setExternalConfirmPolicy: vi.fn(async (_value: unknown) => null), // 真桥面替身：本文件的断言正是要读它收到的值
}))

const flushPushes = (): Promise<void> => new Promise((resolve) => void setTimeout(resolve, 0)) // 第 29 轮 B2：原这行是死 mock（`@/services/desktop` 不在被测模块的 import 图里——`auth-tier-prefs.ts` 只 import `@/runtime/adapters/electron/bridge`，而 bridge 已整层 mock），换成 A2 之后用例真正需要的「等推送结算」助句：`pushedTier` 改在成功分支记账 ⇒ 断言 prune 前须让队列走完
vi.mock('@/runtime/adapters/electron/bridge', () => ({ desktopBridge: () => mocks }))

import {
  authTierMemorySize,
  pruneSessionTiers,
  readSessionTier,
  resetAuthTierMemory,
  writeWorkspaceDefaultTier,
  writeSessionTier,
} from '@/services/auth-tier-prefs'
import { authTierPolicyOverride, BUILTIN_DEFAULT_TIER, type AuthTierId } from '@/workspace/authTier'

/**
 * 1097 第 23b 轮（P1-1 渲染层三条腿）：宿主位是进程级单值，渲染层内存自第 33 轮起虽已落盘（`auth-tier-storage.test.ts` 钉的那一层），
 * 但**载盘只在复位那条腿发生**（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` 的 `resetAuthTierMemory()` → `hydrateAuthTierMemory()`）
 * ⇒ 刷新/重载、登出、删会话三处都会留下「界面显示默认档、外部技能链照旧免应答」的错位。
 * 本轮把三处接上：挂载同步 + 登出复位（`App.tsx`）+ 会话收敛（`WorkspaceView.tsx` 的 `pruneSessionTiers()`），
 * 并把 `pruneSessionTiers()` 改成「删掉的会话正是当前镜像那一档时重推生效链默认层」。
 *
 * 分层与第 23a 轮宿主腿同形（见 `host/tests/main/external-policy-account-reset.test.ts`）：
 * - **形制层（源码锁）**：三处接线都只有组件挂载/登出/会话列表刷新才会执行，测试环境里没有等价的
 *   真入口（本目录既有用例也不整树挂 `<App />`，`tool-approval-dom.test.tsx` 用的是 harness 组件）
 *   ⇒ 按本仓纪律钉源码同形文本，并把锁写窄：断言的是「哪一行的哪条语句」而不是「文件里出现过这个函数名」。
 * - **效力层（真模块 + 真桥面记账）**：`resetAuthTierMemory()` / `pruneSessionTiers()` 被调后，
 *   桥面**真的**收到复位值 `{ policyOverride: 'ask' }`，且不残留 `policyReason`、不出现档名字符串。
 *
 * 回退探针（结果写回报告）：删掉 `App.tsx` 的两处接线行 ⇒ 第 1/2 例红；把 `pruneSessionTiers()`
 * 退回「只删键不重推」的原形 ⇒ 第 5 例红；把 `WorkspaceView.tsx:1369` 的调用删掉 ⇒ 第 3 例红。**第 25 轮追加两枚**：把 `writeSessionTier()` 的同值早退补回来 ⇒ R-1 效力例红（其余例不受影响）；拆掉 `handleAuthExpired()` 里那句复位 ⇒ 锁①的计数锁与锁④同时红。三枚探针都是整行替换，行号零位移。**第 29 轮追加三枚**：拆掉 `WorkspaceView.tsx` 的换账号复位接线 ⇒ 锁⑤红；去掉 `pruneSessionTiers()` 的存活会话那一眼 ⇒ B1 反证 B 红；把 `pushedTier` 的赋值搬回结算前 ⇒ A2 效力例红（三枚也都是整行替换）。
 */

// tests/renderer → apps/desktop → apps → 仓根：四跳（上跳数同 `tests/renderer/external-confirm-wait.test.ts`、`tests/renderer/auth-tier-registry.test.ts` 的 ROOT）
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 第 36 轮 N-4：本件五枚源码锁（锁①②③④⑤）的 `toContain` 与全文本计数一律改走「代码面」——把 `App.tsx:501` 或 `WorkspaceView.tsx:1100` 整行加 `// ` 前缀，旧口径下文本仍在：计数不掉、同形串仍命中 ⇒ 接线被注释掉也全绿。口径同 `auth-tier-storage.test.ts`：只剔 trimStart 后以 // 开头的整行，不剥「// 到行尾」
const APP = 'apps/desktop/src/renderer/src/App.tsx'
const WORKSPACE = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'

function pushes(): unknown[] {
  return mocks.setExternalConfirmPolicy.mock.calls.map((call) => call[0])
}

beforeEach(() => {
  resetAuthTierMemory()
  mocks.setExternalConfirmPolicy.mockClear()
})

describe('1097 第 23b 轮 P1-1 渲染层腿：挂载 / 登出 / 会话收敛都把档位镜像回宿主', () => {
  test('源码锁①：挂载 effect（`}, []` 那一处）里调 `resetAuthTierMemory()`，且全文件三处复位三缺一即红', () => {
    const app = read(APP)
    // 只在唯一的挂载 effect 里：`App.tsx` 另两处 effect 按 `[view]` / `[isMember]` 重复触发，
    // 挂在那儿会变成「切视图就把用户选的档位冲掉」——那是一枚新缺陷，不是复位。
    const mount = app.slice(app.lastIndexOf('useEffect(() => {'), app.indexOf('  }, [])'))
    expect(mount.length, '取不到挂载 effect ⇒ 形制被改动，本锁须按实测改写').toBeGreaterThan(0)
    expect(mount).toContain('resetAuthTierMemory()')
    // 同形锁：接线是同行扩写（本批硬约束＝该文件行数不变），不是新起一行
    expect(app).toContain(
      "onAuthExpired(() => handlersRef.current.handleAuthExpired()); resetAuthTierMemory()",
    )
    // 反证①：只 import 不调用（或调一次却漏了登出）都会在这里红
    expect(app.match(/resetAuthTierMemory\(\)/g)).toHaveLength(3) // 第 25 轮 R-3 起是三处：挂载同步 / 登出 / 令牌过期。本枚是全文件计数锁（漏接一条腿即红），各腿落在哪个函数体由锁①②④分别点名
    expect(app).toContain("import { prefsService } from '@/services/prefs'; import { resetAuthTierMemory } from '@/services/auth-tier-prefs'")
  })

  test('源码锁②：`handleLogout()` 体内复位档位内存，与登出清理同一串', () => {
    const app = read(APP)
    const body = app.slice(app.indexOf('async function handleLogout()'), app.indexOf('function handleAuthExpired()'))
    expect(body.length, '取不到 handleLogout 体').toBeGreaterThan(0)
    expect(body).toContain('await logoutSession()')
    expect(body).toContain('resetAuthTierMemory()')
    expect(body).toContain('resetMembershipNotice(); resetAuthTierMemory()')
  })

  test('源码锁③：会话收敛与 1088 的 `pruneAgentContext` 同处、同一份 id 清单', () => {
    const wv = read(WORKSPACE)
    expect(wv).toContain(
      'pruneAgentContext(docs.map((doc) => doc.id)); pruneSessionTiers(docs.map((doc) => doc.id))',
    )
    // 反证：唯一调用点，且参数就是那份 `docs` 清单（写成注释里的名字、或换了 id 来源都不算接上）
    expect(wv.match(/pruneSessionTiers\(docs\.map/g)).toHaveLength(1)
    expect(wv).toContain("} from '@/services/agent-context-prefs'; import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs'") // 1097 第 34 轮 S-3：同 specifier 的重复导入已并进这一朵花括号，锁的就是合并后的形制（合并前两枚 `from '@/services/auth-tier-prefs'` 各自成句，旧串在 WV 里已不存在）
  })

  test('效力层：`resetAuthTierMemory()` 真推一次 `{ policyOverride: ask }`，不残留 reason、不漏档名', () => {
    writeSessionTier('sess-23b', 'full-access')
    expect(pushes().at(-1)).toEqual({
      policyOverride: 'allow',
      ...authTierPolicyOverride('full-access'),
    })
    resetAuthTierMemory()
    expect(pushes()).toHaveLength(2)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    expect(pushes().at(-1)).not.toHaveProperty('policyReason')
    expect(JSON.stringify(pushes().at(-1))).not.toContain('full-access')
    // 内存真的清了（不是只推了个值）：内置默认档回到生效链
    expect(authTierMemorySize()).toBe(0)
    expect(readSessionTier('sess-23b')).toBeNull()
    // 内置默认档本身不是 `allow` ⇒ 复位推的确实是宿主缺省形态，而不是把某个档位倒推回去
    expect(authTierPolicyOverride(BUILTIN_DEFAULT_TIER).policyOverride ?? 'ask').not.toBe('allow')
  })

  test('效力层：删掉镜像中那一档的会话后重推默认层；没删到镜像源就不重推', async () => {
    // 主案（Leader 点名的判据）：唯一选了 full-access 的会话被删 ⇒ 宿主位必须离开 allow
    writeSessionTier('sess-allow', 'full-access')
    expect(pushes()).toHaveLength(1)
    await flushPushes(); pruneSessionTiers(['sess-other']) // 第 29 轮 A2：`pushedTier` 在成功分支记账，结算前 prune 看不见镜像源
    expect(pushes()).toHaveLength(2)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    expect(readSessionTier('sess-allow')).toBeNull()

    // 反证：会话仍在（没删到镜像源）⇒ 一律不多推，用户的 full-access 不被 prune 冲掉
    resetAuthTierMemory()
    mocks.setExternalConfirmPolicy.mockClear()
    writeSessionTier('sess-allow', 'full-access')
    pruneSessionTiers(['sess-allow'])
    expect(pushes()).toHaveLength(1)
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })

    // 重推的是「生效链」而不是硬编码 ask：删掉会话后运行期默认层仍是 full-access ⇒ 回到 allow
    resetAuthTierMemory()
    mocks.setExternalConfirmPolicy.mockClear()
    writeWorkspaceDefaultTier('full-access')
    writeSessionTier('sess-ask', 'ask-every-time')
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    await flushPushes(); pruneSessionTiers(['sess-other'])
    expect(pushes()).toHaveLength(3)
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })
  })

  test('效力层（R-1）：同值重选照旧镜像宿主——「重选同一档」必须是可用的重新授权入口', () => {
    // 现场：会话层已落高危档、宿主位被上一次推送抬到免应答。真机上此刻宿主位可能已被登出 / 换账号 /
    // 删会话任一条腿打回逐次确认，而渲染层内存里那一档还在（刷新才清空）⇒ 本例只清桥面记账、
    // 不调 `resetAuthTierMemory()`，模拟的正是「宿主位没了、内存没清」这条错位（第 19 轮 R-1 的成因）
    writeSessionTier('sess-r1', 'full-access')
    expect(pushes()).toHaveLength(1)
    mocks.setExternalConfirmPolicy.mockClear()
    writeSessionTier('sess-r1', 'full-access')
    expect(pushes(), '同值早退 ⇒ 重选同档不再推送：界面显示完全访问、外部链照旧逐次问（判据 5(c) 的 REPICK_SAME）').toHaveLength(1)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'allow', ...authTierPolicyOverride('full-access') })
    // 修的是推送，不是内存形状：`Map.set` 幂等，会话层仍只一枚、读回同值
    expect(readSessionTier('sess-r1')).toBe('full-access')
    // 反证①：`ask` 档同值重选同样「每点一次推一枚」，产物仍是宿主缺省形制（不带半个覆盖、不漏档名）
    writeSessionTier('sess-r1', 'ask-every-time')
    const before = pushes().length
    writeSessionTier('sess-r1', 'ask-every-time')
    expect(pushes()).toHaveLength(before + 1)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    expect(JSON.stringify(pushes().at(-1))).not.toContain('ask-every-time')
    // 反证②：R-1 只放开「同值也推」，写侧校验一字未松——表外值仍不写、不推
    const held = pushes().length
    writeSessionTier('sess-r1', 'retired-tier' as AuthTierId)
    expect(pushes()).toHaveLength(held)
    expect(readSessionTier('sess-r1')).toBe('ask-every-time')
  })

  test('源码锁④（R-3）：`handleAuthExpired()` 体内同样复位，与 `handleLogout()` 同形对称', () => {
    const app = read(APP)
    const body = app.slice(app.indexOf('function handleAuthExpired()'), app.indexOf('function openSettings('))
    expect(body.length, '取不到 handleAuthExpired 体 ⇒ 形制被改动，本锁须按实测改写').toBeGreaterThan(0)
    // 同形锁：与 `handleLogout()` 里那句逐字同形（同行扩写，该文件行数不变＝硬约束）
    expect(body).toContain('closeStore()')
    expect(body).toContain('resetMembershipNotice(); resetAuthTierMemory()')
    expect(body.match(/resetAuthTierMemory\(\)/g)).toHaveLength(1)
    // 视图守卫仍在位，本批不为复位绕过它：登录 / 启动态直接 return，那条路径由挂载同步与账号变更链兜
    // （残余面按实测登记在第 25 轮交付报告，不写成界面上的第二真相源）
    expect(body).toContain("if (viewRef.current === 'signin' || viewRef.current === 'boot') return")
  })
})

describe('1097 第 29 轮：同机换账号复位（A1）／镜像源按成功推送认定（A2）／prune 不再过回收（B1）', () => {
  test('源码锁⑤（A1）：`storeSignature` effect 先复位档位内存再重载会话，渲染层复位面共四处', () => {
    const wv = read(WORKSPACE)
    const effect = wv.slice(wv.indexOf('const storeSignature = store ? userId :'), wv.indexOf('}, [storeSignature])'))
    expect(effect.length, '取不到 storeSignature effect ⇒ 形制被改动，本锁须按实测改写').toBeGreaterThan(0)
    // 同形锁：接线是同行扩写（本批硬约束＝该文件行数不变），且必须排在 `loadSessions()` **之前**——
    // prune 就在 loadSessions 里跑，晚一步会拿上一账号残留的档位把宿主位又镜像回去。
    expect(effect).toContain('resetAuthTierMemory(); void handlersRef.current?.loadSessions()')
    expect(wv.match(/resetAuthTierMemory\(\)/g)).toHaveLength(1) // 本文件只有这一处调用（import 那枚不带括号，不计）
    // 反证：渲染层复位面少任何一处即红（`App.tsx` 三处 + `WorkspaceView.tsx` 一处）
    const sites = [APP, WORKSPACE].reduce((total, rel) => total + (read(rel).match(/resetAuthTierMemory\(\)/g)?.length ?? 0), 0)
    expect(sites, '第 29 轮 A1 起渲染层复位是四处：挂载同步 / 登出 / 令牌过期 / 同机换账号').toBe(4) // 第 30 轮登记：这枚计数锁在回退探针的注入态下不单独变红——同用例 :185 的同形锁先失败截住它（逐条读数自陈于 docs/test-evidence/1097-accept-r29/p940-probes29.out:16）；要逐枚观察「缺一即红」须拆掉前一条锁
  })

  test('效力层（B1）：删掉同档两会话之一不重镜像；唯一镜像源被删仍重推缺省', async () => {
    // 反证 A（第 23b 轮主案不得坏）：唯一持档会话被删 ⇒ 宿主位必须离开 allow
    writeSessionTier('sess-b1-only', 'full-access')
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockClear()
    pruneSessionTiers(['sess-other'])
    expect(pushes()).toHaveLength(1)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })

    // 反证 B（B1 新增）：另一枚存活会话仍持同一档 ⇒ 宿主位没被删空，一律不重推
    resetAuthTierMemory()
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockClear()
    writeSessionTier('sess-b1-a', 'full-access')
    writeSessionTier('sess-b1-b', 'full-access')
    await flushPushes()
    expect(pushes()).toHaveLength(2)
    pruneSessionTiers(['sess-b1-b']) // 只删 a：b 存活且同为 full-access
    await flushPushes()
    expect(pushes(), '存活会话还持着同一档时重镜像＝把它的档位冲掉：界面显示完全访问、外部链照旧逐次问').toHaveLength(2)
    expect(readSessionTier('sess-b1-a')).toBeNull()
    expect(readSessionTier('sess-b1-b')).toBe('full-access')
  })

  test('效力层（A2）：推送落空不记账 ⇒ 删掉真正抬过宿主的那枚会话仍会重镜像', async () => {
    writeSessionTier('sess-a2', 'full-access') // 这一枚成功 ⇒ 镜像源记为 full-access
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockRejectedValueOnce(new Error('ipc down'))
    writeWorkspaceDefaultTier('ask-every-time') // 这一枚落空 ⇒ 不得把意图记成实况
    await flushPushes()
    expect(pushes()).toHaveLength(2)
    pruneSessionTiers(['sess-a2-alive']) // 删掉 sess-a2：宿主实况仍停在它抬起来的 allow。名单给的是**非空**一枚——第 34 轮 S-2 之后「空名单 + 盘上有行」判成「名单取不到」，整轮跳过，不再等价于「会话全删光」
    await flushPushes()
    expect(pushes(), '落空的推送若记了账，prune 就比不出镜像源 ⇒ 外部链永久免应答').toHaveLength(3)
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
  })
})
