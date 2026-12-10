/**
 * 1094 会话输入区交互重构：智能体自动分派与座位视图模型（渲染层，纯函数）。
 *
 * 落点是设计预览 Q-04 的方案 (a)——**渲染层常量表**：
 * - 不动 `packages/harness-protocol` 的 `AgentPresetDescriptor`，不新增协议字段；
 * - 不走 LLM 分类、不开新的宿主 IPC 通道（分派只是同步字符串包含匹配）；
 * - 词表与 preset 分离，靠 `scripts/check-agent-keywords.mjs`（挂在 `npm run check:docs`
 *   第四段）复算 C-09a–d 防漂移，`agentRouting.test.ts` 只钉规则与 18 句夹具。
 *
 * 四条匹配规则（帧 10 口径 c+，全部可单测）：
 * - **R-a** 每个 preset 两类词：`object`（对象 / 产出物，权重 2）与
 *   `context`（世界观 / 风格 / 平台修饰，权重 1）；
 * - **R-b** **最长词优先**，命中后从待匹配文本里扣掉该词的全部出现，
 *   避免「女性角色」既计「女性角色」又计「角色」；
 * - **R-c** 取总分最高者：唯一胜者落位；**零分 → 未命中**；**最高分并列 → 待定**（帧 7）；
 * - **分层判据（c+ 替换 base 的 R-c 单遍扫描）**：**一级只用独占词打分**（
 *   `AGENT_ROUTING_KEYWORDS` 内、且不在 `AGENT_ROUTING_SHARED_WEAK_WORDS` 里的词）；
 *   **一级零命中时二级才让共享弱词参与**（仍走 R-a/R-b）；两级皆零才算未命中（帧 6）。
 *   结果以 `tier: 1 | 2` 暴露，**二级命中必须在文案上区别于一级**（帧 5 / C-16）——
 *   c+ 下一级与二级的分值同为 1–2 分，分值不再表示置信度。
 *
 * 词表按 2026-12-08 签字口径 c+ 定稿：删 7 条属性类共享词（人物 / 环境 / 氛围 / 世界观 /
 * 体型 / 空间 / 材质），14 条跨职责词降二级，60 条品类补齐独占词入库（逐词经
 * `node scripts/check-agent-keywords.mjs` 的合并语料复核，出处见各 preset 块注释）。
 */

/** 命中态：唯一胜者 / 零分回落 / 同分待定 */
export type AgentRoutingState = 'hit' | 'miss' | 'ambiguous'

/** 座位来源（Q-08 存储字段）：自动分派 / 手动改选 */
export type AgentSeatSource = 'auto' | 'manual'

/** R-a 的两类词与权重 */
export const AGENT_ROUTING_WEIGHTS = { object: 2, context: 1 } as const

export interface AgentRoutingKeywords {
  /** 对象 / 产出物词（权重 2） */
  object: readonly string[]
  /** 世界观 / 风格 / 平台修饰词（权重 1） */
  context: readonly string[]
}

/**
 * 关键词表（帧 10 定稿口径 c+）。键集必须与 `AGENT_PRESET_MANIFEST` 的 8 条 `pluginId` 相等
 * （C-09a），每词必属**单一 preset 的独占集**或显式登记进下面的 `AGENT_ROUTING_SHARED_WEAK_WORDS`
 * （C-09b），每 preset ≥3 条可溯源独占词（C-09c）——三条均由
 * `node scripts/check-agent-keywords.mjs` 复算（语料 = `packages/harness-agent/agents/<id>/AGENT.md`
 * + `src/presets/<id>.ts` + `src/presets/data/<id>/**`）。
 *
 * 每块的注释分两档：**可溯源**给出处路径，**口语别名**是仓内查无出处、按行业通语保留的词
 * （帧 10 已登记这类词是漂移源头，新增 preset 时优先补可溯源词而不是别名）。
 */
