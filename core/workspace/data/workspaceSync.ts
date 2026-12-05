import {
  WORKSPACE_DEFAULT_ID,
  WORKSPACE_MEDIA_MAX_BYTES,
  WORKSPACE_PULL_PAGE_LIMIT,
  WORKSPACE_PUSH_BATCH_LIMIT,
  assertSessionLock,
  sessionLockCarrier,
  type WorkspaceChangePage,
  type WorkspaceDoc,
  type WorkspaceImageSource,
  type WorkspaceListResult,
  type WorkspaceMediaResult,
  type WorkspaceMetaPushRequest,
  type WorkspaceMetaPushResult,
  type WorkspacePushResult,
  type WorkspaceSessionDoc,
  type WorkspaceSyncErrorReason,
  type WorkspaceUserMessageDoc,
} from '@soforge/harness-domain'

function referenceDocsOfMessage(
  message: WorkspaceUserMessageDoc,
): NonNullable<WorkspaceUserMessageDoc['references']> {
  if (message.references?.length) return message.references
  return message.reference ? [message.reference] : []
}

export interface WorkspaceSyncStore {
  /** 含墓碑；同步引擎需要看到本地删除 */
  listAll(): Promise<WorkspaceSessionDoc[]>
  put(doc: WorkspaceSessionDoc): Promise<void>
  /** 含归档工作区；同步引擎据此判断会话归属 */
  listWorkspaces(): Promise<WorkspaceDoc[]>
  putWorkspace(doc: WorkspaceDoc): Promise<void>
}

export interface WorkspaceSyncApi {
  push(id: string, body: { baseRevision: number; doc: WorkspaceSessionDoc }, signal?: AbortSignal): Promise<WorkspacePushResult>
  pull(cursor: number, limit: number, signal?: AbortSignal): Promise<WorkspaceChangePage>
  uploadMedia(blob: Blob, filename: string, signal?: AbortSignal): Promise<WorkspaceMediaResult>
  listWorkspaces(signal?: AbortSignal): Promise<WorkspaceListResult>
  pushWorkspace(id: string, body: WorkspaceMetaPushRequest, signal?: AbortSignal): Promise<WorkspaceMetaPushResult>
}

export interface WorkspaceSyncCursor {
  read(): number
  write(value: number): void
  reset(): void
}

export interface WorkspaceSyncProgress {
  phase: 'push' | 'pull'
  completed: number
  total: number
  sessionId?: string
}

export interface WorkspaceSyncPorts {
  userId: string
  store: WorkspaceSyncStore
  api: WorkspaceSyncApi
  fetchImage(source: WorkspaceImageSource): Promise<Blob | null>
  fetchThumbnail(reference: { thumbRef?: string; thumbDataUrl?: string; note: string }): Promise<Blob | null>
  resolveRemoteUrl(url: string): string
  copySuffix(title: string): string
  cursor: WorkspaceSyncCursor
  isGenerating(): boolean
  /** 账号切换或销毁时中止网络请求，并阻止迟到的响应写入本地存储 */
  signal?: AbortSignal
  /** 为 false 时只同步文档文本，不读取或上传本地图片与缩略图（桌面端本地图片） */
  syncMedia?: boolean
  /** 本地副本使用新 ULID；默认实现固定，测试可注入指定值 */
  createId?(): string
  onProgress?(event: WorkspaceSyncProgress): void
  /** 自动同步没有调用方等待结果；宿主用它刷新列表与提示 */
  onComplete?(summary: WorkspaceSyncSummary): void
}

export type WorkspaceSyncSkipReason = 'generating'

export interface WorkspaceSyncSummary {
  pushed: number
  pulled: number
  conflicts: number
  skipped: number
  workspacesPushed: number
  workspacesPulled: number
  /** 工作区元数据冲突数；与会话冲突分开提示 */
  workspaceConflicts: number
  /** 工作区端点不可用（旧后端）：本轮只同步默认工作区 */
  compatibility: boolean
  error?: WorkspaceSyncError
}

