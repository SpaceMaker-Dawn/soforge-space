import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { projectSession } from '@soforge/harness-domain'
import { authStore } from '@/services/auth'
import { toastStore } from '@/services/toast'
import { fallbackModelState } from '@/services/models'
import { writeAgentContext, writeWorkspaceDefaultMode } from '@/services/agent-context-prefs'
import { hydratedComposerMode, selectableComposerModes } from '@/workspace/composerMode'
import { WorkspaceView } from '@/components/WorkspaceView'
import type { WorkspaceSessionStore } from '@/workspace/data/sessionStore'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'

/**
 * 1096 第 3 轮 N3-01 / N3-02 / N3-03 / N3-05 / D-06 与第 5 轮 V4-01 / V4-02 / V4-03 / 轻② 的**挂载态**判据
 * （与 `workspace-view-seat-dom.test.tsx` 同族，但那一支把桥替身成 `null`：工作区永远水合不出来、也发不起
 * 运行，N3-01 的触发条件（水合到位）与 N3-03 的症状（同 tick 双发）在它里面根本不存在，故另开本文件）。
 *
 * 替身只补宿主能力、不替判定：把一枚 Proxy 挂到 `window.spaceforgeDesktop`（桥接唯一取值点），
 * 于是 `desktopBridge()` / `requireDesktopBridge()` / `callBridge()` 与 `platformService.available`
 * 全走真代码，视图里 15 处 `hasDesktopBridge()` 守卫自然为真。判定路径（初值锁、补算让位面、
 * 在途占领、四层链）没有任何一行被替身接管。
 * 存储取 `persistent: false`：既躲开同步引擎真去拉远端，也不改判锁与形态的读法。
 * 形态一律取注册表（`payloadField` 判定），测试不点名形态字面量。
 */

const WS_ID = 'ws-user-1'
const USER_ID = 'user-1'
const AGENT_ID = 'agent-character'
/** 1096 第 3 轮 N3-02：夹具故意喂一枚**可辨认的绝对路径**，好让「路径不得进 DOM」这条判据真的可证伪 */
const ENV_PATH = '/Users/soforge/private/ws-1'
const RECORD_PATH = '/tmp/ws-1'

const stub = vi.hoisted(() => ({
  agentsRun: null as null | ((...args: unknown[]) => unknown),
  agents: [] as unknown[],
  /** 1096 第 5 轮 V4-03：宿主回给渲染层的目录名（默认工作区之外的合法值，改前它会抢在记录名前） */
  envName: null as string | null,
  /** 1096 第 5 轮 V4-03：非默认工作区才会把宿主目录名带进 hero 名（默认那枚早被排除，测不到优先级） */
  recordIsDefault: true,
  /** 1096 第 5 轮轻②：让本机存储的删除真的失败，验「失败不得被静默吞掉」 */
  removeThrows: false,
}))

/** 桥里没点名的那些方法：订阅类键同步回一枚退订函数，其余按 IpcResult 信封回空数据 */
const bridgeCache = new Map<string, unknown>()
const bridgeNamed = new Proxy<Record<string, unknown>>(
  {
    agentsRun: (...args: unknown[]) => stub.agentsRun?.(...args),
    agentsList: async () => ({ ok: true, data: { agents: stub.agents } }),
    workspaceList: async () => ({ ok: true, data: [makeRecord()] }),
    workspaceEnsureDefault: async () => ({ ok: true, data: makeRecord() }),
    workspaceEnv: async () => ({ ok: true, data: { id: 'local', name: stub.envName ?? '本机', path: ENV_PATH } }),
    info: async () => ({ ok: true, data: { version: '0', platform: 'win32', isPackaged: false } }),
    modelsList: async () => ({ ok: true, data: fallbackModelState() }),
    // 空投影走 domain 真工厂（`plan.known === false`），替身不复制一遍投影形状
    sessionProjection: async () => ({ ok: true, data: projectSession([]) }),
    sessionPlanSet: async () => ({ ok: true, data: projectSession([]) }),
  },
  {
    get(target, key: string) {
      if (key in target) return target[key]
      if (!bridgeCache.has(key)) {
        bridgeCache.set(key, String(key).startsWith('on') ? () => () => {} : async () => ({ ok: true, data: [] }))
      }
      return bridgeCache.get(key)
    },
  },
)

