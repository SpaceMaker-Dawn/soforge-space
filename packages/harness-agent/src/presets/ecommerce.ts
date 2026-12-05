import { createCommercePreset } from '../commerce-preset-kit.ts'
import type { FieldSpec } from '../preset-kit.ts'
import { ECOMMERCE_CATEGORIES } from './data/ecommerce/taxonomy.ts'
import { ECOMMERCE_PLATFORMS } from './data/ecommerce/platforms.ts'

/**
 * 1084 内置智能体：电商智能体（agent-ecommerce 插件）。
 *
 * 骨架由 `@soforge/harness-agent` 的 `createCommercePreset` 提供
 * （商品识别 → 方案确认 → 主图 → 场景图 → 卖点图 → 归档）；本包只提供
 * 类目范式（12 类）与平台档案（10 个）两组词表、结构化字段与提示词。
 *
 * 输出口径（写进界面与文档，不许含糊）：
 * 1. 三张图都是「无字底图」——价格、促销语、角标、logo 由设计后期添加；
 * 2. 白底只是构图要求，RGB 纯度与主体占比需后期校验；
 * 3. 平台与类目由 LLM 识别，确认门会把识别结果给用户过一眼。
 *
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

export { ECOMMERCE_CATEGORIES } from './data/ecommerce/taxonomy.ts'
export { ECOMMERCE_PLATFORMS } from './data/ecommerce/platforms.ts'

const INFO_FIELDS: readonly FieldSpec[] = [
  ['productName', '商品名称（不含促销词与平台标识）'],
  ['category', '类目：一级类目 / 二级类目'],
  ['sellingPoints', '核心卖点，3 条以内，每条一句话'],
  ['specs', '关键规格参数：材质、尺寸、容量、功率等'],
  ['audience', '目标人群与使用场景'],
  ['platform', '投放平台与理由'],
  ['visualStyle', '视觉方案：背景、光线、构图与道具'],
  ['complianceNotes', '该平台的合规注意项（禁用元素与文案避让区）'],
]

export const ecommercePreset = createCommercePreset({
  presetId: 'agent-ecommerce',
  name: '电商智能体',
  description:
    '按平台规范与商品类目生成商品详情页配图：识别投放平台与类目，输出白底主图、场景图与卖点图（无字底图，文案后期添加）。',
  categories: ECOMMERCE_CATEGORIES,
  platforms: ECOMMERCE_PLATFORMS,
  heroRatio: '1:1',
  sceneRatio: '3:4',
  featureRatio: '1:1',
  infoFields: INFO_FIELDS,
  heroPromptFallback: '高质量商品主图，商品居中占幅，材质与结构清晰，纯白背景，均匀柔和棚拍光，商业摄影质感',
  inputHints: {
    extractLabel: '粘贴商品资料',
    createLabel: '描述商品需求',
    extractPlaceholder:
      '粘贴商品资料：标题、参数、卖点、评价都可以。例如：ANC 主动降噪蓝牙耳机，40dB 深度降噪，单次续航 10 小时…',
    instructionPlaceholder: '需求：平台 京东；类目 蓝牙耳机；人群 通勤白领；卖点 降噪与续航',
    extractEmptyError: '商品资料提取需要先粘贴商品资料',
    // 1089 只增：分析形态别名与 extract* 同值（文案是预设自带的中文描述，不是模式名）
    // 1089 第二批（O-C）：analyze* 新值不再出现退役的「提取」字样；extract* 旧值按只增红线原样保留
    analyzeLabel: '粘贴商品资料',
    analyzePlaceholder:
      '粘贴商品资料：标题、参数、卖点、评价都可以。例如：ANC 主动降噪蓝牙耳机，40dB 深度降噪，单次续航 10 小时…',
    analyzeEmptyError: '粘贴商品资料后才能开始分析',
  },
})
