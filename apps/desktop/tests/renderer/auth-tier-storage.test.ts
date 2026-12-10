import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

/**
 * 1097 第 33 轮 · 档位落盘（用户签字「排批落盘，兑现按工作区存」）+ 第 34 轮 · 落盘批必修与建议。
 *
 * 本文件钉的是**持久层**的四件事（工单硬约束 6 点名的四条），外加一枚装配线源码锁：
 * ① 写一次盘 → 复位那条腿之后读回同一档（刷新 / 重启仍生效）；
 * ② 盘上坏值只让本层不生效、带 `stale` 提示，**绝不回填、绝不改写盘上原行**；
 * ③ 工作区 A 的默认档不影响工作区 B（作用域指针一换，生效链立刻下探）；
 * ④ 换账号后盘上镜像与内存一起复位：宿主位被打回逐次确认，外账号的行既载不进内存、也不再被本轮 prune 越界收走。
 *
 * 装配线锁（⑤）单独一组：落盘若只是「模块里多了几个函数、没人调用」，上面四例会全绿而用户仍拿不到
 * 「重启生效」——所以本组直接读源文件，钉住 `AuthTierChip` / `SettingsAuthTierSection` / `WorkspaceView`
 * 三处真的走到写侧与回收侧，以及 `resetAuthTierMemory()` 体内「先载盘再推镜像」的顺序。
 *
 * 第 34 轮加的 ⑥ 组是本批的主战场，四条都属「第 33 轮全绿但行为有洞」那一类：
 * **M-1** 两条 prune 此前全程不看 `owner`，u2 名下会把 u1 的授权行连盘抹掉（越界删别人的数据）；
 * **M-2** 生效默认层随 `tierScopeId()` 变，但镜像触发面只有四写一复位，**工作区指针没挂重镜像**——
 * 从配了 `full-access` 的区切到未配的区，界面与设置页都说「逐次确认」而宿主位仍停在 `allow`（fail-open）；
 * **S-2** 名单为空被读成「全删光」，而 `WorkspaceView.tsx:1430` 在无桥 / 同步失败那条腿上传的就是 `[]`；
 * **S-1/S-4** 界面前置判据与「同值重写」的可观测性（旧断言在「吞写」下同样为真，锁不住）。
 *
 * 假件形状与 `tests/renderer/agent-context-prefs.test.ts` 同一口径（prefs 是内存 Map，`readLastWorkspace`
 * 可控），桥面替身照抄 `auth-tier-host-mirror-reset.test.ts:11` 的接法——`pushedTier` 只在成功分支记账
 * （第 29 轮 A2），所以 prune 相关用例要先 `flushPushes()` 再断言。
 */

const mocks = vi.hoisted(() => ({
  setExternalConfirmPolicy: vi.fn(async (_value: unknown) => null),
  writePluginValue: vi.fn(), // 1097 第 34 轮 S-4：写侧必须是可计数的替身，否则「同值重写有没有真写盘」这件事在断言里不可见
  uid: 'user-1',
  scope: 'ws-alpha',
  rows: new Map<string, Record<string, unknown>>(),
  other: new Map<string, Record<string, unknown>>(), // 别的命名空间（模式轴）——反证本批 prune 与写侧不越界
}))

const NS = 'spaceforge.authRunTier'

vi.mock('@/runtime/adapters/electron/bridge', () => ({ desktopBridge: () => mocks }))
vi.mock('@/services/auth', () => ({
  authService: { onSessionChange: () => () => undefined },
  authStore: { get: () => ({ session: mocks.uid ? { user: { id: mocks.uid } } : null }) }, // 真形制：store 初始态是 `{ session: null }`，从不整体返回 null
}))
vi.mock('@/services/prefs', () => ({
  prefsService: {
    readPluginValue: (pluginId: string, key: string) =>
      pluginId === NS ? mocks.rows.get(key) : mocks.other.get(key),
    writePluginValue: (pluginId: string, key: string, value: unknown) => {
      mocks.writePluginValue(pluginId, key, value) // 记账排在实现之前：吞写、少写都数得出来
      const target = pluginId === NS ? mocks.rows : mocks.other
      if (value === undefined) target.delete(key)
      else target.set(key, value as Record<string, unknown>)
    },
    pluginValues: (pluginId: string) =>
      pluginId === NS
        ? { ...Object.fromEntries(mocks.rows) }
        : { ...Object.fromEntries(mocks.other) },
  },
  readLastWorkspace: () => mocks.scope,
  writeLastWorkspace: () => {},
}))