export const AGENT_ROUTING_KEYWORDS: Readonly<Record<string, AgentRoutingKeywords>> = {
  'agent-character': {
    // 可溯源（character 独占）：立绘 / 肖像 / 身份 / 发型 / 纹样 / 角色设定 / 人物设定 / 五官 / 服饰纹样
    //   出处：packages/harness-agent/src/presets/character.ts、agents/character/AGENT.md
    //   （纹样原挂 weapon，帧 10 实测只在 character 语料出现 → 迁到这里）
    // 口语别名：定妆图 / 头像 / 反派 / 女性角色 / 男性角色 / NPC / 人设 / 性格 / 服装 / 年龄
    // 二级（弱线索）：角色 / 主角
    object: ['角色', '主角', '定妆图', '立绘', '肖像', '头像', '反派', '女性角色', '男性角色', 'NPC', '角色设定', '人物设定'],
    context: ['人设', '性格', '服装', '身份', '年龄', '发型', '五官', '服饰纹样', '纹样'],
  },
  'agent-scene': {
    // 可溯源（scene 独占，全靠 c+ 补齐的 4 条）：陈设 / 标志性元素 / 世界观设定 / 组图
    //   出处：packages/harness-agent/agents/scene/AGENT.md、src/presets/scene.ts
    //   （世界观设定是复合词，替掉被删的属性类共享词 世界观）
    // 口语别名：废墟 / 内景 / 外景 / 背景图 / 概念图 / 地图 / 末世 / 末日 / 赛博 / 古风 / 光照 / 天气
    // 二级（弱线索）：场景
    object: ['场景', '废墟', '内景', '外景', '背景图', '概念图', '地图', '世界观设定', '组图'],
    context: ['末世', '末日', '赛博', '古风', '光照', '天气', '陈设', '标志性元素'],
  },
  'agent-monster': {
    // 可溯源（monster 独占）：亡灵 / 妖兽 / 辨识特征 / 习性 / 物种 / 体表 / 体型比例
    //   出处：packages/harness-agent/agents/monster/AGENT.md、src/presets/monster.ts
    //   （体型实测 character+monster 共享 → 按帧 10 改记独占复合词 体型比例）
    // 口语别名：异兽 / 巨兽 / 虫族 / Boss / 敌兵 / 狂暴 / 毒性 / 獠牙
    // 二级（弱线索）：怪物
    object: ['怪物', '异兽', '妖兽', '巨兽', '虫族', '亡灵', 'Boss', '敌兵'],
    context: ['狂暴', '毒性', '獠牙', '辨识特征', '习性', '物种', '体表', '体型比例'],
  },
  'agent-weapon': {
    // 可溯源（weapon 独占）：弓 / 枪械 / 道具设定 / 机括 / 刃面 / 握柄 / 铭文
    //   出处：packages/harness-agent/agents/weapon/AGENT.md、src/presets/weapon.ts
    // 口语别名：刀 / 长枪 / 法杖 / 冷兵器 / 品阶 / 附魔（刀在 food 语料里以「刀削面」类词出现，不算 weapon 出处）
    // 二级（弱线索）：武器 / 剑
    object: ['武器', '剑', '刀', '长枪', '法杖', '弓', '枪械', '冷兵器', '道具设定'],
    context: ['品阶', '附魔', '机括', '刃面', '握柄', '铭文'],
  },
  'agent-vehicle': {
    // 可溯源（vehicle 独占）：飞船 / 涂装 / 引擎 / 驾驶舱 / 挂载 / 武装 / 机甲 / 装甲 / 工业设计
    //   出处：packages/harness-agent/agents/vehicle/AGENT.md、src/presets/vehicle.ts
    //   （涂装 / 引擎此前登记为「查不到」是只扫 AGENT.md 所致，帧 10 复核为 vehicle 独占）
    // 口语别名：跑车 / 越野车 / 飞行器 / 坦克 / 摩托 / 舰船 / 轮毂 / 驱动
    // 二级（弱线索）：载具
    object: ['载具', '跑车', '越野车', '飞行器', '飞船', '坦克', '摩托', '舰船', '机甲', '装甲', '驾驶舱'],
    context: ['涂装', '引擎', '轮毂', '驱动', '挂载', '武装', '工业设计'],
  },
  'agent-ecommerce': {
    // 可溯源（ecommerce 独占）：详情页 / SKU / 天猫 / 淘宝 / 拼多多 / 卖点图 / 投放 / 平台档案 / 竖屏 / 连衣裙 / 智能手表 / 空气炸锅
    //   出处：packages/harness-agent/agents/ecommerce/AGENT.md、src/presets/ecommerce.ts、
    //   src/presets/data/ecommerce/taxonomy.ts、src/presets/data/ecommerce/platforms.ts
    //   （详情页独占是 M3 由并列转命中的依据；类目 因三库同现按帧 10 不入库）
    // 口语别名：白底图 / 上新图 / 活动图 / 直通车 / 转化
    // 二级（弱线索）：主图（object）/ 京东 / 亚马逊（context）
    object: ['主图', '详情页', '白底图', 'SKU', '上新图', '活动图', '直通车', '卖点图', '平台档案', '连衣裙', '智能手表', '空气炸锅'],
    context: ['天猫', '淘宝', '京东', '拼多多', '亚马逊', '转化', '投放', '竖屏'],
  },
  'agent-food': {
    // 可溯源（food 独占，词库最厚）：菜单 / 餐品 / 点餐 / 饮品 / 甜点 / 风味 / 食材 / 火候 / 摆盘 / 菜系
    //   + 套餐 / 器皿 / 菜名 / 断面 / 份量 / 质感特写 / 小碟 / 汤碗 / 竹笼蒸屉 / 小程序点餐 / 团购海报
    //   出处：packages/harness-agent/agents/food/AGENT.md、src/presets/food.ts、
    //   src/presets/data/food/{attributes,channels,flavors,forms}.ts
    // 口语别名：外卖图
    // 二级（弱线索）：菜品
    object: ['菜品', '餐品', '菜单', '点餐', '饮品', '甜点', '外卖图', '套餐', '菜名', '断面', '质感特写', '小程序点餐', '团购海报'],
    context: ['风味', '食材', '火候', '摆盘', '菜系', '器皿', '份量', '小碟', '汤碗', '竹笼蒸屉'],
  },
  'agent-furniture': {
    // 可溯源（furniture 独占）：桌椅 / 柜 / 软装 / 户型 / 北欧 / 原木
    //   + 床垫 / 衣柜 / 抽屉 / 拉手 / 布艺 / 胡桃 / 藤编 / 封边 / 岩板 / 软包 / 硬装 / 纱帘 / 高低床 / 吧凳 / 适老 / 社媒种草图 / 主卧 / 奶油风
    //   出处：packages/harness-agent/agents/furniture/AGENT.md、src/presets/furniture.ts、
    //   src/presets/data/furniture/{attributes,channels,forms,materials,rooms,styles}.ts
    //   （床垫独占 7 处、ecommerce 0，是 M2 由误派场景转二级命中家具的一级备选路）
    // 口语别名：单品图
    // 二级（弱线索）：家具 / 沙发 / 床
    object: ['家具', '沙发', '床', '桌椅', '柜', '软装', '单品图', '床垫', '衣柜', '抽屉', '高低床', '吧凳', '岩板', '社媒种草图'],
    context: ['户型', '北欧', '原木', '拉手', '布艺', '胡桃', '藤编', '封边', '软包', '硬装', '纱帘', '适老', '主卧', '奶油风'],
  },
}

