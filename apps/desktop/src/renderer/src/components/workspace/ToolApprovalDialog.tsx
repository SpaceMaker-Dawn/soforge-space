import { UiButton, UiModal } from '@soforge/react-ui'
import type { ToolApprovalDecision, ToolApprovalRequest } from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import { authTierOf } from '@/workspace/authTier'
import { resolveEffectiveTier } from '@/services/auth-tier-prefs'

export interface ToolApprovalDialogProps {
  request: ToolApprovalRequest
  busy?: boolean
  /**
   * 1097 第 18d 轮 D-16-02：遮罩在**收到这条请求的那一刻**算好的档位快照。
   * 传了它，框就按弹出时刻的档位说话；缺省（单测/直接挂载）回落到实时判据。
   */
  grant?: ToolApprovalGrantState | null
  onDecide(decision: ToolApprovalDecision): void
}

/**
 * 1097 第 18d 轮 D-16-02：「本次会话允许」的可用性快照（弹出时刻固化，后续改档不重算）。
 *
 * 与 `authTier.runScopedHint`（「本次运行已开始，新档位自下一次工具调用起生效」）同口径：
 * 已经发出去的请求按**发出时**的档位应答，改档的后果落在下一张框上。否则真机上会出现
 * 「ask 期弹出的框，等用户切到高危档后再看它，按钮与提示都变了形」——那是替用户改了已给出的选择面。
 */
export interface ToolApprovalGrantState {
  /** 弹出时刻的生效档 `policy === 'ask'`：该档不消费会话放行 ⇒ 「本次会话允许」置灰 */
  unread: boolean
  /** 弹出时刻那一档的说明词条键（禁用态 `title` 用）；表上取不到档位时为 `undefined` */
  descKey?: string
}

/** 按当下的生效链算一次快照；无会话归属的请求同 F3 一样落内置档 */
export function toolApprovalGrantState(sessionId?: string): ToolApprovalGrantState {
  const tierRow = authTierOf(resolveEffectiveTier(sessionId).tier)
  return { unread: tierRow?.policy === 'ask', descKey: tierRow?.descKey }
}

/**
 * 1093 I-02（IX-02 载体）：工具审批面。
 *
 * 三枚内容宽度按钮与三值决策一一对应（`allow-once` / `allow-session` / `reject`）；
 * Esc 与右上角关闭走同一语义 = 拒绝（`reject`），对话框消失后由调用方展示可见终态；
 * `allow-once` 不落任何持久授予——同一工具第二次调用仍会弹。
 *
 * 1097 第 7 轮 F3：生效档把策略抬成 `ask` 时，判定核短路 `resolveToolPolicy`、**不读会话级放行**
 * （见 `workspace/authTiers.ts` 该档注释）⇒「本次会话允许」点了不产生任何效果，只会反复弹。
 * 与其给一枚无效钮，这里按注册表判据把它禁用并挂上该档的一行说明作 `title`——零新增词条、零新授权面。
 * 1097 第 18d 轮 D-16-02 只搬**取值时刻**：判据仍在表上，但由遮罩在弹出那一刻算好快照传进来（见 `ToolApprovalGrantState`）。
 */
/** 拒绝/Esc 后的可见终态：与弹窗同源，保证「已拒绝」有可见落点、且不出现成功产物占位。 */
export function ToolApprovalOutcome() {
  const { t } = useI18n()
  return (
    <div className="ws-tool-approval-outcome" role="status" data-testid="tool-approval-outcome">
      {t('tools.approval.rejectedNotice')}
    </div>
  )
}

export function ToolApprovalDialog({ request, busy = false, grant, onDecide }: ToolApprovalDialogProps) {
  const { t } = useI18n()
  const reason = request.reason === 'policy.ask'
    ? t('tools.approval.reason.policyAsk')
    : request.reason
  const reject = () => {
    if (!busy) onDecide('reject')
  }
  // 判据只问表（`policy: 'ask'` 那一档不消费会话放行），组件里不点名档位；无会话归属的请求按生效链落内置档。
  // 快照来自遮罩 ⇒ 这张框的按钮态与 `title` 停在弹出时刻，改档不会把它改形。
  const grantState = grant ?? toolApprovalGrantState(request.sessionId)
  const sessionGrantUnread = grantState.unread

  return (
    <UiModal
      open
      onOpenChange={(next) => {
        if (!next) reject()
      }}
      title={t('tools.approval.title')}
      showFooter={false}
      footer={(
        <div className="ws-tool-approval-actions">
          <UiButton
            variant="secondary"
            size="small"
            disabled={busy}
            data-testid="tool-approval-allow-once"
            onClick={() => onDecide('allow-once')}
          >
            {t('tools.approval.allowOnce')}
          </UiButton>
          <UiButton
            variant="secondary"
            size="small"
            disabled={busy || sessionGrantUnread}
            data-testid="tool-approval-allow-session"
            data-session-grant={sessionGrantUnread ? 'unread' : undefined}
            title={sessionGrantUnread && grantState.descKey ? t(grantState.descKey) : undefined}
            onClick={() => onDecide('allow-session')}
          >
            {t('tools.approval.allowSession')}
          </UiButton>
          <UiButton
            variant="danger"
            size="small"
            disabled={busy}
            data-testid="tool-approval-reject"
            onClick={() => onDecide('reject')}
          >
            {t('tools.approval.reject')}
          </UiButton>
        </div>
      )}
      className="sf-site ws-tool-approval"
    >
      <div className="ws-tool-approval-body" data-testid="tool-approval-dialog">
        <p className="ws-tool-approval-tool">{t('tools.approval.toolLabel', { name: request.toolName })}</p>
        <p className="ws-tool-approval-reason" data-testid="tool-approval-reason">{reason}</p>
      </div>
    </UiModal>
  )
}
