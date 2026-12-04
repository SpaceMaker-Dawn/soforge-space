import { IMAGE_TOOL_IDS } from '@soforge/harness-domain'
import { composeTieredPreset, createMinimalPlan, planSummaries, type AgentPlanStep, type AgentPreset } from './preset.ts'
import type { FieldSpec } from './preset-kit.ts'

/**
 * 1086 家具智能体骨架：家具识别 → 方案确认 → 白底主图 → 空间场景 → 材质细节 → 成套系列 → 归档。
 *
 * 与 1084 电商、1085 食品的差别（不是又复制一套）：
 * 1. 识别段是**两条主轴 + 两条修饰轴**——形态（14，决定怎么拍与核对什么结构）×
 *    空间（11，决定硬装、光位与尺度参照物），再由风格（12）与材质（14）修饰造型与质感；
 * 2. 交付段是「白底主图 + 空间场景 + 材质细节 + 成套系列」四张：家具的购买决策同时依赖
 *    「结构是否清楚」「放进我家多大」「材质是否值这个价」「同系列能不能配齐」；
 * 3. **结构清单白名单**是一等硬约束：腿数、门数、抽屉数、分格数、扶手、五金不得增删——
 *    家具图最致命的错误不是不好看，而是把三人沙发画成四人、把四门柜画成三门；
 * 4. **尺度锚**进提示词：家具没有参照物就没有大小，场景图必须给出门高/层高/坐高这类锚点。
 *
 * 隔离红线：本文件只产出编译期预设常量与提示词拼装，不 import 宿主能力、不 import electron。
 */

/** 白底主图比例：电商与经销图主流为方形，4:3 与 3:4 用于详情首图与竖版坑位。 */
export const FURNITURE_HERO_RATIOS = ['1:1', '4:3', '3:4'] as const
/** 空间场景比例：横构图还原层高与进深，3:4 用于社媒与竖版画册。 */
export const FURNITURE_SCENE_RATIOS = ['4:3', '3:4', '16:9'] as const
/** 材质细节比例：只做局部放大，方形与横幅足够。 */
export const FURNITURE_DETAIL_RATIOS = ['1:1', '4:3'] as const
/** 成套系列比例：横构图画整组关系，方形用于系列九宫格，3:4 用于社媒竖版系列图。 */
export const FURNITURE_SET_RATIOS = ['16:9', '4:3', '1:1', '3:4'] as const

/** 能力工具白名单：家具配图只用文生图与参考图编辑。 */
const FURNITURE_TOOL_WHITELIST = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit] as const

const JSON_ONLY = '除该 JSON 外不要输出任何其他文本。'

export interface FurnitureForm {
  id: string
  /** 形态名（须与界面展示一致） */
  name: string
  /** 结构核对项：这一形态最容易被画错、且必须逐条锁死的结构事实 */
  structure: string
  /** 视角与构图 */
  framing: string
  /** 质感事件（值钱感来源），2–4 个 */
  texture: string
  /** 常见误拍（进负向提示词） */
  pitfalls: string
  /** 二级示例：供 LLM 归一，不为每个 SKU 建预设 */
  examples: readonly string[]
}

export interface RoomProfile {
  id: string
  name: string
  /** 硬装：地面、墙面、层高（决定场景的可信度） */
  surfaces: string
  /** 尺度参照物：家具没有参照就没有大小 */
  anchors: string
  /** 周边家具与道具（只允许同风格、无品牌） */
  props: string
  /** 光位与色温 */
  light: string
  /** 禁配（避免场景串味到别的风格或出现侵权元素） */
  avoid: string
}

export interface StyleProfile {
  id: string
  name: string
  /** 造型语言：体量、线条、曲面 */
  language: string
  /** 细节：腿型、拉手、分缝、装饰线 */
  details: string
  /** 主色与木色 */
  palette: string
  /** 禁配：与该风格冲突的元素 */
  forbid: string
}