import { BUILTIN_DEFAULT_TIER } from '@/workspace/authTier'
import {
  authTierMemorySize,
  authTierRunPolicy,
  hasTierScope,
  hasWorkspaceDefaultTier,
  pruneSessionTiers,
  pruneWorkspaceTierDefaults,
  readSessionTier,
  readWorkspaceDefaultTier,
  resetAuthTierMemory,
  resolveEffectiveTier,
  syncAuthTierMirror,
  writeSessionTier,
  writeWorkspaceDefaultTier,
} from '@/services/auth-tier-prefs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // 第 36 轮 N-4：读侧统一走「代码面」（只剔 trimStart 后以 // 开头的整行，不剥「// 到行尾」——真源里有含 // 的串，剥到行尾会误剔代码）。上批只在 `:378` 一处收口，本件 ⑤ 组其余例仍是全文本口径：整行注释化后 needle 仍是子串、计数仍是全文本 ⇒ 同族假绿。六语 JSON 实测零枚整行注释行 ⇒ 过滤对本件的 JSON 读侧是恒等（读数见 e36-07）
const SRC = 'apps/desktop/src/renderer/src'
const CHIP = `${SRC}/components/workspace/AuthTierChip.tsx`
const SETTINGS = `${SRC}/components/settings/SettingsAuthTierSection.tsx`
const WORKSPACE = `${SRC}/components/WorkspaceView.tsx`
const PREFS = `${SRC}/services/auth-tier-prefs.ts`

const row = (key: string) => mocks.rows.get(key)
const pushes = (): unknown[] => mocks.setExternalConfirmPolicy.mock.calls.map((call) => call[0])
const flushPushes = (): Promise<void> => new Promise((resolvePromise) => void setTimeout(resolvePromise, 0))
/** 某个盘上键被写了几次（S-4 的可观测面） */
const writesOf = (key: string): number =>
  mocks.writePluginValue.mock.calls.filter((call) => call[0] === NS && call[1] === key).length
/** 函数体直读（不是全文件 grep）：反向注入要红在「调用点被删掉」这一件事上，不能被同名注释救活 */
const bodyOf = (source: string, name: string): string => {
  const start = source.indexOf(`function ${name}(`)
  expect(start, `源文件里找不到 ${name}`).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf('\n}', start) + 2)
}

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

