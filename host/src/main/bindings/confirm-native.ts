import { BrowserWindow, dialog } from 'electron'
import type { ConfirmOutcome, ConfirmationRequest } from '@soforge/harness-core'
import { tNative } from '../locale'
import { EXTERNAL_CONFIRM_DEADLINE_MS, externalConfirmDeadlineMs } from '../confirm-prefs'

/**
 * 原生确认绑定（B2 显式化；1093 I-02 起是 approval 段的非桌面实现）。
 * 管道的 approval 段只在这里和桌面渲染层对话框两处应答：
 * - 应用内应答面（1097 第 8 轮 V5-04 把 `agent` 与 `desktop` 并轨）：由渲染层 `ToolApprovalDialog` 应答、经 `tool:approval-decide` 回传；没有应答者按 R-05 落 `unavailable`，**不回落原生框**；
 * - 其余来源（MCP 等）：逐次原生确认，允许 = `allowed-once`，拒绝 = `rejected`，等待预算由 `externalConfirmWait` 偏好决定（1097 第 14 轮；`never` = 永等即 HEAD 旧行为），到点按闭集内的 `cancelled` 结算，主窗不被 OS 模态长期堵死。
 */
export interface NativeConfirmOptions {
  onPermissionRequest?(request: ConfirmationRequest): void
  /** 应用内审批面（V5-04 起也服务智能体链）：渲染层对话框的实现；缺失表示当前没有可应答的窗口 */
  requestDesktopApproval?(request: ConfirmationRequest): Promise<ConfirmOutcome>
}

export function createNativeConfirmBinding(
  options: NativeConfirmOptions = {},
): (request: ConfirmationRequest) => Promise<ConfirmOutcome> {
  return (request) => {
    // V5-04：写成两条字面量而不是集合是刻意的——`docs/test-report.md` 的判据锚钉在本行 `request.client === 'desktop'` 的原文上，集合化会把它搬红
    if (request.client === 'desktop' || request.client === 'agent') {
      return options.requestDesktopApproval
        ? options.requestDesktopApproval(request)
        : Promise.resolve('unavailable')
    }
    try {
      options.onPermissionRequest?.(request)
    } catch {
      // 系统通知失败不能阻断原生授权确认。
    }
    return withinNativeConfirmDeadline(confirmHarnessInvocation(request))
  }
}

async function confirmHarnessInvocation(request: ConfirmationRequest): Promise<ConfirmOutcome> {
  const reference = request.referenceName
    ? tNative('harness.confirmReference', {
        name: request.referenceName,
        size: ((request.referenceBytes ?? 0) / (1024 * 1024)).toFixed(2),
      })
    : ''
  const options = {
    type: 'question' as const,
    title: tNative('harness.confirmTitle'),
    message: tNative('harness.confirmMessage', { skill: request.skillName }), // V5-04：`{client}` 枚值不再直出
    detail: tNative('harness.confirmDetail', {
      prompt: briefPrompt(request.prompt), // V5-04：提示词全文不整段进框
      count: request.count,
      ratio: request.ratio,
      seed: request.seed,
      steps: request.steps,
      cfg: request.cfg,
      reference,
    }),
    buttons: [tNative('harness.confirmAllow'), tNative('harness.confirmDeny')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  }
  const parent = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
  const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
  return result.response === 0 ? 'allowed-once' : 'rejected'
}

/**
 * V5-04 起原生框有兜底；1097 第 14 轮起兜底时长由 `externalConfirmWait` 偏好决定、弹框那一刻取值：
 * `5m`（默认档）/ `2m` 到点按闭集内的 `cancelled` 结算（不新增决策值、也不静默放行），运行侧因此可结算；
 * `never` = 无上限永等（HEAD 旧行为）⇒ 不挂计时器，代价是未应答期间宿主队列一直被占住，由用户在设置页
 * 知情选择。到点后残留框的点击一律丢弃、不再给第二次机会（Electron 没有程序化关闭消息框的 API，故只绑时间界）。
 */
export const NATIVE_CONFIRM_DEADLINE_MS = EXTERNAL_CONFIRM_DEADLINE_MS['2m'] // 18d P2-4：产品侧已无消费点（预算改走下方的 `externalConfirmDeadlineMs()`），本行只因两枚宿主用例引用而保留——`host/tests/main/confirm-agent-approval.test.ts:135` 用它推进计时器、`host/tests/main/confirm-external-wait.test.ts:113` 用它钉 `2m` 等值 ⇒ 不得当死码清掉

/**
 * 1097 第 14 轮：预算不再取常量，而取 `externalConfirmWait` 偏好在**弹框那一刻**的当前值——
 * 改档即时生效，不必重启、也不必回到 `index.ts` 的装配点搬行。`never` 档 ⇒ `deadlineMs = null`
 * ⇒ 不挂计时器，等用户应答（HEAD 旧行为），代价由用户在设置页知情选择。
 */
function withinNativeConfirmDeadline(
  ask: Promise<ConfirmOutcome>,
  deadlineMs: number | null = externalConfirmDeadlineMs(),
): Promise<ConfirmOutcome> {
  return new Promise((resolve) => {
    const timer = deadlineMs === null ? null : setTimeout(() => resolve('cancelled'), deadlineMs)
    const settle = (outcome: ConfirmOutcome) => {
      if (timer) clearTimeout(timer)
      resolve(outcome)
    }
    ask.then(settle, () => settle('cancelled'))
  })
}

/** 进框的提示词前缀上限（V5-04）：够认出是哪次调用，不够把正文整段贴进窗口 */
const PROMPT_BRIEF_MAX = 80

/** 折行压平 + 截断：只给前缀，提示词全文与凭据形状都不经这里进框（框内容会被截图取证） */
function briefPrompt(prompt: string): string {
  const flat = prompt.replace(/\s+/g, ' ').trim()
  return flat.length > PROMPT_BRIEF_MAX ? `${flat.slice(0, PROMPT_BRIEF_MAX)}…` : flat
}
