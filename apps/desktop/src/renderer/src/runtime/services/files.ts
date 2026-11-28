import type { FileGateway } from '@client-core'
import type { PickedFile, SaveImageEntry, SaveImagesResult } from '@desktop/shared/ipc'
import type { WorkflowFilePick } from '@desktop/shared/workspace'
import { callBridge } from '../adapters/electron/bridge'

/** 根服务：系统文件对话框与剪贴板，全部经桥接网关 */
export class FilesService implements FileGateway {
  pickImages(multiple: boolean): Promise<PickedFile[]> {
    return callBridge((bridge) => bridge.filesPickImages(multiple))
  }

  saveImages(suggestedName: string, images: SaveImageEntry[]): Promise<SaveImagesResult> {
    return callBridge((bridge) => bridge.filesSaveImages(suggestedName, images))
  }

  pickWorkflowFile(): Promise<WorkflowFilePick> {
    return callBridge((bridge) => bridge.skillPickWorkflow())
  }

  async writeClipboard(text: string): Promise<void> {
    await callBridge((bridge) => bridge.clipboardWriteText(text))
  }

  async pickImageFiles(multiple = false): Promise<File[]> {
    const files = await this.pickImages(multiple)
    return files.map((file) => new File([file.bytes], file.name, { type: file.mimeType }))
  }
}

export const filesService = new FilesService()
