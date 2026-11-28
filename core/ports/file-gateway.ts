import type { PickedFile, SaveImageEntry, SaveImagesResult } from '../types/ipc'
import type { WorkflowFilePick } from '@spaceforge/harness-domain'

export interface FileGateway {
  pickImages(multiple: boolean): Promise<PickedFile[]>
  saveImages(suggestedName: string, images: SaveImageEntry[]): Promise<SaveImagesResult>
  pickWorkflowFile(): Promise<WorkflowFilePick>
  writeClipboard(text: string): Promise<void>
}