Object.defineProperty(window, 'spaceforgeDesktop', { value: bridgeNamed, configurable: true })

Element.prototype.scrollTo = () => {}

function makeRecord() {
  const now = Date.now()
  return {
    id: WS_ID,
    remoteId: WS_ID,
    name: '工作区一',
    path: RECORD_PATH,
    icon: 'i-folder',
    color: '#38bdf8',
    pinned: false,
    archived: false,
    isDefault: stub.recordIsDefault,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    lastOpenedAt: now,
  }
}

/** 视图里 `loadSessions` 用 `storeRef.current` 自比收敛陈旧响应：夹具必须复用同一枚 store 引用 */
const STORE: WorkspaceSessionStore = {
  persistent: false,
  userId: USER_ID,
  list: async () => [] as WorkspaceSessionDoc[],
  listAll: async () => [] as WorkspaceSessionDoc[],
  put: async () => {},
  remove: async () => {
    if (stub.removeThrows) throw new Error('本机写盘失败')
  },
  listWorkspaces: async () => [],
  putWorkspace: async () => {},
  close: () => {},
}

function mountView() {
  return render(
    <WorkspaceView
      store={STORE}
      userId={USER_ID}
      memberActive
      onOpenSettings={vi.fn()}
      onLogout={vi.fn()}
      onTitle={vi.fn()}
      onStats={vi.fn()}
      onMembershipRequired={vi.fn()}
      onLoginRequired={vi.fn()}
      onSignIn={vi.fn()}
    />,
  )
}

/** 注册表里吃资料文本位的那一枚（导入章节的落点）与第一枚不吃资料位的形态 */
const payloadRow = selectableComposerModes().find((row) => row.payloadField === 'chapterText')!
const plainRow = selectableComposerModes().find((row) => row.payloadField !== 'chapterText')!

/** 当前形态的可观察代理：「+」→「会话态」里带 `aria-current` 的那一行（读完即收起菜单） */
async function currentModeId(): Promise<string | null> {
  if (!document.querySelector('[role="menu"]')) {
    await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
  }
  await screen.findByRole('menu')
  const id =
    document.querySelector('[data-composer-mode][aria-current="true"]')?.getAttribute('data-composer-mode') ?? null
  fireEvent.keyDown(document, { key: 'Escape' })
  return id
}

/** 工作区水合与补算都是异步到位的，读代理要重试；每轮自己把菜单回到关闭态 */
async function expectCurrentMode(id: string) {
  await waitFor(async () => expect(await currentModeId()).toBe(id))
}

/** 走真入口点一枚形态 */
async function pickMode(id: string) {
  if (!document.querySelector('[role="menu"]')) {
    await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
  }
  await screen.findByRole('menu')
  const row = document.querySelector<HTMLElement>(`[data-composer-mode="${id}"]`)
  if (!row) throw new Error(`会话态子菜单里没有 ${id}`)
  await userEvent.click(row)
}

const userBubbles = () => document.querySelectorAll('.msg-user').length
const heroComboboxes = () =>
  Array.from(document.querySelectorAll('.composer-hero-end [role="combobox"], .composer-hero [role="combobox"]')).length
/** 直注 Enter：`userEvent.type(box, '{Enter}')` 会把两次按键拆进不同任务，同 tick 重入根本测不到 */
const pressEnter = (box: Element) =>
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
/** 直调链确认卡的可见代理：`draftsRef` 按会话占槽，一个会话一枚 ⇒ 与气泡数不同源 */
const draftCards = () => document.querySelectorAll('.msg-draft').length
const nextTick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms))

async function signIn() {
  authStore.set({ session: { user: { id: USER_ID, role: 'user' }, token: 't-1' } as never })
}

afterEach(() => {
  window.localStorage.clear()
  authStore.set({ session: null })
  toastStore.set({ visible: false, message: '' })
  stub.agents = []
  stub.agentsRun = null
  stub.envName = null
  stub.recordIsDefault = true
  stub.removeThrows = false
  bridgeCache.clear()
})

