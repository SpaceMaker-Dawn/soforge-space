import { useEffect, useRef, useState } from 'react'
import { isActiveMembership } from '@desktop/shared/types'
import type { AppCommand, AppInfo, WorkbenchLicenseStatus } from '@desktop/shared/ipc'
import { AppLayout } from '@/layouts'
import { BootScreen, type BootStep, type BootStepKey } from '@/components/BootScreen'
import { SignInScreen } from '@/components/SignInScreen'
import { MembershipNoticeModal } from '@/components/MembershipNoticeModal'
import { LoginRequiredModal, type LoginNoticeReason } from '@/components/LoginRequiredModal'
import { SettingsScreen } from '@/components/SettingsScreen'
import { ToolApprovalOverlay, WorkspaceView, type WorkspaceViewHandle } from '@/components/WorkspaceView'
import { membershipNoticeReason, type MembershipNoticeReason } from '@/components/membershipNotice'
import {
  authStore,
  loadPersistedSession,
  logout as logoutSession,
  onAuthExpired,
  restoreIdentity,
} from '@/services/auth'
import {
  appInfo,
  appQuit,
  hasDesktopBridge,
  onAppCommand,
  openExternal,
  quitReady,
  refreshWorkbenchLicense,
  windowState,
} from '@/services/desktop'
import {
  bindEngineEvents,
  configureEngine,
  engineStateStore,
  probeEngine,
  resetEngine,
  useEngineState,
} from '@/services/engine'
import { prefsService } from '@/services/prefs'; import { resetAuthTierMemory } from '@/services/auth-tier-prefs'
import { showToast, toastStore } from '@/services/toast'
import { openWorkspaceSessionStore, type WorkspaceSessionStore } from '@/workspace/data/sessionStore'
import { pluginService, useStore as useRuntimeStore } from '@/runtime'
import { useI18n } from '@/i18n'
import { sfSiteUrl } from '@/runtime/services/app-config'

type View = 'boot' | 'signin' | 'workspace' | 'settings'
type SettingsSection = string

/** 1062：语言分区已并入主题外观，旧深链与旧命令统一落到外观，不留空白分区 */
const LEGACY_SETTINGS_SECTIONS: Record<string, SettingsSection> = { language: 'appearance' }

const EMPTY_LICENSE: WorkbenchLicenseStatus = {
  valid: false,
  userId: '',
  vipLevel: '',
  vipExpireAt: 0,
  expiresAt: 0,
}

function buildSteps(): BootStep[] {
  return (['shell', 'secure', 'auth', 'sessions', 'engine'] as BootStepKey[]).map((key) => ({
    key,
    state: 'waiting',
  }))
}

function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms))
}

