import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  DEFAULT_CONFIRM_PREFS,
  DEFAULT_EXTERNAL_CONFIRM_WAIT,
  EXTERNAL_CONFIRM_WAITS,
  IPC,
  isExternalConfirmWait,
} from '@soforge/harness-protocol'

/**
 * 1097 第 14 轮「外部确认等待形态」设置项的门禁（渲染层半段）。
 *
 * 用户口径：外部来源（MCP 等）的原生确认框此前替用户做决定——HEAD 是**无上限永等**，
 * 本批工作树先改成固定 2 分钟，两者都不该由我们单方面定 ⇒ 开三档 `never` / `5m`（默认）/ `2m`
 * 交给用户在设置页选。运行侧的行为差异由
 * `host/tests/main/confirm-external-wait.test.ts` 钉（三档预算、`never` 不结算、非法回落默认档）；
 * 本文件钉的是**六语词条**与**接线链**——这条链有七枚落点（protocol → app-ipc → preload →
 * platform → services/desktop → SettingsGeneralPanel → 六语 desktop.json），
 * 少接一环的表现是「设置项改了但弹框预算不变」，肉眼看不出来，故逐枚上源码锁。
 *
 * 断言一律写「全路径 + 符号名 + 原文串」，不钉行号：写入面当时做过行中性设计
 * （`SettingsGeneralPanel.tsx` 的确认偏好区、`desktop-ipc.ts` 的字面量末尾、`services/desktop.ts` 一带曾被文档行锚钉住）。
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE'] as const
/** 与 `EXTERNAL_CONFIRM_WAITS` 同序：新增一档必须同时补 `wait<档>` 词条，否则这里当场红 */
const COPY_KEYS = ['title', 'mono', 'waitTitle', 'waitDesc', 'waitNever', 'wait5m', 'wait2m'] as const

/** 各语种的「永等会占住宿主队列」定稿短语（红：文案必须让用户知情选择，不许只说「一直等待」） */
const RISK_MARK: Record<string, string> = {
  'zh-CN': '宿主队列',
  'zh-TW': '宿主佇列',
  'en-US': 'host queue',
  'ja-JP': 'ホストのキュー',
  'ko-KR': '호스트 대기열',
  'de-DE': 'Host-Warteschlange',
}

/** zh-CN 母本定稿句（与工单同址：改文案要回到 1097 那一节，不许就地润色） */
const ZH_WAIT_DESC =
  'MCP 等外部来源发起的技能确认会在系统弹窗里等你应答。选「一直等待」时，未应答期间宿主队列会一直被占住，直到你应答或退出应用。'

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf8')
}

/**
 * 只看 import 面：`host/src/main/confirm-prefs.ts` 的文档注释里刻意写着
 * 「不碰 `WorkspaceDb`、不抬 schema 版本」与「与 `tool-ipc.ts:34` 的 `APPROVAL_WAIT_MS` 同量级」，
 * 那是口径说明不是依赖 ⇒ 判「有没有串面」必须按 import 行取，否则注释自己把自己的红线判红。
 */
function importFace(src: string): string {
  return src
    .split('\n')
    .filter((line) => line.includes("from '"))
    .join('\n')
}

function copy(locale: string): Record<string, string> {
  const json = JSON.parse(
    read(join('apps/desktop/src/renderer/src/locales', locale, 'desktop.json')),
  ) as { externalConfirm?: Record<string, string> }
  expect(json.externalConfirm, `${locale} 缺 externalConfirm 组`).toBeDefined()
  return json.externalConfirm ?? {}
}

const GROUPS = Object.fromEntries(LOCALES.map((locale) => [locale, copy(locale)])) as Record<
  string,
  Record<string, string>
>

