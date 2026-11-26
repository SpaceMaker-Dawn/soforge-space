# ARC-06 三主题 UI 框架设计规范

- 文档编号：ARC-06
- 状态：草案
- 版本：0.1
- 日期：2026-11-26
- 适用范围：Web、桌面端与移动端 UI 框架的主题令牌、组件皮肤及验收

【事实】本文依据源仓库提交 `1f57e8f` 的 `packages/shared/src/composables/useTheme.ts`、`design/desktop/assets/theme.css`、`apps/desktop/src/renderer/src/styles/desktop.css`，以及 2026-11-26 迁移到本仓的 `design/desktop`、`design/soforge` 设计稿整理；采集方式为源码读取、CSS 选择器检索与 WCAG 相对亮度计算。

【事实】共享注册表还包含仅用于管理端的 `business`（商务简洁）主题；本文的“三主题”特指 `ironcore`、`nexus`、`daylight`，不把 `business` 作为第四套品牌皮肤。

## 1. 设计边界与令牌分层

### 1.1 风格与明暗模式分离

| 项 | IRONCORE | NEXUS | DAYLIGHT |
| --- | --- | --- | --- |
| 主题 ID | `ironcore` | `nexus` | `daylight` |
| 中文名 | 机甲军事 | 赛博游戏 | 晨曦 |
| 支持模式 | 深色 | 深色 | 浅色 |
| 默认模式 | `dark` | `dark` | `light` |
| 主要端 | 桌面端、站点 | 桌面端、站点 | 桌面端、站点、移动设计 |

【约定】主题选择器必须使用主题 ID，禁止用 `light/dark` 代替主题 ID。`data-theme-style` 表达风格，`data-theme-mode` 与 CSS `color-scheme` 表达有效明暗模式；无效组合必须回退到该主题支持的模式。

### 1.2 三层令牌

| 层 | 命名示例 | 职责 |
| --- | --- | --- |
| 原始色 | 主题配置 `ironcore.primary` | 保存固定色值，不表达用途 |
| 语义色 | `--ui-color-primary`、`--ui-color-surface` | 表达角色，组件只消费这一层 |
| 效果与形状 | `--ui-effect-glow`、`--ui-radius-card` | 表达主题个性，不改变业务语义 |

【约定】组件、业务页面和框架覆盖层禁止直接引用原始色或写死主题色值。主题配置中的固定色值可以直接赋给语义令牌，无需为每个色值再建一层 CSS 变量；消费端只能看到语义令牌。状态色必须独立于品牌色，成功、警告、危险禁止因换肤改变含义。

### 1.3 优先级

【约定】共享主题注册表是颜色、字体、圆角和阴影的事实源；共享组件皮肤次之；静态设计稿用于补充布局与交互。设计稿与注册表不一致时，以实现注册表为准并登记偏差，禁止让两套值同时成为契约。

【事实】`design/soforge/assets/soforge.css` 的 IRONCORE 小/中/大圆角为 `3/5/8px`，注册表为 `2/4/6px`；DAYLIGHT 设计稿辅助色为紫色 `#7c5ce0`，注册表辅助色为玫瑰色 `#C2186A`。共享 UI Kit 的 IRONCORE 按钮又硬编码 `8/6/9px` 圆角与 1px 主色边框，与设计稿的 2px 工业边框不同。本文采用注册表色板与第 4.1 节目标皮肤，现有硬编码作为待收敛偏差。

【事实】`packages/theme/src/theme-styles.ts` 仍声明 `nexus/ironcore/business` 三主题且注释自称唯一色表，与 `packages/shared/src/composables/useTheme.ts` 的 `daylight` 定义不一致；2026-11-26 以 `theme-styles` 检索 TypeScript、Vue 与 CSS 文件未发现 import 引用。

【约定】通用框架必须只选择一个运行时主题注册表，禁止同时导入两个 `themeStyles`。现有 PWA 的 `usePwaTheme` 只支持 NEXUS/IRONCORE；本文的三主题移动设计是目标规范，不代表现有 PWA 已实现 DAYLIGHT。

## 2. 色彩令牌

### 2.1 三套原始色板

下表色值来自共享注册表，字母统一按大写展示，不改变色值。

