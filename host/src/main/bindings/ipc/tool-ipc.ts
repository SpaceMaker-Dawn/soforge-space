import type { BrowserWindow } from 'electron'
import type { ConfirmOutcome, ConfirmationRequest } from '@soforge/harness-core'
import type { ToolApprovalDecision, ToolApprovalRequest } from '@soforge/harness-protocol'
import { IPC } from '@soforge/harness-protocol'
import { imageTool } from '@soforge/harness-tool'
import { activeWindow, type IpcHandle } from './transport'

/**
 * 1093 I-02：approval 段的桌面应答面。
 *
 * 两条边：
 * - 宿主 → 渲染层：`tools:approval-event` 推一条 `ToolApprovalRequest`（工具名 + 本地化理由键 + 会话归因）；
 * - 渲染层 → 宿主：`tool:approval-decide` 回传 `requestId` 与三值决策之一。
 *
 * 等待表是模块级单例：`createNativeConfirmBinding` 的 `requestDesktopApproval` 与 IPC handler
 * 必须看到同一张表。窗口销毁或没有窗口时一律按 `cancelled` / `unavailable` 收口——绝不悬挂。
 *
 * 1097 第 8 轮 V5-04：应答窗口本身也有界。渲染层监听器随视图卸载（切走会话 / 落到设置页）后
 * 事件就没人接了，原实现只剩「窗关」一条出口 ⇒ 智能体链改投应用内对话框后这条必须有出口，
 * 否则挂死只是从原生模态挪到等待表。到点按 R-05 落 `unavailable`（既不是放行也不是用户拒绝）。
 *
 * 1097 第 9 轮 N1：V5-04 把 `agent` 收进应用内面之后，原生框那条 `onPermissionRequest` 通知路径
 * 对智能体链不再触发 ⇒ 应用在后台时没人知道有审批在等，300s 到点静默 `unavailable`。这里在
 * 「事件已推出 + 等待表确有待审批 + 主窗隐藏/失焦」三件同时成立时投一条后台唤回通知。
 */
interface PendingApproval {
  resolve(outcome: ConfirmOutcome): void
  cleanup(): void
}

const pendingApprovals = new Map<string, PendingApproval>()

/** 一次应用内应答的等待上限（V5-04）：5 分钟——够用户从托盘/别的窗口回到工作台，又不至于让运行无限占位 */
export const APPROVAL_WAIT_MS = 5 * 60 * 1000

/**
 * 已投过后台唤回通知的 `requestId`（N1）：同一枚只发一条，结算后到达的重复事件也不得把用户
 * 拉回陈旧待审批态 ⇒ 记账不随结算回收。封顶只为防长会话累积，越界丢最旧（`requestId` 是每次
 * 审批新造的 UUID，不会复现）。
 */
const ANNOUNCED_MAX = 64
const announcedRequests = new Set<string>()

/** 一次唤回是否该发（N1）：主窗不可见 / 最小化 / 未聚焦三者之一成立，且该 `requestId` 没发过 */
function shouldAnnounce(window: BrowserWindow, requestId: string): boolean {
  if (announcedRequests.has(requestId)) return false
  if (window.isVisible() && !window.isMinimized() && window.isFocused()) return false
  announcedRequests.add(requestId)
  if (announcedRequests.size > ANNOUNCED_MAX) {
    const oldest = announcedRequests.values().next().value
    if (oldest !== undefined) announcedRequests.delete(oldest)
  }
  return true
}

/** 宿主注入的后台唤回面（N1）：偏好开关与「点击把工作区带到前台」由 `NotificationController` 负责 */
export interface ToolApprovalBridgeOptions {
  /** 存在待审批且主窗在后台时投递一次系统通知；调用方不应答即不改等待表语义（300s 到点仍 `unavailable`） */
  onApprovalPending?(): void
}

function approvalPayload(request: ConfirmationRequest): ToolApprovalRequest {
  const tool = imageTool(request.toolId)
  return {
    requestId: request.requestId,
    toolId: request.toolId,
    toolName: tool?.name ?? request.skillName,
    reason: request.reason,
    ...(request.sessionId ? { sessionId: request.sessionId } : {}),
    ...(request.agentRunId ? { agentRunId: request.agentRunId } : {}),
  }
}

/**
 * 应用内审批面的实现（1097 第 8 轮 V5-04 起同时服务 `desktop` 直调链与 `agent` 智能体链）：推事件、等决策、到点收口。
 * `allow-session` 的授予留在管道内存态（账号切换即清空），本文件不落表。
 * N1：主窗在后台时多一步唤回——只发通知，不改等待表与决策闭集。
 */
export function createToolApprovalBridge(
  options: ToolApprovalBridgeOptions = {},
): (request: ConfirmationRequest) => Promise<ConfirmOutcome> {
  return (request) => {
    const window = activeWindow()
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
      return Promise.resolve('unavailable')
    }
    return new Promise<ConfirmOutcome>((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (outcome: ConfirmOutcome) => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        pendingApprovals.delete(request.requestId)
        window.removeListener('closed', onClosed)
        resolve(outcome)
      }
      const onClosed = () => finish('cancelled')
      pendingApprovals.set(request.requestId, {
        resolve: finish,
        cleanup: () => window.removeListener('closed', onClosed),
      })
      window.once('closed', onClosed)
      timer = setTimeout(() => finish('unavailable'), APPROVAL_WAIT_MS)
      try {
        window.webContents.send(IPC.toolApprovalEvent, approvalPayload(request))
        // N1：推出事件后等待表里确实有一条待审批，主窗又在后台才唤回；通知不改变结算路径。
        if (shouldAnnounce(window, request.requestId)) options.onApprovalPending?.()
      } catch {
        finish('unavailable')
      }
    })
  }
}

const DECISIONS: readonly ToolApprovalDecision[] = ['allow-once', 'allow-session', 'reject']

function outcomeOf(decision: ToolApprovalDecision): ConfirmOutcome {
  if (decision === 'allow-once') return 'allowed-once'
  if (decision === 'allow-session') return 'allowed-session'
  return 'rejected'
}

/** `tool:approval-decide`：消费一次等待（`requestId` 只能用一次），未知/过期请求返回 false。 */
export function registerToolIpc(handle: IpcHandle): void {
  handle(IPC.toolApprovalDecide, (_event, requestId, decision) => {
    if (typeof requestId !== 'string' || !requestId) throw new Error('审批请求标识不合法')
    if (!DECISIONS.includes(decision as ToolApprovalDecision)) throw new Error('审批决策不合法')
    const entry = pendingApprovals.get(requestId)
    if (!entry) return false
    pendingApprovals.delete(requestId)
    entry.cleanup()
    entry.resolve(outcomeOf(decision as ToolApprovalDecision))
    return true
  })
}