const PANEL = read('apps/desktop/src/renderer/src/components/settings/SettingsGeneralPanel.tsx')
const PROTOCOL = read('packages/harness-protocol/src/desktop-ipc.ts')
const APP_IPC = read('host/src/main/bindings/ipc/app-ipc.ts')
const PRELOAD = read('apps/desktop/src/preload/index.ts')
const PLATFORM = read('apps/desktop/src/renderer/src/runtime/services/platform.ts')
const DESKTOP_SVC = read('apps/desktop/src/renderer/src/services/desktop.ts')
const PREFS = read('host/src/main/confirm-prefs.ts')
const NATIVE = read('host/src/main/bindings/confirm-native.ts')

describe('1097 第 14 轮 · externalConfirm 六语词条', () => {
  test('档位枚值与词条键一一对应：三档、默认 `5m`，且枚值表恰三枚', () => {
    expect(EXTERNAL_CONFIRM_WAITS).toEqual(['never', '5m', '2m'])
    expect(DEFAULT_EXTERNAL_CONFIRM_WAIT).toBe('5m')
    expect(DEFAULT_CONFIRM_PREFS).toEqual({ externalConfirmWait: '5m' })
    for (const wait of EXTERNAL_CONFIRM_WAITS) {
      const key = `wait${wait[0].toUpperCase()}${wait.slice(1)}`
      for (const locale of LOCALES) {
        expect(GROUPS[locale][key], `${locale} 缺 ${wait} 档 label（${key}）`).toBeTruthy()
      }
    }
  })

  test('六语种键集逐字相同、恰 COPY_KEYS 七枚，且无空串（漏一门语言当场红，不靠肉眼比对）', () => {
    const reference = [...COPY_KEYS].sort()
    for (const locale of LOCALES) {
      expect(Object.keys(GROUPS[locale]).sort(), locale).toEqual(reference)
      for (const key of COPY_KEYS) {
        expect(GROUPS[locale][key], `${locale}.${key} 是空串`).toBeTruthy()
        expect(GROUPS[locale][key].trim().length, `${locale}.${key} 空白`).toBeGreaterThan(1)
      }
    }
  })

  test('三档 label 逐语互不相同，且各档把自己那份预算写进 label（`never` 不出现分钟数）', () => {
    for (const locale of LOCALES) {
      const labels = [GROUPS[locale].waitNever, GROUPS[locale].wait5m, GROUPS[locale].wait2m]
      expect(new Set(labels).size, `${locale} 三档 label 撞车`).toBe(3)
      expect(GROUPS[locale].wait5m).toContain('5')
      expect(GROUPS[locale].wait2m).toContain('2')
      expect(GROUPS[locale].waitNever).not.toMatch(/\d/)
    }
  })

  test('永等档的风险知情说明六语齐备（红：占住宿主队列必须写出来）', () => {
    for (const locale of LOCALES) {
      expect(GROUPS[locale].waitDesc, `${locale} 的 waitDesc 缺风险说明`).toContain(RISK_MARK[locale])
    }
    expect(copy('zh-CN').waitDesc).toBe(ZH_WAIT_DESC)
  })

  test('词条零仓内锚点/内部标识、零路径与凭据形状（红线：凭据与路径不进界面）', () => {
    const internal = /§|L\d-|Q-\d\d|1097|V5-\d\d|externalConfirmWait|EXTERNAL_CONFIRM|APPROVAL_WAIT_MS/
    const shapes = /[A-Za-z]:[\\/]|\/(?:home|Users|usr|var)\/|\b(?:sk|pat)-[A-Za-z0-9]{8,}|token\s*[:=]/
    for (const locale of LOCALES) {
      for (const key of COPY_KEYS) {
        const value = GROUPS[locale][key]
        expect(value, `${locale}.externalConfirm.${key} 含仓内锚点/标识`).not.toMatch(internal)
        expect(value, `${locale}.externalConfirm.${key} 像路径或凭据`).not.toMatch(shapes)
      }
    }
  })
})