/**
 * **二级（弱线索）共享词集**——帧 10 c+ 签字口径里的 14 条：语义上仍指向某种产出物，
 * 但在 ≥2 份职责面语料里同现，**不得在一级参与定胜**（base 的 M1/M2 两例静默误派就是它们投票造成的）。
 * 只在一级零命中时按各自的 object/context 权重（R-a）再扫一遍；两处都没登记的跨职责词由
 * `scripts/check-agent-keywords.mjs` 判红（C-09b）。
 *
 * 括号内为实测命中的 preset 语料数，`grep` 复算口径见脚本头。
 */
export const AGENT_ROUTING_SHARED_WEAK_WORDS: readonly string[] = [
  '角色', // 8 份：每个智能体的数据模型都有「角色」字段，结构上不可能做 character 的判别词
  '主角', // 2 份
  '场景', // 5 份
  '怪物', // 2 份
  '武器', // 3 份
  '剑', // 2 份
  '载具', // 2 份
  '主图', // 8 份：全 8 个 AGENT.md 都提及，base 里却独占给了 ecommerce
  '京东', // 2 份：与 food 渠道词相撞
  '亚马逊', // 2 份：同上
  '菜品', // 2 份：与 furniture 语料相撞
  '家具', // 2 份：出现在 ecommerce 的尺度参照散文里
  '沙发', // 2 份：ecommerce 类目表并列品类
  '床', // 2 份：ecommerce 以类目词「床品」出现
]