export class WorkspaceSyncError extends Error {
  readonly reason: WorkspaceSyncErrorReason | WorkspaceSyncSkipReason | 'unknown'

  constructor(reason: WorkspaceSyncError['reason'], message: string) {
    super(message)
    this.name = 'WorkspaceSyncError'
    this.reason = reason
  }
}

interface SyncErrorPayload {
  code?: number
  status?: number
  data?: { reason?: string; current?: WorkspaceSessionDoc | null }
}

interface RunContext {
  pushed: number
  pulled: number
  conflicts: number
  skipped: number
  workspacesPushed: number
  workspacesPulled: number
  workspaceConflicts: number
  notice?: WorkspaceSyncError
  mediaCache: Map<string, Promise<WorkspaceMediaResult>>
  ids: Set<string>
}

const COPY_TITLE_MAX = 255
const SCHEDULE_DELAY_MS = 3000
const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** 纯 JS ULID：同步引擎不依赖 DOM，也不把令牌生成交给宿主环境 */
function createUlid(now = Date.now()): string {
  let time = Math.floor(now)
  let encoded = ''
  for (let index = 0; index < 10; index += 1) {
    encoded = ULID_ALPHABET[time % 32] + encoded
    time = Math.floor(time / 32)
  }
  let random = ''
  for (let index = 0; index < 16; index += 1) {
    random += ULID_ALPHABET[Math.floor(Math.random() * 32)]
  }
  return encoded + random
}

function cloneDoc(doc: WorkspaceSessionDoc): WorkspaceSessionDoc {
  return JSON.parse(JSON.stringify(doc)) as WorkspaceSessionDoc
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new Error('同步已取消')
}

async function checkpoint(signal?: AbortSignal): Promise<void> {
  throwIfCancelled(signal)
}

function syncError(error: unknown): WorkspaceSyncError {
  const payload = error as SyncErrorPayload | null
  const reason = payload?.data?.reason
  if (
    reason === 'revision' ||
    reason === 'sessionQuota' ||
    reason === 'mediaQuota' ||
    reason === 'mediaTooLarge' ||
    reason === 'documentTooLarge' ||
    reason === 'workspaceUnknown' ||
    reason === 'workspaceId' ||
    reason === 'defaultWorkspace' ||
    reason === 'membershipRequired'
  ) {
    return new WorkspaceSyncError(reason, error instanceof Error ? error.message : reason)
  }
  return new WorkspaceSyncError('unknown', error instanceof Error ? error.message : String(error))
}

function isRevisionConflict(error: unknown): error is SyncErrorPayload & { data: { reason: 'revision' } } {
  const payload = error as SyncErrorPayload | null
  return payload?.data?.reason === 'revision'
}

/** 旧后端没有工作区端点：请求层把 HTTP 状态挂在错误上，按 404 进入兼容模式 */
function isWorkspaceUnavailable(error: unknown): boolean {
  return (error as SyncErrorPayload | null)?.status === 404
}

function conflictCurrent<T>(error: unknown): T | null {
  const payload = error as { data?: { current?: T | null } } | null
  return payload?.data?.current ?? null
}

function mediaFilename(blob: Blob, preferred: string): string {
  const match = /\.(png|jpe?g|webp|gif)$/i.exec(preferred)
  if (match) return preferred
  const extension =
    blob.type === 'image/png'
      ? '.png'
      : blob.type === 'image/webp'
        ? '.webp'
        : blob.type === 'image/gif'
          ? '.gif'
          : '.jpg'
  const stem = preferred.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-') || 'image'
  return `${stem.replace(/\.[^.]+$/, '')}${extension}`
}

function imageCacheKey(source: WorkspaceImageSource): string {
  if (source.kind === 'comfy') {
    return `comfy:${source.filename}:${source.subfolder ?? ''}:${source.type ?? ''}`
  }
  if (source.kind === 'file') return `file:${source.workspaceId}:${source.relPath}`
  return `remote:${source.url}`
}