| 角色 | IRONCORE | NEXUS | DAYLIGHT |
| --- | --- | --- | --- |
| `primary` | `#F0A030` | `#00F0FF` | `#0E7490` |
| `primary-light` | `#F5BE6A` | `#66F7FF` | `#22A6C3` |
| `primary-dark` | `#C07820` | `#00B8C5` | `#0B5C73` |
| `primary-foreground` | `#1A1A1A` | `#0A0A14` | `#FFFFFF` |
| `secondary` | `#4ECDC4` | `#FF2D95` | `#C2186A` |
| `secondary-light` | `#7EE0D9` | `#FF6BB0` | `#E45C99` |
| `secondary-dark` | `#2EA69E` | `#CC0070` | `#9C1154` |
| `secondary-foreground` | `#1A1A1A` | `#FFFFFF` | `#FFFFFF` |
| `background` | `#1A1A1A` | `#0A0A14` | `#F4F7FA` |
| `foreground` | `#D4D0C8` | `#E0E0FF` | `#17202B` |
| `card` / `popover` | `#2A2A2A` / `#303030` | `#12121F` / `#16162A` | `#FFFFFF` / `#FFFFFF` |
| `muted` | `#5A564E` | `#555588` | `#E7EDF4` |
| `muted-foreground` | `#8A8478` | `#8888BB` | `#5B6B7C` |
| `border` | `#444040` | `#2A2A55` | `#D8E1EB` |
| `input` | `#333030` | `#1A1A30` | `#FFFFFF` |
| `ring` | `#F0A030` | `#00F0FF` | `#0E7490` |
| `bg-surface` / `bg-elevated` | `#242424` / `#2A2A2A` | `#16162A` / `#1A1A30` | `#FFFFFF` / `#F8FAFC` |
| `success` | `#27AE60` | `#22C55E` | `#15803D` |
| `warning` | `#F39C12` | `#F59E0B` | `#B45309` |
| `danger` | `#C0392B` | `#EF4444` | `#DC2626` |

### 2.2 语义色使用约束

| 语义令牌 | 来源 | 用途 |
| --- | --- | --- |
| `--ui-color-primary` | `primary` | 主按钮、选中态、链接、关键进度 |
| `--ui-color-on-primary` | `primary-foreground` | 主按钮文字与图标 |
| `--ui-color-secondary` | `secondary` | 创作、辅助操作、第二强调层级 |
| `--ui-color-bg-page` | `background` | 应用页面底色 |
| `--ui-color-bg-surface` | `card` | 卡片、面板、表格容器 |
| `--ui-color-bg-elevated` | `bg-elevated` | 悬浮层、提升表面、菜单分组 |
| `--ui-color-bg-popover` | `popover` | 下拉、提示、弹出内容 |
| `--ui-color-bg-input` | `input` | 输入、选择、搜索控件 |
| `--ui-color-bg-muted` | `muted` | 禁用轨道、弱分区、占位块 |
| `--ui-color-text` | `foreground` | 正文与主要标题 |
| `--ui-color-text-secondary` | 见第 6.1 节 | 次级说明、标签、占位文字 |
| `--ui-color-border` | `border` | 分隔线、控件边框、卡片描边 |
| `--ui-color-focus` | `ring` | 键盘焦点环 |
| `--ui-color-success/warning/danger` | 同名状态色 | 状态、校验、消息、风险操作 |

【约定】`muted` 是弱背景色，不是小字颜色。`primary-light` 与 `secondary-light` 只用于渐变、悬停背景或装饰；未通过目标背景对比度检查前，禁止用作正文文字色。

【约定】品牌主色只能承载一个主要动作层级。危险操作使用 `danger`，禁止复用品牌主色；警告与成功必须同时提供文字或图标，禁止只靠颜色区分。

### 2.3 通用框架扩展令牌

【约定】现有项目未定义禁用、信息色和透明叠层，UI 框架必须补充下表语义令牌。这些是框架扩展，不冒充项目既有色板。

| 令牌 | 派生方式 |
| --- | --- |
| `--ui-color-text-tertiary` | IRONCORE 使用 `#8A8478`，其余主题使用 `muted-foreground` |
| `--ui-color-primary-hover` | `primary-dark`，DAYLIGHT 可用 `primary` |
| `--ui-color-primary-active` | `primary-dark` |
| `--ui-color-hover-overlay` | 当前文字色 5%～8% 透明叠层 |
| `--ui-color-pressed-overlay` | 当前文字色 10%～12% 透明叠层 |
| `--ui-color-disabled-bg` | `muted` 与 `surface` 的混合色 |
| `--ui-color-disabled-text` | `text-secondary` 与 `surface` 的混合色，对比度可低于 4.5:1 |
| `--ui-color-info` | 默认 `primary`；若需独立信息语义，使用蓝色并通过对比度检查 |
| `--ui-color-overlay` | 深色主题使用黑 55%～65%；DAYLIGHT 使用墨色 35%～45% |
| `--ui-color-on-overlay` | 固定白色，不随主题切换 |

## 3. 形状、字体与视觉效果

### 3.1 形状与效果令牌

