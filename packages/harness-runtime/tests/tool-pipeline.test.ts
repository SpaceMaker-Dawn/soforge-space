import { describe, expect, test, vi } from 'vitest'
import { TOOL_ERROR_CODES, type ToolDefinition } from '@soforge/harness-tool'
import {
  ToolExecutionPipeline,
  type ToolPipelineEvent,
} from '../src/tool-pipeline.ts'
import { HarnessToolError } from '../src/contracts.ts'

/**
 * 1093 I-02：管道五段判定的最小回归面（AC-27 的桌面 shim 直接导入本文件）。
 *
 * 覆盖：策略三值各一例、allow-once 第二次仍弹、三类审批错误码、
 * 拒绝 → 未执行对账（无 tool/result、prepare/execute 均未发生）。
 */

function fakeTool(patch: Partial<ToolDefinition> = {}): ToolDefinition {
  return {
    id: 'tool.test',
    name: '测试工具',
    description: '管道测试用工具',
    inputSchema: {},
    policy: 'ask',
    available: true,
    ...patch,
  }
}

function collector(): { events: ToolPipelineEvent[]; sink: (event: ToolPipelineEvent) => void } {
  const events: ToolPipelineEvent[] = []
  return { events, sink: (event) => events.push(event) }
}

describe('ToolExecutionPipeline 策略段', () => {
  test('policy allow：不进入审批，直接执行并结算 succeeded', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn()
    const { events, sink } = collector()
    const execution = await pipeline.begin({
      tool: fakeTool({ policy: 'allow' }),
      input: {},
      client: 'desktop',
      events: sink,
      consent,
      prepare: () => 'prepared',
    })
    expect(execution.policy).toBe('allow')
    expect(consent).not.toHaveBeenCalled()
    const output = await execution.execute(async () => 'done')
    expect(output).toBe('done')
    expect(events.map((event) => event.kind)).toEqual(['tool/call', 'tool/result'])
    expect(events[1]?.payload.status).toBe('succeeded')
  })

  test('policy ask：应答 allowed-once 只放行本次，第二次调用仍弹审批', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn(async () => 'allowed-once' as const)
    const run = () => pipeline.begin({
      tool: fakeTool(),
      input: {},
      client: 'desktop',
      consent,
      prepare: () => 'prepared',
    })
    await (await run()).execute(async () => 'first')
    await (await run()).execute(async () => 'second')
    expect(consent).toHaveBeenCalledTimes(2)
  })

  test('policy ask：allowed-session 在同一会话作用域内第二次直接放行', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn(async () => 'allowed-session' as const)
    const run = () => pipeline.begin({
      tool: fakeTool(),
      input: {},
      client: 'desktop',
      sessionId: 'session-a',
      consent,
      prepare: () => 'prepared',
    })
    await (await run()).execute(async () => 'first')
    const second = await run()
    expect(second.policy).toBe('allow')
    await second.execute(async () => 'second')
    expect(consent).toHaveBeenCalledTimes(1)
  })

  test('policy deny：不询问、不准备、直接 TOOL_APPROVAL_REJECTED', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn()
    const prepare = vi.fn()
    const { events, sink } = collector()
    const error = await pipeline.begin({
      tool: fakeTool({ policy: 'deny' }),
      input: {},
      client: 'desktop',
      events: sink,
      consent,
      prepare,
    }).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(HarnessToolError)
    expect((error as HarnessToolError).code).toBe('TOOL_APPROVAL_REJECTED')
    expect(consent).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(events.map((event) => event.kind)).toEqual(['tool/call', 'tool/approval'])
    expect(events.some((event) => event.kind === 'tool/result')).toBe(false)
  })
})

describe('ToolExecutionPipeline 审批段', () => {
  const beginWith = (decision: 'rejected' | 'cancelled' | 'unavailable') => {
    const pipeline = new ToolExecutionPipeline()
    const prepare = vi.fn()
    const { events, sink } = collector()
    return {
      prepare,
      events,
      promise: pipeline.begin({
        tool: fakeTool(),
        input: {},
        client: 'desktop',
        events: sink,
        consent: async () => decision,
        prepare,
      }),
    }
  }

  test('rejected → TOOL_APPROVAL_REJECTED 且拒绝 → 未执行对账', async () => {
    const { prepare, events, promise } = beginWith('rejected')
    const error = await promise.catch((reason: unknown) => reason)
    expect((error as HarnessToolError).code).toBe(TOOL_ERROR_CODES.approvalRejected)
    expect(prepare).not.toHaveBeenCalled()
    const kinds = events.map((event) => event.kind)
    expect(kinds).toEqual(['tool/call', 'tool/approval'])
    expect(kinds).not.toContain('tool/result')
  })

  test('cancelled → TOOL_APPROVAL_CANCELLED 且不执行', async () => {
    const { prepare, promise } = beginWith('cancelled')
    const error = await promise.catch((reason: unknown) => reason)
    expect((error as HarnessToolError).code).toBe(TOOL_ERROR_CODES.approvalCancelled)
    expect(prepare).not.toHaveBeenCalled()
  })

  test('unavailable → TOOL_APPROVAL_UNAVAILABLE 且不执行', async () => {
    const { prepare, promise } = beginWith('unavailable')
    const error = await promise.catch((reason: unknown) => reason)
    expect((error as HarnessToolError).code).toBe(TOOL_ERROR_CODES.approvalUnavailable)
    expect(prepare).not.toHaveBeenCalled()
  })
})

