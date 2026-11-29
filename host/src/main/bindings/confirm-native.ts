import { BrowserWindow, dialog } from 'electron'
import type { ConfirmationRequest } from '@spaceforge/harness-core'
import { tNative } from '../locale'

/**
 * 原生确认绑定（B2 显式化）。
 *
 * 桌面工作台（client === 'desktop'）的调用在 UI 内已由用户点击完成确认，
 * 豁免原生二次弹窗；其余来源（MCP 等）保持逐次原生确认。
 * 该豁免为 IPC 侧确认语义的显式决策，登记于 docs/02-需求/1066 需求清单。
 */
const CONFIRM_EXEMPT_CLIENTS: readonly string[] = ['desktop']

export interface NativeConfirmOptions {
  onPermissionRequest?(request: ConfirmationRequest): void
}

export function createNativeConfirmBinding(
  options: NativeConfirmOptions = {},
): (request: ConfirmationRequest) => Promise<boolean> {
  return (request) => {
    if (CONFIRM_EXEMPT_CLIENTS.includes(request.client)) return Promise.resolve(true)
    try {
      options.onPermissionRequest?.(request)
    } catch {
      // 系统通知失败不能阻断原生授权确认。
    }
    return confirmHarnessInvocation(request)
  }
}

async function confirmHarnessInvocation(request: ConfirmationRequest): Promise<boolean> {
  const reference = request.referenceName
    ? tNative('harness.confirmReference', {
        name: request.referenceName,
        size: ((request.referenceBytes ?? 0) / (1024 * 1024)).toFixed(2),
      })
    : ''
  const options = {
    type: 'question' as const,
    title: tNative('harness.confirmTitle'),
    message: tNative('harness.confirmMessage', { client: request.client, skill: request.skillName }),
    detail: tNative('harness.confirmDetail', {
      prompt: request.prompt,
      count: request.count,
      ratio: request.ratio,
      seed: request.seed,
      steps: request.steps,
      cfg: request.cfg,
      reference,
    }),
    buttons: [tNative('harness.confirmAllow'), tNative('harness.confirmDeny')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  }
  const parent = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
  const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
  return result.response === 0
}