function copyTitle(title: string, suffix: string): string {
  const characters = Array.from(title)
  const available = Math.max(1, COPY_TITLE_MAX - Array.from(suffix).length)
  return `${characters.slice(0, available).join('')}${suffix}`
}

function cloneWorkspace(doc: WorkspaceDoc): WorkspaceDoc {
  return JSON.parse(JSON.stringify(doc)) as WorkspaceDoc
}

/** 本地没有工作区时补默认工作区；服务端首次 GET 也会补同一条，冲突时以服务端为准 */
export function createLocalDefaultWorkspace(userId: string, now: number): WorkspaceDoc {
  return {
    schemaVersion: 1,
    id: WORKSPACE_DEFAULT_ID,
    userId,
    name: '工作区',
    icon: 'i-folder',
    color: '#38bdf8',
    pinned: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
    revision: 0,
    sync: { state: 'pending', lastSyncedAt: null, remoteRevision: null },
  }
}

async function pushWorkspaceLocal(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  doc: WorkspaceDoc,
): Promise<void> {
  const body: WorkspaceMetaPushRequest = {
    baseRevision: doc.sync.remoteRevision ?? 0,
    workspace: cloneWorkspace(doc),
  }
  try {
    const result = await ports.api.pushWorkspace(doc.id, body, ports.signal)
    await checkpoint(ports.signal)
    await ports.store.putWorkspace(result.workspace)
    context.workspacesPushed += 1
  } catch (error) {
    if (isWorkspaceUnavailable(error)) throw error
    if (isRevisionConflict(error)) {
      const current = conflictCurrent<WorkspaceDoc>(error)
      if (current) {
        // 工作区冲突不生成副本：直接采用云端版本
        await checkpoint(ports.signal)
        await ports.store.putWorkspace(current)
        context.workspaceConflicts += 1
        return
      }
      try {
        const retried = await ports.api.pushWorkspace(doc.id, { baseRevision: 0, workspace: body.workspace }, ports.signal)
        await checkpoint(ports.signal)
        await ports.store.putWorkspace(retried.workspace)
        context.workspacesPushed += 1
      } catch (retryError) {
        if (isWorkspaceUnavailable(retryError)) throw retryError
        if (!isRevisionConflict(retryError)) throw retryError
        const retryCurrent = conflictCurrent<WorkspaceDoc>(retryError)
        context.workspaceConflicts += 1
        if (retryCurrent) {
          await checkpoint(ports.signal)
          await ports.store.putWorkspace(retryCurrent)
        }
      }
      return
    }
    // 校验失败等可解释错误：该工作区保持待同步，本轮不推送其会话
    const failure = syncError(error)
    context.skipped += 1
    context.notice = failure
  }
}

/**
 * 工作区先行：先推送本地待同步工作区，再拉取全量列表覆盖云端字段。
 * 返回 true 表示端点不可用（旧后端），本轮只同步默认工作区。
 */
async function syncWorkspaces(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  workspaces: WorkspaceDoc[],
): Promise<boolean> {
  const pending = workspaces
    .filter((doc) => doc.sync.state !== 'synced')
    .sort((left, right) => left.updatedAt - right.updatedAt)
  for (const doc of pending) {
    await checkpoint(ports.signal)
    try {
      await pushWorkspaceLocal(context, ports, doc)
    } catch (error) {
      if (isWorkspaceUnavailable(error)) return true
      throw error
    }
  }

  let remote: WorkspaceListResult
  try {
    remote = await ports.api.listWorkspaces(ports.signal)
  } catch (error) {
    if (isWorkspaceUnavailable(error)) return true
    throw error
  }
  await checkpoint(ports.signal)
  for (const doc of remote.workspaces) {
    await checkpoint(ports.signal)
    await ports.store.putWorkspace(doc)
    context.workspacesPulled += 1
  }
  return false
}

