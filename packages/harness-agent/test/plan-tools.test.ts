import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ENTER_PLAN_TOOL,
  EXIT_PLAN_TOOL,
  PLAN_ENTER_TOOL_ID,
  PLAN_EXIT_TOOL_ID,
  PLAN_TOOL_IDS,
  parsePlanMarkdown,
} from '../src/tools/plan-tools.ts'

test('规划工具 id 与 schema：enter 无参、exit 必填 plan 字符串', () => {
  assert.deepEqual([...PLAN_TOOL_IDS], ['enter_plan', 'exit_plan_mode'])
  assert.equal(ENTER_PLAN_TOOL.id, PLAN_ENTER_TOOL_ID)
  assert.equal(EXIT_PLAN_TOOL.id, PLAN_EXIT_TOOL_ID)
  assert.equal(ENTER_PLAN_TOOL.policy, 'allow')
  assert.equal(EXIT_PLAN_TOOL.policy, 'allow')
  assert.equal(ENTER_PLAN_TOOL.available, true)
  assert.equal(EXIT_PLAN_TOOL.available, true)
  assert.deepEqual(EXIT_PLAN_TOOL.inputSchema.required, ['plan'])
  const planSchema = (EXIT_PLAN_TOOL.inputSchema.properties as Record<string, { type?: string }>).plan
  assert.equal(planSchema?.type, 'string')
  // 描述明确「仅在用户要求规划 / 当前在规划」时使用
  assert.match(ENTER_PLAN_TOOL.description, /用户明确要求.*规划/)
  assert.match(EXIT_PLAN_TOOL.description, /处于规划态/)
})

test('parsePlanMarkdown：有效标题 + 清单顺序与 [x] 完成态', () => {
  const parsed = parsePlanMarkdown(`
# 圣诞海报计划

先收集参考，再出主图。

- [ ] 收集参考
- [x] 确定色调
* [X] 锁定版式
`)
  assert.equal(parsed.title, '圣诞海报计划')
  assert.ok(parsed.body.startsWith('# 圣诞海报计划'))
  assert.deepEqual(parsed.todos, [
    { key: 'item-1', title: '收集参考', done: false },
    { key: 'item-2', title: '确定色调', done: true },
    { key: 'item-3', title: '锁定版式', done: true },
  ])
})

test('parsePlanMarkdown：缺少标题默认拒收，继续规划可显式允许无标题草稿', () => {
  assert.throws(() => parsePlanMarkdown('没有标题的正文'), /缺少标题/)
  const draft = parsePlanMarkdown('## 待定\n- [ ] 先看参考', { requireTitle: false })
  assert.equal(draft.title, '')
  assert.deepEqual(draft.todos, [{ key: 'item-1', title: '先看参考', done: false }])
})