function deadlineFallback<T>(promise: Promise<T>, fallback: T, remaining: number): Promise<T> {
  if (remaining <= 0) return Promise.resolve(fallback)
  return Promise.race([promise.catch(() => fallback), delay(remaining).then(() => fallback)])
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function App() {
  const { t } = useI18n()
  const auth = useRuntimeStore(authStore)
  const engine = useEngineState()
  const toast = useRuntimeStore(toastStore)
  const safeMode = useRuntimeStore(pluginService.safeModeStore)

  function relaunchNormal() {
    void pluginService.relaunchNormal().catch(() => undefined)
  }

  const [view, setView] = useState<View>('boot')
  const viewRef = useRef(view)
  viewRef.current = view

  const [info, setInfo] = useState<AppInfo | null>(null)
  const [maximized, setMaximized] = useState(false)
  const [failed, setFailed] = useState(false)
  const [failureMessage, setFailureMessage] = useState('')
  const [progress, setProgress] = useState(0)
  const [activeDetail, setActiveDetail] = useState('')
  const [steps, setSteps] = useState<BootStep[]>(buildSteps)

  const [store, setStore] = useState<WorkspaceSessionStore | null>(null)
  const storeRef = useRef<WorkspaceSessionStore | null>(null)
  const storeUserRef = useRef('')
  const workspaceRef = useRef<WorkspaceViewHandle | null>(null)

  const [membershipNow, setMembershipNow] = useState(Date.now())
  const [membershipChecking, setMembershipChecking] = useState(false)
  const [licenseStatus, setLicenseStatus] = useState<WorkbenchLicenseStatus>(EMPTY_LICENSE)
  const licenseRef = useRef<WorkbenchLicenseStatus>(EMPTY_LICENSE)

  const [storeUser, setStoreUser] = useState('')
  const [sessionCount, setSessionCount] = useState(0)
  const [archivedCount, setArchivedCount] = useState(0)
  const [storageBytes, setStorageBytes] = useState(0)
  const [workspaceLabel, setWorkspaceLabel] = useState('')
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('profile')
  const [signinNotice, setSigninNotice] = useState('')
  const [membershipNoticeOpen, setMembershipNoticeOpen] = useState(false)
  const [membershipNoticeKind, setMembershipNoticeKind] = useState<MembershipNoticeReason | null>(null)
  const entryNoticeUserId = useRef('')

  // 1069：登录后置——未登录发起生成/同步时的登录提醒
  const [loginNoticeOpen, setLoginNoticeOpen] = useState(false)
  const [loginNoticeReason, setLoginNoticeReason] = useState<LoginNoticeReason>('required')

  const bootEpoch = useRef(0)

  function applyLicense(next: WorkbenchLicenseStatus) {
    licenseRef.current = next
    setLicenseStatus(next)
  }

  const profileMember = isActiveMembership(
    auth.profile ?? auth.session?.user ?? null,
    membershipNow,
  )

  function memberNow(): boolean {
    if (!hasDesktopBridge()) {
      return isActiveMembership(
        authStore.get().profile ?? authStore.get().session?.user ?? null,
        Date.now(),
      )
    }
    const license = licenseRef.current
    return (
      license.valid &&
      license.userId === authStore.get().session?.user.id &&
      license.expiresAt > Date.now()
    )
  }

  const isMember = hasDesktopBridge()
    ? licenseStatus.valid &&
      licenseStatus.userId === auth.session?.user.id &&
      licenseStatus.expiresAt > membershipNow
    : profileMember

  const crumb =
    view === 'boot'
      ? t('window.boot')
      : view === 'signin'
        ? t('window.auth')
        : view === 'settings'
          ? t('window.settings')
          : t('window.workspace')

  const sessionLabel =
    view === 'boot'
      ? t('window.initializing')
      : view === 'signin'
        ? t('window.signedOut')
        : view === 'settings'
          ? settingsSection.startsWith('ext:') || settingsSection === 'plugins'
            ? t('settings.nav.plugins')
            : t(`settings.nav.${settingsSection}`)
          : workspaceLabel || t('window.newSession')

  useEffect(() => {
    document.body.dataset.view = view
  }, [view])

  const currentMembershipNoticeReason = auth.session
    ? membershipNoticeReason(
        licenseStatus.reason,
        auth.profile ?? auth.session.user,
        membershipNow,
      )
    : null

  function resetMembershipNotice() {
    setMembershipNoticeOpen(false)
    setMembershipNoticeKind(null)
    entryNoticeUserId.current = ''
  }

  function showMembershipNotice(force = false, override?: MembershipNoticeReason) {
    const userId = authStore.get().session?.user.id
    const reason = override ?? currentMembershipNoticeReason
    if (!userId || !reason) return
    if (!force && (memberNow() || entryNoticeUserId.current === userId)) return
    entryNoticeUserId.current = userId
    setMembershipNoticeKind(reason)
    setMembershipNoticeOpen(true)
  }

  function closeMembershipNotice() {
    setMembershipNoticeOpen(false)
  }

  async function handleMembershipLost() {
    try {
      await workspaceRef.current?.stopForQuit()
    } catch {
      // 会员失效时停止任务失败也不能关闭本地工作台。
    }
    showMembershipNotice(true)
  }

  async function handleMembershipNoticePrimary() {
    if (membershipNoticeKind === 'expired' || membershipNoticeKind === 'noPermission') {
      await openExternal(`${sfSiteUrl()}/pricing`).catch(() => undefined)
      return
    }
    await refreshMembershipAccess()
  }

  const isMemberRef = useRef(isMember)
  useEffect(() => {
    const previous = isMemberRef.current
    isMemberRef.current = isMember
    if (previous === isMember) return
    if (!authStore.get().session || viewRef.current === 'boot' || viewRef.current === 'signin') return
    if (isMember) {
      setMembershipNoticeOpen(false)
      setMembershipNoticeKind(null)
      return
    }
    void handleMembershipLost()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMember])

  function setStep(key: BootStepKey, state: BootStep['state']) {
    setSteps((current) =>
      current.map((step) => (step.key === key ? { ...step, state } : step)),
    )
  }

  function stageTarget(key: BootStepKey): number {
    const index = steps.findIndex((step) => step.key === key)
    return Math.round(((index + 1) / steps.length) * 100)
  }

  async function refreshLicenseState(): Promise<boolean> {
    setMembershipNow(Date.now())
    if (!hasDesktopBridge()) return memberNow()
    let next: WorkbenchLicenseStatus
    try {
      next = await refreshWorkbenchLicense()
    } catch {
      next = { ...EMPTY_LICENSE, reason: 'offline' }
    }
    applyLicense(next)
    setMembershipNow(Date.now())
    const now = authStore.get()
    return (
      next.valid &&
      next.userId === now.session?.user.id &&
      next.expiresAt > Date.now()
    )
  }

  async function refreshMembershipAccess() {
    const userId = authStore.get().session?.user.id
    // 1069：无会话时静默返回，不再强制跳登录页（调用方均有会话守卫，此为兜底）
    if (!userId) return
    setMembershipChecking(true)
    try {
      await restoreIdentity()
    } catch {
      // 离线时继续使用未到期的本机会员快照；到期后由计时器统一收回。
    } finally {
      setMembershipNow(Date.now())
      setMembershipChecking(false)
    }
    await refreshLicenseState()
    await openStoreFor(userId)
    if (memberNow()) {
      setMembershipNoticeOpen(false)
      setMembershipNoticeKind(null)
      return
    }
    if (viewRef.current === 'workspace' || viewRef.current === 'settings') showMembershipNotice()
  }

  function checkMembershipClock() {
    setMembershipNow(Date.now())
  }

  async function refreshStorageStats() {
    try {
      const estimate = await navigator.storage?.estimate?.()
      setStorageBytes(estimate?.usage ?? 0)
    } catch {
      setStorageBytes(0)
    }
  }

  async function openStoreFor(userId: string) {
    if (storeRef.current && storeUserRef.current === userId) return storeRef.current
    closeStore()
    const opened = await openWorkspaceSessionStore(userId)
    storeRef.current = opened
    storeUserRef.current = userId
    setStore(opened)
    setStoreUser(userId)
    try {
      const docs = await opened.list()
      setSessionCount(docs.length)
      setArchivedCount(
        docs.reduce(
          (sum, doc) =>
            sum +
            doc.messages.reduce(
              (count, message) =>
                count +
                (message.kind === 'generation'
                  ? message.images.filter((image) => image.archived).length
                  : 0),
              0,
            ),
          0,
        ),
      )
    } catch {
      setSessionCount(0)
      setArchivedCount(0)
    }
    void refreshStorageStats()
    return opened
  }

  function closeStore() {
    storeRef.current?.close()
    storeRef.current = null
    storeUserRef.current = ''
    setStore(null)
    setStoreUser('')
  }

  async function markStage(key: BootStepKey, work: () => Promise<void>) {
    setStep(key, 'active')
    setActiveDetail(t(`boot.steps.${key}.title`))
    try {
      await work()
    } finally {
      setStep(key, 'done')
      const target = stageTarget(key)
      setProgress((current) => Math.max(current, target))
    }
  }

  async function runBoot() {
    const epoch = ++bootEpoch.current
    setView('boot')
    setFailed(false)
    setFailureMessage('')
    setProgress(0)
    setActiveDetail(t('boot.steps.shell.title'))
    setSteps(buildSteps())
    setSigninNotice('')
    resetEngine()

    const started = performance.now()
    const deadline = Date.now() + 8000

    setStep('shell', 'active')
    try {
      const loaded = await Promise.race([
        appInfo(),
        delay(5000).then(() => {
          throw new Error(t('boot.failureDesc'))
        }),
      ])
      setInfo(loaded)
      const state = await windowState().catch(() => null)
      if (state) setMaximized(state.maximized)
      setStep('shell', 'done')
      setProgress((current) => Math.max(current, stageTarget('shell')))
    } catch (error) {
      setSteps((current) =>
        current.map((step) =>
          step.key === 'shell'
            ? { ...step, state: 'failed' }
            : { ...step, state: 'waiting' },
        ),
      )
      setFailed(true)
      setFailureMessage(error instanceof Error ? error.message : t('boot.failureDesc'))
      await delay(Math.max(0, 900 - (performance.now() - started)))
      return
    }
    if (epoch !== bootEpoch.current) return

    await markStage('secure', async () => {
      await deadlineFallback(loadPersistedSession(), null, deadline - Date.now())
    })
    if (epoch !== bootEpoch.current) return

    await markStage('auth', async () => {
      if (authStore.get().session) {
        await deadlineFallback(restoreIdentity(), undefined, deadline - Date.now())
        await deadlineFallback(refreshLicenseState(), false, deadline - Date.now())
      }
    })
    if (epoch !== bootEpoch.current) return

    await markStage('sessions', async () => {
      const session = authStore.get().session
      if (session) {
        await deadlineFallback(openStoreFor(session.user.id), null, deadline - Date.now())
      }
    })
    if (epoch !== bootEpoch.current) return

    await markStage('engine', async () => {
      try {
        await configureEngine()
        if (prefsService.state.autoProbe && engineStateStore.get().phase !== 'starting') {
          await probeEngine(3000)
        }
      } catch {
        engineStateStore.set({
          ...engineStateStore.get(),
          state: 'offline',
          phase: 'offline',
        })
      }
    })
    if (epoch !== bootEpoch.current) return

    setProgress(100)
    await delay(Math.max(0, 900 - (performance.now() - started)))
    if (epoch !== bootEpoch.current) return
    await delay(140)
    if (epoch !== bootEpoch.current) return

    setWorkspaceLabel('')
    setMembershipNow(Date.now())
    // 1069：登录后置——无持久化会话直接进入未登录态工作台，不再有启动登录门
    setView('workspace')
    if (authStore.get().session) {
      if (!memberNow()) showMembershipNotice()
    }
    if (prefsService.state.autoProbe && engineStateStore.get().state === 'idle') {
      void probeEngine()
    }
  }

  async function handleSignedIn() {
    const userId = authStore.get().session?.user.id
    if (!userId) return
    resetMembershipNotice()
    setLoginNoticeOpen(false)
    setMembershipNow(Date.now())
    setWorkspaceLabel('')
    setSigninNotice('')
    await refreshLicenseState()
    await openStoreFor(userId)
    setView('workspace')
    if (!memberNow()) showMembershipNotice()
    if (prefsService.state.autoProbe && engineStateStore.get().state !== 'online') {
      void probeEngine()
    }
  }

  function openSignIn(options?: { expired?: boolean }) {
    setLoginNoticeOpen(false)
    setSigninNotice(options?.expired ? t('signin.expired') : '')
    setView('signin')
  }

  /** 1069：登录页可关闭——回到工作台（未登录或已登录态由 session 决定） */
  function closeSignIn() {
    setSigninNotice('')
    setView('workspace')
  }

  function showLoginNotice(reason: LoginNoticeReason) {
    setLoginNoticeReason(reason)
    setLoginNoticeOpen(true)
  }

  async function handleLogout() {
    await logoutSession()
    applyLicense(EMPTY_LICENSE)
    closeStore()
    resetMembershipNotice(); resetAuthTierMemory() // 1097 第 23b 轮 P1-1 渲染层腿②（登出）：档位内存与宿主镜像位一并复位，否则同机换账号后新账号界面显示默认档、外部技能链照旧免应答
    setLoginNoticeOpen(false)
    setWorkspaceLabel('')
    setSessionCount(0)
    setArchivedCount(0)
    setStorageBytes(0)
    // 1069：登出后留在工作台未登录态，不再强制回登录页
    setView('workspace')
    showToast(t('toasts.loggedOut'))
  }

  function handleAuthExpired() {
    if (viewRef.current === 'signin' || viewRef.current === 'boot') return
    applyLicense({ ...EMPTY_LICENSE, reason: 'notAuthenticated' })
    closeStore()
    resetMembershipNotice(); resetAuthTierMemory() // 1097 第 25 轮 R-3：令牌过期与主动登出走同一条清理链（与 `handleLogout()` 同形、同行扩写）——档位内存与宿主镜像位一并回收，否则过期态下宿主位停在回收前的 `allow`：界面已要求重新登录、外部技能链却照旧免应答
    setWorkspaceLabel('')
    setSessionCount(0)
    setArchivedCount(0)
    // 1069：令牌过期后留在工作台并弹登录提醒（带过期原因）
    setView('workspace')
    showLoginNotice('expired')
  }

  function openSettings(section: SettingsSection = 'profile') {
    // 1069：设置中心不再拦截未登录，账号资料区自行展示登录引导
    setSettingsSection(LEGACY_SETTINGS_SECTIONS[section] ?? section)
    setView('settings')
  }

  function closeSettings() {
    setView('workspace')
  }

  function handleWorkspaceStats(payload: { sessions: number; archived: number; bytes: number }) {
    setSessionCount(payload.sessions)
    setArchivedCount(payload.archived)
    setStorageBytes(payload.bytes)
  }

  function handleAppCommand(command: AppCommand) {
    if (command === 'stop-tasks') {
      // 托盘确认退出后的收尾：中断进行中的生成并把会话状态写回本机，再回执放行 app.quit()
      void Promise.resolve(workspaceRef.current?.stopForQuit())
        .catch(() => null)
        .then(() => quitReady())
      return
    }
    // 1069：未登录也允许托盘/快捷键命令（新建会话为本地草稿，设置不再拦截）；登录页与启动态除外
    if (viewRef.current === 'boot' || viewRef.current === 'signin') return
    if (command === 'new-session') {
      setView('workspace')
      requestAnimationFrame(() => workspaceRef.current?.newSession())
      return
    }
    openSettings('general')
  }

  const handlersRef = useRef({
    handleAppCommand,
    handleAuthExpired,
    checkMembershipClock,
    refreshMembershipAccess,
    runBoot,
  })
  handlersRef.current = {
    handleAppCommand,
    handleAuthExpired,
    checkMembershipClock,
    refreshMembershipAccess,
    runBoot,
  }

  useEffect(() => {
    onAuthExpired(() => handlersRef.current.handleAuthExpired()); resetAuthTierMemory() // 1097 第 23b 轮 P1-1 渲染层腿①（挂载同步）：渲染层内存刷新即空，挂载即把生效链默认层镜像给宿主，真重载场景下宿主位不再停在刷新前的 `allow`（口径见 `services/auth-tier-prefs.ts` 头部）
    const offAppCommand = onAppCommand((command) => handlersRef.current.handleAppCommand(command))
    const offEngineEvents = bindEngineEvents()
    const membershipTimer = window.setInterval(() => handlersRef.current.checkMembershipClock(), 30_000)
    const membershipRefreshTimer = window.setInterval(() => {
      if (authStore.get().session && viewRef.current !== 'boot' && viewRef.current !== 'signin') {
        void handlersRef.current.refreshMembershipAccess()
      }
    }, 5 * 60_000)
    const onFocus = () => handlersRef.current.checkMembershipClock()
    window.addEventListener('focus', onFocus)
    void handlersRef.current.runBoot()

    return () => {
      bootEpoch.current += 1
      offAppCommand()
      offEngineEvents()
      window.clearInterval(membershipTimer)
      window.clearInterval(membershipRefreshTimer)
      window.removeEventListener('focus', onFocus)
      closeStore()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function retryBoot() {
    if (viewRef.current === 'boot') void runBoot()
  }

  function exitApp() {
    void appQuit()
      .then((handled) => {
        if (!handled) window.close()
      })
      .catch(() => window.close())
  }

  return (
    <AppLayout
      crumb={crumb}
      session={sessionLabel}
      engine={engine.state}
      maximized={maximized}
      safeMode={safeMode}
      view={view}
      toastVisible={toast.visible}
      toastMessage={toast.message}
      onMaximize={setMaximized}
      onRelaunchNormal={relaunchNormal}
    >
      {/* 1069：登录后置——未登录（无 store）也渲染工作台，登录后 store 打开时原实例重载数据 */}
      {view !== 'boot' && view !== 'signin' && (auth.session ? Boolean(store) : true) && (
        <WorkspaceView
          ref={workspaceRef}
          store={store}
          userId={storeUser}
          memberActive={isMember}
          visible={view === 'workspace'}
          onOpenSettings={openSettings}
          onLogout={handleLogout}
          onTitle={setWorkspaceLabel}
          onStats={handleWorkspaceStats}
          onMembershipRequired={() => showMembershipNotice(true, 'noPermission')}
          onLoginRequired={() => showLoginNotice('required')}
          onSignIn={() => openSignIn()}
        />
      )}

      {view === 'settings' && (
        <SettingsScreen
          initialSection={settingsSection}
          info={info}
          sessionCount={sessionCount}
          archivedCount={archivedCount}
          storageLabel={formatBytes(storageBytes)}
          onClose={closeSettings}
          onLogout={handleLogout}
          onSignIn={() => openSignIn()}
          onSection={setSettingsSection}
        />
      )}

      {/* 1097 第 11 轮 P1-A：审批遮罩挂在 App 顶层，与 `SettingsScreen` 同级。原先它嵌在工作台子树里：
          `view === 'signin' / 'boot'` 时 `WorkspaceView` 整棵不挂载 ⇒ 审批面不存在；切到设置页时
          `<main>` 被 `visible === false` 打上 `display: none`，portal 到 body 的对话框躲得过，但「已拒绝」
          那条不 portal 的终态提示跟着被隐藏。挂这里后 `view` 取任意值都可见可交互（宿主侧唤回判据本批不动）。 */}
      <ToolApprovalOverlay />

      <MembershipNoticeModal
        open={membershipNoticeOpen}
        reason={membershipNoticeKind}
        checking={membershipChecking}
        onClose={closeMembershipNotice}
        onPrimary={handleMembershipNoticePrimary}
      />

      <LoginRequiredModal
        open={loginNoticeOpen}
        reason={loginNoticeReason}
        onClose={() => setLoginNoticeOpen(false)}
        onPrimary={() => openSignIn({ expired: loginNoticeReason === 'expired' })}
      />

      {view === 'signin' && (
        <SignInScreen
          notice={signinNotice}
          version={info?.version ?? '0.1.1'}
          onSignedIn={handleSignedIn}
          onClose={closeSignIn}
        />
      )}

      {view === 'boot' && (
        <BootScreen
          steps={steps}
          progress={progress}
          activeDetail={activeDetail}
          info={info}
          failed={failed}
          failureMessage={failureMessage}
          onRetry={retryBoot}
          onExit={exitApp}
        />
      )}
    </AppLayout>
  )
}