import { describe, expect, test } from 'vitest'
import { isActiveMembership } from '../types'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspaceAgentMessageDoc,
  WorkspaceGenerationMessageDoc,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import {
  archiveStageSeeds,
  builtinSkillDefaults,
  checkRunStart,
  clampCount,
  clampNumber,
  composeArchiveStagePrompt,
  composeSkillEntries,
  countSessionStats,
  decideLanding,
  DEFAULT_PREFS,
  enabledEntriesWithFallback,
  formatDuration,
  isRunLive,
  MAX_CONCURRENT_RUNS,
  mergeBuiltinSkillRows,
  skillDefaultsOf,
  normalizeSkillSampling,
  normalizeComfyEndpoint,
  normalizePrefs,
  normalizeUiFontSize,
  promptSummary,
  ratioOptionOf,
  reconcileInterruptedMessages,
  resolveSeed,
  sanitizeFileName,
  sessionDocApplyMode,
  sessionGroup,
  sessionIsExpired,
  sessionNeedsRefresh,
  sortSessionDocs,
  sortWorkspaces,
  stageProgress,
  UI_FONT_SCALES,
  buildBootSteps,
  remainingBootTime,
  applyProgressEvent,
  upsertCustomSkill,
} from '@core'

const NOW = new Date(2026, 10, 22, 15, 0, 0).getTime()
const DAY_MS = 86_400_000