test('N3-01：工作区默认在 activeWorkspaceId 水合到位后补算进首帧输入框（改前停在内置层）', async () => {
  writeWorkspaceDefaultMode(WS_ID, payloadRow.id)
  mountView()
  await screen.findByTestId('agent-seat')
  await waitFor(() => expect(document.body.innerHTML.includes('工作区一')).toBe(true))
  await expectCurrentMode(payloadRow.id)
})

test('N3-01 让位面：用户手选过的形态不得被水合补算覆写', async () => {
  writeWorkspaceDefaultMode(WS_ID, payloadRow.id)
  mountView()
  await screen.findByTestId('agent-seat')
  await expectCurrentMode(payloadRow.id)
  // 手选：走真入口「+」→「会话态」点到另一枚
  await pickMode(plainRow.id)
  await expectCurrentMode(plainRow.id)
  // 补算口径把三条让位一次钉住：手选过、会话行有记忆、工作区号还没到
  expect(hydratedComposerMode(WS_ID, null, plainRow.id, true)).toBeNull()
  expect(hydratedComposerMode(null, null, plainRow.id, false)).toBeNull()
  writeAgentContext('session-memo', { presetId: '', mode: plainRow.id, source: 'auto', modeSource: 'manual' })
  expect(hydratedComposerMode(WS_ID, 'session-memo', plainRow.id, false)).toBeNull()
  // 反面：无记忆、未手选 → 补算到工作区默认
  expect(hydratedComposerMode(WS_ID, null, plainRow.id, false)).toBe(payloadRow.id)
})

/** 登录 + 目录里一枚 character + 可数且**故意慢半拍**的 `agents:run`：在途窗口得真实存在，否则测不到守卫 */
async function mountReadyToRun() {
  await signIn()
  stub.agents = [
    {
      presetId: AGENT_ID,
      name: '角色设计',
      version: '1',
      capabilities: ['image'],
      available: true,
      skillScope: [],
      toolWhitelist: [],
    },
  ]
  let runCalls = 0
  stub.agentsRun = async () => {
    runCalls += 1
    await new Promise((resolve) => setTimeout(resolve, 60))
    return { ok: true, data: { agentRunId: 'ar-1', presetId: AGENT_ID, status: 'running', steps: [] } }
  }
  mountView()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, '给这位角色画一张定妆图，五官清冷')
  await waitFor(() => expect(screen.getByTestId('composer-routing')).toBeInTheDocument())
  return { box, runCalls: () => runCalls }
}

/**
 * 1096 第 5 轮 V4-01：直调链就绪夹具——目录留空 ⇒ 座位判不出「走智能体」⇒ Enter 落 `handleSubmit` →
 * `beginPromptDraft`（`WorkspaceView.tsx:3328` 那一层）。第 4 轮验收量到的「同 tick 双气泡 + 双双落盘」
 * 正是这一支，`mountReadyToRun` 走的是智能体支、碰不到它。
 */
async function mountReadyToDraft(text = '把这段文案排成一张竖版海报，人物靠左') {
  await signIn()
  mountView()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, text)
  return box
}

test('N3-03 同 tick：一次 act 里连打两次 Enter 只落一条气泡、只发起一次运行', async () => {
  const { box, runCalls } = await mountReadyToRun()
  // 两次 keydown 塞进同一次 `act`，中间不给 React 任何 flush 机会——此刻 `agents:run` 还没回来、
  // 快照也没进 `agentRunStore`，`checkRunStart` 看不见在途运行，只有首个 await 之前置位的标记拦得住。
  act(() => {
    pressEnter(box)
    pressEnter(box)
  })
  await waitFor(() => expect(userBubbles()).toBe(1))
  expect(runCalls()).toBe(1)
})