export interface MaterialProfile {
  id: string
  name: string
  /** 质感事件：材质在光下唯一可辨的物理特征 */
  grain: string
  /** 崩坏表现：模型最常把它画成什么样（进负向与细节检查） */
  failure: string
}

export interface FurnitureChannel {
  id: string
  name: string
  /** 四图比例，须分别在 FURNITURE_HERO/SCENE/DETAIL/SET_RATIOS 内 */
  heroRatio: string
  sceneRatio: string
  detailRatio: string
  setRatio: string
  /** 底色与硬装口径 */
  background: string
  /** 构图与硬约束 */
  composition: string
  /** 后期文案位 */
  copySpace: string
}

export interface FurniturePresetSpec {
  presetId: string
  name: string
  description: string
  forms: readonly FurnitureForm[]
  rooms: readonly RoomProfile[]
  styles: readonly StyleProfile[]
  materials: readonly MaterialProfile[]
  channels: readonly FurnitureChannel[]
  /** 属性轴枚举：只用于写准提示词与核对结构，不参与分类判定 */
  sizes: readonly string[]
  compositions: readonly string[]
  installs: readonly string[]
  audiences: readonly string[]
  palettes: readonly string[]
  hardwares: readonly string[]
  /** 兜底比例：LLM 未给出或给出白名单外比例时使用 */
  heroRatio: string
  sceneRatio: string
  detailRatio: string
  setRatio: string
  /** 结构化信息字段词表（顺序即界面展示顺序） */
  infoFields: readonly FieldSpec[]
  heroPromptFallback: string
  /** 输入位文案（预设自带，不走六语词条） */
  inputHints: {
    /**
     * @deprecated 1089：历史书写面，与 analyzeLabel 同位。1089 第二批（O-B）后芯片文案一律取六语词条，
     * 该字段在渲染层**零消费者**（见 composerMode.composerModeName），保留只为「字段只增不删」。
     */
    extractLabel: string
    createLabel: string
    /** @deprecated 1089：历史书写面，仅在 analyzePlaceholder 缺省时回退读取（composerModePlaceholder） */
    extractPlaceholder: string
    instructionPlaceholder: string
    /**
     * @deprecated 1089：历史书写面，仅在 analyzeEmptyError 缺省时回退读取（composerModeEmptyError）。
     * 第五批（O-H）改准口径：两者**不同字**——存量值仍含退役的「提取」字样，本字段不再随 analyze* 更新文案。
     */
    extractEmptyError: string
    /**
     * 1089 只增：分析形态（1089 前称「工作模式」）输入位文案的**现行书写面**。
     * 第五批（O-H）：与 extract* 的「等价」只指同一输入位的回退读取关系，不是同文案——现行以本组为准。
     */
    analyzeLabel?: string
    analyzePlaceholder?: string
    analyzeEmptyError?: string
  }
}

const LLM_RETRIES = 1
const LLM_TIMEOUT_MS = 3 * 60 * 1000
const SKILL_TIMEOUT_MS = 20 * 60 * 1000

function formLines(forms: readonly FurnitureForm[]): string {
  return forms
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 结构核对：${item.structure}｜视角：${item.framing}｜质感事件：${item.texture}｜常见误拍：${item.pitfalls}｜二级示例：${item.examples.join('、')}`,
    )
    .join('\n')
}

function roomLines(rooms: readonly RoomProfile[]): string {
  return rooms
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 硬装：${item.surfaces}｜尺度参照：${item.anchors}｜周边与道具：${item.props}｜光位：${item.light}｜禁配：${item.avoid}`,
    )
    .join('\n')
}