function sessionDoc(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: 's1',
    userId: 'u1',
    workspaceId: 'w1',
    skill: 't2i',
    title: '会话',
    cover: null,
    imageCount: 0,
    messages: [],
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

function generationDoc(
  overrides: Partial<WorkspaceGenerationMessageDoc> = {},
): WorkspaceGenerationMessageDoc {
  return {
    kind: 'generation',
    id: 'g1',
    batch: 'SF-1',
    mode: 't2i',
    prompt: 'p',
    status: 'running',
    time: '12:00',
    count: 2,
    ratio: '1:1',
    ratioCss: '1 / 1',
    resolution: '1024 × 1024',
    seed: '1',
    steps: 40,
    cfg: '5',
    images: [],
    ...overrides,
  }
}

describe('会话分组与列表', () => {
  test('按当天零点切分 today / week / earlier', () => {
    const startOfToday = new Date(2026, 10, 22).getTime()
    expect(sessionGroup(NOW, NOW)).toBe('today')
    expect(sessionGroup(startOfToday - 1, NOW)).toBe('week')
    expect(sessionGroup(startOfToday - 6 * DAY_MS, NOW)).toBe('week')
    expect(sessionGroup(startOfToday - 7 * DAY_MS, NOW)).toBe('earlier')
  })

  test('会话按更新时间倒序且不修改入参', () => {
    const docs = [
      sessionDoc({ id: 'a', updatedAt: 1 }),
      sessionDoc({ id: 'b', updatedAt: 3 }),
      sessionDoc({ id: 'c', updatedAt: 2 }),
    ]
    expect(sortSessionDocs(docs).map((doc) => doc.id)).toEqual(['b', 'c', 'a'])
    expect(docs.map((doc) => doc.id)).toEqual(['a', 'b', 'c'])
  })

  test('工作区置顶优先，其次按最近打开时间', () => {
    const record = (overrides: Partial<WorkspaceRecord>): WorkspaceRecord => ({
      id: 'w',
      remoteId: 'w',
      name: 'w',
      path: '/w',
      icon: 'i-folder',
      color: '#fff',
      pinned: false,
      archived: false,
      isDefault: false,
      createdAt: 1,
      updatedAt: 1,
      revision: 0,
      sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
      lastOpenedAt: null,
      ...overrides,
    })
    const sorted = sortWorkspaces([
      record({ id: 'plain', createdAt: 5 }),
      record({ id: 'pinned', pinned: true, createdAt: 1 }),
      record({ id: 'opened', lastOpenedAt: 9 }),
    ])
    expect(sorted.map((item) => item.id)).toEqual(['pinned', 'opened', 'plain'])
  })

  test('读取存档时把中断的 running 改判为 cancelled 并递增 revision', () => {
    const doc = sessionDoc({
      revision: 4,
      messages: [generationDoc(), { kind: 'user', id: 'u', text: 'hi', time: '12:00' }],
    })
    const reconciled = reconcileInterruptedMessages(doc)
    expect(reconciled.interrupted).toBe(true)
    expect(reconciled.revision).toBe(5)
    expect(reconciled.messages[0]!.kind === 'generation' && reconciled.messages[0]!.status).toBe(
      'cancelled',
    )
    expect(reconciled.messages[1]!.kind).toBe('user')
    expect(doc.messages[0]!.kind === 'generation' && doc.messages[0]!.status).toBe('running')

    const untouched = reconcileInterruptedMessages(sessionDoc({ revision: 2 }))
    expect(untouched).toEqual({ messages: untouched.messages, revision: 2, interrupted: false })
  })

  test('读档时未收敛的智能体运行改判为 interrupted，终态与用户消息不动', () => {
    const agentDoc = (status: WorkspaceAgentMessageDoc['status']): WorkspaceAgentMessageDoc => ({
      kind: 'agent',
      id: `agent-${status}`,
      time: '12:00',
      agentRunId: `run-${status}`,
      presetId: 'agent-a',
      agentName: '角色智能体',
      mode: 'extract',
      input: '章节正文',
      status,
      steps: [],
      images: [],
    })
    const doc = sessionDoc({
      revision: 3,
      messages: [
        agentDoc('queued'),
        agentDoc('awaiting-confirmation'),
        agentDoc('succeeded'),
        { kind: 'user', id: 'u', text: 'hi', time: '12:00' },
      ],
    })
    const reconciled = reconcileInterruptedMessages(doc)
    expect(reconciled.revision).toBe(4)
    expect(reconciled.messages.map((message) => message.kind === 'agent' && message.status)).toEqual([
      'interrupted',
      'interrupted',
      'succeeded',
      false,
    ])
    // 入参不被改写
    expect(doc.messages.map((message) => message.kind === 'agent' && message.status)).toEqual([
      'queued',
      'awaiting-confirmation',
      'succeeded',
      false,
    ])
    // 1089：历史快照的 mode 原样保留（别名归一只在宿主入口与渲染层展示面），不迁移数据
    const legacyModes = (messages: typeof doc.messages) =>
      messages.filter((message) => message.kind === 'agent').map((message) => message.kind === 'agent' && message.mode)
    expect(legacyModes(doc.messages)).toEqual(['extract', 'extract', 'extract'])
    expect(legacyModes(reconciled.messages)).toEqual(['extract', 'extract', 'extract'])
  })

  test('智能体卡片全部为终态时不触发修订递增', () => {
    const doc = sessionDoc({
      revision: 7,
      messages: [
        {
          kind: 'agent',
          id: 'agent-1',
          time: '12:00',
          agentRunId: 'run-1',
          presetId: 'agent-a',
          agentName: '角色智能体',
          mode: 'create',
          input: '指令',
          status: 'cancelled',
          steps: [],
          images: [],
        },
      ],
    })
    const reconciled = reconcileInterruptedMessages(doc)
    expect(reconciled.interrupted).toBe(false)
    expect(reconciled.revision).toBe(7)
    expect(reconciled.messages[0]).toBe(doc.messages[0])
  })

  test('1093 fix-01：启动回读可改判；刷新时已装载会话只保留内存，不再当孤儿改判', () => {
    // 启动装载（首次见到）：允许水合与孤儿改判——这是异常退出恢复的唯一入口。
    expect(sessionDocApplyMode({ initial: true, live: false, loaded: false })).toBe('hydrate')
    expect(sessionDocApplyMode({ initial: true, live: false, loaded: true })).toBe('hydrate')

    // 启动后的刷新：已装载会话只同步元数据，不覆盖内存、不调 reconcile、不写回；
    // 无论迟到文档是 running、queued 还是已成功，处置一致。
    const late = sessionDoc({ revision: 5, messages: [generationDoc()] })
    expect(reconcileInterruptedMessages(late).interrupted, '同一份迟到文档在启动路径会被改判').toBe(true)
    expect(sessionDocApplyMode({ initial: false, live: false, loaded: true })).toBe('preserve')
    expect(sessionDocApplyMode({ initial: false, live: false, loaded: false })).toBe('hydrate')

    // 运行中且已有内存消息：内存权威，存档整体跳过（与既有 1088 口径一致）。
    expect(sessionDocApplyMode({ initial: true, live: true, loaded: true })).toBe('skip')
    expect(sessionDocApplyMode({ initial: false, live: true, loaded: true })).toBe('skip')
    expect(sessionDocApplyMode({ initial: false, live: true, loaded: false })).toBe('hydrate')
  })

  test('会话标题折叠空白并在超长时截断', () => {
    expect(promptSummary('  a\n\n b  ', '未命名')).toBe('a b')
    expect(promptSummary('   ', '未命名')).toBe('未命名')
    expect(promptSummary('x'.repeat(30), '未命名')).toBe(`${'x'.repeat(24)}…`)
  })

  test('统计会话数与归档图片数', () => {
    const stats = countSessionStats([
      sessionDoc({
        messages: [
          generationDoc({
            images: [
              {
                id: 'i1',
                label: { kind: 'mode', mode: 't2i', index: 0 },
                archived: true,
                source: { kind: 'remote', url: 'https://x/1.png' },
              },
              {
                id: 'i2',
                label: { kind: 'mode', mode: 't2i', index: 1 },
                archived: false,
                source: { kind: 'remote', url: 'https://x/2.png' },
              },
            ],
          }),
        ],
      }),
      sessionDoc({ id: 's2' }),
    ])
    expect(stats).toEqual({ sessions: 2, archived: 1 })
  })
})

describe('生成并发与进度', () => {
  test('同一会话优先拒绝，其次才是并发上限', () => {
    expect(checkRunStart(true, 0)).toBe('session-running')
    expect(checkRunStart(true, MAX_CONCURRENT_RUNS)).toBe('session-running')
    expect(checkRunStart(false, MAX_CONCURRENT_RUNS - 1)).toBe('ok')
    expect(checkRunStart(false, MAX_CONCURRENT_RUNS)).toBe('limit')
  })

  test('运行只在未结算且消息仍在运行时有效', () => {
    // 生成消息已落到终态（停止、存档读回归一）的运行不能继续占着运行态与并发额度
    expect(isRunLive(false, 'cancelled')).toBe(false)
    expect(isRunLive(false, 'done')).toBe(false)
    expect(isRunLive(false, 'error')).toBe(false)
    expect(isRunLive(false, 'running')).toBe(true)
    // 准备阶段（探活、上传参考图）还没有消息，仍需保留停止入口
    expect(isRunLive(false, null)).toBe(true)
    // 已结算的运行一律失效，避免晚到的传输结果把卡片改回来
    expect(isRunLive(true, 'running')).toBe(false)
    expect(isRunLive(true, null)).toBe(false)
  })

  test('存档读回把 running 归一为已取消后，该运行不再占用运行态', () => {
    // 读回归一与运行登记是两条独立路径：只要卡片已经收敛，登记就必须失效，
    // 否则输入区会停在「停止」，重新生成被「生成中」挡回（1048 BUG-02）
    const reconciled = reconcileInterruptedMessages(
      sessionDoc({ messages: [generationDoc({ status: 'running' })] }),
    )
    const message = reconciled.messages[0]
    expect(message.kind === 'generation' ? message.status : null).toBe('cancelled')
    expect(reconciled.interrupted).toBe(true)
    expect(isRunLive(false, message.kind === 'generation' ? message.status : null)).toBe(false)
  })

  test('数量与数值参数落到合法区间', () => {
    expect(clampCount(Number.NaN, 4)).toBe(4)
    expect(clampCount(0, 4)).toBe(1)
    expect(clampCount(99, 4)).toBe(4)
    expect(clampNumber('abc', 5, 1, 150)).toBe(5)
    expect(clampNumber('999', 5, 1, 150)).toBe(150)
    expect(clampNumber('0', 5, 1, 150)).toBe(1)
  })

  test('种子解析失败时按随机数派生，且不超过安全上限', () => {
    expect(resolveSeed('12 345')).toBe(12345)
    expect(resolveSeed('-3', () => 0.5)).toBe(500_000_000_000_000)
    expect(resolveSeed('99999999999999999999')).toBe(Number.MAX_SAFE_INTEGER - 2)
  })

  test('进度只放大到 99.5 以内，并按标签顺序计算阶段序号', () => {
    const labels = { a: 'main', b: 'turnaround', c: 'breakdown' } as const
    const initial = { progress: 0, step: 0, steps: 0 }
    const merged = applyProgressEvent(
      initial,
      { overall: 120, value: 8, max: 20, stage: 'turnaround' },
      labels,
    )
    expect(merged).toEqual({ progress: 99.5, step: 8, steps: 20, stage: 'turnaround', stageIndex: 1 })

    const kept = applyProgressEvent(merged, { overall: -5, value: 1, max: 0 }, labels)
    expect(kept.progress).toBe(0)
    expect(kept.step).toBe(8)
    expect(kept.stage).toBe('turnaround')
  })

  test('时长与文件名格式化', () => {
    expect(formatDuration(5.56)).toBe('5.6s')
    expect(formatDuration(75)).toBe('1m 15s')
    expect(sanitizeFileName('a/b:c* d')).toBe('a-b-c--d')
  })
})

describe('角色档案三段规则', () => {
  test('未覆盖时沿用模板正负向并叠加共用负向', () => {
    const plan = composeArchiveStagePrompt(undefined, '正面', '模板负向', '共用负向')
    expect(plan).toEqual({ positive: '正面', negative: '模板负向，共用负向', overridePositive: false })
  })

  test('正向覆盖需要拨动 switch，负向按模板 + 共用 + 阶段顺序合并', () => {
    const plan = composeArchiveStagePrompt(
      { positive: ' 新正面 ', negative: '阶段负向' },
      '正面',
      '模板负向',
      '共用负向',
    )
    expect(plan).toEqual({
      positive: '新正面',
      negative: '模板负向，共用负向，阶段负向',
      overridePositive: true,
    })
  })

  test('replaceNegative 清空模板负向', () => {
    const plan = composeArchiveStagePrompt(
      { negative: '只保留这些', replaceNegative: true },
      '正面',
      '模板负向',
      '',
    )
    expect(plan.negative).toBe('只保留这些')
  })

  test('采样参数与三段种子派生', () => {
    expect(normalizeSkillSampling(undefined)).toEqual({})
    expect(normalizeSkillSampling({ steps: 0, cfg: 99, seed: -2 })).toEqual({
      steps: 1,
      cfg: 30,
      seed: 0,
    })
    expect(archiveStageSeeds(10)).toEqual({ main: 10, turnaround: 11, breakdown: 12 })
  })

  test('分段分辨率吸附 8 像素、采样器走白名单、降噪收敛到 0–1', () => {
    expect(
      normalizeSkillSampling({
        steps: 20,
        cfg: 5,
        width: 1000,
        height: 1795,
        sampler: 'dpmpp_2m',
        scheduler: 'karras',
        denoise: 0.456,
      }),
    ).toEqual({
      steps: 20,
      cfg: 5,
      width: 1000,
      height: 1792,
      sampler: 'dpmpp_2m',
      scheduler: 'karras',
      denoise: 0.46,
    })
    // 宽高必须成对，单边不生效
    expect(normalizeSkillSampling({ steps: 20, cfg: 5, width: 768 })).toEqual({ steps: 20, cfg: 5 })
    // 越界收敛到下限/上限
    expect(normalizeSkillSampling({ steps: 20, cfg: 5, width: 8, height: 99999 })).toMatchObject({
      width: 256,
      height: 4096,
    })
    // 不在白名单的采样器与调度器被丢弃
    expect(
      normalizeSkillSampling({ steps: 20, cfg: 5, sampler: 'not-a-sampler', scheduler: 'nope', denoise: 3 }),
    ).toEqual({ steps: 20, cfg: 5, denoise: 1 })
  })
})

describe('技能默认值与条目', () => {
  test('内置技能默认全部启用，持久化行按 id 合并', () => {
    const defaults = builtinSkillDefaults()
    expect(Object.keys(defaults).sort()).toEqual(['edit', 't2i'])
    expect(Object.values(defaults).every((item) => item.enabled)).toBe(true)

    const rows: SkillConfig[] = [
      {
        skillId: 't2i',
        enabled: false,
        prompt: 'p',
        negativePrompt: 'n',
        updatedAt: 1,
      },
      {
        skillId: 'custom-x',
        enabled: true,
        prompt: 'ignored',
        negativePrompt: '',
        updatedAt: 2,
      },
    ]
    const merged = mergeBuiltinSkillRows(rows)
    expect(merged.t2i).toMatchObject({ enabled: false, prompt: 'p', negativePrompt: 'n' })
    expect(merged['custom-x']).toBeUndefined()
  })

  test('条目组合与全禁用兜底', () => {
    const custom = { skillId: 'custom-1', name: 'C', icon: 'i-box' } as CustomSkillRecord
    const entries = composeSkillEntries(
      { ...builtinSkillDefaults(), edit: { enabled: false, prompt: '', negativePrompt: '' } },
      [custom],
    )
    expect(entries.map((entry) => entry.id)).toEqual(['t2i', 'edit', 'custom-1'])
    expect(entries.find((entry) => entry.id === 'edit')?.enabled).toBe(false)
    expect(entries.at(-1)?.kind).toBe('custom')

    const disabled = entries.map((entry) => ({ ...entry, enabled: false }))
    expect(enabledEntriesWithFallback(disabled)).toHaveLength(entries.length)
  })

  test('自定义技能按更新时间去重排序', () => {
    const record = (skillId: string, updatedAt: number): CustomSkillRecord =>
      ({ skillId, updatedAt, name: skillId }) as CustomSkillRecord
    const next = upsertCustomSkill(
      [record('a', 10), record('b', 20)],
      record('a', 30),
    )
    expect(next.map((item) => item.skillId)).toEqual(['a', 'b'])
    expect(next[0]!.updatedAt).toBe(30)
  })
})

describe('设置与启动计划', () => {
  test('ComfyUI 地址归一化只接受 http(s) 且去掉默认端口', () => {
    expect(normalizeComfyEndpoint('')).toBe('')
    expect(normalizeComfyEndpoint('127.0.0.1:8188')).toBe('http://127.0.0.1:8188')
    expect(normalizeComfyEndpoint('https://x.y:443/base/')).toBe('https://x.y/base')
    expect(normalizeComfyEndpoint('http://[::1]:8188/')).toBe('http://[::1]:8188')
    expect(normalizeComfyEndpoint('ftp://x')).toBeNull()
    expect(normalizeComfyEndpoint('http://user:pw@host')).toBeNull()
  })

  test('未知比例与技能回落到第一项', () => {
    expect(ratioOptionOf('nope').ratio).toBe('1:1')
    expect(ratioOptionOf('16:9').res).toBe('1368 × 768')
    expect(skillDefaultsOf('nope').id).toBe('t2i')
  })

  test('偏好归一化补默认值并去重', () => {
    expect(normalizePrefs(undefined)).toEqual(DEFAULT_PREFS)
    expect(normalizePrefs({ restoreLastSession: false, plugins: { enabled: ['a', 'a', 3], activeShell: '' } })).toEqual({
      restoreLastSession: false,
      autoProbe: true,
      fontSize: 'small',
      uiFontSize: 'medium',
      plugins: { enabled: ['a'], activeShell: 'default', values: {} },
    })
    expect(normalizePrefs({ fontSize: 'medium' }).fontSize).toBe('medium')
    expect(normalizePrefs({ fontSize: 'huge' }).fontSize).toBe('small')
    expect(normalizePrefs({ fontSize: 18 }).fontSize).toBe('small')
    expect(normalizePrefs({ uiFontSize: 'large' }).uiFontSize).toBe('large')
    expect(normalizePrefs({ uiFontSize: 'huge' }).uiFontSize).toBe('medium')
    expect(normalizePrefs({ uiFontSize: 110 }).uiFontSize).toBe('medium')
    expect(normalizeUiFontSize(undefined)).toBe('medium')
    expect(UI_FONT_SCALES).toEqual({ small: 0.9, medium: 1, large: 1.1 })
  })

  test('启动步骤与落地判定', () => {
    expect(buildBootSteps().map((step) => step.key)).toEqual([
      'shell',
      'secure',
      'auth',
      'sessions',
      'engine',
    ])
    expect(stageProgress('shell')).toBe(20)
    expect(stageProgress('engine')).toBe(100)
    expect(decideLanding({ hasSession: true, hasSessionStore: true, restored: true })).toBe('workspace')
    expect(decideLanding({ hasSession: true, hasSessionStore: true, restored: false })).toBe('signin')
    expect(remainingBootTime(100, 40)).toBe(60)
    expect(remainingBootTime(100, 120)).toBe(0)
  })

  test('会话刷新与过期按 30 秒提前量判定', () => {
    const session = { expiresAt: NOW + 20_000 } as Parameters<typeof sessionNeedsRefresh>[0]
    expect(sessionNeedsRefresh(session, NOW)).toBe(true)
    expect(sessionIsExpired(session, NOW)).toBe(false)
    expect(sessionNeedsRefresh({ expiresAt: NOW + 60_000 } as typeof session, NOW)).toBe(false)
    expect(sessionIsExpired({ expiresAt: NOW } as typeof session, NOW)).toBe(true)
  })
})

describe('会员准入判定', () => {
  const now = Date.now()

  test('仅 VIP / SVIP 且未到期可通过', () => {
    expect(isActiveMembership({ vipLevel: 'vip', vipExpireAt: now + 1000 }, now)).toBe(true)
    expect(isActiveMembership({ vipLevel: 'svip', vipExpireAt: 0 }, now)).toBe(true)
  })

  test('普通用户、到期会员与异常数据一律拒绝', () => {
    expect(isActiveMembership({ vipLevel: 'none', vipExpireAt: 0 }, now)).toBe(false)
    expect(isActiveMembership({ vipLevel: 'vip', vipExpireAt: now }, now)).toBe(false)
    expect(isActiveMembership({ vipLevel: 'vip', vipExpireAt: -1 }, now)).toBe(false)
    expect(isActiveMembership({ vipLevel: 'svip', vipExpireAt: Number.NaN }, now)).toBe(false)
    expect(isActiveMembership(null, now)).toBe(false)
  })
})