/**
 * 1096 第 3 轮 N-6 + 第 5 轮 V4-02 改道：挂载态里「锁定 + 未分派」的合法入口是**直调链**（目录为空 ⇒
 * 座位不命中 ⇒ 本轮无归属）。此前这一态是走「自动分派 + 在途窗口」测到的，而那是 V4-02 的缺陷投影——
 * 在途期 `activeAgentId` 还没落，座位被读成锁定 + 空归属（徽章消失、工具位冒充档位）。修后在途窗口
 * 与运行完成同形，故本用例改由真直调入口进入该态，判据（只读标签、工具位在场、档位可写回）一字未退。
 */
test('D-06 合并态（锁定 + 未分派）：直调链落气泡后座位转只读标签、工具位仍在场、档位可写回', async () => {
  await signIn()
  mountView()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, '把这段文案排成一张竖版海报，人物靠左')
  // 锁前：座位是可访问下拉，可访问名按帧 9 的三段式恒带「智能体座位」前缀（窄屏截断不丢语义）
  const seat = await screen.findByTestId('agent-seat')
  expect(seat.querySelector('[role="combobox"]')?.getAttribute('aria-label')).toMatch(
    /^智能体座位 · .+ · (自动分派|手动改选|未分派)$/,
  )
  pressEnter(box)
  await waitFor(() => expect(document.querySelector('[data-testid="agent-seat-locked"], .agent-seat-locked')).toBeTruthy())
  expect(document.querySelectorAll('[data-testid="agent-seat"]')).toHaveLength(0)
  expect(document.querySelectorAll('[data-testid="agent-seat-locked"]')).toHaveLength(1)
  // 只读标签交出可见文本（AC-40：锁定态无可点控件）；`aria-label` 三段式只约束下拉那一支，
  // 标签支实测读数为 `null`——它靠可见文本与 `title` 表意，本轮不把它抬成契约。
  expect(document.querySelector('.composer-seat-label')?.textContent).toBe('直接生成（不归属智能体）')
  expect(document.querySelectorAll('.composer-tool-slot')).toHaveLength(1)
  expect(heroComboboxes()).toBe(1)
  await waitFor(() => expect(userBubbles()).toBe(1))
  expect(document.querySelectorAll('.agent-card')).toHaveLength(0)
  expect(draftCards()).toBe(1)
})

/**
 * 1096 第 3 轮 N-6 的另一半：挂载态里「锁定 + 已归属」要经真入口点手选归属才可达（自动分派只活在
 * `resolveAgentRouting` 的预测里、不写回 `activeAgentId`）。此前设计预览与台账那句「会话中锁定且已命中
 * = 0」只在 `composer-plan-toggle.test.tsx` 的组件级夹具（手选 props）里证过，挂载态没跑过一次——
 * 本用例把它在真 `WorkspaceView` 上补成实测读数（手选支走 `resolveAgentSeat` 的 manual 分支，
 * 「auto + presetId + locked」那一支的 `showToolSlot` 由 `apps/desktop/tests/renderer/agentRouting.test.ts:476` 钉住）。
 */
test('D-06 合并态（锁定 + 命中）：手选归属后开跑，hero 行零可写回下拉、零按钮', async () => {
  await mountReadyToRun()
  const seat = await screen.findByTestId('agent-seat')
  await userEvent.click(seat.querySelector('[role="combobox"]') as HTMLElement)
  const listbox = await screen.findByRole('listbox')
  const option = Array.from(listbox.querySelectorAll('[role="option"]')).find((el) =>
    (el.textContent ?? '').includes('角色设计'),
  )
  expect(option, '座位下拉里没有目录项').toBeTruthy()
  await userEvent.click(option as HTMLElement)
  await waitFor(() => expect(seat.textContent).toContain('角色设计'))
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' })
  await waitFor(() => expect(document.querySelector('[data-testid="agent-seat-locked"]')).toBeTruthy())
  expect(document.querySelector('.composer-seat-label')?.textContent).toBe('角色设计')
  // 帧 6 值域表：锁定 + 已命中 ⇒ `showToolSlot=false`，hero 行既无下拉也无按钮
  expect(heroComboboxes()).toBe(0)
  expect(document.querySelectorAll('.composer-tool-slot')).toHaveLength(0)
  expect(document.querySelector('.composer-hero')?.querySelectorAll('button, [role="combobox"]')).toHaveLength(0)
  await waitFor(() => expect(userBubbles()).toBe(1))
})