describe('1097 第 33 轮 · 落盘 ①：写一次盘，复位那条腿之后仍读回同一档', () => {
  test('会话覆盖档落 `session.<id>.tier`；`resetAuthTierMemory()`（挂载 / 换账号那条腿）之后读回同档并重镜像宿主', async () => {
    writeSessionTier('sess-33', 'full-access')
    expect(row('session.sess-33'), '芯片那一下没写盘 ⇒ 写侧调用点没挂上').toEqual({
      tier: 'full-access',
      owner: 'user-1',
    })
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockClear()
    resetAuthTierMemory() // 等价于刷新 / 重启后 `WorkspaceView.tsx:1100` 那条腿
    expect(readSessionTier('sess-33')).toBe('full-access')
    expect(resolveEffectiveTier('sess-33')).toEqual({
      tier: 'full-access',
      source: 'session',
      stale: false,
    })
    expect(authTierRunPolicy('sess-33')).toMatchObject({ policyOverride: 'allow' }) // 运行载荷也吃到重启后的那一档
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' }) // 复位推的是**默认链**（工作区层未配 ⇒ 内置层），不是把会话档硬抬回去
    expect(JSON.stringify(pushes().at(-1))).not.toContain('full-access') // 协议面只出策略值，档名不外泄
  })

  test('工作区默认档落 `ws.<id>.defaultAuthTier`；复位后仍由盘上读回（`has` 判据同源，恢复键不会误置灰）', () => {
    writeWorkspaceDefaultTier('ask-every-time')
    expect(row('ws.ws-alpha')).toEqual({ defaultAuthTier: 'ask-every-time', owner: 'user-1' })
    expect(hasWorkspaceDefaultTier()).toBe(true)
    resetAuthTierMemory()
    expect(readWorkspaceDefaultTier()).toBe('ask-every-time')
    expect(resolveEffectiveTier(null)).toEqual({
      tier: 'ask-every-time',
      source: 'workspace',
      stale: false,
    })
    expect(hasWorkspaceDefaultTier()).toBe(true)
  })

  test('同值重写**照旧推盘也照旧推宿主**（S-4：旧断言只比盘上字节与推送次数，在「吞写」下同样为真 ⇒ 改成数写侧调用）', async () => {
    writeSessionTier('sess-same', 'full-access')
    await flushPushes()
    const bytes = JSON.stringify(row('session.sess-same'))
    mocks.setExternalConfirmPolicy.mockClear()
    mocks.writePluginValue.mockClear()
    writeSessionTier('sess-same', 'full-access')
    expect(writesOf('session.sess-same'), '同值那一下若被早退吞掉，写次数就是 0 ⇒ 盘上行停在旧值，「重启仍生效」这件事当场断掉（第 34 轮 S-4 的反向注入靶）').toBe(1)
    expect(JSON.stringify(row('session.sess-same'))).toBe(bytes) // 字节同值仍要钉：写的是同一形状，不是二次变形
    expect(pushes(), '同值那一下若不推，重选同档就不再是重新授权入口（第 19 轮 R-1）').toHaveLength(1)
  })
})

describe('1097 第 33 轮 · 落盘 ②：盘上坏值只让本层不生效，绝不回填', () => {
  test('会话行是表外串 ⇒ 载盘跳过该会话，盘上原行一字不动', () => {
    mocks.rows.set('session.sess-bad', { tier: 'retired-tier', owner: 'user-1' })
    resetAuthTierMemory()
    expect(readSessionTier('sess-bad')).toBeNull()
    // 载盘那一道注册表校验只有「内存规模」能区分：生效链在解析处还会再过一次表，去掉校验时上面两条仍绿
    expect(authTierMemorySize(), '坏行连内存工作集都不该进——`pruneSessionTiers` 拿内存值与 `pushedTier` 比镜像源，脏值占位会把「没抬过宿主」误判成「抬过」').toBe(0)
    expect(row('session.sess-bad')).toEqual({ tier: 'retired-tier', owner: 'user-1' })
    expect(resolveEffectiveTier('sess-bad').source).toBe('builtin')
  })

  test('工作区行是表外串 ⇒ 本层不生效、落回内置层并带 `stale`，盘上原行一字不动', () => {
    mocks.rows.set('ws.ws-alpha', { defaultAuthTier: 'no-such-tier', owner: 'user-1' })
    const resolution = resolveEffectiveTier(null)
    expect(resolution.source).toBe('builtin')
    expect(resolution.stale).toBe(true)
    expect(resolution.staleValue).toBe('no-such-tier')
    expect(readWorkspaceDefaultTier()).toBeNull()
    expect(row('ws.ws-alpha')).toEqual({ defaultAuthTier: 'no-such-tier', owner: 'user-1' })
    // 坏值仍算「配过」：否则那枚坏行在设置页上没有清除入口（恢复键会置灰）
    expect(hasWorkspaceDefaultTier()).toBe(true)
  })

  test('非对象行与缺 `owner` 的行都按「本层没配」读，写侧下一次合法写会覆盖成合规形状', () => {
    mocks.rows.set('ws.ws-alpha', 'ask-every-time')
    mocks.rows.set('session.sess-orphan', { tier: 'full-access' })
    expect(resolveEffectiveTier('sess-orphan').source).toBe('builtin')
    expect(resolveEffectiveTier(null).source).toBe('builtin')
    writeWorkspaceDefaultTier('ask-every-time')
    expect(row('ws.ws-alpha')).toEqual({ defaultAuthTier: 'ask-every-time', owner: 'user-1' })
  })
})