describe('ToolExecutionPipeline 执行段结算', () => {
  test('执行异常按 failed 结算并写 tool/result', async () => {
    const pipeline = new ToolExecutionPipeline()
    const { events, sink } = collector()
    const execution = await pipeline.begin({
      tool: fakeTool({ policy: 'allow' }),
      input: {},
      client: 'desktop',
      events: sink,
      prepare: () => 'prepared',
    })
    await execution.execute(async () => {
      throw new Error('boom')
    }).catch(() => undefined)
    const result = events.find((event) => event.kind === 'tool/result')
    expect(result?.payload.status).toBe('failed')
  })

  test('中止信号按 cancelled 结算并携带 TOOL_ABORTED', async () => {
    const pipeline = new ToolExecutionPipeline()
    const controller = new AbortController()
    const { events, sink } = collector()
    const execution = await pipeline.begin({
      tool: fakeTool({ policy: 'allow' }),
      input: {},
      client: 'desktop',
      events: sink,
      prepare: () => 'prepared',
    })
    await execution.execute(
      async () => {
        controller.abort()
        throw new Error('aborted')
      },
      undefined,
      undefined,
      { signal: controller.signal },
    ).catch(() => undefined)
    const result = events.find((event) => event.kind === 'tool/result')
    expect(result?.payload.status).toBe('cancelled')
    expect(result?.payload.errorCode).toBe(TOOL_ERROR_CODES.aborted)
  })

  test('不可用工具在入口即 TOOL_ENVIRONMENT_UNAVAILABLE，不写事件', async () => {
    const pipeline = new ToolExecutionPipeline()
    const { events, sink } = collector()
    const error = await pipeline.begin({
      tool: fakeTool({ policy: 'allow', available: false }),
      input: {},
      client: 'desktop',
      events: sink,
      prepare: () => 'prepared',
    }).catch((reason: unknown) => reason)
    expect((error as HarnessToolError).code).toBe(TOOL_ERROR_CODES.environmentUnavailable)
    expect(events).toHaveLength(0)
  })
})

/**
 * 1097 L2-②（已授权）：档位只经**既有** `policyOverride` 面进管道（1093 I-05 已开的覆盖面），
 * 本批零新增判定分支——这两例钉的是「覆盖值确实压过工具自身声明」，
 * 即渲染层注册表那两列（`policy` / `policyReason`）落地后判定核认账。
 */
describe('1097 L2-② 策略覆盖段', () => {
  test('覆盖 `allow` 压过声明 `ask`：不进审批，直接执行（高危档放开面）', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn(async () => 'allowed-once' as const)
    const { events, sink } = collector()
    const execution = await pipeline.begin({
      tool: fakeTool({ policy: 'ask' }),
      input: {},
      client: 'desktop',
      events: sink,
      consent,
      policyOverride: 'allow',
      policyReason: 'auth.tier.full-access',
      prepare: () => 'prepared',
    })
    expect(execution.policy).toBe('allow')
    expect(consent).not.toHaveBeenCalled()
    expect(events.map((event) => event.kind)).toEqual(['tool/call'])
  })

  test('覆盖 `ask` 抬升声明 `allow`：仍弹审批（每次都问档不给会话级放行兜底）', async () => {
    const pipeline = new ToolExecutionPipeline()
    const consent = vi.fn(async () => 'allowed-once' as const)
    const { events, sink } = collector()
    const execution = await pipeline.begin({
      tool: fakeTool({ policy: 'allow' }),
      input: {},
      client: 'desktop',
      events: sink,
      consent,
      policyOverride: 'ask',
      policyReason: 'auth.tier.ask-every-time',
      prepare: () => 'prepared',
    })
    expect(execution.policy).toBe('ask')
    expect(consent).toHaveBeenCalledTimes(1)
    expect(consent.mock.calls[0]?.[0]).toMatchObject({ toolId: 'tool.test', reason: 'policy.ask' })
    expect(events.map((event) => event.kind)).toEqual(['tool/call', 'tool/approval'])
    // 事件里的 `policy` 记的是工具**声明值**（`tool-pipeline.ts:44`），覆盖值只体现在
    // 「是否弹审批」与 `execution.policy` 上——审计可见性属未签的 L2-③，本批不动事件语义。
    expect(events[1]?.payload).toMatchObject({ decision: 'allowed-once', policy: 'allow' })
  })
})
