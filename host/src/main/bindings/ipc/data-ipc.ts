import { join } from 'node:path'
import { app } from 'electron'
import { tNative } from '../../locale'
import { SCHEMA_VERSION } from '../../workspace-db'
import { IPC } from '@spaceforge/harness-protocol'
import type { DataExportResult, DataImportResult, DataTidyResult, ThumbnailPutResult } from '@spaceforge/harness-protocol'
import { showMessageBox, showOpenDialog, showSaveDialog, activeWindow, createAuthGuards, type IpcHandle, type IpcServices } from './transport'

export function registerDataIpc(handle: IpcHandle, services: IpcServices): void {
  const { localSessionUser } = createAuthGuards(services)
  const db = services.db

  handle<ThumbnailPutResult>(IPC.assetPutThumbnail, (_event, dataUrl) => {
    localSessionUser()
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) {
      throw new Error('缩略图数据不合法')
    }
    if (dataUrl.length > 4 * 1024 * 1024) throw new Error('缩略图数据过大')
    return db.putThumbnail(dataUrl)
  })
  handle<DataExportResult>(IPC.dataExport, async () => {
    localSessionUser()
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const picked = await showSaveDialog({
      title: tNative('dialog.exportArchive'),
      defaultPath: join(app.getPath('documents'), `workspace-v${SCHEMA_VERSION}-${stamp}.db`),
      filters: [{ name: tNative('dialog.archiveFilter'), extensions: ['db'] }],
    })
    if (picked.canceled || !picked.filePath) return { name: '', bytes: 0, canceled: true }
    try {
      return db.exportSnapshot(picked.filePath)
    } catch {
      throw new Error(tNative('workspace.exportFailed'))
    }
  })
  handle<DataImportResult>(IPC.dataImport, async () => {
    localSessionUser()
    const picked = await showOpenDialog({
      title: tNative('dialog.importArchive'),
      properties: ['openFile'],
      filters: [{ name: tNative('dialog.archiveFilter'), extensions: ['db'] }],
    })
    const source = picked.filePaths[0]
    if (picked.canceled || !source) return { sessions: 0, bytes: 0, migrated: false, canceled: true }
    const confirm = await showMessageBox({
      type: 'warning',
      title: tNative('workspace.importConfirmTitle'),
      message: tNative('workspace.importConfirmTitle'),
      detail: tNative('workspace.importConfirmBody'),
      buttons: [tNative('workspace.importConfirmOk'), tNative('quit.cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    if (confirm.response !== 0) return { sessions: 0, bytes: 0, migrated: false, canceled: true }
    const result = db.importFrom(source)
    setTimeout(() => {
      const win = activeWindow()
      if (win && !win.isDestroyed()) win.webContents.reload()
    }, 250)
    return result
  })
  handle<DataTidyResult>(IPC.dataTidy, () => {
    localSessionUser()
    return db.tidy()
  })
}
