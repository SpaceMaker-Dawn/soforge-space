import type {
  WorkspaceGenerationMessage,
  WorkspaceImage,
  WorkspaceMessage,
} from '@/workspace/types'
import { WorkspaceGenerationCard } from './WorkspaceGenerationCard'
import { WorkspaceUserMessage } from './WorkspaceUserMessage'

export interface WorkspaceThreadProps {
  messages: WorkspaceMessage[]
  date: string
  operator: string
  avatarUrl: string
  canUploadArchive: boolean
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
}

export function WorkspaceThread({
  messages,
  date,
  operator,
  avatarUrl,
  canUploadArchive,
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
}: WorkspaceThreadProps) {
  return (
    <div className="thread">
      <div className="thread-date">
        <span>{date}</span>
        <em>SESSION START</em>
      </div>

      {messages.map((message) =>
        message.kind === 'user' ? (
          <WorkspaceUserMessage
            key={message.id}
            message={message}
            operator={operator}
            avatarUrl={avatarUrl}
            onCopy={onCopy}
          />
        ) : (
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
        ),
      )}
    </div>
  )
}