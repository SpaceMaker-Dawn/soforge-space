import type { FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1086 家具智能体：六个属性轴。
 *
 * 属性轴不参与分类判定，只用于把提示词写准、把结构核对项补齐：
 * 尺寸档给尺度、组合度定张数、安装形态定与墙面的关系、使用人群定安全结构、
 * 色系定明度对比、五金定开合方式。任何一项自造，都会让图与实物对不上。
 */

/** 尺寸档：白底主图看不出大小，必须靠档位与参照物共同锚定。 */
export const FURNITURE_SIZES: readonly string[] = [
  '单人位',
  '双人位',
  '三人位',
  'L 型转角',
  '1.2m',
  '1.5m',
  '1.8m',
  '2.0m',
  '2.4m',
]

/** 组合度：决定「成套图」画几件、谁与谁同框。 */
export const FURNITURE_COMPOSITIONS: readonly string[] = ['单品', '成套', '系列', '整案']

/** 安装形态：定与墙面的关系，悬空与到顶最容易画成悬浮。 */
export const FURNITURE_INSTALLS: readonly string[] = ['落地', '悬空挂墙', '到顶', '嵌入']

/** 使用人群：决定安全结构与尺度，儿童与适老不可省护栏、圆角与固定件。 */
export const FURNITURE_AUDIENCES: readonly string[] = ['成人', '儿童', '适老', '商用']

/** 色系：统一四图的明度与冷暖，避免主图与场景图色温打架。 */
export const FURNITURE_PALETTES: readonly string[] = [
  '原木色',
  '胡桃色',
  '黑白灰',
  '奶白',
  '莫兰迪',
  '大地色',
  '墨绿酒红',
  '高饱和',
]

/** 五金与开合：最容易被模型「加戏」的部件，必须显式声明。 */
export const FURNITURE_HARDWARES: readonly string[] = [
  '无拉手',
  '明装金属拉手',
  '皮质拉手',
  '隐藏拉手',
  '按压弹开',
  '移门轨道',
  '上翻支撑',
  '拉篮抽屉',
]

/** 产品卡字段（顺序即界面展示顺序）。 */
export const FURNITURE_INFO_FIELDS: readonly FieldSpec[] = [
  ['productName', '产品名（系列 + 形态 + 关键材质，不含促销词与型号后缀）'],
  ['category', '形态类目 / 空间 / 风格'],
  ['structureList', '结构清单：座位数、门数、抽屉数、格数、腿数、扶手、五金（四段提示词的唯一结构来源，不得增删）'],
  ['dimensions', '尺寸与比例：总长×总宽×总高、座高、座深、台面厚、柜体进深、床垫厚度'],
  ['materialFinish', '材质与饰面：主材、辅材、木色/皮色/布色、哑光或高光、封边与拼板方式'],
  ['styleNote', '风格一致性要点：腿型、拉手、分缝、线条、金属色（四图共用）'],
  ['channel', '发布渠道与图片用途（电商主图/画册/样板间/灯箱/工程/社媒）'],
  ['setRelation', '成套关系：同系列包含哪些品类、各件尺度关系、可选配色'],
  ['complianceNotes', '合规项：无字无标、尺度真实、儿童安全结构、材质不得替换、样板间不得出现真实商标'],
]