describe('1097 第 14 轮 · 接线链源码锁（少一环就是「改了不生效」）', () => {
  test('protocol：两枚通道名各只出现一次，IPC 字面量与桥面方法齐形', () => {
    expect(PROTOCOL.match(/'confirm:prefs'/g)).toHaveLength(1)
    expect(PROTOCOL.match(/'confirm:set-prefs'/g)).toHaveLength(1)
    expect(IPC.confirmPrefs).toBe('confirm:prefs')
    expect(IPC.confirmSetPrefs).toBe('confirm:set-prefs')
    expect(PROTOCOL).toContain('confirmPrefs(): Promise<IpcResult<ConfirmPrefs>>')
    expect(PROTOCOL).toContain('setConfirmPrefs(patch: Partial<ConfirmPrefs>): Promise<IpcResult<ConfirmPrefs>>')
  })

  test('宿主注册 + 桥暴露 + 渲染层服务：三段透传逐枚在位', () => {
    expect(APP_IPC).toContain('handle(IPC.confirmPrefs, () => confirmPrefsSnapshot())')
    expect(APP_IPC).toContain('handle(IPC.confirmSetPrefs, (_event, patch) => setConfirmPrefs(')
    expect(PRELOAD).toContain('confirmPrefs: () => ipcRenderer.invoke(IPC.confirmPrefs)')
    expect(PRELOAD).toContain('setConfirmPrefs: (patch) => ipcRenderer.invoke(IPC.confirmSetPrefs, patch)')
    expect(DESKTOP_SVC).toContain('return platformService.confirmPrefs()')
    expect(DESKTOP_SVC).toContain('return platformService.setConfirmPrefs(patch)')
  })

  test('宿主侧收口：非法档位经 `isExternalConfirmWait` 落回默认档，且写盘是独立小 JSON', () => {
    expect(PREFS).toContain("export const CONFIRM_PREFS_FILE = 'confirm-prefs.json'")
    expect(PREFS).toContain('isExternalConfirmWait(wait) ? wait : DEFAULT_EXTERNAL_CONFIRM_WAIT')
    expect(isExternalConfirmWait('10m')).toBe(false)
    expect(isExternalConfirmWait('never')).toBe(true)
    // 落盘面走 `app.getPath('userData')`，import 面不含会话库 ⇒ 本轮不抬 schema、不跑迁移
    expect(PREFS).toContain("join(app.getPath('userData'), CONFIRM_PREFS_FILE)")
    expect(importFace(PREFS)).not.toContain('workspace-db')
    expect(importFace(PREFS)).not.toContain('harness-core')
  })

  test('无桥形态（纯渲染层）同形回落：默认档 + 表外档位不落', () => {
    expect(PLATFORM).toContain('private readonly webConfirmPrefs: ConfirmPrefs = { ...DEFAULT_CONFIRM_PREFS }')
    expect(PLATFORM).toContain('if (!this.available) return { ...this.webConfirmPrefs }')
    expect(PLATFORM).toContain('if (isExternalConfirmWait(patch.externalConfirmWait)) {')
  })

  test('设置页：三枚选项与档位一一对应，取值经形状闸，乐观落 UI + 失败回滚', () => {
    expect(PANEL).toContain("{ label: t('externalConfirm.wait2m'), value: '2m' }")
    expect(PANEL).toContain("{ label: t('externalConfirm.wait5m'), value: '5m' }")
    expect(PANEL).toContain("{ label: t('externalConfirm.waitNever'), value: 'never' }")
    expect(PANEL).toContain("if (!isExternalWait(value) || value === externalConfirm.externalConfirmWait || confirmSaving) return")
    expect(PANEL).toContain("value === 'never' || value === '5m' || value === '2m'")
    expect(PANEL).toContain('const saved = await setConfirmPrefs({ externalConfirmWait: value })')
    expect(PANEL).toContain('setExternalConfirm(previous)')
    expect(PANEL).toContain('confirmPrefs().catch(() => ({ ...DEFAULT_CONFIRM_PREFS }))')
    // 选择器绑的是当前档位、写入中禁用（避免两次改档互相盖）
    expect(PANEL).toContain('value={externalConfirm.externalConfirmWait}')
    expect(PANEL).toContain('disabled={confirmSaving}')
  })
})

