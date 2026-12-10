import { UiModal } from '@soforge/react-ui'
import { useI18n } from '@/i18n'

export interface AgentLockModalProps {
  /** 当前会话已绑定的智能体名 */
  currentName: string
  /** 用户想切换到的智能体名 */
  targetName: string
  onCancel(): void
  onConfirm(): void
}

/**
 * 1093 I-06（FE-15）：已绑定会话换智能体的紧凑确认面。
 *
 * 取消 = 零改动（会话归属不变）；确认 = 新建会话并使用目标智能体。
 * 复用 `UiModal` 与既有 `.ws-delete-copy` 文案样式，不引入新颜色/新面板。
 */
export function AgentLockModal({ currentName, targetName, onCancel, onConfirm }: AgentLockModalProps) {
  const { t } = useI18n()

  return (
    <UiModal
      open
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
      title={t('agents.lock.title')}
      showFooter
      className="sf-site"
      confirmText={t('agents.lock.confirm', { next: targetName })}
      cancelText={t('settings.cancel')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p className="ws-delete-copy">
        {t('agents.lock.body', { current: currentName, next: targetName })}
      </p>
    </UiModal>
  )
}
