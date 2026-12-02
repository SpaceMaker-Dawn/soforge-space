import type { FlavorZone } from '@spaceforge/harness-agent'

/**
 * 1085 食品智能体：风味区词表（11 个，第二主轴）。
 *
 * 风味只负责「撒什么、什么色、配什么器皿气质」，不改变拍法——
 * 拍法是形态的职责（`forms.ts`）。这样加一个菜系只需加一行，
 * 不必复制任何一套提示词；同一份菜单里川菜与粤菜也能共用同一套构图与光位，
 * 菜单才看起来是一本菜单而不是一堆图。
 */

export const FOOD_FLAVORS: readonly FlavorZone[] = [
  {
    id: 'sichuan',
    name: '川渝',
    elements: '红油、花椒粒与花椒面、干辣椒段、蒜末、郫县豆瓣色、葱花',
  },
  {
    id: 'canton',
    name: '粤港',
    elements: '清亮油色、葱丝姜丝、蒸鱼豉油、白灼配冰水感、瓦煲砂锅',
  },
  {
    id: 'jiangzhe',
    name: '江浙沪',
    elements: '酱红透亮、糖色、黄酒香、青瓷白瓷小碟、精细摆盘',
  },
  {
    id: 'north',
    name: '北方',
    elements: '酱色浓重、葱段蒜瓣、大盘大碗、饼馍面食同框',
  },
  {
    id: 'northwest',
    name: '西北',
    elements: '孜然、辣椒面、皮带面、羊肉、铁盘与馕',
  },
  {
    id: 'southwest',
    name: '云贵桂',
    elements: '酸辣、糟辣椒、折耳根、香茅与柠檬、粗陶碗',
  },
  {
    id: 'japan',
    name: '日式',
    elements: '木台竹帘黑陶、山葵与酱油碟、单件精致、冷色洁净',
  },
  {
    id: 'korea',
    name: '韩式',
    elements: '黑石锅与铜盘、辣酱红、芝麻、多小碟、不锈钢筷',
  },
  {
    id: 'southeast',
    name: '东南亚',
    elements: '香茅青柠椰浆、彩釉陶、芭蕉叶、热带高饱和',
  },
  {
    id: 'western',
    name: '西式',
    elements: '白瓷与黑石板、橄榄油亮面、迷迭香与罗勒、刀叉与亚麻',
  },
  {
    id: 'fusion',
    name: '融合创意',
    elements: '极简留白、几何摆盘、分子料理质感、单色背景',
  },
]