describe('1097 第 14 轮 · 红线未被触碰', () => {
  test('预算来自偏好而非常量：`never` 档不挂计时器，到点结算值仍是既有的 `cancelled`', () => {
    expect(NATIVE).toContain('deadlineMs: number | null = externalConfirmDeadlineMs()')
    expect(NATIVE).toContain(
      "const timer = deadlineMs === null ? null : setTimeout(() => resolve('cancelled'), deadlineMs)",
    )
    // V5-04 的路由字面量走原文串锁：集合化会把 `confirm-native.ts` 的本行搬红
    expect(NATIVE).toContain("if (request.client === 'desktop' || request.client === 'agent') {")
  })

  test('审批结果闭集仍恰五枚（不得新增第六值）', () => {
    const core = read('packages/harness-core/src/services.ts')
    const block = core.slice(core.indexOf('export type ConfirmOutcome ='))
    const members = block.slice(0, block.indexOf('export interface')).match(/'[^']+'/g) ?? []
    expect(members).toEqual([
      "'allowed-once'",
      "'allowed-session'",
      "'rejected'",
      "'cancelled'",
      "'unavailable'",
    ])
  })

  test('两件事不合并：工具审批自己的 `APPROVAL_WAIT_MS` 未被搬动，`confirm-prefs.ts` 也不 import 它', () => {
    expect(read('host/src/main/bindings/ipc/tool-ipc.ts')).toContain('export const APPROVAL_WAIT_MS = 5 * 60 * 1000')
    expect(importFace(PREFS)).not.toContain('tool-ipc')
    expect(PREFS).not.toMatch(/APPROVAL_WAIT_MS\s*=/)
  })

  test('未串面：新档位标识零出现在会话库、迁移面、工具管道与另一批在写的三个文件里', () => {
    for (const rel of [
      'host/src/main/workspace-db.ts',
      'host/src/main/bindings/ipc/data-ipc.ts',
      'packages/harness-runtime/src/tool-pipeline.ts',
      'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
      'apps/desktop/src/renderer/src/services/agents.ts',
      'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
    ]) {
      expect(read(rel), `${rel} 出现了 externalConfirmWait`).not.toContain('externalConfirmWait')
      expect(read(rel), `${rel} 出现了 confirm-prefs`).not.toContain('confirm-prefs')
    }
  })
})

/**
 * 1097 第 18d 轮 · P2-6 乐观写与挂载复读的竞态（同一枚设置项的第二处源码锁）。
 *
 * 竞态形状：面板挂载时 `useEffect` 起一批 `Promise.all` 复读，用户若在它回包前改档，UI 先落乐观值；
 * 慢回包随后把**改档前**的旧快照盖回去，紧接着写盘失败分支再回滚到 `previous`——最终值对，但中间闪一次，
 * 且闪回的是「用户已经否决过的那个档位」。修法是给乐观写占一个号，挂载期那批复读只在
 * 「本面板还没发起过本地写」时采纳（与 `notificationSaveVersion` 同族形制）。
 *
 * 同批未守的两处照旧登记为残余：`setTray` / `setNotifications` 仍是无条件采纳挂载读数
 * （关闭行为的写入面本批没动，通知面已有 `notificationSaveVersion` 但只守在自己的写入分支上）。
 */