async function uploadBlob(ports: WorkspaceSyncPorts, blob: Blob, filename: string) {
  if (blob.size > WORKSPACE_MEDIA_MAX_BYTES) {
    throw new WorkspaceSyncError('mediaTooLarge', '单张图片超过 20 MiB')
  }
  return ports.api.uploadMedia(blob, mediaFilename(blob, filename), ports.signal)
}

async function ensureImage(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  source: WorkspaceImageSource,
): Promise<WorkspaceImageSource> {
  if (source.kind === 'remote') return source
  const key = imageCacheKey(source)
  const cached = context.mediaCache.get(key)
  if (cached) {
    const media = await cached
    return { kind: 'remote', url: media.url, key: media.key }
  }
  const task = (async () => {
    const blob = await ports.fetchImage(source)
    if (!blob) throw new WorkspaceSyncError('unknown', '图片无法读取，稍后再试')
    const preferred = source.kind === 'comfy' ? source.filename : source.relPath.split('/').pop() || 'image'
    return uploadBlob(ports, blob, preferred)
  })()
  context.mediaCache.set(key, task)
  const media = await task
  return { kind: 'remote', url: media.url, key: media.key }
}

async function prepareDocForPush(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  doc: WorkspaceSessionDoc,
): Promise<WorkspaceSessionDoc> {
  await checkpoint(ports.signal)
  const next = cloneDoc(doc)
  if (ports.syncMedia === false) {
    for (const message of next.messages) {
      if (message.kind !== 'user') continue
      for (const reference of referenceDocsOfMessage(message)) {
        delete reference.thumbDataUrl
        delete reference.thumbRef
      }
    }
    return next
  }
  for (const message of next.messages) {
    if (message.kind === 'generation') {
      for (const image of message.images) {
        image.source = await ensureImage(context, ports, image.source)
      }
    } else if (message.kind === 'user') {
      for (const reference of referenceDocsOfMessage(message)) {
        if (!reference.thumbUrl) {
          try {
            const blob = await ports.fetchThumbnail(reference)
            if (blob) {
              const media = await uploadBlob(ports, blob, reference.note || 'thumbnail.png')
              reference.thumbUrl = media.url
            }
          } catch {
            // 缩略图失败不阻塞正文：按允许丢弃内嵌缩略图处理
          }
        }
        // 远端缩略图优先；本地引用只对本机有效，不再随文档传输
        delete reference.thumbDataUrl
        delete reference.thumbRef
      }
    }
  }
  if (next.cover) {
    next.cover.source = await ensureImage(context, ports, next.cover.source)
  }
  return next
}

async function pushLocal(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  doc: WorkspaceSessionDoc,
): Promise<boolean> {
  let prepared: WorkspaceSessionDoc
  try {
    prepared = await prepareDocForPush(context, ports, doc)
  } catch (error) {
    if (isRevisionConflict(error)) throw error
    const failure = syncError(error)
    context.skipped += 1
    if (failure.reason === 'mediaTooLarge' || failure.reason === 'documentTooLarge') {
      context.notice = failure
      return false
    }
    throw failure
  }

  try {
    const result = await ports.api.push(doc.id, {
      baseRevision: doc.sync.remoteRevision ?? 0,
      doc: prepared,
    }, ports.signal)
    await checkpoint(ports.signal)
    await putSyncDoc(ports, result.doc)
    context.pushed += 1
    return true
  } catch (error) {
    if (isRevisionConflict(error)) {
      const current = error.data.current ?? null
      if (!current) {
        // 云端没有可见文档：内容文档以 baseRevision=0 重试一次，墓碑直接收敛
        if (doc.deletedAt) {
          await checkpoint(ports.signal)
          await putSyncDoc(ports, {
            ...cloneDoc(doc),
            sync: { state: 'synced', lastSyncedAt: doc.sync.lastSyncedAt, remoteRevision: null },
          })
          return false
        }
        try {
          const retried = await ports.api.push(doc.id, { baseRevision: 0, doc: prepared }, ports.signal)
          await checkpoint(ports.signal)
          await putSyncDoc(ports, retried.doc)
          context.pushed += 1
          return true
        } catch (retryError) {
          if (!isRevisionConflict(retryError)) {
            const failure = syncError(retryError)
            if (failure.reason === 'documentTooLarge') {
              context.skipped += 1
              context.notice = failure
              return false
            }
            throw failure
          }
          await resolveConflict(context, ports, doc, retryError.data.current ?? null)
          return false
        }
      }
      await resolveConflict(context, ports, doc, current)
      return false
    }
    const failure = syncError(error)
    if (failure.reason === 'documentTooLarge') {
      context.skipped += 1
      context.notice = failure
      return false
    }
    throw failure
  }
}