| 令牌 | IRONCORE | NEXUS | DAYLIGHT |
| --- | --- | --- | --- |
| `radius-control` | `4px` | `6px` | `8px` |
| `radius-card` | `6px` | `10px` | `10px` |
| `radius-dialog` | `10px` | `16px` | `14px` |
| `radius-small` | `2px` | `2px` | `4px` |
| `card-border-width` | `2px` | `1px` | `1px` |
| `card-shadow` | `inset 0 2px 8px rgba(0,0,0,.4)` | `none` | `0 1px 2px rgba(15,23,42,.06)` |
| `card-hover-shadow` | 内阴影 + `0 0 12px rgba(240,160,48,.15)` | `0 0 15px rgba(0,240,255,.12)` | `0 6px 20px rgba(15,23,42,.10)` |
| `primary-glow` | `rgba(240,160,48,.25)` | `rgba(0,240,255,.25)` | `rgba(14,116,144,.12)` |
| `button-shadow` | 工业凸起，见第 4.1 节 | `0 0 10px rgba(0,240,255,.2)` | `0 1px 2px rgba(15,23,42,.12)` |
| `button-hover-shadow` | 内高光 + 主色外发光 | 双层主色外发光 | `0 6px 16px rgba(14,116,144,.18)` |
| `背景纹理` | 低对比网格，可选水印 | 扫描线 + 网格 | 无 |
| `角部装饰` | 铆钉 | HUD 边角括号 | 无 |
| `Logo 字距` | `3px` | `2px` | `1px` |
| `Logo 文字阴影` | 琥珀微光 | 青色双层微光 | 无 |

【约定】纹理与装饰必须低于正文层级，使用 `pointer-events: none`，透明度可以控制在 1%～4%。禁止把扫描线、铆钉、危险条纹应用到输入文字、表格数据或高频操作按钮上。

### 3.2 字体

| 角色 | IRONCORE | NEXUS | DAYLIGHT |
| --- | --- | --- | --- |
| 展示字体 | `Rajdhani, Oswald, Impact, sans-serif` | `Orbitron, Rajdhani, monospace` | `Rajdhani, HarmonyOS Sans SC, sans-serif` |
| 正文字体 | `HarmonyOS Sans SC, Noto Sans SC, Rajdhani, Segoe UI, sans-serif` | `HarmonyOS Sans SC, Rajdhani, Share Tech Mono, Segoe UI, sans-serif` | `HarmonyOS Sans SC, Noto Sans SC, PingFang SC, Microsoft YaHei, system-ui, sans-serif` |
| 数字/代码 | 等宽字体 | `Share Tech Mono, Cascadia Code, ui-monospace` | 等宽字体 |

【约定】中文正文、表单、表格和长文本必须使用正文字体；展示字体只用于 Logo、数字看板、短标题和品牌区域。字体加载失败时保留系统无衬线回退，禁止阻塞首屏。

【事实】共享 `packages/theme/src/ui-kit.css` 的桌面默认按钮高 34px、左右内边距 16px、字号 12.5px、字重 600、图标间距 6px；小/大按钮为 28/40px。表单控件高 34px、字号 12.5px、标签与提示 11px；表头 11px、单元格 12.5px。

【约定】通用 UI 框架必须保留这套桌面紧凑密度：默认控件 34px，小/大控件 28/40px，默认按钮与输入字号 12.5px。展示页可以使用 14px～24px 的营销字号，但禁止反向改变表单、表格与工具栏密度。

【约定】移动端正文必须不低于 14px，触控目标必须不小于 44×44px。移动设计稿中的 48px 主按钮适用于页面主操作，不替代桌面 34px 控件基线。

## 4. 三套 UI 风格与组件规范

### 4.1 IRONCORE 机甲军事

【约定】IRONCORE 必须呈现“低圆角、厚边框、金属层次”：卡片使用 2px 描边与内阴影，按钮使用纵向金属渐变、深色 2px 底边和轻内高光，导航选中态使用主色底线。

| 元素 | 规范 |
| --- | --- |
| 主按钮 | `primary-light → primary` 纵向渐变，2px `primary-dark` 边框，深色投影 + 顶部内高光 |
| 次按钮 | `bg-elevated → bg-surface` 纵向渐变，2px `border`，悬停边框转 `primary` |
| 卡片 | 2px `border`，小圆角，默认内阴影；悬停增加低强度琥珀外光 |
| 输入/选择 | 2px 边框、紧凑高度、轻纵向渐变；焦点使用主色环 |
| 导航/Tab | 激活态主色文字 + 2px 底部线，不使用整块霓虹填充 |
| 装饰 | 可选 10px 铆钉、低对比网格、4px 顶部危险条纹、3% 水印 |

【约定】IRONCORE 的“厚”必须来自边框、层次与材质，不通过放大字号和提高饱和度实现。危险条纹只用于品牌页或全局顶栏，禁止用于错误提示。

### 4.2 NEXUS 赛博游戏

【约定】NEXUS 必须呈现“暗底、青粉双色、清晰发光边界”：主色承担同步、连接与当前状态，辅助色承担创作和第二强调；阴影以外发光为主，卡片默认无投影。