/** 属性类共享词黑名单（帧 10 c+ 删 7 条）：描述「图的属性」而不是「谁负责」，不得回表 */
export const AGENT_ROUTING_FORBIDDEN_WORDS: readonly string[] = [
  '人物',
  '环境',
  '氛围',
  '世界观',
  '体型',
  '空间',
  '材质',
]


/** 词表的 preset 键集（声明序），供座位与判据 C-09 复用 */
export const AGENT_ROUTING_PRESET_IDS: readonly string[] = Object.keys(AGENT_ROUTING_KEYWORDS)

interface RoutingWordGroup {
  word: string
  weight: number
  /** 同一个词可被多个 preset 声明（如「材质」），命中时同分记给双方 */
  presetIds: readonly string[]
}

/**
 * R-b 需要的「最长词优先」序：按表内声明序展开后以词长降序稳定排序，并按 c+ 拆成两遍——
 * 登记在 `AGENT_ROUTING_SHARED_WEAK_WORDS` 里的词只进二级集，其余进一级集。
 * 表是编译期常量，所以这份展开只做一次。
 */
const ROUTING_WORD_GROUPS: Readonly<Record<AgentRoutingTier, readonly RoutingWordGroup[]>> = (() => {
  const weak = new Set(AGENT_ROUTING_SHARED_WEAK_WORDS.map((word) => word.toLowerCase()))
  const tiers: Record<AgentRoutingTier, RoutingWordGroup[]> = { 1: [], 2: [] }
  for (const presetId of AGENT_ROUTING_PRESET_IDS) {
    const entry = AGENT_ROUTING_KEYWORDS[presetId]!
    for (const kind of ['object', 'context'] as const) {
      const weight = AGENT_ROUTING_WEIGHTS[kind]
      for (const raw of entry[kind]) {
        const word = raw.toLowerCase()
        if (!word) continue
        const tier: AgentRoutingTier = weak.has(word) ? 2 : 1
        const groups = tiers[tier]
        const existing = groups.find((item) => item.word === word && item.weight === weight)
        if (existing) {
          if (!existing.presetIds.includes(presetId)) existing.presetIds = [...existing.presetIds, presetId]
          continue
        }
        groups.push({ word, weight, presetIds: [presetId] })
      }
    }
  }
  for (const tier of [1, 2] as const) tiers[tier].sort((a, b) => b.word.length - a.word.length)
  return tiers
})()

export interface AgentRoutingHit {
  presetId: string
  word: string
  weight: number
}

/** c+ 的线索强度：1 = 独占词支持，2 = 只有共享弱词支持（界面措辞必须区分，C-16） */
export type AgentRoutingTier = 1 | 2

export interface AgentRoutingResult {
  state: AgentRoutingState
  /** 唯一胜者；未命中与待定为 null（不猜、不硬塞默认，口径③） */
  presetId: string | null
  /** 胜者总分（未命中为 0）；c+ 下**不可**当置信度用，置信度看 `tier` */
  score: number
  /** 并列最高分的候选（按词表声明序）；唯一胜者时长度为 1，未命中为空 */
  candidates: readonly string[]
  /** 全部命中记录，含被更高总分压住的候选（只含本轮真正参与定胜的那一级） */
  hits: readonly AgentRoutingHit[]
  /** 胜者的命中词（提示条可解释性用，帧 5） */
  words: readonly string[]
  /** 线索强度；未命中为 0（帧 12 C-16①） */
  tier: AgentRoutingTier | 0
}

const EMPTY_ROUTING: AgentRoutingResult = {
  state: 'miss',
  presetId: null,
  score: 0,
  candidates: [],
  hits: [],
  words: [],
  tier: 0,
}

interface PassScores {
  scores: Map<string, number>
  hits: AgentRoutingHit[]
}

