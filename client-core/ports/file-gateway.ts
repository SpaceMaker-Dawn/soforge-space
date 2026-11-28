import type { PickedFile, SaveImageEntry, SaveImagesResult } from '@desktop/shared/ipc'
import type { WorkflowFilePick } from '@desktop/shared/workspace'

export interface FileGateway {
  pickImages(multiple: boolean): Promise<PickedFile[]>
  saveImages(suggestedName: string, images: SaveImageEntry[]): Promise<SaveImagesResult>
  pickWorkflowFile(): Promise<WorkflowFilePick>
  writeClipboard(text: string): Promise<void>
}