| 元素 | 规范 |
| --- | --- |
| 主按钮 | `primary → primary-dark` 135° 渐变，中等圆角，低强度青色外光 |
| 次按钮 | 透明底、1px 主色描边；悬停使用 10% 主色透明底 |
| 卡片 | 1px 边框、默认无阴影；悬停边框转主色并出现青色外光 |
| 输入/选择 | 暗色填充、1px 边框；焦点环与主色微光 |
| 导航/Tab | 激活态主色描边 + 10% 主色底 + 微光，不使用 IRONCORE 底线 |
| 装饰 | 可选 14px HUD 边角、CRT 扫描线、40px 网格；装饰不遮挡内容 |

【约定】NEXUS 发光必须克制：默认状态不使用强光，焦点与选中态优先；文本禁止添加大面积模糊阴影。青粉双色同屏时，主色面积必须高于辅助色。

### 4.3 DAYLIGHT 晨曦

【约定】DAYLIGHT 必须呈现“纸面浅底、墨青主色、柔和 elevation”：以白色卡片和低对比边框分层，不使用霓虹、铆钉、扫描线或文字阴影。

| 元素 | 规范 |
| --- | --- |
| 主按钮 | 纯 `primary` 或 `primary → primary-dark` 轻渐变，白字，柔和投影 |
| 次按钮 | 白底、1px `border`，悬停 5%～8% 主色或文字色叠层 |
| 卡片 | 1px 边框、8px～10px 圆角、轻短阴影；悬停扩大并加深阴影 |
| 输入/选择 | 白底、1px 边框；焦点使用墨青环，不使用发光纹理 |
| 导航/Tab | 主色文字 + 轻主色底或底线，禁止高饱和发光描边 |
| 装饰 | 仅保留留白、边框、轻阴影与状态圆点 |

【约定】DAYLIGHT 通过明度、间距与阴影层级表达状态，禁止用透明度和粗描边替代清晰边界。主色文字或图标在白底上必须达到 4.5:1。

### 4.4 组件基线

【事实】共享 UI Kit 的弹层遮罩为黑 62% + 2px 模糊，IRONCORE 遮罩为黑 72%；面板最大高度 `min(86vh, 900px)`，头部/主体/尾部内边距分别为 `16px 20px 12px`、`18px 20px`、`12px 20px 16px`。按钮与控件的禁用态通常使用 `opacity: .55`，可交互元素使用 2px 焦点环与 2px 外间距。

| 场景 | 共享桌面基线 | 通用框架处理 |
| --- | --- | --- |
| 默认按钮 | 34px 高、16px 水平内边距、12.5px/600 | 保留密度，主题只改皮肤 |
| 小/大按钮 | 28/40px 高 | 用于工具栏与页面主操作 |
| 输入/选择 | 34px 高、10px 水平内边距、12.5px 文字 | 焦点归控件容器，禁止内外双环 |
| 表单标签/提示 | 11px，标签字距 .08em | 提示文字必须通过对比度检查 |
| 表格 | 表头 `10px 16px`、11px；单元格 `12px 16px`、12.5px | 表头吸顶，滚动限制在表格容器 |
| 弹层 | 遮罩 62%、面板最高 86vh、头体尾分区 | 主题可调整遮罩与阴影，不改变焦点行为 |
| 禁用 | 现有组件多为 `.55` 透明度 | 框架补充禁用令牌；禁止只靠透明度表达所有错误状态 |
| 动效 | 颜色/阴影 160ms～180ms；NEXUS/IRONCORE 按钮有流光 | 减少动态时关闭流光、脉冲与位移 |

| 组件 | 三主题共同基线 | 主题差异落点 |
| --- | --- | --- |
| Button | 主/次/危险/文字四级；加载时保留宽度；禁用态禁止触发 | 渐变、描边宽度、阴影、圆角 |
| Input / Select / Textarea | 标签外置；错误信息常驻；焦点环可见；键盘可完成 | 背景渐变、边框宽度、焦点发光 |
| Card / Panel | 标题、内容、操作区分层；整卡可点击时仅一层可访问焦点 | 内阴影、HUD、铆钉、悬停投影 |
| Tabs / Menu | 当前项同时有颜色与形状/图标状态；支持横向滚动 | NEXUS 描边底、IRONCORE 底线、DAYLIGHT 轻底 |
| Table | 表头 12px～13px；行高稳定；悬浮行用浮层色；空态独立 | 行分隔线、表头背景、密度 |
| Dialog / Drawer | 遮罩锁滚动；Esc 关闭；焦点进入并归还；标题可访问 | 圆角、阴影、边框、遮罩透明度 |
| Message / Notification | 图标 + 文本；成功/警告/危险状态色固定；支持关闭 | 状态色旁可带主题微光，不改变语义 |
| Tag / Badge | 文本标签优先；颜色只作辅助；危险操作不自动使用标签色 | 圆角与弱底色透明度 |
| Progress | 数值与轨道对比清晰；不确定态使用动画；支持减少动态 | 发光只用于 NEXUS，IRONCORE 用金属轨道 |
| Switch / Checkbox / Radio | 选中与未选中均有边界；键盘焦点可见；触控 44px | 轨道形状、选中色、焦点光 |
| Pagination | 当前页同时有主色底与粗体/形状；禁用态禁止聚焦 | 圆角、边框、选中态阴影 |
| Tooltip / Popover | 延迟出现；可悬停；边缘碰撞处理；不承载唯一关键信息 | 浮层色、边框、阴影、最大宽度 |
| Empty / Skeleton / Loading | 保持布局稳定；文本说明下一步；减少动态时停止闪烁 | 扫描线或微光禁止干扰占位内容 |
| Mobile BottomNav | 3～5 个一级入口；当前项图标 + 文本；安全区留白 | 选中态用主色轻底，不使用桌面粗边框 |