/** 单遍 R-b 扫描：最长词优先 + 命中即从分母里扣除，只在该级的词集内打分 */
function scanTier(base: string, groups: readonly RoutingWordGroup[]): PassScores {
  let remaining = base
  const scores = new Map<string, number>()
  const hits: AgentRoutingHit[] = []
  for (const group of groups) {
    if (!remaining.includes(group.word)) continue
    for (const presetId of group.presetIds) {
      scores.set(presetId, (scores.get(presetId) ?? 0) + group.weight)
      hits.push({ presetId, word: group.word, weight: group.weight })
    }
    // R-b：扣掉该词的所有出现，短词不再被同一处文本重复计分
    remaining = remaining.split(group.word).join('')
  }
  return { scores, hits }
}

/** R-c：同分不猜，唯一胜者才给 `presetId` */
function decide(tier: AgentRoutingTier, { scores, hits }: PassScores): AgentRoutingResult {
  const max = Math.max(...scores.values())
  const candidates = AGENT_ROUTING_PRESET_IDS.filter((presetId) => scores.get(presetId) === max)
  const base = { score: max, candidates, hits, tier }
  if (candidates.length > 1) return { ...base, state: 'ambiguous', presetId: null, words: [] }
  const winner = candidates[0]!
  return {
    ...base,
    state: 'hit',
    presetId: winner,
    words: [...new Set(hits.filter((item) => item.presetId === winner).map((item) => item.word))],
  }
}

/**
 * 关键词分派：输入文本 → 该用哪个智能体（或判不出）。
 * 纯同步、无副作用；空文本按未命中处理（座位此时显「自动（按需求）」而非「纯生成」）。
 *
 * c+ 的两遍口径：**一级有命中就不看二级**（「定妆图和主图一起出」→ 定妆图独占词直接落角色，
 * 主图不再把它拖成并列）；一级零命中才让弱词参与（「给这个商品出一张主图」→ 二级命中电商），
 * 两级皆零才算未命中（帧 6）。
 */
export function resolveAgentRouting(text: string): AgentRoutingResult {
  const base = String(text ?? '').trim().toLowerCase()
  if (!base) return EMPTY_ROUTING
  const tier1 = scanTier(base, ROUTING_WORD_GROUPS[1])
  if (tier1.scores.size) return decide(1, tier1)
  const tier2 = scanTier(base, ROUTING_WORD_GROUPS[2])
  if (tier2.scores.size) return decide(2, tier2)
  return EMPTY_ROUTING
}


/** 座位下拉的两个非 preset 取值（与 `AGENT_ROUTING_PRESET_IDS` 不会相撞） */
export const AGENT_SEAT_AUTO = '__seat_auto__'
export const AGENT_SEAT_GENERATE = '__seat_generate__'

/**
 * 座位显示态（帧 6 的值域表 + 帧 7 的第 5 态）：
 * - `auto` 新会话未判定；`hit` 自动命中；`miss` 自动未命中；`ambiguous` 同分待定；
 * - `manualPreset` 手选智能体；`manualGenerate` 手选纯生成。
 */
export type AgentSeatState = 'auto' | 'hit' | 'miss' | 'ambiguous' | 'manualPreset' | 'manualGenerate'

/** 座位来源徽章（Q-08）；null = 尚未判定，不显徽章 */
export type AgentSeatBadge = 'auto' | 'manual' | 'unassigned'

export interface AgentSeatView {
  state: AgentSeatState
  /** 座位下拉的受控值 */
  value: string
  /** 本轮落位的 presetId；null = 走纯生成 */
  presetId: string | null
  /** 待定态的候选（帧 7 的「请选」清单） */
  candidates: readonly string[]
  /** 命中词（帧 5 的可解释性提示） */
  words: readonly string[]
  /** c+ 的线索强度：1 独占词 / 2 仅共享弱词 / 0 本轮没有关键词参与（手选、锁定、新会话未判定） */
  tier: AgentRoutingTier | 0
  badge: AgentSeatBadge | null
  /** 当前来源（提交时随 `onRunAgent` 记账，Q-08 的存储值） */
  source: AgentSeatSource
  /** 会话已锁（首条用户消息落库）→ 只读标签，DOM 内不得再有可写回控件 */
  locked: boolean
  /** 本轮是否走 `agents:run`；false = 走 `onSubmit(GenerationRequest)` */
  runsAgent: boolean
  /** hero 行右端工具位是否渲染：未命中 / 待定 / 手动纯生成 / 锁定态的纯归属会话（帧 3/6） */
  showToolSlot: boolean
}