describe('1097 第 18d 轮 · P2-6 挂载复读不得盖掉乐观写', () => {
  const bump = 'externalWriteVersion.current += 1'
  const adopt = 'if (externalWriteVersion.current === 0) setExternalConfirm(savedConfirm)'

  test('乐观写占号在先、挂载采纳有守卫在后：三枚落点齐备且位置正确', () => {
    expect(PANEL).toContain('const externalWriteVersion = useRef(0)')
    expect(PANEL).toContain(bump)
    expect(PANEL).toContain(adopt)
    // 号必须在乐观落 UI **之前**加上，否则慢回包仍能挤进未记账的那一瞬
    expect(PANEL.indexOf(bump)).toBeLessThan(PANEL.indexOf('setExternalConfirm({ externalConfirmWait: value })'))
    // 守卫落在挂载回包的采纳点（四个读数解构之后），不是随手写在别处的同形串
    expect(PANEL.indexOf(adopt)).toBeGreaterThan(PANEL.indexOf('[savedTray, savedNotifications, savedConfirm, capabilities]'))
    expect(PANEL.indexOf(adopt)).toBeGreaterThan(PANEL.indexOf(bump))
  })

  test('写盘成功/失败两支的原文串未被搬走：改的是采纳条件，不是回滚链', () => {
    expect(PANEL).toContain('const saved = await setConfirmPrefs({ externalConfirmWait: value })')
    expect(PANEL).toContain('setExternalConfirm(saved)')
    expect(PANEL).toContain('setExternalConfirm(previous)')
    expect(PANEL).toContain("confirmPrefs().catch(() => ({ ...DEFAULT_CONFIRM_PREFS }))")
    expect(PANEL).toContain('setConfirmSaving(false)')
    // 第 14 轮那枚入口闸一字未动（改档期间的二次输入仍被 `confirmSaving` 挡在函数首行）
    expect(PANEL).toContain("if (!isExternalWait(value) || value === externalConfirm.externalConfirmWait || confirmSaving) return")
  })
})

/**
 * 1097 第 18d 轮 · P2-3 / P2-4 注释口径（纯注释改动，只能按原文串取证）。
 *
 * P2-3 要修的是**方向**：第 14 轮加了 `never` 档之后，V5-04 那段仍写「等待有上限」，读起来像
 * 「永等不存在」——那正是本批要交给用户的选项。P2-4 要钉的是 `NATIVE_CONFIRM_DEADLINE_MS` 的身份：
 * 它在产品侧已无消费点（预算走 `externalConfirmDeadlineMs()`），删掉它只红两枚宿主用例，
 * 所以留一句话说明「为何不可删」，免得下一批当死码清掉。两处都只在注释里改、刻意不做行位位移，
 * 行中性由本文件的原文串锁取证（同轮行锚账在已清理的 `docs/test-report.md`，`git log -- docs/test-report.md` 回溯）。
 */
describe('1097 第 18d 轮 · P2-3/P2-4 注释口径', () => {
  test('兜底说明不再宣称「等待有上限」，且错字已改（永等档在注释里是明写的选项）', () => {
    expect(NATIVE).not.toContain('有界兑底')
    expect(NATIVE).toContain('兜底')
    expect(NATIVE).not.toMatch(/仍逐次原生确认，但等待有上限/)
    expect(NATIVE).toContain('`never` = 无上限永等（HEAD 旧行为）')
    expect(NATIVE).toContain('知情选择')
  })

  test('死码说明与真值源方向各就各位：预算表在 `confirm-prefs.ts`，常量只是等值别名', () => {
    expect(NATIVE).toContain('不得当死码清掉')
    expect(NATIVE).toContain('confirm-agent-approval.test.ts')
    expect(PREFS).toContain('档位 → 等待预算的**唯一真值源**')
    expect(PREFS).toContain('只是反向引用它的等值别名')
    // 表里对 `never` 的处理写明「不在表内」，与 `externalConfirmDeadlineMs()` 的 `null` 分支一致
    expect(PREFS).toContain('`never` 不在表内')
    expect(EXTERNAL_CONFIRM_WAITS).toContain('never')
    expect(deadlineTableKeys()).not.toContain('never')
  })
})

/** 预算表的键集：注释里那句「`never` 不在表内」的事实源 */
function deadlineTableKeys(): string[] {
  const block = PREFS.slice(PREFS.indexOf('export const EXTERNAL_CONFIRM_DEADLINE_MS'))
  return block.slice(0, block.indexOf('} as const')).match(/'[^']+'/g) ?? []
}