/**
 * 副本落位的工作区（1090 I-07b）。
 *
 * 对端文档的 `workspaceId` 与本机同一套 ID 命名空间，但**不保证在本机可展示**：另一台设备
 * 自建的目录可能尚未同步到（或本轮是旧后端拿不到列表），也可能在本机已被归档——照抄就会得到
 * 一条「留了但看不见」的副本，正好抵消护栏 ②。因此只在本机认得且未归档时沿用，否则落默认工作区。
 */
async function copyWorkspaceId(ports: WorkspaceSyncPorts, preferred: string): Promise<string> {
  if (preferred === WORKSPACE_DEFAULT_ID) return WORKSPACE_DEFAULT_ID
  let workspaces: WorkspaceDoc[]
  try {
    workspaces = await ports.store.listWorkspaces()
  } catch {
    return WORKSPACE_DEFAULT_ID
  }
  return workspaces.some((doc) => doc.id === preferred && !doc.archived) ? preferred : WORKSPACE_DEFAULT_ID
}

/**
 * 会话文档落库前的锁定字段归一（1090 I-07c 评审 S2；I-07d 起由唯一写出口 `putSyncDoc` 调用）。
 *
 * 宿主门禁 `assertSessionLock` 的第一条规则是「incoming 自身多值即拒」，而副本是**新 ID**
 * （`stored = null`），拦它的正是这一条：对端在自己设备上被原地改写后，各条用户消息带着不同的
 * 锁定值，整篇照搬就得到一个自相矛盾的文档 → 写被拒 → 整轮 `sync()` 抛错、游标不推进、下轮重来
 * （`store.put` 在生产路径就是 `WorkspaceDb.putSession`，见 `host/src/main/workspace-db.ts` 的门禁）。
 * 副本是「留给败方的一份可读内容」，写不进去等于没留——整篇采纳、retained、tombstoned 与推送回显同理。
 *
 * 只归一副本自己的锁定字段：把 `sessionLockCarrier` 解算出的**首个合法值**铺到所有用户消息上
 * （权威载体仍是消息内嵌值，N-01 不变），使副本天然满足规则 1。**不放宽** `inconsistent → 拒绝`
 * 这条正常写入护栏，也**不新增判定入口**——取值仍走同一个 `sessionLockCarrier`。
 * 文本、图片、时间等内容一律不动（计划与内容属 I-15）。
 */
function normalizeCopyLock(doc: WorkspaceSessionDoc): void {
  const carrier = sessionLockCarrier(doc)
  if (!carrier.inconsistent) return
  for (const message of doc.messages) {
    if (message.kind !== 'user') continue
    if (carrier.productMode !== null) message.productMode = carrier.productMode
    if (carrier.agentPresetId !== null) message.agentPresetId = carrier.agentPresetId
  }
}

