import type { MenuChannel } from '@spaceforge/harness-agent'

/**
 * 1085 食品智能体：点餐渠道词表（5 个，交付层）。
 *
 * 食品配图的「平台」不是京东/亚马逊这类电商平台，而是客人看到这道菜的那个触点：
 * 堂食菜单、外卖列表、小程序点餐、自助机/灯箱、团购海报。
 * 触点决定三件事：三张图的比例、底色与构图、后期文字往哪放。
 *
 * 比例须各自落在 MENU_HERO_RATIOS / MENU_TEXTURE_RATIOS / MENU_COMBO_RATIOS 内，
 * 且这些比例必须真实被 ComfyUI 支持（测试断言）。
 */

export const FOOD_CHANNELS: readonly MenuChannel[] = [
  {
    id: 'dinein',
    name: '堂食菜单',
    heroRatio: '1:1',
    textureRatio: '4:3',
    comboRatio: '16:9',
    background: '木纹或石材台面，暖白光 3800–4200K',
    composition: '45° 带环境、浅景深、成套餐具入画；允许道具，不出现店招与品牌标识',
    copySpace: '右下角留白 15%',
  },
  {
    id: 'delivery',
    name: '外卖平台',
    heroRatio: '1:1',
    textureRatio: '1:1',
    comboRatio: '4:3',
    background: '纯白或极浅灰底色，均匀柔光，无环境道具',
    composition: '主体居中占幅不低于 70%，边缘干净可裁切，不出现手与餐具品牌；禁文字水印角标',
    copySpace: '上方留白 20%',
  },
  {
    id: 'app',
    name: '小程序点餐',
    heroRatio: '1:1',
    textureRatio: '1:1',
    comboRatio: '3:4',
    background: '浅灰或品牌浅色底，投影极淡',
    composition: '统一 45° 透视，主体落在中心圆形安全区内，系列一致性优先，不用强投影与暗角',
    copySpace: '中心圆形安全区',
  },
  {
    id: 'kiosk',
    name: '自助机灯箱',
    heroRatio: '16:9',
    textureRatio: '1:1',
    comboRatio: '16:9',
    background: '亮底高对比，色块干净',
    composition: '主体偏左，右侧留文字区，远看可辨菜品；高饱和但不糊细节',
    copySpace: '右侧 35%',
  },
  {
    id: 'promo',
    name: '团购海报',
    heroRatio: '16:9',
    textureRatio: '4:3',
    comboRatio: '16:9',
    background: '场景化餐桌或多人用餐环境，暖调高饱和',
    composition: '多菜同框俯拍或主菜特写配虚化配菜；不出现价格与促销文字，人物不露正脸',
    copySpace: '顶部或底部标题位',
  },
]
