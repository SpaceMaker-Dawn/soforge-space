import { UiModal } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'

export interface DeleteSessionModalProps {
  title: string
  deleting: boolean
  onClose: () => void
  onConfirm: () => void
}

export function DeleteSessionModal({ title, deleting, onClose, onConfirm }: DeleteSessionModalProps) {
  const { t } = useI18n()

  return (
    <UiModal
      open
      onOpenChange={(next) => {
        if (!next && !deleting) onClose()
      }}
      title={t('workspace.sessionDelete.title')}
      showFooter
      className="sf-site"
      confirmText={deleting ? t('workspace.sessionDelete.working') : t('workspace.sessionDelete.confirm')}
      cancelText={t('workspace.sessionDelete.cancel')}
      confirmLoading={deleting}
      onConfirm={onConfirm}
      onCancel={() => {
        if (!deleting) onClose()
      }}
    >
      <p className="ws-delete-copy">{t('workspace.sessionDelete.hint', { title })}</p>
    </UiModal>
  )
}