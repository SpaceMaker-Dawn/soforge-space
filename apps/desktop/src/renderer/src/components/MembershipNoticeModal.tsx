import { UiButton, UiModal } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'
import type { MembershipNoticeReason } from './membershipNotice'

interface MembershipNoticeModalProps {
  open: boolean
  reason: MembershipNoticeReason | null
  checking?: boolean
  onClose: () => void
  onPrimary: () => void
}

export function MembershipNoticeModal({
  open,
  reason,
  checking = false,
  onClose,
  onPrimary,
}: MembershipNoticeModalProps) {
  const { t } = useI18n()

  const key = reason ?? 'noPermission'
  const title = t(`membershipNotice.${key}Title`)
  const description = t(`membershipNotice.${key}Desc`)
  const primaryText =
    reason === 'offline'
      ? t('membershipNotice.retry')
      : reason === 'licenseExpired' || reason === 'deviceCheck'
        ? t('membershipNotice.recheck')
        : t('membershipNotice.openPricing')

  return (
    <UiModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={title}
      description={description}
      size="small"
      footer={
        <>
          <UiButton variant="secondary" size="small" onClick={onClose}>
            {t('membershipNotice.later')}
          </UiButton>
          <UiButton size="small" loading={checking} onClick={onPrimary}>
            {primaryText}
          </UiButton>
        </>
      }
    >
      {null}
    </UiModal>
  )
}