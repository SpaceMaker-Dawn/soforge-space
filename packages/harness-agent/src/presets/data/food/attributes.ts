/**
 * 1085 食品智能体：属性轴枚举（六个修饰维度）。
 *
 * 属性轴不参与分类判定，只用于把提示词写准：
 * 器皿决定尺度锚点，上桌温度决定画蒸汽还是冷凝水，份型决定堆叠高度。
 * 取值必须来自这里，避免 LLM 自造「直径 30cm 的汤碗」这类越界描述。
 */

/** 器皿：与 forms.ts 的 `vessel` 字段取值域一致（测试断言）。 */
export const FOOD_VESSELS: readonly string[] = [
  '圆白瓷盘',
  '深盘',
  '汤碗',
  '饭碗',
  '煲仔',
  '砂锅煲',
  '锅体',
  '铁板石板',
  '竹笼蒸屉',
  '木托盘木案',
  '玻璃杯',
  '马克杯',
  '冰盘',
  '小碟',
]

/** 主食材：写进提示词时只能取这里的类别，具体食材以菜品卡 ingredients 为准。 */
export const FOOD_INGREDIENTS: readonly string[] = [
  '畜肉',
  '禽肉',
  '水产海鲜',
  '蛋',
  '豆制品',
  '蔬菜菌菇',
  '谷物面食',
  '乳制品',
  '水果坚果',
  '混合拼盘',
]

export const FOOD_METHODS: readonly string[] = [
  '炒爆',
  '烧炖焖蒸',
  '煮涮',
  '烤',
  '炸煎',
  '卤酱',
  '拌与生食',
  '烘烤',
]

export const FOOD_TASTES: readonly string[] = [
  '麻辣',
  '香辣',
  '咸鲜',
  '酸甜',
  '清淡',
  '酱香',
  '孜然烧烤',
  '咖喱香草',
  '奶香甜',
]

/** 上桌温度：决定质感事件——热食出蒸汽，冰镇出冷凝水与冰晶，常温两样都不出。 */
export const FOOD_SERVING_TEMPS: readonly string[] = ['热食', '常温', '冰镇']

/** 份型：决定器皿尺度锚点与堆叠高度，防止模型把一份菜堆成小山。 */
export const FOOD_PORTIONS: readonly string[] = ['单人份', '小份半份', '分享装', '套餐组合']