/**
 * 1096 第 3 轮 N3-02（P3）：本机绝对路径不得进 DOM（协议/审计/日志/快照同红线，DOM 属性可被采集）。
 * 夹具把 `workspaceEnv.path` 与工作区记录的 `path` 都喂成可辨认串，覆盖 hero 名、上下文芯片、
 * 编辑弹窗触发位——改前 hero 芯片的 `title` 会插值 `environment.path`，本判据即红。
 */
test('N3-02：挂载到位后整棵 DOM 里查不到本机绝对路径', async () => {
  await signIn()
  mountView()
  await screen.findByTestId('agent-seat')
  await waitFor(() => expect(document.body.innerHTML.includes('工作区一')).toBe(true))
  expect(document.body.innerHTML).not.toContain(ENV_PATH)
  expect(document.body.innerHTML).not.toContain(RECORD_PATH)
})

/**
 * 1096 第 3 轮 N3-05（P2）：导入章节会覆写框里草稿，但**覆盖前后都必须可感知**——
 * 覆盖前菜单项说明写明「替换框里内容」，覆盖后再播一次结果。默默盖（改前只有替换、没有告知）即红。
 */
test('N3-05：草稿在场时导入章节——覆盖前菜单已明告、覆盖后有播报', async () => {
  mountView()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, '还没发的草稿')
  await userEvent.click(document.querySelector('.composer-add') as HTMLElement)
  await screen.findByRole('menu')
  const row = Array.from(document.querySelectorAll('[role="menuitem"]')).find((el) =>
    (el.textContent ?? '').includes('导入章节'),
  )
  expect(row, '「+」菜单里没有导入章节项').toBeTruthy()
  expect(row.textContent).toContain('替换')
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const text = '第一章 暮色下的废弃工厂'
  const file = new File([text], 'chapter.txt', { type: 'text/plain' })
  // jsdom 25 没有 `File.prototype.text`（Chromium 宿主有），只补这一枚宿主能力，读取仍是组件自己发起的
  Object.defineProperty(file, 'text', { value: async () => text, configurable: true })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    fireEvent.change(input)
  })
  await waitFor(() => expect(box.value).toBe('第一章 暮色下的废弃工厂'))
  await waitFor(() => expect(toastStore.get().message).toContain('已替换'))
})

/**
 * 1096 第 5 轮 V4-01（P2）：门闸盖的是「气泡 append 本身」（`WorkspaceView.tsx:3187-3188` 的裸 ref），
 * 不是只盖 run 启动。改前同 tick 连打两次 Enter：`canStartDraftGeneration` 只看 live run，而 live run
 * 要等 :3200 的 `queueSave` 之后才存在，`:3191` 的 `await createReferences` 又排在 :3194 的 push 之前
 * 就先让出 ⇒ 第二次提交整条走完，第二条气泡既进 DOM 也落盘（验收实测 msg-user=2 三次全中）。
 * 判据取两处不同源：气泡数（thread push）与确认卡数（`draftsRef` 按会话占槽）。
 */
test('V4-01 直调链同 tick：一次 act 里连打两次 Enter 只 append 一条气泡', async () => {
  const box = await mountReadyToDraft()
  act(() => {
    pressEnter(box)
    pressEnter(box)
  })
  await waitFor(() => expect(userBubbles()).toBe(1))
  expect(draftCards()).toBe(1)
  // 让出宏任务后再读一次：门闸若在 finally 里同步释放，第二次提交的 `await` 续体此刻会补上第二条气泡
  await nextTick()
  expect(userBubbles()).toBe(1)
  expect(draftCards()).toBe(1)
})

/**
 * V4-01 的反面判据（验收明确要求保留）：门闸只管同 tick，不得把「真实键距的下一条」一起堵掉。
 * 第二次提交落在新任务里（微任务释放已过），且带新文本 ⇒ 两条气泡、仍一枚确认卡（同会话槽位替换）。
 */