### 4.5 交互状态

| 状态 | 必须表现 |
| --- | --- |
| Default | 使用语义背景、文字与边框 |
| Hover | 边框或叠加层变化；移动端可省略纯悬停装饰 |
| Active / Pressed | 更深一档颜色或 10% 叠层；禁止只改变阴影 |
| Focus-visible | 2px `focus` 焦点环 + 2px 外间距；不被裁切 |
| Disabled | 降低背景/文字对比并移除阴影；`aria-disabled` 或原生 `disabled` |
| Loading | 保留原尺寸、显示进度/加载语义、阻止重复提交 |
| Error | 危险色边框 + 文字错误信息 + `aria-invalid`；错误信息关联控件 |
| Selected | 主色 + 第二视觉线索，如边框、图标、字重或位置线 |

【约定】所有交互状态切换必须在 120ms～200ms 内完成；禁止对布局属性做高频动画。`prefers-reduced-motion: reduce` 或用户关闭动画时，必须停止扫描线、流光、脉冲和位移，只保留即时状态变化。

## 5. 通用 UI 框架落地

### 5.1 语义令牌骨架

【约定】框架入口先声明语义契约，再按主题覆盖。以下片段给出 IRONCORE 默认值与 NEXUS、DAYLIGHT 的完整语义覆盖，可直接作为令牌入口骨架；纹理与装饰组件另行实现。派生令牌统一放在默认块中，并随当前主题的语义色重新计算。

