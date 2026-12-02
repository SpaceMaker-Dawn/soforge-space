import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { createAgentHostPlugins } from '@host/main/harness-agent-host'

const PRESET_PLUGIN_IDS = [
  'agent-character',
  'agent-scene',
  'agent-monster',
  'agent-weapon',
  'agent-vehicle',
  'agent-ecommerce',
  'agent-food',
  'agent-furniture',
] as const

/** 各预设的计划步数（1086 起家具智能体为七步：多一张成套系列图）。 */
const PLAN_LENGTH: Readonly<Record<string, number>> = {
  'agent-character': 6,
  'agent-scene': 6,
  'agent-monster': 6,
  'agent-weapon': 6,
  'agent-vehicle': 6,
  'agent-ecommerce': 6,
  'agent-food': 6,
  'agent-furniture': 7,
}

type ExecutorLike = {
  list(): {
    agents: Array<{
      presetId: string
      name: string
      description?: string
      skillScope?: readonly string[]
      plan?: readonly unknown[]
    }>
  }
}

function makeContext() {
  let executor: ExecutorLike | undefined
  const effects: Array<() => void> = []
  const context = {
    harness: { listSkills: vi.fn(async () => []), invoke: vi.fn() },
    llm: { complete: vi.fn() },
    auth: { currentUserId: () => 'user-1' },
    audit: { write: vi.fn() },
    provide(_name: string, value: ExecutorLike) {
      executor = value
    },
    on() {},
    effect(fn: () => () => void) {
      effects.push(fn())
    },
  }
  return { context, effects, executor: () => executor! }
}

describe('1078 智能体目录装配', () => {
  it('agent-runtime + 8 个预设插件装配后 agents 目录返回 8 个描述符（角色 + 场景/怪物/武器/载具 + 电商 + 食品 + 家具）', () => {
    const { context, executor } = makeContext()
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: () => [] } as never,
      license: { requireAccess: () => ({ userId: 'user-1' }) },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    for (const id of PRESET_PLUGIN_IDS) plugins[id]!.component.apply(context as never)

    const agents = executor().list().agents
    expect(agents.map((agent) => agent.presetId)).toEqual([
      'agent-character',
      'agent-scene',
      'agent-monster',
      'agent-weapon',
      'agent-vehicle',
      'agent-ecommerce',
      'agent-food',
      'agent-furniture',
    ])
    for (const agent of agents) {
      // 2026-12-02：计划插入人工确认门，视觉创作固定 6 步（提取/补全/确认/主体/细节/归档）
      // 1084：电商智能体同为 6 步（识别/确认/主图/场景/卖点/归档），技能作用域一致
      // 1085：食品智能体同构（识别/确认/主图/特写/套餐/归档）
      // 1086：家具智能体 7 步（识别/确认/白底/场景/细节/成套/归档）
      expect(agent.plan).toHaveLength(PLAN_LENGTH[agent.presetId]!)
      expect(agent.skillScope).toEqual(['t2i', 'edit'])
    }
  })

  it('卸载预设插件后目录回退、重新装配后恢复（注册数回基线）', () => {
    const { context, effects, executor } = makeContext()
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: () => [] } as never,
      license: { requireAccess: () => ({ userId: 'user-1' }) },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    // effects[0] 是 agent-runtime 的 dispose；预设注册的 disposer 依次追加
    const presetDisposers: Array<() => void> = []
    for (const id of PRESET_PLUGIN_IDS) {
      plugins[id]!.component.apply(context as never)
      presetDisposers.push(effects[effects.length - 1]!)
    }
    expect(executor().list().agents).toHaveLength(8)

    for (const dispose of presetDisposers) dispose()
    expect(executor().list().agents).toHaveLength(0)

    plugins['agent-scene']!.component.apply(context as never)
    expect(executor().list().agents.map((agent) => agent.presetId)).toEqual(['agent-scene'])
  })

  it('角色智能体的名称与描述与四个视觉智能体同构', () => {
    const { context, executor } = makeContext()
    const plugins = createAgentHostPlugins({
      db: { listAgentSettings: () => [] } as never,
      license: { requireAccess: () => ({ userId: 'user-1' }) },
      broadcastStep: vi.fn(),
    })
    plugins['agent-runtime']!.component.apply(context as never)
    for (const id of PRESET_PLUGIN_IDS) plugins[id]!.component.apply(context as never)

    const [character, ...rest] = executor().list().agents
    // 1084/1085/1086：电商、食品与家具智能体不是小说视觉智能体，描述口径单独断言，不参与「同构」校验
    const visual = rest.filter(
      (agent) =>
        agent.presetId !== 'agent-ecommerce' &&
        agent.presetId !== 'agent-food' &&
        agent.presetId !== 'agent-furniture',
    )
    expect(rest.at(-1)!.presetId).toBe('agent-furniture')
    expect(character!.presetId).toBe('agent-character')
    // 旧名「IP 角色创作」不再出现在目录里（斜杠面板、运行弹窗、设置页同源展示该字段）。
    expect(character!.name).toBe('角色智能体')
    expect(character!.description).toBe(
      '从小说章节提取或从零创作角色设定，调用文生图生成角色主图，并按需生成细节设定图。',
    )
    for (const agent of visual) {
      expect(agent.description?.startsWith('从小说章节提取或从零创作')).toBe(true)
      expect(agent.description?.endsWith('，并按需生成细节设定图。')).toBe(true)
    }
    const food = rest.find((agent) => agent.presetId === 'agent-food')!
    expect(food.name).toBe('食品智能体')
    expect(food.description?.startsWith('为点餐系统生成餐品配图')).toBe(true)
    const furniture = rest.at(-1)!
    expect(furniture.name).toBe('家具智能体')
    expect(furniture.description?.startsWith('为家具商品系统生成配图')).toBe(true)
  })
})