test('V4-01 反证：30ms 键距的第二次提交照常放行', async () => {
  const box = await mountReadyToDraft('第一句：把这段文案排成竖版海报')
  pressEnter(box)
  await waitFor(() => expect(userBubbles()).toBe(1))
  await nextTick(30)
  await userEvent.type(box, '第二句：换成三格分镜')
  pressEnter(box)
  await waitFor(() => expect(userBubbles()).toBe(2))
  expect(draftCards()).toBe(1)
})

/**
 * 1096 第 5 轮 V4-02（P2）：在途窗口的座位投影必须带上本轮归属。改前 `agentRunStarting` 已锁座而
 * `activeAgentId` 要等运行成功才落 ⇒ 挂载态读到「锁定 + 空归属」：模式徽章整块消失、出图工具位顶上来
 * 冒充档位（实测 2/2 复现，约 1 分钟后随投影自愈）。夹具的 `agents:run` 慢 60ms，窗口真实存在。
 */
test('V4-02 在途窗口：座位读「锁定 + 命中」、模式徽章在场、工具位不冒充档位', async () => {
  const { box } = await mountReadyToRun()
  expect(document.querySelector('[data-testid="composer-mode-badge"]'), '改前基线：提交前徽章就该在场').toBeTruthy()
  pressEnter(box)
  await waitFor(() => expect(document.querySelector('[data-testid="agent-seat-locked"]')).toBeTruthy())
  expect(document.querySelector('.composer-seat-label')?.textContent).toBe('角色设计')
  expect(document.querySelectorAll('.composer-tool-slot')).toHaveLength(0)
  expect(document.querySelector('[data-testid="composer-mode-badge"]')).toBeTruthy()
  // 运行回来（投影从乐观值换成快照值）不该换形态：同一批断言再读一次，钉住「在途 ⇒ 完成」无跳变
  await waitFor(() => expect(document.querySelectorAll('.agent-card')).toHaveLength(1))
  expect(document.querySelector('.composer-seat-label')?.textContent).toBe('角色设计')
  expect(document.querySelectorAll('.composer-tool-slot')).toHaveLength(0)
  expect(document.querySelector('[data-testid="composer-mode-badge"]')).toBeTruthy()
})

/**
 * V4-02 的失败半边：乐观投影只在真跑起来时才算数。`agents:run` 抛错 ⇒ 退回提交前的归属与来源，
 * 座位回到可写回下拉，不给会话留一枚没跑起来的假归属（1095 B1「记账移到运行成功之后」同一口径）。
 */
test('V4-02 运行失败：投影退回提交前的座位，徽章与工具位回到未提交形态', async () => {
  const { box } = await mountReadyToRun()
  const badgeBefore = Boolean(document.querySelector('[data-testid="composer-mode-badge"]'))
  const slotsBefore = document.querySelectorAll('.composer-tool-slot').length
  stub.agentsRun = async () => ({ ok: false, error: { code: 'execution_failed', message: '宿主拒绝启动' } })
  pressEnter(box)
  await waitFor(() => expect(toastStore.get().message).toContain('宿主拒绝启动'))
  expect(document.querySelectorAll('[data-testid="agent-seat-locked"]')).toHaveLength(0)
  expect(document.querySelectorAll('[data-testid="agent-seat"]')).toHaveLength(1)
  expect(Boolean(document.querySelector('[data-testid="composer-mode-badge"]'))).toBe(badgeBefore)
  expect(document.querySelectorAll('.composer-tool-slot')).toHaveLength(slotsBefore)
  expect(userBubbles()).toBe(0)
})

/**
 * 1096 第 5 轮 V4-03（P3）：hero 工作区芯片显**记录名**，不再把 36 位账号 UUID 目录名当可见名。
 * 夹具同时注入「宿主回的目录名 = UUID 形」与「记录名正常」，且把记录设成非默认（默认那枚早被排除，
 * 测不到优先级）——改前优先级是目录名在前，本判据即红。
 */
test('V4-03 hero 芯片：目录名是 36 位 UUID 时显工作区记录名', async () => {
  const UUID_DIR = '9f2c1e7a-4b6d-4c8e-9a11-7d3e5f6a8b0c'
  await signIn()
  stub.envName = UUID_DIR
  stub.recordIsDefault = false
  mountView()
  await screen.findByTestId('agent-seat')
  await waitFor(() => expect(document.querySelector('.composer-hero-workspace')?.textContent).toContain('工作区一'))
  expect(document.querySelector('.composer-hero')?.textContent).not.toContain(UUID_DIR)
})