describe('1097 第 33 轮 · 落盘 ③：工作区之间互不影响', () => {
  test('A 区的默认档不会漏进 B 区；指针切回来又读回 A 区那档', () => {
    writeWorkspaceDefaultTier('ask-every-time')
    mocks.scope = 'ws-beta'
    expect(resolveEffectiveTier(null)).toEqual({
      tier: BUILTIN_DEFAULT_TIER,
      source: 'builtin',
      stale: false,
    })
    expect(hasWorkspaceDefaultTier()).toBe(false)
    expect(authTierRunPolicy(null)).not.toHaveProperty('policyOverride')
    mocks.scope = 'ws-alpha'
    expect(readWorkspaceDefaultTier()).toBe('ask-every-time')
    expect(resolveEffectiveTier(null).source).toBe('workspace')
  })

  test('作用域取不到（未开工作区 / 非桌面）⇒ 写侧退回进程内标量、盘上零行，读侧仍然生效', () => {
    mocks.scope = ''
    writeWorkspaceDefaultTier('ask-every-time')
    expect(mocks.rows.size).toBe(0)
    expect(resolveEffectiveTier(null).source).toBe('workspace')
    resetAuthTierMemory() // 复位即回到「刷新即回默认」的旧承诺：没有盘上行可载
    expect(resolveEffectiveTier(null).source).toBe('builtin')
  })

  test('`pruneWorkspaceTierDefaults` 只收不在名单里的工作区行，模式轴的键一字不动', () => {
    mocks.scope = 'ws-alpha'
    writeWorkspaceDefaultTier('ask-every-time')
    mocks.scope = 'ws-gone'
    writeWorkspaceDefaultTier('ask-every-time')
    mocks.other.set('ws.ws-gone', { defaultAuthTier: 'build' }) // 模式轴上的同名键：档位回收面不得越界
    expect(row('ws.ws-gone')).toBeTruthy()
    pruneWorkspaceTierDefaults(['ws-alpha'])
    expect(row('ws.ws-alpha')).toBeTruthy()
    expect(row('ws.ws-gone')).toBeUndefined()
    expect(mocks.other.get('ws.ws-gone')).toEqual({ defaultAuthTier: 'build' })
  })
})

