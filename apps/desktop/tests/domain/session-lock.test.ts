import { describe, expect, test } from 'vitest'
import {
  INPUT_FORM_TIERS,
  isProductModeId,
  tierOfInputForm,
  type ProductModeId,
} from '@desktop/shared/workspace'
import {
  assertSessionLock,
  deriveSessionTier,
  sessionLockCarrier,
  type WorkspaceMessageDoc,
  type WorkspaceSessionDoc,
  type WorkspaceUserMessageDoc,
} from '@desktop/shared/workspace'

/**
 * 1090 I-07（AC-23 领域写函数半段、AC-29 载体与读路径单源、AC-13 历史会话）。
 *
 * 这一层只碰 `packages/harness-domain/src/session-lock.ts` 的纯函数：
 * 锁定载体 = 首条用户消息的内嵌只增字段（N-01）；会话级 `mode` 缓存已随 I-07c 评审 M1 删净，本层把它当旧文档残留字段照样兼容。
 * 宿主写入口与渲染层的负向用例分别在 `host/tests/main/workspace-db-session-lock.test.ts`
 * 与 `tests/renderer/session-lock-view.test.ts`——三段各自可独立转红（AC-23 要求 ≥3 处）。
 */

function userMessage(
  id: string,
  lock: { productMode?: ProductModeId | string | null; agentPresetId?: string | null } = {},
): WorkspaceUserMessageDoc {
  const message: WorkspaceUserMessageDoc = { kind: 'user', id, text: `提示词 ${id}`, time: '10:00' }
  if ('productMode' in lock) message.productMode = lock.productMode as ProductModeId | undefined
  if ('agentPresetId' in lock) message.agentPresetId = lock.agentPresetId
  return message
}

function agentMessage(id: string, mode: 'analyze' | 'create' | 'extract' = 'extract'): WorkspaceMessageDoc {
  return {
    kind: 'agent',
    id,
    time: '10:01',
    agentRunId: `run-${id}`,
    presetId: 'agent-character',
    agentName: '角色设定',
    mode,
    input: '章节文本',
    status: 'succeeded',
    steps: [],
    images: [],
  }
}

function sessionDoc(
  messages: WorkspaceMessageDoc[],
  topMode?: ProductModeId,
): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: '01K00000000000000000000001',
    userId: 'user-1',
    workspaceId: 'cloud',
    skill: 't2i',
    title: '会话',
    cover: null,
    imageCount: 0,
    messages,
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    // 旧存档/旧副本可能仍带着已删的会话级缓存（评审 M1）：按多余字段的形状注入，验证判定不受它影响
    ...(topMode === undefined ? {} : ({ mode: topMode }) as unknown as WorkspaceSessionDoc),
  }
}

describe('1090 I-07 session-lock 载体：首条用户消息内嵌值是唯一权威（AC-29）', () => {
  test('session-lock 派生只读消息内嵌值：会话级 mode 缓存滞后、缺失或残留都不改变判定（I-07c M1 兼容面）', () => {
    const doc = sessionDoc([userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })], 'minimal')
    expect(deriveSessionTier(doc)).toBe('analyze')
    // 服务端按字段重建、宿主按白名单列落库都可能丢掉顶层缓存——权威值必须仍在消息面读得到
    const cached = { ...doc }
    delete cached.mode
    expect(deriveSessionTier(cached)).toBe('analyze')
    expect(sessionLockCarrier(cached)).toEqual({
      productMode: 'analyze',
      agentPresetId: 'agent-character',
      inconsistent: false,
    })
  })

  test('session-lock 往返：经 messages_json 序列化再读回，派生值仍等于首条消息内嵌值', () => {
    const doc = sessionDoc([
      userMessage('m1', { productMode: 'create', agentPresetId: 'agent-ecommerce' }),
      agentMessage('a1'),
      userMessage('m2', { productMode: 'create', agentPresetId: 'agent-ecommerce' }),
    ])
    // 与宿主同一形状：消息整列 JSON 往返（putSession 落 messages_json，会话级 mode 既无声明也无列）
    const roundTripped = sessionDoc(
      JSON.parse(JSON.stringify(doc.messages)) as WorkspaceMessageDoc[],
    )
    expect(deriveSessionTier(roundTripped)).toBe('create')
    expect((roundTripped as unknown as Record<string, unknown>).mode).toBeUndefined()
    expect(deriveSessionTier(JSON.parse(JSON.stringify({ ...doc, mode: undefined })) as WorkspaceSessionDoc)).toBe('create')
  })

  test('session-lock 只认首个合法值：后续消息的脏值不覆盖首值，同字段多值标 inconsistent', () => {
    const doc = sessionDoc([
      userMessage('m1', { productMode: 'analyze' }),
      userMessage('m2', { productMode: 'minimal' }),
    ])
    expect(deriveSessionTier(doc)).toBe('analyze')
    expect(sessionLockCarrier(doc).inconsistent).toBe(true)
  })

  test('历史会话没有内嵌锁定值：派生返回 null、含 extract 别名与空脏值也不抛错（AC-13）', () => {
    // 1088 及更早的存档：agent 消息带 'extract' 历史别名，user 消息没有内嵌字段
    const legacy = sessionDoc([userMessage('m1'), agentMessage('a1', 'extract')])
    expect(() => deriveSessionTier(legacy)).not.toThrow()
    expect(deriveSessionTier(legacy)).toBeNull()
    expect(sessionLockCarrier(legacy).agentPresetId).toBeNull()
    // 脏值一律不进锁定比较（空串、空白、形态轴字面量、非字符串）；`agentPresetId` 是不透明
    // 字符串，只有空/非字符串算「未定格」——不能按档位词表去判它，否则历史 presetId 会被误清
    for (const dirty of [undefined, null, '', '   ', 'extract', 'ANALYZE', 1, {}]) {
      const doc = sessionDoc([userMessage('m1', { productMode: dirty, agentPresetId: dirty as unknown })])
      expect(sessionLockCarrier(doc).productMode, `${String(dirty)} 不该被当成档位`).toBeNull()
      const preset = typeof dirty === 'string' && dirty.trim() ? dirty : null
      expect(sessionLockCarrier(doc).agentPresetId).toBe(preset)
      expect(assertSessionLock(null, doc)).toBeNull()
    }
    expect(isProductModeId('extract')).toBe(false)
    expect(isProductModeId('minimal')).toBe(true)
  })

  test('session-lock 视图缺省与数组外形状按空会话处理，不猜档位', () => {
    for (const view of [undefined, null, {}, { messages: null }, { messages: 'x' }]) {
      expect(deriveSessionTier(view as unknown)).toBeNull()
      expect(assertSessionLock(view as unknown, sessionDoc([]))).toBeNull()
    }
  })
})

