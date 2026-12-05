import { createMenuPreset } from '../menu-preset-kit.ts'
import type { FieldSpec } from '../preset-kit.ts'
import { FOOD_FORMS } from './data/food/forms.ts'
import { FOOD_FLAVORS } from './data/food/flavors.ts'
import { FOOD_CHANNELS } from './data/food/channels.ts'
import {
  FOOD_INGREDIENTS,
  FOOD_METHODS,
  FOOD_PORTIONS,
  FOOD_SERVING_TEMPS,
  FOOD_TASTES,
  FOOD_VESSELS,
} from './data/food/attributes.ts'

/**
 * 1085 内置智能体：食品智能体（agent-food 插件）。
 *
 * 骨架由 `@soforge/harness-agent` 的 `createMenuPreset` 提供
 * （菜品识别 → 方案确认 → 菜品主图 → 质感特写 → 套餐场景 → 归档）；本包只提供
 * 形态词表（14）、风味区（11）、渠道档案（5）与六个属性轴枚举、字段词表与提示词。
 *
 * 输出口径（写进界面与文档，不许含糊）：
 * 1. 三张图都是「无字底图」——菜名、价格、辣度角标、二维码由设计后期添加；
 * 2. 提示词只能出现菜品卡声明的食材，未声明配料一律不画（过敏原与图文不符风险）；
 * 3. 份量按器皿尺度写实，不堆叠放大；白底只是构图要求，占比与底色需后期校验。
 *
 * 与 1084 电商智能体的边界：1084 拍包装商品与生鲜（有包装、有品牌、按电商平台合规），
 * 本包拍餐品（无包装、有器皿、有上桌形态、看食欲与热度），两包互不引用。
 *
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

export { FOOD_FORMS } from './data/food/forms.ts'
export { FOOD_FLAVORS } from './data/food/flavors.ts'
export { FOOD_CHANNELS } from './data/food/channels.ts'
export {
  FOOD_INGREDIENTS,
  FOOD_METHODS,
  FOOD_PORTIONS,
  FOOD_SERVING_TEMPS,
  FOOD_TASTES,
  FOOD_VESSELS,
} from './data/food/attributes.ts'

const INFO_FIELDS: readonly FieldSpec[] = [
  ['dishName', '菜名（不含促销词与价格）'],
  ['category', '形态类目 / 风味区'],
  ['ingredients', '主料与配料声明清单（提示词的唯一食材来源，不得越界）'],
  ['portion', '份量与份型，含器皿尺度（如深盘直径 22cm）'],
  ['method', '烹饪方式与火候'],
  ['flavor', '口味与辣度'],
  ['vessel', '器皿与摆盘'],
  ['channel', '点餐渠道与图片用途'],
  ['styleNote', '菜单一致性要点：底色、餐具、光位、色调与留白'],
  ['complianceNotes', '合规项：过敏原、生食标注、份量真实性、文字避让区'],
]

export const foodPreset = createMenuPreset({
  presetId: 'agent-food',
  name: '食品智能体',
  description:
    '为点餐系统生成餐品配图：识别菜品形态、风味区与点餐渠道，输出菜品主图、质感特写与套餐场景图（无字底图，菜名价格后期添加）。',
  forms: FOOD_FORMS,
  flavors: FOOD_FLAVORS,
  channels: FOOD_CHANNELS,
  vessels: FOOD_VESSELS,
  ingredients: FOOD_INGREDIENTS,
  methods: FOOD_METHODS,
  tastes: FOOD_TASTES,
  servingTemps: FOOD_SERVING_TEMPS,
  portions: FOOD_PORTIONS,
  heroRatio: '1:1',
  textureRatio: '1:1',
  comboRatio: '16:9',
  infoFields: INFO_FIELDS,
  heroPromptFallback:
    '高质量餐饮菜品摄影，白瓷盘盛装，主体居中占幅，食材质感清晰，柔和侧光，浅景深，商业美食摄影质感',
  inputHints: {
    extractLabel: '粘贴菜单文本',
    createLabel: '描述菜品需求',
    extractPlaceholder:
      '粘贴菜单文本：菜名 + 简介 + 价格行都可以。例如：宫保鸡丁 38 元 鸡丁与花生米爆炒，干辣椒段与花椒提香，微辣…',
    instructionPlaceholder: '需求：菜名 水煮鱼；渠道 外卖平台；口味 中辣；份量 分享装（大盆）；器皿 深盘',
    extractEmptyError: '菜单提取需要先粘贴菜单文本',
    // 1089 只增：分析形态别名与 extract* 同值（文案是预设自带的中文描述，不是模式名）
    // 1089 第二批（O-C）：analyze* 新值不再出现退役的「提取」字样；extract* 旧值按只增红线原样保留
    analyzeLabel: '粘贴菜单文本',
    analyzePlaceholder:
      '粘贴菜单文本：菜名 + 简介 + 价格行都可以。例如：宫保鸡丁 38 元 鸡丁与花生米爆炒，干辣椒段与花椒提香，微辣…',
    analyzeEmptyError: '粘贴菜单文本后才能开始分析',
  },
})