describe('1097 第 34 轮 · 落盘 ④：换账号复位与「不越界删」（本组两例按 M-1 改判）', () => {
  test('登出 ⇒ 行还在盘上但整体不可见、宿主回逐次确认；换到别的账号后它的行一字不动', async () => {
    writeSessionTier('sess-u1', 'full-access')
    writeWorkspaceDefaultTier('full-access')
    await flushPushes()
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })
    mocks.uid = '' // 登出 / 令牌过期：`App.tsx:501`、`:516` 之后 uid 塌成空串
    resetAuthTierMemory()
    await flushPushes()
    expect(readSessionTier('sess-u1')).toBeNull()
    expect(readWorkspaceDefaultTier()).toBeNull()
    expect(resolveEffectiveTier('sess-u1').source).toBe('builtin')
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' }) // 回收方向：绝不让上一个账号的档留在宿主里
    mocks.uid = 'user-2'
    mocks.scope = 'ws-beta'
    resetAuthTierMemory()
    await flushPushes()
    expect(readSessionTier('sess-u1')).toBeNull()
    expect(resolveEffectiveTier(null).source).toBe('builtin')
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    // 第 33 轮原断言（逐字留档，本批按 M-1 改判）：
    //   `pruneSessionTiers(['sess-u2']); pruneWorkspaceTierDefaults(['ws-beta'])`
    //   ⇒ `expect(row('session.sess-u1')).toBeUndefined()` / `expect(row('ws.ws-alpha')).toBeUndefined()` / `expect(mocks.rows.size).toBe(0)`
    // 改判理由：那三条把「u2 的名单里没有 u1 的行」当成「该删」，而 u1 的行只是**当下不可见**，不是孤儿——
    // 越界删别人账号的授权行是数据破坏（登录回去设置就凭空蒸发），且它对回收面毫无收益（`owner` 已保证跨账号不可见）。
    pruneSessionTiers(['sess-u2'])
    pruneWorkspaceTierDefaults(['ws-beta'])
    expect(row('session.sess-u1'), 'M-1：u2 名下的 prune 无权删 u1 的授权行').toEqual({
      tier: 'full-access',
      owner: 'user-1',
    })
    expect(row('ws.ws-alpha'), 'M-1：工作区侧同理').toEqual({
      defaultAuthTier: 'full-access',
      owner: 'user-1',
    })
    // 新断言（同账号内的孤儿行仍照收，M-1 不弱化回收面）：u2 自己写过一枚、名单里没有它 ⇒ 删
    writeSessionTier('sess-u2-own', 'full-access')
    await flushPushes()
    pruneSessionTiers(['sess-u2'])
    expect(row('session.sess-u2-own'), '同账号的孤儿行照旧收走——M-1 只挡跨账号，不挡本职回收').toBeUndefined()
  })

  test('同一账号重新登录 ⇒ 上一次的档读回来（落盘的目标行为，且宿主抬档是显式推送不是漏推）', async () => {
    writeSessionTier('sess-back', 'full-access')
    writeWorkspaceDefaultTier('full-access')
    await flushPushes()
    mocks.uid = ''
    resetAuthTierMemory()
    await flushPushes()
    const afterLogout = pushes().length
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    mocks.uid = 'user-1'
    resetAuthTierMemory()
    await flushPushes()
    expect(readSessionTier('sess-back')).toBe('full-access')
    expect(resolveEffectiveTier(null).source).toBe('workspace')
    expect(pushes().length).toBe(afterLogout + 1)
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })
  })

  test('孤儿行的归属判定：登出态与空名单都不删，回到自己账号且名单非空才收（本例按 M-1 + S-2 改判）', () => {
    writeSessionTier('sess-orphan-disk', 'full-access')
    resetAuthTierMemory() // 内存清空，盘上行留下
    expect(readSessionTier('sess-orphan-disk')).toBe('full-access') // 同账号复位后由载盘读回
    mocks.uid = ''
    resetAuthTierMemory()
    expect(readSessionTier('sess-orphan-disk')).toBeNull()
    // 第 33 轮原断言（逐字留档，本批改判）：`pruneSessionTiers([])` ⇒ `expect(row('session.sess-orphan-disk')).toBeUndefined()`
    // 改判理由：那一条绿的原因是「登出态顺手删了别人的行」+「空名单被读成全删光」，两条都已判为缺陷（M-1 / S-2）。
    pruneSessionTiers(['sess-nothing']) // 名单非空，但当下 uid 是空串
    expect(row('session.sess-orphan-disk'), 'M-1：登出态（uid 塌成空串）也不是随便抹 u1 那枚行的理由').toEqual({
      tier: 'full-access',
      owner: 'user-1',
    })
    mocks.uid = 'user-1'
    pruneSessionTiers([]) // S-2：空名单 + 盘上有行 = 名单取不到 ⇒ 整轮跳过
    expect(row('session.sess-orphan-disk'), 'S-2：取不到的名单不清盘').toEqual({
      tier: 'full-access',
      owner: 'user-1',
    })
    resetAuthTierMemory() // 回到自己的账号：行能载回内存，也就能被本职 prune 收走
    expect(readSessionTier('sess-orphan-disk')).toBe('full-access')
    pruneSessionTiers(['sess-live'])
    expect(row('session.sess-orphan-disk'), '同账号 + 非空名单 ⇒ 孤儿行照旧收走（回收面没有因两条闸而减员）').toBeUndefined()
    expect(readSessionTier('sess-orphan-disk')).toBeNull()
  })
})