describe('1090 I-07 session-lock 写门禁：锁定后不得改写（AC-23 负向）', () => {
  test('sessionLocked：把已定格档位原地改掉即拒绝——即 session.mode = request.mode 的文档形状', () => {
    const stored = sessionDoc([userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })])
    // 旧行为复刻：同一条首消息换成另一档（原地改写后落盘的形状）
    const rewritten = sessionDoc([userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-character' })])
    expect(assertSessionLock(stored, rewritten)).toBe('sessionLocked')
    // 智能体同理：只改 presetId 也是改写
    expect(assertSessionLock(stored, sessionDoc([userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-ecommerce' })]))).toBe('sessionLocked')
    // 原样写回（同步引擎每轮都会这么做）不得被误判
    expect(assertSessionLock(stored, sessionDoc(stored.messages))).toBeNull()
  })

  test('sessionLocked：新版本自身多值即拒绝——同一条链塞进两个档位只来自改写', () => {
    const incoming = sessionDoc([
      userMessage('m1', { productMode: 'analyze' }),
      userMessage('m2', { productMode: 'create' }),
    ])
    expect(assertSessionLock(null, incoming)).toBe('sessionLocked')
    expect(assertSessionLock(sessionDoc([userMessage('m1', { productMode: 'analyze' })]), incoming)).toBe('sessionLocked')
  })

  test('未定格的历史会话允许补齐；不带锁定字段按兼容放行（不留第二处猜测性判定）', () => {
    const stored = sessionDoc([userMessage('m1')])
    expect(assertSessionLock(stored, sessionDoc([userMessage('m1', { productMode: 'analyze' })]))).toBeNull()
    // 旧客户端 / Web C 端文档没有内嵌字段：与「主动抹掉」在数据上不可区分，按兼容放行
    expect(assertSessionLock(sessionDoc([userMessage('m1', { productMode: 'analyze' })]), stored)).toBeNull()
    // 补齐后立刻变严格：再改一次即拒
    const filled = sessionDoc([userMessage('m1', { productMode: 'analyze' })])
    expect(assertSessionLock(filled, sessionDoc([userMessage('m1', { productMode: 'create' })]))).toBe('sessionLocked')
  })

  test('session-lock 门禁只认这两个字段：技能位与标题照常改写', () => {
    const stored = sessionDoc([userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })])
    const edited: WorkspaceSessionDoc = {
      ...sessionDoc([userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })], 'analyze'),
      skill: 'edit',
      title: '改名',
      revision: 9,
      updatedAt: 123,
    }
    expect(assertSessionLock(stored, edited)).toBeNull()
  })
})

describe('1090 I-07 session-lock 换算单源：不留第二处定档真值', () => {
  test('形态轴 → 档位轴只有 INPUT_FORM_TIERS 一张表，create 落创作档、extract 落分析档（B-19 / I-07c S1）', () => {
    expect(Object.keys(INPUT_FORM_TIERS).sort()).toEqual(['analyze', 'create', 'extract', 'minimal'])
    expect(tierOfInputForm('extract')).toBe('analyze')
    expect(tierOfInputForm('analyze')).toBe('analyze')
    // 1090 I-07c：形态 `create` = 自由创作指令 → 创作档；压成 analyze 会让三档在执行面缺一档
    expect(tierOfInputForm('create')).toBe('create')
    expect(tierOfInputForm('minimal')).toBe('minimal')
    // 表里的每个取值都必须是合法档位——换算表与锁定载体共用同一个值域
    for (const tier of Object.values(INPUT_FORM_TIERS)) {
      expect(isProductModeId(tier)).toBe(true)
      expect(deriveSessionTier(sessionDoc([userMessage('m1', { productMode: tier })]))).toBe(tier)
    }
  })
})
