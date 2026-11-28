import { UiButton, UiModal } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'

export type LoginNoticeReason = 'required' | 'expired'

interface LoginRequiredModalProps {
  open: boolean
  reason: LoginNoticeReason
  onClose: () => void
  /** 主按钮「立即登录」：打开登录页 */
  onPrimary: () => void
}

/**
 * 1069：登录后置后，未登录发起生成/同步时的提醒对话框。
 * 与 MembershipNoticeModal 同构：阻断本次操作 + 引导动作，不做静默失败。
 */
export function LoginRequiredModal({ open, reason, onClose, onPrimary }: LoginRequiredModalProps) {
  const { t } = useI18n()

  return (
    <UiModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={t(`loginNotice.${reason}Title`)}
      description={t(`loginNotice.${reason}Desc`)}
      size="small"
      footer={
        <>
          <UiButton variant="secondary" size="small" onClick={onClose}>
            {t('loginNotice.later')}
          </UiButton>
          <UiButton size="small" onClick={onPrimary}>
            {t('loginNotice.signIn')}
          </UiButton>
        </>
      }
    >
      {null}
    </UiModal>
  )
}
