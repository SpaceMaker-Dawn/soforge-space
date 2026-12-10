import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_RUN_MODES } from '@soforge/harness-protocol'
import {
  AGENT_RUN_MODE_SPECS,
  agentRunModeSpecOf,
  agentRunModeTableProblem,
} from '../src/run-modes.ts'

/**
 * 1094 会话态可扩展轮（路线 (b) 第 3 行 / 帧 18 硬伤②）：执行器声明表的自检必须接进闸面。
 *
 * 本节刻意不点名形态枚举：判定对象是「表与协议元组同集」这条派生关系。
 * 协议 `AGENT_RUN_MODES` 加一项而本表漏一行时，最后一条断言立刻红——那正是
 * 「加一个会话态要改的两处」里最容易漏改的一处（渲染层侧的同款锁见
 * `apps/desktop/tests/renderer/composer-mode.test.ts` 的 C-17 节）。
 */
test('声明表自检零问题（自检符号已被消费，不再是死代码）', () => {
  assert.equal(agentRunModeTableProblem(), undefined)
})

test('表行数与协议元组同集：既不少行也不多行', () => {
  const listed = AGENT_RUN_MODE_SPECS.map((spec) => spec.mode).sort()
  assert.deepEqual(listed, [...AGENT_RUN_MODES].sort())
  assert.equal(new Set(listed).size, listed.length)
})

test('每枚形态的载荷字段唯一且可读；要载荷的形态必带空值文案', () => {
  for (const mode of AGENT_RUN_MODES) {
    const spec = agentRunModeSpecOf(mode)
    assert.ok(spec, `协议形态 ${mode} 没有执行器声明行`)
    assert.ok(['chapterText', 'instruction'].includes(spec!.payloadField), `${mode} 的载荷字段不在文本位里`)
    if (spec!.requiresPayload) assert.ok(spec!.emptyPayloadError, `${mode} 要载荷却没有空值文案`)
  }
  // 表外值不认领（宿主已归一，包 API 直调也拿不到伪声明）
  assert.equal(agentRunModeSpecOf('minimal'), null)
  assert.equal(agentRunModeSpecOf(undefined), null)
  assert.equal(agentRunModeSpecOf('ANALYZE'), null)
})

test('协议元组不含渲染层内部标记：minimal 不得发往 agents:run', () => {
  // 帧 15 ② 记过的那条禁制的载体：`minimal` 只存在于渲染层运行上下文，
  // 元组里出现它 = 服务端开始接受一条永远不会归属智能体的运行形态。
  assert.equal((AGENT_RUN_MODES as readonly string[]).includes('minimal'), false)
  for (const spec of AGENT_RUN_MODE_SPECS) {
    assert.ok((AGENT_RUN_MODES as readonly string[]).includes(spec.mode), `${spec.mode} 不在协议元组里`)
  }
})