function styleLines(styles: readonly StyleProfile[]): string {
  return styles
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 造型语言：${item.language}｜细节：${item.details}｜主色与木色：${item.palette}｜禁配：${item.forbid}`,
    )
    .join('\n')
}

function materialLines(materials: readonly MaterialProfile[]): string {
  return materials
    .map((item) => `- ${item.name}（${item.id}）· 质感事件：${item.grain}｜崩坏表现：${item.failure}`)
    .join('\n')
}

function channelLines(channels: readonly FurnitureChannel[]): string {
  return channels
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 主图 ${item.heroRatio} / 场景 ${item.sceneRatio} / 细节 ${item.detailRatio} / 成套 ${item.setRatio}｜底色与硬装：${item.background}｜构图与硬约束：${item.composition}｜文案位：${item.copySpace}`,
    )
    .join('\n')
}

function axisLine(label: string, values: readonly string[]): string {
  return `- ${label}（${values.length}）：${values.join('、')}`
}

function infoFieldLines(fields: readonly FieldSpec[]): string {
  return fields
    .map(([key, description], index) => `    "${key}": "${description}"${index === fields.length - 1 ? '' : ','}`)
    .join('\n')
}

function analyzeInstruction(spec: FurniturePresetSpec): string {
  return `你是资深家具品牌视觉总监与 AI 绘画提示词工程师。先判家具形态，再判空间，再判风格与材质，再判发布渠道，最后给出四张图的方案。

一、判形态（只能取下面 ${spec.forms.length} 个之一，按「结构核对项最接近」判，不按房间判）
${formLines(spec.forms)}
规则：形态轴是**结构聚类**不是品类学——儿童床判儿童家具（护栏、圆角、防倾倒才是重点），户外藤编判户外家具（折叠与耐候结构），到顶衣柜与橱柜判定制柜体（分缝、见光板、收口才是重点）；其余按主体结构归入坐具/桌几/卧具/储纳。跨类时取「主体框架结构」：床尾凳归凳类不归沙发，电视柜带开放格但有门仍归柜类，书桌带抽屉仍归桌类。二级示例只是提示，产品名可以自由，但形态 id 必须取自上面。

二、判空间（只能取下面 ${spec.rooms.length} 个之一，决定硬装、光位与尺度参照物；仅用于场景图与成套图，不改白底主图）
${roomLines(spec.rooms)}

三、判风格（只能取下面 ${spec.styles.length} 个之一，决定造型语言、腿型与拉手，不得与材质冲突）
${styleLines(spec.styles)}

四、判材质（只能取下面 ${spec.materials.length} 个之一作为主材质；混材时主材质在前，辅材写进 info.materialFinish）
${materialLines(spec.materials)}

五、判发布渠道（只能取下面 ${spec.channels.length} 个之一，决定四张图的比例、底色与合规口径）
${channelLines(spec.channels)}

六、属性轴（每项取值必须来自下列清单，不得自造）
${axisLine('尺寸档', spec.sizes)}
${axisLine('组合度', spec.compositions)}
${axisLine('安装形态', spec.installs)}
${axisLine('使用人群', spec.audiences)}
${axisLine('色系', spec.palettes)}
${axisLine('五金与开合', spec.hardwares)}
规则：安装形态为悬空或到顶时，场景图必须画出与墙面的关系（挂件、收口、踢脚线）；使用人群为儿童或适老时必须写明安全结构；尺寸档决定比例与场景中的参照物。

七、严格输出 JSON 对象，字段约定：
{
  "summary": "一句话确认文案：形态 · 空间 · 风格 · 材质 · 渠道 · 四图比例，例如「沙发 · 客厅 · 北欧 · 棉麻+白橡木 · 电商主图 · 主图 1:1 + 场景 4:3 + 细节 1:1 + 成套 16:9」",
  "form": { "id": "取自形态词表的 id", "name": "形态名", "structure": "从词表结构核对项中抄全，再用产品事实补齐（如 3 座/2 扶手/5 条腿/4 门/6 抽屉）", "confidence": 0.9, "alternatives": ["备选形态名，最多 2 个"] },
  "room": { "id": "取自空间词表的 id", "name": "空间名", "confidence": 0.9 },
  "style": { "id": "取自风格词表的 id", "name": "风格名", "confidence": 0.9 },
  "material": { "id": "取自材质词表的 id", "name": "材质名", "confidence": 0.9 },
  "channel": { "id": "取自渠道词表的 id", "name": "渠道名", "confidence": 0.9 },
  "heroRatio": "主图比例，只能取 ${FURNITURE_HERO_RATIOS.join(' / ')}",
  "sceneRatio": "场景比例，只能取 ${FURNITURE_SCENE_RATIOS.join(' / ')}",
  "detailRatio": "细节比例，只能取 ${FURNITURE_DETAIL_RATIOS.join(' / ')}",
  "setRatio": "成套比例，只能取 ${FURNITURE_SET_RATIOS.join(' / ')}",
  "info": {
${infoFieldLines(spec.infoFields)}
  },
  "heroPrompt": "白底主图文生图提示词（中文，60词以内）：产品与结构（座位/门数/腿数）、材质与质感、视角构图、光位色温、纯色背景与投影",
  "scenePrompt": "空间场景图提示词（中文，60词以内）：产品按同一结构放进空间、硬装与地面墙面、尺度参照物、周边家具、自然光方向；渠道为工程经销图时输出空字符串",
  "detailPrompt": "材质细节编辑提示词（中文，40词以内）：在主图上只放大一处——木纹/皮纹/织纹/岩板纹/五金/缝线/藤编，只改该局部",
  "setPrompt": "成套系列图提示词（中文，50词以内）：同系列多件（如沙发+单椅+茶几+边几）同框，共用木色金属色与腿型，尺度关系正确；单品售卖时输出空字符串",
  "negativePrompt": "负向提示词（中文）：多腿少腿、门缝抽屉错位、材质替换、尺度失真、文字型号 logo 价签、悬浮家具、人手、变形透视、塑料感"
}

八、硬约束（违反即方案不合格）
1. 结构白名单：四段提示词里只能出现 info.structureList 与 info.structure 声明的结构事实，不得增加腿、门、抽屉、分格、扶手、五金件，也不得减少；柜类必须写清「几门几抽、门缝居中对称」。
2. 尺度真实：总长/总高/座高/座深/桌面厚/柜体进深的比例按 info.dimensions 锁定；场景图必须出现至少一个尺度参照物（门高 2.1m、层高 2.8m、餐椅坐高 45cm、茶几高 45cm、抱枕 45cm、A4 画框）；白底主图与场景图中同一件家具的宽高比必须一致。
3. 材质不得替换：布艺不画成皮革、白橡不画成胡桃、哑光不画成高光、藤编不画成塑料；木纹方向与拼板方式（直拼/指接/齿接）保持一致。
4. 画面不出现任何可读文字：型号、尺寸标注、价签、品牌 logo、水印、说明书；尺寸标注位由后期添加，图上只留白。
5. 白底主图：纯白或极浅灰背景（#FFFFFF–#F5F5F5），主体占画面 75%–85%，只有极淡接触投影，可被裁切，无道具、无人手、无其他家具。
6. 场景图不得喧宾夺主：硬装材质不超过两种，墙面与地面为主色；不得出现其他品牌家具、真实商标、名人画作与可识别 IP；允许人物局部（手、肩背）但不露正脸。
7. 定制柜体：保持立面分缝逻辑——对开门缝居中对称、见光板与收口条连续、踢脚线与顶线贯通、台面与柜体不错位、门板不悬浮不翘边。
8. 成套与系列：同一系列共用木色、金属色、腿型与缝线；不同品类之间尺度关系正确（三人沙发 2.2m、茶几 1.1m、边几 0.5m、单椅 0.8m）。
9. 儿童与适老：护栏高度与间距、圆角、防倾倒固定件必须出现；不得出现尖角、可拆卸小件、荧光色。
${JSON_ONLY}

用户需求（可能为空；写了空间/风格/材质/渠道/尺寸就必须遵守）：
{{input.instruction}}

商品资料（可能为空；型号、名称、尺寸、材质、卖点、说明书片段都可作为识别依据）：
{{input.chapterText}}`
}