async function resolveConflict(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  local: WorkspaceSessionDoc,
  current: WorkspaceSessionDoc | null,
): Promise<WorkspaceSessionDoc> {
  context.conflicts += 1
  await checkpoint(ports.signal)
  const now = Date.now()

  // 1090 I-07b（N-02，用户口径「多设备冲突一律本地优先」）：副本是留给**败方**的。
  // 有对端文档时败方是对端——采纳前先把它整篇另存，本机原 ID 保留本机内容；
  // 旧实现在这里 fork `local`，那是「云端胜」时代的产物，本地胜后照抄会留下两份本机内容、
  // 并让对端改动静默丢失，恰好与护栏相反。云端查不到该文档时（ID 归属其他账号或云端已重置）
  // 原 ID 必须摘除，此时本机内容才是败方。墓碑没有可保留的内容，一律不另存。
  const loser = current ? (current.deletedAt ? null : current) : local.deletedAt ? null : local
  if (loser) {
    let copyId = (ports.createId ?? createUlid)(now)
    while (context.ids.has(copyId) || copyId === local.id) copyId = (ports.createId ?? createUlid)(now)
    context.ids.add(copyId)
    await checkpoint(ports.signal)
    // 内容整篇照搬（只增字段随 JSON 往返保留，AC-29 的往返断言据此成立），身份字段全部重挂本机：
    // 新 `id`、本机 `userId`、本机可展示的 `workspaceId`——副本是「本机另存的一份对端内容」，
    // 不是对端账号/设备目录在本机的影子，否则它既不属于本机列表也推不回云端。
    const copy = cloneDoc(loser)
    // 1090 I-07d：归一已收进唯一写出口 `putSyncDoc`，本行不再单独调用（保持零行位位移）
    await putSyncDoc(ports, {
      ...copy,
      id: copyId,
      userId: ports.userId,
      workspaceId: await copyWorkspaceId(ports, loser.workspaceId),
      title: copyTitle(loser.title, ports.copySuffix(loser.title)),
      createdAt: Math.min(loser.createdAt, now),
      updatedAt: now,
      revision: 0,
      deletedAt: null,
      sync: { state: 'pending', lastSyncedAt: null, remoteRevision: null },
    })
  }

  if (current) {
    // 本地胜：本机内容与修订原样保留，只把基线推到对端修订号，下一轮由本地覆盖云端。
    // 对端改动已进副本（待推送态），冲突计数同时驱动界面提示——不存在静默覆盖路径。
    const retained: WorkspaceSessionDoc = {
      ...cloneDoc(local),
      sync: { state: 'pending', lastSyncedAt: local.sync.lastSyncedAt, remoteRevision: current.revision },
    }
    await checkpoint(ports.signal)
    await putSyncDoc(ports, retained)
    return retained
  }

  // 云端没有可见文档：内容已由上面的副本保留，原 ID 摘除出待推送队列
  await checkpoint(ports.signal)
  const tombstoned: WorkspaceSessionDoc = {
    ...cloneDoc(local),
    updatedAt: now,
    deletedAt: local.deletedAt ?? now,
    sync: {
      state: 'synced',
      lastSyncedAt: local.sync.lastSyncedAt,
      remoteRevision: null,
    },
  }
  await putSyncDoc(ports, tombstoned)
  return tombstoned
}

