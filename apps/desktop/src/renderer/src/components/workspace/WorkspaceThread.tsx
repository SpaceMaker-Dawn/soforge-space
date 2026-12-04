import type {
  WorkspaceGenerationMessage,
  WorkspaceImage,
  WorkspaceMessage,
} from '@/workspace/types'
import type { PendingPromptDraft } from '@/workspace/promptDraft'
import { WorkspaceAgentCard } from './WorkspaceAgentCard'
import { WorkspaceGenerationCard } from './WorkspaceGenerationCard'
import { WorkspacePromptDraftCard } from './WorkspacePromptDraftCard'
import { WorkspaceUserMessage } from './WorkspaceUserMessage'

export interface WorkspaceThreadProps {
  messages: WorkspaceMessage[]
  date: string
  operator: string
  avatarUrl: string
  canUploadArchive: boolean
  /** 1080：当前会话的待确认提示词草稿（仅内存） */
  draft?: PendingPromptDraft
  /** 1088：当前在途的智能体运行；只有它可取消/确认/续跑，历史卡片只读 */
  liveAgentRunId?: string | null
  onCopy: (text: string) => void
  onZoom: (image: WorkspaceImage) => void
  onDownload: (image: WorkspaceImage) => void
  onArchive: (image: WorkspaceImage) => void
  onCopyPrompt: (message: WorkspaceGenerationMessage) => void
  onDownloadAll: (message: WorkspaceGenerationMessage) => void
  onArchiveAll: (message: WorkspaceGenerationMessage) => void
  onIterate: (message: WorkspaceGenerationMessage) => void
  onRegenerate: (message: WorkspaceGenerationMessage) => void
  onUpload: (message: WorkspaceGenerationMessage) => void
  onSettings: () => void
  /** 1088：智能体卡片的确认门、取消、续跑与看图 */
  onAgentConfirm: (agentRunId: string) => void
  onAgentReject: (agentRunId: string) => void
  onAgentCancel: (agentRunId: string) => void
  onAgentResume: (agentRunId: string) => void
  onAgentZoom: (src: string) => void
  onDraftConfirm: (draft: PendingPromptDraft) => void
  onDraftCancel: (draft: PendingPromptDraft) => void
  onDraftRetry: (draft: PendingPromptDraft) => void
  onDraftDirect: (draft: PendingPromptDraft) => void
  onDraftCopy: (draft: PendingPromptDraft) => void
  onDraftCopyNegative: (draft: PendingPromptDraft) => void
}

export function WorkspaceThread({
  messages,
  date,
  operator,
  avatarUrl,
  canUploadArchive,
  draft,
  liveAgentRunId = null,
  onCopy,
  onZoom,
  onDownload,
  onArchive,
  onCopyPrompt,
  onDownloadAll,
  onArchiveAll,
  onIterate,
  onRegenerate,
  onUpload,
  onSettings,
  onAgentConfirm,
  onAgentReject,
  onAgentCancel,
  onAgentResume,
  onAgentZoom,
  onDraftConfirm,
  onDraftCancel,
  onDraftRetry,
  onDraftDirect,
  onDraftCopy,
  onDraftCopyNegative,
}: WorkspaceThreadProps) {
  return (
    <div className="thread">
      <div className="thread-date">
        <span>{date}</span>
        <em>SESSION START</em>
      </div>

      {messages.map((message) => {
        if (message.kind === 'user') {
          return (
            <WorkspaceUserMessage
              key={message.id}
              message={message}
              operator={operator}
              avatarUrl={avatarUrl}
              onCopy={onCopy}
            />
          )
        }
        if (message.kind === 'agent') {
          return (
            <WorkspaceAgentCard
              key={message.id}
              message={message}
              live={message.agentRunId === liveAgentRunId}
              onConfirm={onAgentConfirm}
              onReject={onAgentReject}
              onCancel={onAgentCancel}
              onResume={onAgentResume}
              onZoomImage={onAgentZoom}
              onCopyInput={onCopy}
            />
          )
        }
        return (
          <WorkspaceGenerationCard
            key={message.id}
            message={message}
            canUploadArchive={canUploadArchive}
            onZoom={onZoom}
            onDownload={onDownload}
            onArchive={onArchive}
            onCopyPrompt={() => onCopyPrompt(message)}
            onDownloadAll={() => onDownloadAll(message)}
            onArchiveAll={() => onArchiveAll(message)}
            onIterate={() => onIterate(message)}
            onRegenerate={() => onRegenerate(message)}
            onUpload={() => onUpload(message)}
            onSettings={onSettings}
          />
        )
      })}

      {draft ? (
        <WorkspacePromptDraftCard
          draft={draft}
          onConfirm={onDraftConfirm}
          onCancel={onDraftCancel}
          onRetry={onDraftRetry}
          onDirect={onDraftDirect}
          onCopy={onDraftCopy}
          onCopyNegative={onDraftCopyNegative}
        />
      ) : null}
    </div>
  )
}