```css
:root {
  color-scheme: dark;
  --ui-color-primary: #F0A030;
  --ui-color-primary-hover: #C07820;
  --ui-color-primary-active: #C07820;
  --ui-color-on-primary: #1A1A1A;
  --ui-color-secondary: #4ECDC4;
  --ui-color-on-secondary: #1A1A1A;
  --ui-color-bg-page: #1A1A1A;
  --ui-color-bg-surface: #2A2A2A;
  --ui-color-bg-elevated: #2A2A2A;
  --ui-color-bg-popover: #303030;
  --ui-color-bg-input: #333030;
  --ui-color-bg-muted: #5A564E;
  --ui-color-text: #D4D0C8;
  --ui-color-text-secondary: #A39B8B;
  --ui-color-text-tertiary: #8A8478;
  --ui-color-border: #444040;
  --ui-color-focus: #F0A030;
  --ui-color-success: #27AE60;
  --ui-color-warning: #F39C12;
  --ui-color-danger: #C0392B;
  --ui-color-info: #F0A030;
  --ui-color-overlay: rgb(10 10 10 / 72%);
  --ui-color-on-overlay: #FFFFFF;
  --ui-radius-control: 4px;
  --ui-radius-card: 6px;
  --ui-radius-dialog: 10px;
  --ui-radius-small: 2px;
  --ui-border-width-control: 2px;
  --ui-border-width-card: 2px;
  --ui-shadow-card: inset 0 2px 8px rgb(0 0 0 / 40%);
  --ui-shadow-card-hover: inset 0 2px 8px rgb(0 0 0 / 40%), 0 0 12px rgb(240 160 48 / 15%);
  --ui-shadow-button: 0 2px 6px rgb(0 0 0 / 45%), inset 0 1px 0 rgb(255 255 255 / 22%);
  --ui-shadow-button-hover: 0 4px 12px rgb(0 0 0 / 50%), inset 0 1px 0 rgb(255 255 255 / 20%), 0 0 22px rgb(240 160 48 / 30%);
  --ui-font-body: "HarmonyOS Sans SC", "Noto Sans SC", "Rajdhani", "Segoe UI", sans-serif;
  --ui-font-display: "Rajdhani", "Oswald", "Impact", sans-serif;
  --ui-decoration: rivet;
  --ui-color-hover-overlay: color-mix(in srgb, var(--ui-color-text) 6%, transparent);
  --ui-color-pressed-overlay: color-mix(in srgb, var(--ui-color-text) 10%, transparent);
  --ui-color-disabled-bg: color-mix(in srgb, var(--ui-color-bg-muted) 45%, var(--ui-color-bg-surface));
  --ui-color-disabled-text: color-mix(in srgb, var(--ui-color-text-secondary) 55%, var(--ui-color-bg-surface));
  --ui-focus-ring: 0 0 0 2px var(--ui-color-bg-page), 0 0 0 4px var(--ui-color-focus);
}

html[data-theme-style="nexus"] {
  color-scheme: dark;
  --ui-color-primary: #00F0FF;
  --ui-color-primary-hover: #00B8C5;
  --ui-color-primary-active: #00B8C5;
  --ui-color-on-primary: #0A0A14;
  --ui-color-secondary: #FF2D95;
  --ui-color-on-secondary: #FFFFFF;
  --ui-color-bg-page: #0A0A14;
  --ui-color-bg-surface: #12121F;
  --ui-color-bg-elevated: #1A1A30;
  --ui-color-bg-popover: #16162A;
  --ui-color-bg-input: #1A1A30;
  --ui-color-bg-muted: #555588;
  --ui-color-text: #E0E0FF;
  --ui-color-text-secondary: #8888BB;
  --ui-color-text-tertiary: #8888BB;
  --ui-color-border: #2A2A55;
  --ui-color-focus: #00F0FF;
  --ui-color-success: #22C55E;
  --ui-color-warning: #F59E0B;
  --ui-color-danger: #EF4444;
  --ui-color-info: #00F0FF;
  --ui-color-overlay: rgb(0 0 0 / 62%);
  --ui-radius-control: 6px;
  --ui-radius-card: 10px;
  --ui-radius-dialog: 16px;
  --ui-radius-small: 2px;
  --ui-border-width-control: 1px;
  --ui-border-width-card: 1px;
  --ui-shadow-card: none;
  --ui-shadow-card-hover: 0 0 15px rgb(0 240 255 / 12%);
  --ui-shadow-button: 0 0 10px rgb(0 240 255 / 20%);
  --ui-shadow-button-hover: 0 0 20px rgb(0 240 255 / 35%), 0 0 40px rgb(0 240 255 / 10%);
  --ui-font-body: "HarmonyOS Sans SC", "Rajdhani", "Share Tech Mono", "Segoe UI", sans-serif;
  --ui-font-display: "Orbitron", "Rajdhani", monospace;
  --ui-decoration: hud;
  --ui-focus-ring: 0 0 0 2px var(--ui-color-bg-page), 0 0 0 4px var(--ui-color-focus), 0 0 12px rgb(0 240 255 / 25%);
}

html[data-theme-style="daylight"] {
  color-scheme: light;
  --ui-color-primary: #0E7490;
  --ui-color-primary-hover: #0B5C73;
  --ui-color-primary-active: #0B5C73;
  --ui-color-on-primary: #FFFFFF;
  --ui-color-secondary: #C2186A;
  --ui-color-on-secondary: #FFFFFF;
  --ui-color-bg-page: #F4F7FA;
  --ui-color-bg-surface: #FFFFFF;
  --ui-color-bg-elevated: #F8FAFC;
  --ui-color-bg-popover: #FFFFFF;
  --ui-color-bg-input: #FFFFFF;
  --ui-color-bg-muted: #E7EDF4;
  --ui-color-text: #17202B;
  --ui-color-text-secondary: #5B6B7C;
  --ui-color-text-tertiary: #5B6B7C;
  --ui-color-border: #D8E1EB;
  --ui-color-focus: #0E7490;
  --ui-color-success: #15803D;
  --ui-color-warning: #B45309;
  --ui-color-danger: #DC2626;
  --ui-color-info: #0E7490;
  --ui-color-overlay: rgb(23 32 43 / 40%);
  --ui-radius-control: 8px;
  --ui-radius-card: 10px;
  --ui-radius-dialog: 14px;
  --ui-radius-small: 4px;
  --ui-border-width-control: 1px;
  --ui-border-width-card: 1px;
  --ui-shadow-card: 0 1px 2px rgb(15 23 42 / 6%);
  --ui-shadow-card-hover: 0 6px 20px rgb(15 23 42 / 10%);
  --ui-shadow-button: 0 1px 2px rgb(15 23 42 / 12%);
  --ui-shadow-button-hover: 0 6px 16px rgb(14 116 144 / 18%);
  --ui-font-body: "HarmonyOS Sans SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  --ui-font-display: "Rajdhani", "HarmonyOS Sans SC", sans-serif;
  --ui-decoration: none;
}
```

