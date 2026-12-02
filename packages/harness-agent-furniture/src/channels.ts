import type { FurnitureChannel } from '@spaceforge/harness-agent'

/**
 * 1086 家具智能体：渠道档案（6 个，决定四图比例与合规口径）。
 *
 * 家具的图不是一种图：电商主图要白底可裁切、品牌画册要留白无字、
 * 3D 样板间要有层高与进深、门店灯箱要远看可辨、工程经销图要正视图留标注位、
 * 社媒种草图要生活感。这六种交付规范互相冲突（白底 vs 场景、无字 vs 留白），
 * 所以渠道必须先定，再谈风格。
 */

export const FURNITURE_CHANNELS: readonly FurnitureChannel[] = [
  {
    id: 'ecom',
    name: '电商主图·详情',
    heroRatio: '1:1',
    sceneRatio: '4:3',
    detailRatio: '1:1',
    setRatio: '1:1',
    background: '纯白 #FFFFFF 或极浅灰 #F5F5F5，只有极淡接触投影',
    composition: '主体居中占幅 75%–85%，正 3/4 或正视图，无道具无人手，边缘干净可裁切；不得出现任何文字与价签',
    copySpace: '底部留白 12%，用于后期加卖点条',
  },
  {
    id: 'lookbook',
    name: '品牌画册·官网',
    heroRatio: '3:4',
    sceneRatio: '4:3',
    detailRatio: '4:3',
    setRatio: '16:9',
    background: '低饱和硬装或纯色背景（米白、灰褐、浅水泥），大面积留白',
    composition: '产品偏一侧、留白占 30%–40%，浅景深，氛围光为主；画面不出现文字',
    copySpace: '画面上部或侧部留白 35%',
  },
  {
    id: 'scene3d',
    name: '3D 样板间·效果图',
    heroRatio: '1:1',
    sceneRatio: '16:9',
    detailRatio: '4:3',
    setRatio: '16:9',
    background: '完整硬装（地面、墙面、天花、门套、窗），建筑感透视',
    composition: '必须出现尺度参照物（门高 2.1m、层高 2.8m、通行间距 ≥80cm）；一点透视或两点透视，地平线齐腰；家具不可悬浮',
    copySpace: '右侧或底部留白 20%，用于户型与尺寸说明',
  },
  {
    id: 'store',
    name: '门店灯箱·展位',
    heroRatio: '4:3',
    sceneRatio: '16:9',
    detailRatio: '1:1',
    setRatio: '16:9',
    background: '亮底高对比或品牌色块，远看可辨',
    composition: '主体偏左、右侧留文字区；大色块、高饱和，细节不可糊；不出现促销价格字',
    copySpace: '右侧 35% 文字区',
  },
  {
    id: 'b2b',
    name: '工程·经销·招标',
    heroRatio: '1:1',
    sceneRatio: '4:3',
    detailRatio: '1:1',
    setRatio: '4:3',
    background: '浅灰或纯色背景（#F2F2F2），无软装道具',
    composition: '正视图为主、正交感、无透视畸变；比例与结构优先于氛围；不出现场景图与生活道具',
    copySpace: '四周留白 15%，用于尺寸标注与型号',
  },
  {
    id: 'social',
    name: '社媒种草图',
    heroRatio: '3:4',
    sceneRatio: '3:4',
    detailRatio: '1:1',
    setRatio: '3:4',
    background: '真实居家环境，自然光与生活痕迹（书、杯子、毛毯）',
    composition: '45° 生活视角、浅景深、可有手部或背影局部但不露正脸；不做硬广式打光',
    copySpace: '下部留白 18%，用于文案贴纸',
  },
]
