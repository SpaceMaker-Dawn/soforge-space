import type { CommercePlatform } from '@spaceforge/harness-agent'

/**
 * 1084 电商智能体：平台档案（10 个）。
 *
 * 平台决定「怎么拍、合不合规」：主图/场景图比例、视觉基调、硬约束与后期文案位。
 * 比例必须落在骨架的白名单内（主图 1:1/3:4/9:16，场景另含 16:9），
 * 否则运行期会回退骨架默认比例——新增平台先确认比例在白名单内。
 */

export const ECOMMERCE_PLATFORMS: readonly CommercePlatform[] = [
  {
    id: 'jd',
    name: '京东',
    heroRatio: '1:1',
    sceneRatio: '3:4',
    tone: '冷色专业、构图端正、参数感强',
    hardRules: '主图禁促销字、水印与描边框，背景纯白或极浅灰，主体居中占幅 70% 以上',
    copySpace: '主图左上留出浅色区域，供后期放品牌与型号',
  },
  {
    id: 'tmall',
    name: '天猫/淘宝',
    heroRatio: '1:1',
    sceneRatio: '3:4',
    tone: '高饱和、卖点前置、氛围精致',
    hardRules: '主图须白底，不得拼接多图或加装饰边框，不得出现违禁绝对化用语',
    copySpace: '副图顶部与底部各留 12% 文案位，主图保持干净',
  },
  {
    id: 'pdd',
    name: '拼多多',
    heroRatio: '1:1',
    sceneRatio: '3:4',
    tone: '高对比、利益点直给、家庭实拍感',
    hardRules: '不得仿冒平台标识与补贴角标，主图不叠价格与促销文字',
    copySpace: '右上角与底部留角标避让区，主体避开四角 10%',
  },
  {
    id: 'douyin',
    name: '抖音电商',
    heroRatio: '3:4',
    sceneRatio: '3:4',
    tone: '人物情绪、动态构图、强氛围光',
    hardRules: '竖屏安全区构图，主视觉避开底部 15%（遮挡区），不做静态摆拍感',
    copySpace: '底部 15% 留空给字幕与商品卡',
  },
  {
    id: 'amazon',
    name: '亚马逊',
    heroRatio: '1:1',
    sceneRatio: '1:1',
    tone: '干净、真实比例、无风格化滤镜',
    hardRules: '纯白背景（RGB 255,255,255），禁文字、水印、logo、道具与装饰，主体占比不低于 85%，不得有第二件商品',
    copySpace: '主图不留文案位（文案走副图与 A+ 模块）',
  },
  {
    id: 'aliexpress',
    name: '速卖通',
    heroRatio: '1:1',
    sceneRatio: '3:4',
    tone: '简洁直给、国际化审美',
    hardRules: '白底主图，画面内不出现中文文案，避免强地域性元素',
    copySpace: '右侧留 20% 竖条，供后期多语言卖点',
  },
  {
    id: 'shopee',
    name: 'Shopee/Lazada',
    heroRatio: '1:1',
    sceneRatio: '1:1',
    tone: '鲜艳明快、促销友好',
    hardRules: '主图白底，主体不被平台角标覆盖，不用灰暗低对比调色',
    copySpace: '右上角留 10% 角标避让区',
  },
  {
    id: 'tiktok',
    name: 'TikTok Shop',
    heroRatio: '9:16',
    sceneRatio: '9:16',
    tone: '短视频封面感、强对比、年轻化',
    hardRules: '竖屏安全区构图，关键信息避开上下各 12% 遮挡区，不用横版构图',
    copySpace: '上下各留 12% 安全区，中部为视觉主体',
  },
  {
    id: 'dtc',
    name: '独立站/DTC',
    heroRatio: '3:4',
    sceneRatio: '16:9',
    tone: '品牌编辑感、生活方式、克制调色',
    hardRules: '无平台硬约束，但需保持品牌一致性，避免促销感与廉价感光效',
    copySpace: '可做满版图文，预留标题与正文的呼吸区',
  },
  {
    id: 'walmart',
    name: '沃尔玛',
    heroRatio: '1:1',
    sceneRatio: '1:1',
    tone: '极简、白底、信息克制',
    hardRules: '纯白背景，禁文字、装饰与其他商品，主体清晰锐利',
    copySpace: '不留文案位',
  },
]