async function pullRemote(
  context: RunContext,
  ports: WorkspaceSyncPorts,
  local: Map<string, WorkspaceSessionDoc>,
  compatibility: boolean,
): Promise<void> {
  let cursor = ports.cursor.read()
  let guard = 0
  for (;;) {
    if (guard > 10_000) throw new WorkspaceSyncError('unknown', '同步游标未推进')
    guard += 1
    await checkpoint(ports.signal)
    const page = await ports.api.pull(cursor, WORKSPACE_PULL_PAGE_LIMIT, ports.signal)
    await checkpoint(ports.signal)
    const count = page.sessions.length
    context.pulled += count
    for (const remote of page.sessions) {
      if (!remote) continue
      // 旧后端只能承载默认工作区；其他工作区的云端文档不属于本轮可解释范围
      if (compatibility && remote.workspaceId !== WORKSPACE_DEFAULT_ID) continue
      const existing = local.get(remote.id)
      // 本地还有待推送改动时不让远端覆盖；下一轮推送会走冲突流程
      if (existing && existing.sync.state !== 'synced') {
        ports.onProgress?.({ phase: 'pull', completed: context.pulled, total: context.pulled, sessionId: remote.id })
        continue
      }
      // 1090 I-07b：对端把已锁定的档位/智能体改成别的取值（另一台设备上的原地改写）时，
      // 本机不按本地优先整篇采纳——交给与会话冲突同一个解算器：对端整篇另存为副本，原 ID 留本机内容。
      // 不拦这一处，宿主 `putSession` 的锁定门禁会在这条路径上拒写，整轮同步报错且游标无法推进。
      if (existing && assertSessionLock(existing, remote)) {
        const retained = await resolveConflict(context, ports, existing, remote)
        local.set(remote.id, retained)
        ports.onProgress?.({ phase: 'pull', completed: context.pulled, total: context.pulled, sessionId: remote.id })
        continue
      }
      await checkpoint(ports.signal)
      await putSyncDoc(ports, remote)
      local.set(remote.id, remote)
      ports.onProgress?.({ phase: 'pull', completed: context.pulled, total: context.pulled, sessionId: remote.id })
    }
    if (page.cursor > cursor) {
      cursor = page.cursor
      ports.cursor.write(cursor)
    }
    if (!page.hasMore) return
  }
}

export function createWorkspaceSync(ports: WorkspaceSyncPorts) {
  let running: Promise<WorkspaceSyncSummary> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  const controller = new AbortController()
  if (ports.signal?.aborted) controller.abort()
  else ports.signal?.addEventListener('abort', () => controller.abort(), { once: true })
  const syncPorts: WorkspaceSyncPorts = { ...ports, signal: controller.signal }

  async function run(): Promise<WorkspaceSyncSummary> {
    const summary: WorkspaceSyncSummary = {
      pushed: 0,
      pulled: 0,
      conflicts: 0,
      skipped: 0,
      workspacesPushed: 0,
      workspacesPulled: 0,
      workspaceConflicts: 0,
      compatibility: false,
    }
    if (controller.signal.aborted) return summary
    if (ports.isGenerating()) {
      summary.error = new WorkspaceSyncError('generating', '生成进行中，完成后再同步')
      return summary
    }

    let all: WorkspaceSessionDoc[]
    let workspaces: WorkspaceDoc[]
    try {
      await checkpoint(controller.signal)
      const [localDocs, localWorkspaces] = await Promise.all([
        syncPorts.store.listAll(),
        syncPorts.store.listWorkspaces(),
      ])
      await checkpoint(controller.signal)
      all = localDocs
      workspaces = localWorkspaces
      if (!workspaces.some((doc) => doc.id === WORKSPACE_DEFAULT_ID)) {
        const seed = createLocalDefaultWorkspace(syncPorts.userId, Date.now())
        await checkpoint(controller.signal)
        await syncPorts.store.putWorkspace(seed)
        workspaces = [...workspaces, seed]
      }
    } catch (error) {
      if (controller.signal.aborted) return summary
      summary.error = syncError(error)
      return summary
    }

    const context: RunContext = {
      pushed: 0,
      pulled: 0,
      conflicts: 0,
      skipped: 0,
      workspacesPushed: 0,
      workspacesPulled: 0,
      workspaceConflicts: 0,
      mediaCache: new Map(),
      ids: new Set(all.map((doc) => doc.id)),
    }
    const local = new Map(all.map((doc) => [doc.id, doc]))

    try {
      const compatibility = await syncWorkspaces(context, syncPorts, workspaces)
      summary.compatibility = compatibility

      // 只有已同步到服务端的工作区才允许推送其会话，避免未知归属被拒
      const workspaceIds = new Set<string>([WORKSPACE_DEFAULT_ID])
      if (!compatibility) {
        for (const doc of await syncPorts.store.listWorkspaces()) {
          await checkpoint(controller.signal)
          if (doc.sync.state === 'synced') workspaceIds.add(doc.id)
        }
      }

      const pending = all
        .filter((doc) => workspaceIds.has(doc.workspaceId) && doc.sync.state !== 'synced')
        .sort((left, right) => left.updatedAt - right.updatedAt)
        .slice(0, WORKSPACE_PUSH_BATCH_LIMIT)
      for (let index = 0; index < pending.length; index += 1) {
        await checkpoint(controller.signal)
        const doc = pending[index]
        syncPorts.onProgress?.({ phase: 'push', completed: index, total: pending.length, sessionId: doc.id })
        await pushLocal(context, syncPorts, doc)
      }
      await pullRemote(context, syncPorts, local, compatibility)
    } catch (error) {
      if (controller.signal.aborted) return summary
      summary.error = error instanceof WorkspaceSyncError ? error : syncError(error)
    }
    if (controller.signal.aborted) return summary
    if (!summary.error && context.notice) summary.error = context.notice

    summary.pushed = context.pushed
    summary.pulled = context.pulled
    summary.conflicts = context.conflicts
    summary.skipped = context.skipped
    summary.workspacesPushed = context.workspacesPushed
    summary.workspacesPulled = context.workspacesPulled
    summary.workspaceConflicts = context.workspaceConflicts
    try {
      ports.onComplete?.(summary)
    } catch {
      // 宿主刷新失败不能改变同步结果
    }
    return summary
  }

  function sync(): Promise<WorkspaceSyncSummary> {
    if (running) return running
    if (disposed) {
      return Promise.resolve({
        pushed: 0,
        pulled: 0,
        conflicts: 0,
        skipped: 0,
        workspacesPushed: 0,
        workspacesPulled: 0,
        workspaceConflicts: 0,
        compatibility: false,
        error: new WorkspaceSyncError('unknown', '同步已停止'),
      })
    }
    running = run().finally(() => {
      running = null
    })
    return running
  }

  function schedule(): void {
    if (disposed) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void sync()
    }, SCHEDULE_DELAY_MS)
  }

  function dispose(): void {
    disposed = true
    controller.abort()
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  return { sync, schedule, dispose }
}