describe('1097 第 34 轮 · 落盘 ⑤：装配线源码锁（写侧、回收侧与指针腿真的挂在调用点上）', () => {
  const prefs = read(PREFS)
  const chipBody = bodyOf(prefs, 'writeSessionTier')
  const settingsBody = bodyOf(prefs, 'writeWorkspaceDefaultTier')
  const resetBody = bodyOf(prefs, 'resetAuthTierMemory')
  const pruneBody = bodyOf(prefs, 'pruneSessionTiers')
  const wsPruneBody = bodyOf(prefs, 'pruneWorkspaceTierDefaults')

  test('写侧函数体内真的调落盘函数（删掉那一句即红，不是靠同名注释过关）', () => {
    expect(chipBody).toContain('storeSessionTier(sessionId, tier)')
    expect(chipBody).toContain('dropStoredSessionTier(sessionId)')
    expect(settingsBody).toContain('storeWorkspaceTier(next)')
    expect(settingsBody).toContain('dropStoredWorkspaceTier()')
    expect(settingsBody).toContain('authTierOf(next)?.defaultable') // 落盘没绕开原有校验
  })

  test('复位那条腿是「先清、再载盘、最后推镜像」，顺序写反即红', () => {
    expect(resetBody.indexOf('sessionTiers.clear()')).toBeLessThan(resetBody.indexOf('hydrateAuthTierMemory()'))
    expect(resetBody.indexOf('hydrateAuthTierMemory()')).toBeLessThan(
      resetBody.indexOf('pushExternalConfirmPolicy'),
    )
    expect(pruneBody).toContain('storedSessionTierIds()') // 回收面扫的是「内存键 ∪ 盘上键」
  })

  test('回收面两条 prune 各自带归属闸与重镜像腿（摘掉任一即红；见 ⑥ 组的行为例）', () => {
    expect(pruneBody).toContain('dropOwnedSessionTier(sessionId)') // M-1：删除面过归属闸
    expect(pruneBody).toContain('if (!valid.size && storedIds.length) return') // S-2：名单取不到时整轮跳过
    expect(wsPruneBody).toContain('ownedRow(key)') // M-1 工作区侧
    expect(wsPruneBody).toContain('droppedScope') // M-2：命中当下作用域就记一笔
    expect(wsPruneBody).toContain('pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)')
  })

  test('三处生产调用点各自就位：芯片写会话档、设置页写工作区档、工作区名单收盘', () => {
    expect(read(CHIP)).toContain('writeSessionTier(sessionId, tier)')
    const settings = read(SETTINGS)
    expect(settings).toContain('writeWorkspaceDefaultTier(tier)')
    expect(settings).toContain('hasWorkspaceDefaultTier()')
    const workspace = read(WORKSPACE)
    expect(workspace).toContain("import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs'") // 1097 第 34 轮 S-3：重复导入已并进同一花括号
    expect(workspace.match(/from '@\/services\/auth-tier-prefs'; import /g), 'S-3：同一 specifier 不得再出现第二条 import').toBeNull()
    expect(workspace.match(/pruneWorkspaceTierDefaults\(/g)).toHaveLength(2) // 两处工作区名单收敛各一次（与模式轴的 `pruneWorkspaceDefaults` 同句、同名单口径）
    expect(workspace).toContain(
      'pruneWorkspaceDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId])); pruneWorkspaceTierDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId]))',
    )
    expect(workspace).toContain(
      'pruneWorkspaceDefaults(records.flatMap((item) => [item.id, item.remoteId])); pruneWorkspaceTierDefaults(records.flatMap((item) => [item.id, item.remoteId]))',
    )
  })

  test('M-2/R-36 装配线锁：七处工作区指针写点各自真的重镜像（第 34 轮只挂两枚，第 36 轮补到七枚）', () => {
    const workspace = read(WORKSPACE).split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n') // N-1：先剔「整行注释」再比——needle 是子串、旧计数是全文本口径，把某枚写点连同原行一起注释掉时两层仍 7/7 齐绿（r36-review.md N-1）。只剔 trimStart 后以 // 开头的整行，不剥「// 到行尾」：WV 里有含 // 的串，剥到行尾会误剔真代码
    const WRITES = ['writeLastWorkspace(userIdRef.current, next)', 'writeLastWorkspace(targetUserId, activeId)', 'writeLastWorkspace(targetUserId, next?.id ?? null)', 'writeLastWorkspace(userIdRef.current, workspace.id)', 'writeLastWorkspace(userIdRef.current, record.id)', 'writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)', 'writeLastWorkspace(userIdRef.current, session.workspaceId)'] // 逐枚点名 `:824` / `:1452` / `:1565` / `:2443` / `:2475` / `:2573` / `:2639`——少一枚即红，不接受「反正都挂过」
    for (const write of WRITES) expect(workspace, `${write} 之后没挂 syncAuthTierMirror()`).toContain(`${write}; syncAuthTierMirror()`)
    expect(workspace.match(/writeLastWorkspace\(/g), '生产写点仍恰好七枚（没少写指针，也没多挂镜像）').toHaveLength(7); expect(workspace.match(/; syncAuthTierMirror\(\)/g), '触发面必须正好七枚，多一处少一处都算漂').toHaveLength(7); expect(workspace, '顺序反了等于没挂（先按旧作用域推一次、再把指针挪走）').not.toContain('syncAuthTierMirror(); writeLastWorkspace(')
  })

  test('键布局只落在档位模块里，且命名空间与模式轴互不覆盖（六语词条也不再声称「未落盘」）', () => {
    expect(prefs).toContain("const NAMESPACE = 'spaceforge.authRunTier'")
    expect(prefs).not.toContain("const NAMESPACE = 'spaceforge.agentRunContext'")
    const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']
    for (const locale of locales) {
      const text = read(`${SRC}/locales/${locale}/workspace.json`)
      expect(text, `${locale} 的 menu.unstored 仍在说「刷新即回默认」`).not.toMatch(
        /刷新即回|重新整理即回到|a reload falls back|neuladen gilt wieder|再読み込みで既定に戻る|새로 고침하면 기본값/i,
      )
      expect(JSON.parse(text).authTier.menu).toHaveProperty('unstored') // 键名未动（C-09b 词条槽计数不漂）
    }
  })
})

describe('1097 第 34 轮 · 落盘 ⑥：M-2 作用域触发面、S-2 护栏、S-1 界面前置判据', () => {
  test('M-2 效力层：只动指针不重镜像就是 fail-open；`syncAuthTierMirror()` 之后宿主位跟着落回逐次确认', async () => {
    mocks.scope = 'ws-alpha'
    writeWorkspaceDefaultTier('full-access')
    await flushPushes()
    expect(pushes().at(-1)).toMatchObject({ policyOverride: 'allow' })
    mocks.scope = 'ws-beta' // 模拟 `WorkspaceView.tsx:2443` 只写指针的那一下
    expect(resolveEffectiveTier(null).source).toBe('builtin') // 生效链当场就变了……
    await flushPushes()
    expect(pushes().at(-1), '未调重镜像时宿主位不该已经变了——这条断言钉的是缺陷形状本身（改判后 M-2 的对照步）').toMatchObject({
      policyOverride: 'allow',
    })
    syncAuthTierMirror() // ……宿主位要靠这条腿一起变
    await flushPushes()
    expect(pushes().at(-1)).toEqual({ policyOverride: 'ask' })
    expect(JSON.stringify(pushes().at(-1))).not.toContain('full-access') // 协议面只出策略值，档名不外泄
  })

  test('M-2 效力层：盘上坏值被 prune 收掉当下作用域那枚时也要重镜像（内置层接手，不留旧值）', async () => {
    writeWorkspaceDefaultTier('full-access')
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockClear()
    pruneWorkspaceTierDefaults(['ws-other']) // 名单不含当下作用域 ⇒ `ws.ws-alpha` 作为孤儿行被收
    await flushPushes()
    expect(row('ws.ws-alpha'), '同账号 + 非空名单：当下作用域的孤儿行照收').toBeUndefined()
    expect(pushes(), '删掉当下作用域的默认档若不重镜像，宿主位就永久停在 allow（M-2 的收盘腿）').toEqual([
      { policyOverride: 'ask' },
    ])
  })

  test('M-2 收严：删的是别的工作区（非当下作用域）的行 ⇒ 生效链没变，一次都不重镜像', async () => {
    writeWorkspaceDefaultTier('ask-every-time') // ws.ws-alpha（当下作用域）
    mocks.scope = 'ws-gone'
    writeWorkspaceDefaultTier('ask-every-time') // ws.ws-gone（人已切走，那枚是留下的孤儿行）
    mocks.scope = 'ws-alpha' // 指针切回 A 区：M-2 之后这一路在界面上还会跟一次 `syncAuthTierMirror()`，本例刻意不调，专钉「删别区的行不多推一次」
    await flushPushes()
    mocks.setExternalConfirmPolicy.mockClear()
    pruneWorkspaceTierDefaults(['ws-alpha'])
    await flushPushes()
    expect(row('ws.ws-gone')).toBeUndefined()
    expect(pushes(), '没碰到当下作用域就重镜像 = 白推一次，也会把「谁改了生效链」这件事糊掉').toHaveLength(0)
  })

  test('S-2 护栏：空名单 + 盘上有行 ⇒ 两条 prune 整轮跳过（内存、盘、宿主位都不动）', async () => {
    writeSessionTier('sess-guard', 'full-access')
    writeWorkspaceDefaultTier('full-access')
    await flushPushes()
    const before = JSON.stringify(Object.fromEntries(mocks.rows))
    mocks.setExternalConfirmPolicy.mockClear()
    mocks.writePluginValue.mockClear()
    pruneSessionTiers([])
    pruneWorkspaceTierDefaults([])
    await flushPushes()
    expect(JSON.stringify(Object.fromEntries(mocks.rows))).toBe(before)
    expect(authTierMemorySize(), '内存工作集也不该被一次取不到的名单清掉（`WorkspaceView.tsx:1430` 那条腿传的就是 `[]`）').toBe(1)
    expect(mocks.writePluginValue.mock.calls).toHaveLength(0)
    expect(pushes(), '跳过本轮就不该有任何重镜像').toHaveLength(0)
  })

  test('S-2 收严反证：空名单但盘上也没行 ⇒ 两条 prune 空转不报错、也不推镜像', async () => {
    mocks.setExternalConfirmPolicy.mockClear()
    pruneSessionTiers([])
    pruneWorkspaceTierDefaults([])
    await flushPushes()
    expect(mocks.rows.size).toBe(0)
    expect(authTierMemorySize()).toBe(0)
    expect(pushes()).toHaveLength(0)
  })

  test('S-1 界面前置判据：`hasTierScope()` 随作用域指针变（界面无作用域态的分叉就靠它）', () => {
    expect(hasTierScope()).toBe(true)
    mocks.scope = ''
    expect(hasTierScope(), '未开工作区 / 非桌面：写侧走进程内标量，界面上那句「按工作区存本机」不成立').toBe(false)
    mocks.scope = 'ws-alpha'
    expect(hasTierScope()).toBe(true)
  })

  test('S-1 纪律：六语 `authTier.*` 键数与键集一字未动（分叉走条件渲染，不新建词条）', () => {
    const keysOf = (locale: string): string[] => {
      const walk = (node: Record<string, unknown>, prefix: string, out: string[]): string[] => {
        for (const [key, value] of Object.entries(node)) {
          const path = prefix ? `${prefix}.${key}` : key
          if (typeof value === 'string') out.push(path)
          else walk(value as Record<string, unknown>, path, out)
        }
        return out
      }
      const json = JSON.parse(read(`${SRC}/locales/${locale}/workspace.json`)) as Record<string, Record<string, unknown>>
      return walk(json.authTier, '', []).sort()
    }
    const mother = keysOf('zh-CN')
    expect(mother, '第 33 轮登记的键数是 25 枚，本批一条都不许增删').toHaveLength(25)
    for (const locale of ['zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']) {
      expect(keysOf(locale), `${locale} 的键集与 zh-CN 母本不一致`).toEqual(mother)
    }
  })
})
