import { createFurniturePreset } from '../furniture-preset-kit.ts'
import { FURNITURE_FORMS } from './data/furniture/forms.ts'
import { FURNITURE_ROOMS } from './data/furniture/rooms.ts'
import { FURNITURE_STYLES } from './data/furniture/styles.ts'
import { FURNITURE_MATERIALS } from './data/furniture/materials.ts'
import { FURNITURE_CHANNELS } from './data/furniture/channels.ts'
import {
  FURNITURE_AUDIENCES,
  FURNITURE_COMPOSITIONS,
  FURNITURE_HARDWARES,
  FURNITURE_INFO_FIELDS,
  FURNITURE_INSTALLS,
  FURNITURE_PALETTES,
  FURNITURE_SIZES,
} from './data/furniture/attributes.ts'

/**
 * 1086 内置智能体：家具智能体（agent-furniture 插件）。
 *
 * 骨架由 `@soforge/harness-agent` 的 `createFurniturePreset` 提供
 * （家具识别 → 方案确认 → 白底主图 → 空间场景 → 材质细节 → 成套系列 → 归档）；
 * 本包只提供形态（14）、空间（11）、风格（12）、材质（14）、渠道（6）四张词表、
 * 六个属性轴枚举、产品卡字段与提示词。
 *
 * 输出口径（写进界面与文档，不许含糊）：
 * 1. 四张图都是「无字底图」——型号、尺寸标注、价签、卖点文案由设计后期添加；
 * 2. 结构清单是白名单：腿数、门数、抽屉数、格数、扶手与五金不得增删；
 * 3. 尺度必须真实：场景图出现尺度参照物，白底主图与场景图的宽高比一致；
 * 4. 材质不得替换：布艺不画皮革、白橡不画胡桃、哑光不画高光——这是退货与客诉的主因。
 *
 * 与 1084 电商智能体的边界：1084 的「家居」类目拍的是**家居用品**（收纳、清洁、餐厨小件，
 * 按电商平台合规出详情图）；本包拍的是**家具本体**（结构、尺度、材质、成套关系），
 * 两者提示词口径不同，不合并、不互引。
 *
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

export { FURNITURE_FORMS } from './data/furniture/forms.ts'
export { FURNITURE_ROOMS } from './data/furniture/rooms.ts'
export { FURNITURE_STYLES } from './data/furniture/styles.ts'
export { FURNITURE_MATERIALS } from './data/furniture/materials.ts'
export { FURNITURE_CHANNELS } from './data/furniture/channels.ts'
export {
  FURNITURE_AUDIENCES,
  FURNITURE_COMPOSITIONS,
  FURNITURE_HARDWARES,
  FURNITURE_INFO_FIELDS,
  FURNITURE_INSTALLS,
  FURNITURE_PALETTES,
  FURNITURE_SIZES,
} from './data/furniture/attributes.ts'

export const furniturePreset = createFurniturePreset({
  presetId: 'agent-furniture',
  name: '家具智能体',
  description:
    '为家具商品系统生成配图：识别家具形态、空间、风格与材质，输出白底主图、空间场景图、材质细节与成套系列图（无字底图，尺寸与文案后期添加）。',
  forms: FURNITURE_FORMS,
  rooms: FURNITURE_ROOMS,
  styles: FURNITURE_STYLES,
  materials: FURNITURE_MATERIALS,
  channels: FURNITURE_CHANNELS,
  sizes: FURNITURE_SIZES,
  compositions: FURNITURE_COMPOSITIONS,
  installs: FURNITURE_INSTALLS,
  audiences: FURNITURE_AUDIENCES,
  palettes: FURNITURE_PALETTES,
  hardwares: FURNITURE_HARDWARES,
  heroRatio: '1:1',
  sceneRatio: '4:3',
  detailRatio: '1:1',
  setRatio: '1:1',
  infoFields: FURNITURE_INFO_FIELDS,
  heroPromptFallback:
    '高端家具产品摄影，纯白背景，正 3/4 视角，结构清晰完整，材质纹理真实，柔和主光与极淡接触投影，商业产品图质感',
  inputHints: {
    extractLabel: '粘贴商品资料',
    createLabel: '描述配图需求',
    extractPlaceholder:
      '粘贴家具商品资料：型号 + 名称 + 尺寸 + 材质 + 卖点。例如：SF-2203 三人位布艺沙发 2200×950×820mm 白蜡木框架 + 棉麻面料，可拆洗…',
    instructionPlaceholder: '需求：L 型转角真皮沙发；空间 客厅；风格 意式极简；材质 头层牛皮+黑钛；渠道 电商主图',
    extractEmptyError: '商品提取需要先粘贴商品资料',
    // 1089 只增：分析形态别名与 extract* 同值（文案是预设自带的中文描述，不是模式名）
    // 1089 第二批（O-C）：analyze* 新值不再出现退役的「提取」字样；extract* 旧值按只增红线原样保留
    analyzeLabel: '粘贴商品资料',
    analyzePlaceholder:
      '粘贴家具商品资料：型号 + 名称 + 尺寸 + 材质 + 卖点。例如：SF-2203 三人位布艺沙发 2200×950×820mm 白蜡木框架 + 棉麻面料，可拆洗…',
    analyzeEmptyError: '粘贴家具商品资料后才能开始分析',
  },
})
