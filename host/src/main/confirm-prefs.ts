import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import {
  DEFAULT_CONFIRM_PREFS,
  DEFAULT_EXTERNAL_CONFIRM_WAIT,
  isExternalConfirmWait,
  type ConfirmPrefs,
  type ExternalConfirmWait,
} from '@soforge/harness-protocol'

/**
 * 1097 第 14 轮：外部确认（MCP 等非应用内来源的原生确认框）的等待形态偏好。
 *
 * 落盘面沿用同族的 `notification-prefs.json` / `tray-prefs.json`：用户数据目录下一份小 JSON，
 * **不碰 `WorkspaceDb`、不抬 schema 版本、不跑迁移**（写盘失败只影响下次启动的初值）。
 * 读取面刻意做成模块级单例（与 `locale.ts` 的 `setAppLocale`/`tNative`、`tool-ipc.ts` 的等待表同族）：
 * `host/src/main/index.ts` 的 `confirm:` 装配点周围全是文档行锚，不值得为一次 init 调用搬行。
 */
export const CONFIRM_PREFS_FILE = 'confirm-prefs.json'

/**
 * 档位 → 等待预算的**唯一真值源**：`never` 不在表内——`externalConfirmDeadlineMs()` 对它返回 `null`，即无上限永等（HEAD 旧行为）；
 * `2m` 由本表定值，`confirm-native.ts` 的 `NATIVE_CONFIRM_DEADLINE_MS` 只是反向引用它的等值别名（宿主用例拿它推进计时器）；
 * `5m` = 默认档，与 `tool-ipc.ts` 的应用内审批等待表同量级，但**刻意不共享常量**——那是应用内审批面的预算，两件事各有边界。
 */
export const EXTERNAL_CONFIRM_DEADLINE_MS = {
  '5m': 5 * 60 * 1000,
  '2m': 2 * 60 * 1000,
} as const satisfies Record<Exclude<ExternalConfirmWait, 'never'>, number>

export function defaultConfirmPrefs(): ConfirmPrefs {
  return { ...DEFAULT_CONFIRM_PREFS }
}

/** 缺字段、旧文件与非法值一律回到默认档 `5m`（与 `normalizeNotificationPrefs` 同一口径）。 */
export function normalizeConfirmPrefs(value: unknown): ConfirmPrefs {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Partial<Record<keyof ConfirmPrefs, unknown>>)
      : null
  const wait = raw?.externalConfirmWait
  return {
    externalConfirmWait: isExternalConfirmWait(wait) ? wait : DEFAULT_EXTERNAL_CONFIRM_WAIT,
  }
}

interface Slot {
  /** `null` 表示当前环境拿不到用户数据目录（如未装配 electron 的进程），偏好只在本次运行内生效 */
  file: string | null
  prefs: ConfirmPrefs
}

let slot: Slot | null = null

function userDataFile(): string | null {
  try {
    return join(app.getPath('userData'), CONFIRM_PREFS_FILE)
  } catch {
    return null
  }
}

function readPrefs(file: string): ConfirmPrefs {
  try {
    return normalizeConfirmPrefs(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // 文件缺失、半截 JSON、非法值 ⇒ 默认档，不打断确认链路
    return defaultConfirmPrefs()
  }
}

function ensure(): Slot {
  if (slot) return slot
  const file = userDataFile()
  slot = { file, prefs: file ? readPrefs(file) : defaultConfirmPrefs() }
  return slot
}

export function confirmPrefsSnapshot(): ConfirmPrefs {
  return { ...ensure().prefs }
}

/** 只接受表内档位：非法值经 `normalizeConfirmPrefs` 落回默认档，绝不落半个档位 */
export function setConfirmPrefs(patch?: Partial<ConfirmPrefs> | null): ConfirmPrefs {
  const current = ensure()
  const candidate = patch && typeof patch === 'object' ? patch : {}
  current.prefs = normalizeConfirmPrefs({ ...current.prefs, ...candidate })
  if (current.file) {
    try {
      writeFileSync(current.file, JSON.stringify(current.prefs))
    } catch {
      // 偏好写失败只影响下次启动，当前会话仍然生效。
    }
  }
  return { ...current.prefs }
}

/** 缺省读当前档位：弹框那一刻才取值，改档不必重启、也不必重新装配确认绑定 */
export function externalConfirmDeadlineMs(
  wait: ExternalConfirmWait = confirmPrefsSnapshot().externalConfirmWait,
): number | null {
  return wait === 'never' ? null : EXTERNAL_CONFIRM_DEADLINE_MS[wait]
}