export interface AgentSeatInput {
  source: AgentSeatSource
  /** 手动指定（或会话复原/锁定）的 presetId；auto 态传 null */
  presetId: string | null
  /** 输入框当前文本，用于自动预测 */
  text: string
  locked: boolean
}

/**
 * 座位视图模型：把「来源 × 手选值 × 关键词预测 × 是否锁定」折成一枚可渲染状态。
 * 提交链路的分叉（`onRunAgent` vs `onSubmit`）以 `runsAgent` 为唯一依据。
 */
export function resolveAgentSeat(input: AgentSeatInput): AgentSeatView {
  const presetId = typeof input.presetId === 'string' && input.presetId ? input.presetId : null
  if (input.source === 'manual') {
    return {
      state: presetId ? 'manualPreset' : 'manualGenerate',
      value: presetId ?? AGENT_SEAT_GENERATE,
      presetId,
      candidates: [],
      words: [],
      tier: 0,
      // 帧 6 值域表：manual 一律显「手动改选」，含手动压成纯生成的那一行
      badge: 'manual',
      source: input.source,
      locked: input.locked,
      runsAgent: Boolean(presetId),
      showToolSlot: !presetId,
    }
  }
  if (input.locked) {
    // 锁定态不再读输入框（下一条消息不重新分派，会话归属已定）
    return {
      state: presetId ? 'hit' : 'miss',
      value: presetId ?? AGENT_SEAT_GENERATE,
      presetId,
      candidates: [],
      words: [],
      tier: 0,
      // 帧 6：未分派的锁定会话显「纯生成 · 未分派」，不把旧数据冒充自动结果
      badge: presetId ? 'auto' : 'unassigned',
      source: input.source,
      locked: true,
      runsAgent: Boolean(presetId),
      // 评审口径（1094 本批）：工具位承载的是本轮工具输入（t2i/edit），不写回 `activeAgentId`/档位，
      // 故 1090 AC-40 的「不存在可点控件」不约束它——锁定态的纯归属会话仍可换工具位。
      showToolSlot: !presetId,
    }
  }
  const routing = resolveAgentRouting(input.text)
  if (routing.state === 'hit') {
    return {
      state: 'hit',
      value: AGENT_SEAT_AUTO,
      presetId: routing.presetId,
      candidates: routing.candidates,
      words: routing.words,
      // C-16：二级命中沿用命中态，但把强度带出去给提示条措辞（帧 5「弱线索」）
      tier: routing.tier,
      badge: 'auto',
      source: input.source,
      locked: false,
      runsAgent: true,
      showToolSlot: false,
    }
  }
  if (routing.state === 'ambiguous') {
    return {
      state: 'ambiguous',
      value: AGENT_SEAT_AUTO,
      presetId: null,
      candidates: routing.candidates,
      words: [],
      // 待定也可能是二级造成的并列（S12/S13/S9/M4），措辞按 tier 分档
      tier: routing.tier,
      badge: null,
      source: input.source,
      locked: false,
      runsAgent: false,
      showToolSlot: true,
    }
  }
  if (!String(input.text ?? '').trim()) {
    // 帧 1：新会话默认值——尚未判定，既不显「纯生成」也不显工具位
    return {
      state: 'auto',
      value: AGENT_SEAT_AUTO,
      presetId: null,
      candidates: [],
      words: [],
      tier: 0,
      badge: null,
      source: input.source,
      locked: false,
      runsAgent: false,
      showToolSlot: false,
    }
  }
  return {
    state: 'miss',
    value: AGENT_SEAT_AUTO,
    presetId: null,
    candidates: [],
    words: [],
    tier: 0,
    badge: 'unassigned',
    source: input.source,
    locked: false,
    runsAgent: false,
    showToolSlot: true,
  }
}