【约定】切换主题时只改变量或根属性，禁止重建组件树。首屏脚本必须在应用挂载前写入已保存主题，避免深色闪烁；无存储时使用应用入口声明的默认主题。

### 5.2 Element Plus 映射

Element Plus 仅作为映射示例。应用业务代码仍只使用 `--ui-*`，框架变量桥接集中在单一入口文件。

| 语义令牌 | Element Plus 变量 | 说明 |
| --- | --- | --- |
| 主色 | `--el-color-primary` | 直接映射 |
| 主色浅/深派生 | `--el-color-primary-light-3/5/8` | 由框架按色阶生成，不替代语义悬停令牌 |
| 主色文字 | `--el-color-primary` | 仅用于通过对比度检查的场景 |
| 成功/警告/危险/信息 | `--el-color-success/warning/danger/info` | 状态色保持三主题一致或按主题色板映射 |
| 页面/容器/浮层背景 | `--el-bg-color-page`、`--el-bg-color`、`--el-bg-color-overlay` | 分别映射 page、surface 与 popover |
| 提升背景与弱填充 | `--el-fill-color/light/dark` | 分别映射 muted、hover-overlay 与 disabled-bg；elevated 供自定义菜单与面板使用 |
| 文字层级 | `--el-text-color-primary/regular/secondary/placeholder` | primary 映射 text，regular 映射 text，secondary 映射 text-secondary，placeholder 映射 text-tertiary |
| 边框与填充 | `--el-border-color/light/darker/lighter`、`--el-fill-color/light` | 用于边框、hover 与禁用层 |
| 圆角 | `--el-border-radius-base/small` | 分别映射 control 与 small；卡片可单独覆盖 |
| 焦点 | 组件级 `box-shadow` | 使用统一 `--ui-focus-ring`，不依赖框架默认色阶 |
| 字体 | `--el-font-family` | 映射正文字体；展示字体只覆盖品牌节点 |
| 禁用 | `--el-disabled-bg-color/text-color/border-color` | 映射扩展令牌，不直接使用 `muted` 当文字 |
| 遮罩 | `--el-mask-color` | 映射 overlay；弹层文字固定白色 |

| 风险 | 处理 |
| --- | --- |
| `secondary` 没有 Element Plus 完全等价语义 | 保留应用语义令牌，禁止强行映射为 `info` |
| RGB 通道格式不一致 | Tailwind 使用空格分隔，`.sf-site` 使用逗号；桥接前统一格式 |
| Teleport 到 `body` 后丢失 `.sf-site` 作用域 | 根变量放 `:root`，或给弹层显式保留主题作用域类 |
| 组件内部硬编码圆角 | 逐组件审计；胶囊标签与开关保留胶囊，普通控件使用语义圆角 |
| 行内 `--brand-*` 与属性选择器同时覆盖 | 指定单一写入方，禁止两套运行时主题源并行 |
| 框架色阶与语义悬停色不同 | 颜色变量与交互状态变量分开，悬停/按下显式映射 |

```css
:root {
  --el-color-primary: var(--ui-color-primary);
  --el-color-success: var(--ui-color-success);
  --el-color-warning: var(--ui-color-warning);
  --el-color-danger: var(--ui-color-danger);
  --el-bg-color-page: var(--ui-color-bg-page);
  --el-bg-color: var(--ui-color-bg-surface);
  --el-bg-color-overlay: var(--ui-color-bg-popover);
  --el-fill-color: var(--ui-color-bg-muted);
  --el-fill-color-light: var(--ui-color-hover-overlay);
  --el-fill-color-dark: var(--ui-color-disabled-bg);
  --el-text-color-primary: var(--ui-color-text);
  --el-text-color-regular: var(--ui-color-text);
  --el-text-color-secondary: var(--ui-color-text-secondary);
  --el-text-color-placeholder: var(--ui-color-text-tertiary);
  --el-border-color: var(--ui-color-border);
  --el-border-radius-base: var(--ui-radius-control);
  --el-font-family: var(--ui-font-body);
}

.el-button:focus-visible,
.el-input__wrapper.is-focus,
.el-select__wrapper.is-focused {
  box-shadow: var(--ui-focus-ring);
}

.el-card {
  border-width: var(--ui-border-width-card);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}
```

【约定】框架升级后必须重新核对变量名与内部 DOM；桥接层禁止依赖未公开的组件结构。Dialog、Select、DatePicker、Table、Message 等 Teleport 节点必须仍能继承根主题变量。

### 5.3 其他框架

【约定】Ant Design、Arco、MUI、Tailwind UI 等框架遵循同一路径：原始色入主题配置，语义色入组件消费层，效果令牌入皮肤层。CSS-in-JS 方案必须支持根属性切换与运行时变量更新，禁止把主题色编译进禁止切换的组件常量。

## 6. 可访问性与响应式