/**
 * 1090 I-07d（S2 的第二半）：同步侧会话文档的**唯一写出口**。
 *
 * I-07c 只在冲突副本那一处归一，其余会话写入点仍把裸文档直接送进宿主门禁：本机无同 ID 时
 * `pullRemote` 走整篇采纳（对端文档自不一致 → `assertSessionLock` 规则 1 拒写）、本地脏存档走
 * `retained`/`tombstoned`/推送回显——任一被拒都使整轮 `sync()` 以 error 收场、游标不推进、
 * 下一轮重放同一页。S2 的原症状只是换了分支。归一收成一个出口后六个入口同语义，且不必给每条
 * 分支补一块「把同一件事再做一遍」的补丁。
 *
 * 口径三条（都是硬约束）：**不**改 `session-lock.ts` 的规则本身、**不**新增判定入口（取值仍走
 * `sessionLockCarrier`）、**不**放宽宿主护栏——`host/src/main/workspace-db.ts` 对「新 ID 写自不一致
 * 文档」仍拒（契约用例见 `host/tests/main/workspace-db-session-lock.test.ts`），本层只保证同步引擎
 * 自己落库的文档天然可写。
 *
 * 形状说明（行位纪律）：本函数**定义在文件末尾**、调用在其上方，靠 `function` 声明的提升；
 * 这样本批对既有行只做同行改写，不推走文档负责人正在改锚的任何一行（含本文件既有的文档锚）。
 */
function putSyncDoc(ports: WorkspaceSyncPorts, doc: WorkspaceSessionDoc): Promise<void> {
  normalizeCopyLock(doc)
  return ports.store.put(doc)
}