/**
 * 1096 第 5 轮轻②（P3）：有排队运行时删除会话是静默 no-op——`queueDelete` 的链上异常只落 console.warn，
 * 界面照报「会话已删除」，刷新后记录又活过来。改法两处：排队运行（含 `queued` 快照）在**入口**就给原因、
 * 不白弹确认框；真删链路的失败改由调用方 toast。本用例钉前半：确认框不得弹出、必须有原因播报。
 */
test('轻②：排队中的智能体运行占住会话——删除入口即给原因，确认框不弹', async () => {
  await signIn()
  stub.agents = [
    {
      presetId: AGENT_ID,
      name: '角色设计',
      version: '1',
      capabilities: ['image'],
      available: true,
      skillScope: [],
      toolWhitelist: [],
    },
  ]
  stub.agentsRun = async () => ({
    ok: true,
    data: { agentRunId: 'ar-queued', presetId: AGENT_ID, status: 'queued', queuePosition: 2, steps: [] },
  })
  mountView()
  const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
  await userEvent.type(box, '给这位角色画一张定妆图，五官清冷')
  await waitFor(() => expect(screen.getByTestId('composer-routing')).toBeInTheDocument())
  pressEnter(box)
  await waitFor(() => expect(document.querySelectorAll('.agent-card')).toHaveLength(1))
  await userEvent.click(document.querySelector('.session-more') as HTMLElement)
  await screen.findByRole('menu')
  const item = Array.from(document.querySelectorAll('.ws-session-menu-item')).find((el) =>
    (el.textContent ?? '').includes('删除'),
  )
  expect(item, '会话菜单里没有删除项').toBeTruthy()
  await userEvent.click(item as HTMLElement)
  await waitFor(() => expect(toastStore.get().message).toContain('仍在运行'))
  expect(document.querySelector('.ws-delete-copy'), '静默 no-op 的源头：确认框不该白弹一次').toBeNull()
})

/**
 * 1096 第 5 轮轻② 的后半边：无在途运行、真去删而本机存储失败时不得谎报「会话已删除」。
 * 旧写法 `queueDelete` 把链上异常只交给 `warnStorageFailure`（一次挂载只播一次）后吞掉，调用方无从得知
 * ⇒ 界面报「会话已删除」、刷新后记录又活过来（验收量到的静默 no-op）。改后 `queueDelete` 把真实结果
 * 交给调用方，`onConfirm` 兜住 rejection 并播报真因，确认框停在原地不假装成功。
 */
test('轻②：本机写盘失败——播报真因、不谎报已删除、确认框与记录都留在原地', async () => {
  const box = await mountReadyToDraft()
  pressEnter(box)
  await waitFor(() => expect(userBubbles()).toBe(1))
  stub.removeThrows = true
  expect(document.querySelectorAll('.session-more')).toHaveLength(1)
  await userEvent.click(document.querySelector('.session-more') as HTMLElement)
  await screen.findByRole('menu')
  const item = Array.from(document.querySelectorAll('.ws-session-menu-item')).find((el) =>
    (el.textContent ?? '').includes('删除'),
  )
  await userEvent.click(item as HTMLElement)
  const copy = await waitFor(() => {
    const node = document.querySelector('.ws-delete-copy')
    expect(node, '无在途运行时确认框该弹').toBeTruthy()
    return node as Element
  })
  expect(copy.textContent).toContain('把这段文案排成一张竖版海报')
  await userEvent.click(screen.getByRole('button', { name: '删除' }))
  await waitFor(() => expect(toastStore.get().message).toContain('本机写盘失败'))
  expect(toastStore.get().message).not.toContain('会话已删除')
  expect(document.querySelector('.ws-delete-copy'), '没删成就不该把确认框收掉').toBeTruthy()
  expect(document.querySelectorAll('.session-more')).toHaveLength(1)
})