### 6.1 对比度基线与修正

【事实】使用 WCAG 2.x 相对亮度公式，对共享注册表色值计算，得到下表结果；采集脚本遍历 `foreground/background`、`muted-foreground/card`、`primary/card`、`primary-foreground/primary` 四组颜色。

| 主题 | 正文/页面 | 原始次级文字/卡片 | 主色/卡片 | 主按钮文字/主色 |
| --- | --- | --- | --- | --- |
| IRONCORE | 11.32:1 | **3.86:1** | 6.68:1 | 8.10:1 |
| NEXUS | 15.26:1 | 5.55:1 | 13.17:1 | 13.98:1 |
| DAYLIGHT | 15.28:1 | 5.47:1 | 5.36:1 | 5.36:1 |

【事实】IRONCORE 原始 `muted-foreground` 色 `#8A8478` 在卡片 `#2A2A2A` 上未达到普通文字 4.5:1；设计稿使用的 `#A39B8B` 在同一卡片上的对比度为 5.21:1。

【约定】通用框架在 IRONCORE 中必须把 `#A39B8B` 作为 `text-secondary`，把 `#8A8478` 降级为仅用于装饰或大字号强调的 `text-tertiary`。该修正是框架可访问性扩展，不回写历史色板事实。

【约定】普通文字、图标与控件边界必须达到 4.5:1；大号文字与非关键装饰边界禁止低于 3:1。渐变按钮必须同时检查渐变起点与终点的最差对比度，禁止只测中间色。

### 6.2 响应式与触控

| 场景 | 规范 |
| --- | --- |
| ≥1200px | 桌面密度，表格可显示完整列 |
| 768px～1199px | 收起次要导航，保留搜索与主操作 |
| <768px | 单列内容，底部导航或抽屉导航，卡片全宽 |
| 触控端 | 目标 ≥44px，相邻目标间距 ≥8px，底部避开安全区 |
| 长文本 | 使用 `overflow-wrap: anywhere`，禁止固定宽度撑破页面 |
| 浮层 | 小屏使用全宽抽屉或底部面板，保留关闭按钮与焦点陷阱 |

【约定】390px 宽度下页面、卡片、表格和设计标注均禁止产生横向溢出；复杂表格必须改为卡片列表或独立滚动容器，禁止让整个页面横向滚动。

## 7. 验收与交付

【约定】主题系统交付必须同时提供令牌文件、语义映射、主题切换逻辑、组件皮肤与三主题截图。只换颜色而未同步圆角、边框、阴影、字体和装饰，不构成完整主题。

| 编号 | 验收项 | 通过判据 |
| --- | --- | --- |
| AC-01 | 色板一致性 | 三主题原始色与第 2.1 节逐项一致，或登记经确认偏差 |
| AC-02 | 语义隔离 | 业务组件无硬编码主题色，只消费 `--ui-*` |
| AC-03 | 主题完整性 | 三套主题均覆盖按钮、表单、卡片、导航、表格、浮层与状态组件 |
| AC-04 | 状态闭环 | 默认、悬停、按下、焦点、禁用、加载、错误、选中状态可复现 |
| AC-05 | 对比度 | 第 6.1 节文字与主按钮组合通过；新增组合逐项计算 |
| AC-06 | 键盘操作 | Tab 顺序合理，焦点环可见，弹层 Esc 关闭并归还焦点 |
| AC-07 | 主题切换 | 刷新、前进后退、直接打开子路由后主题与模式不丢失、不闪烁 |
| AC-08 | 框架桥接 | Teleport 弹层与动态创建组件继承主题变量，升级后变量仍有效 |
| AC-09 | 响应式 | 390px 与桌面宽度无页面横向溢出，触控目标满足尺寸要求 |
| AC-10 | 动态偏好 | 系统减少动态或用户关闭动画后，扫描线、流光、脉冲与位移停止 |
| AC-11 | 视觉回归 | 三主题关键页面截图有基线，差异经人工确认 |
| AC-12 | 浏览器检查 | 关键页面无未捕获异常、失败请求或主题切换闪烁 |

【约定】视觉回归至少覆盖登录页、列表页、表单页、详情页、弹层页和移动端主导航；每页在三主题下检查默认、焦点、禁用和错误状态。静态检查、类型检查与浏览器实测必须分别报告，禁止相互替代。

## 8. 例外与变更

【约定】新增第四套品牌主题必须独立定义色板、支持模式、效果与装饰，禁止通过给 DAYLIGHT 加深色蒙层模拟。删除或改变语义令牌含义必须评估所有消费方并同批更新设计稿、框架桥接与组件测试。

【约定】业务页面若需关闭纹理或装饰，只能覆盖效果令牌，禁止改变色彩语义。组件局部例外必须注明原因、作用域与验收证据，禁止用全局 `!important` 掩盖主题冲突。