export function createFurniturePreset(spec: FurniturePresetSpec): AgentPreset {
  const steps: readonly AgentPlanStep[] = [
    {
      kind: 'llm',
      key: 'analyze',
      title: '家具识别',
      system: '你是家具品牌视觉总监。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
      instruction: analyzeInstruction(spec),
      expect: 'json',
      retries: LLM_RETRIES,
      timeoutMs: LLM_TIMEOUT_MS,
    },
    {
      kind: 'gate',
      key: 'confirm',
      title: '方案确认',
      // 四张图耗时长，且形态判错会让整组图作废；把形态/空间/风格/材质/比例带给用户
      confirmTextFrom: 'steps.analyze.summary',
      confirmText: '确认家具形态、空间、风格、材质与四张图的方案后再出图；结构清单与尺寸不对可直接终止运行。',
    },
    {
      kind: 'skill',
      key: 'hero',
      title: '白底主图',
      skillId: 't2i',
      responsibility: 'main-visual',
      promptFrom: 'steps.analyze.heroPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      promptFallback: spec.heroPromptFallback,
      ratio: spec.heroRatio,
      ratioFrom: 'steps.analyze.heroRatio',
      ratioOptions: FURNITURE_HERO_RATIOS,
      count: 1,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'scene',
      title: '空间场景',
      skillId: 't2i',
      responsibility: 'scene',
      promptFrom: 'steps.analyze.scenePrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      ratio: spec.sceneRatio,
      ratioFrom: 'steps.analyze.sceneRatio',
      ratioOptions: FURNITURE_SCENE_RATIOS,
      count: 1,
      when: 'steps.analyze.scenePrompt',
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'detail',
      title: '材质细节',
      skillId: 'edit',
      responsibility: 'detail',
      promptFrom: 'steps.analyze.detailPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      referenceFrom: 'steps.hero.images[0]',
      ratio: spec.detailRatio,
      ratioFrom: 'steps.analyze.detailRatio',
      ratioOptions: FURNITURE_DETAIL_RATIOS,
      count: 1,
      when: 'steps.analyze.detailPrompt',
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'set',
      title: '成套系列',
      skillId: 't2i',
      responsibility: 'variant',
      promptFrom: 'steps.analyze.setPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      ratio: spec.setRatio,
      ratioFrom: 'steps.analyze.setRatio',
      ratioOptions: FURNITURE_SET_RATIOS,
      count: 1,
      when: 'steps.analyze.setPrompt',
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    { kind: 'persist', key: 'archive', title: '产品卡归档' },
  ]

  // 1090 I-03：四档图组的长任务计划本批仍是一份常量（逐档文案差异属 I-15），由 `composeTieredPreset`
  // 装配成三套计划；极简档是单生成步短计划（N-08），条件步 `when` 不等于档位（B-20）。
  return composeTieredPreset({
    descriptor: {
      presetId: spec.presetId,
      name: spec.name,
      version: '1.0.0',
      capabilities: ['skills.invoke', 'llm.complete'],
      available: true,
      description: spec.description,
      toolWhitelist: [...FURNITURE_TOOL_WHITELIST],
      inputModes: ['extract', 'create', 'analyze', 'minimal'], // 1090 I-06（Q-12=A + N-08）：极简档同样经智能体，形态白名单只增 'minimal'
      inputHints: spec.inputHints,
      plan: planSummaries(steps),
    },
    longPlan: steps,
    minimalPlan: createMinimalPlan({ title: '极简主图', ratio: spec.heroRatio, promptFallback: spec.heroPromptFallback }),
  })
}
