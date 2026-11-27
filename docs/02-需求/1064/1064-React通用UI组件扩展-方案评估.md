# 1064 React通用UI组件扩展 — 方案评估

- 文档编号：1064
- 状态：已确认
- 版本：0.1
- 日期：2026-11-27
- 适用范围：13 个新增组件族与 Tag、Empty、Table 增强的实现方案取舍
- 关联文档：[1064 React通用UI组件扩展 — 需求清单](1064-React通用UI组件扩展-需求清单.md)、[1064 React通用UI组件扩展 — 实施方案](1064-React通用UI组件扩展-实施方案.md)、[1064 React通用UI组件扩展 — 方案验收](1064-React通用UI组件扩展-方案验收.md)、[1064 React通用UI组件扩展 — 前端对接文档](1064-React通用UI组件扩展-前端对接文档.md)、[ARC-06 三主题 UI 框架设计规范](../../04-架构全景/ARC-06-三主题UI框架设计规范.md)

## 1. 要解决的问题

【事实】当前 React 库覆盖基础表单、导航、反馈和数据展示，但缺少常规 UI 框架中的多级菜单、面包屑、就地确认、头像、徽标、单选、描述列表、折叠、时间线、分隔线、间距、结果页和分段控件；采集方式为入口导出与组件目录核对。

【约定】方案必须满足 [1064 React通用UI组件扩展 — 需求清单](1064-React通用UI组件扩展-需求清单.md) 的 R-01–R-22，不能只增加 DOM 包装而忽略受控模型、键盘、焦点、主题和失败恢复。

## 2. 现状与约束

| 约束 | 证据 | 对方案的影响 |
| --- | --- | --- |
| 现有包已有稳定 `Ui*` 导出与类型命名 | `src/index.ts:4-55` | 新组件使用 named export + `UiXxxProps`，保留 default export 惯例 |
| 受控判定以 `value !== undefined` 为准 | `src/utils.ts:15-45` | 可空值组件必须允许显式 `null`，不能用真值判断 |
| 浮层已使用 Portal 与 Floating UI | `UiDropdown.tsx:94-101,280-334`、`UiModal.tsx:89-167` | Menu 子菜单与 Popconfirm 复用同一依赖，不新增运行时包 |
| 模态与非模态焦点行为不同 | `src/overlay.ts:131-184`、`UiDropdown.tsx:116-128,199-220` | Popconfirm 不使用模态滚动锁和焦点陷阱，但必须支持 Escape 与焦点归还 |
| 三主题只允许语义令牌 | ARC-06 第 1.2、2.2、4.4 节 | Avatar、Badge、Timeline 等只接受语义 tone，不接受任意原始色 |
| 桌面紧凑、触控放大 | ARC-06 第 3.2、6.2 节 | 新增控件沿用 34/28/40px，并在 coarse pointer 下保证主要目标 44px |
| Table 已具备吸顶与容器内滚动 | `UiTable.tsx:48-83,153-255`、`styles.css:1263-1385` | 增强必须保留现有滚动容器和 `aria-sort`，不能改成页面级滚动 |
| 包检查清单硬编码运行时导出 | `scripts/check-package.mjs:54-90` | 新组件必须同批进入清单，避免“源码已导出但发布门禁不知道” |
| 本 checkout 缺少部分规范文档 | `docs/` 枚举与读取结果 | 以现存 ARC-06、1063 和技能规范为基线，偏差写入文档 |

## 3. 候选方案

| 方案 | 一致性 | 可访问性 | 实现代价 | 发布影响 | 结论 |
| --- | --- | --- | --- | --- | --- |
| A. 为每个组件写最小静态 DOM，键盘与状态后续补 | 中 | 低 | 低 | 容易形成不可用 API 和返工 | 不推荐 |
| B. 按现有契约实现完整组件族，集中样式与测试，同步 Playground 和包检查 | 高 | 高 | 中高 | 新增导出清晰，包体积可控 | 推荐 |
| C. 引入成熟第三方 UI 库并做主题桥接 | 中 | 高 | 中 | 运行时依赖和主题覆盖面显著扩大 | 不推荐 |

## 4. 推荐与取舍

| 决策 | 选择 | 理由 | 代价 |
| --- | --- | --- | --- |
| D-01 | 13 个组件族拆为 14 个运行时组件，Radio 族包含 Radio 与 RadioGroup | 与 Checkbox/CheckboxGroup 既有模式一致，独立单选也可复用 | 入口和包检查增加两个 Radio 名 |
| D-02 | Menu 使用递归 `items`，提供 `mode=inline|vertical|horizontal`、受控展开与选中 | 覆盖侧栏、内嵌导航和顶部导航，不与平面 UiDropdown 混用 | 递归键盘与子菜单定位需要单独测试 |
| D-03 | Breadcrumb 使用 `nav/ol/li`，链接优先使用原生 `a`，当前项使用 `aria-current` | 导航语义直接，键盘行为由原生元素提供 | 自动折叠不在本批实现 |
| D-04 | Popconfirm 使用触发器克隆 + Portal + Floating UI，不使用 `useOverlay` | 它是非模态气泡，不应锁滚动或 trapping Tab | Escape、外部点击、焦点归还与异步防重需自行实现 |
| D-05 | Avatar/Badge/Timeline/Result 只暴露语义 tone 与预设，不接受任意颜色 | 保证三主题和状态色含义稳定 | 消费方特殊品牌色需通过既有主题令牌扩展 |
| D-06 | Radio、Segmented 保留原生输入或 radiogroup 语义，并提供 roving tabindex | 互斥选择与方向键行为符合原生预期 | 需要处理禁用项与受控值不同步 |
| D-07 | Collapse/Table 展开与选择使用可控 key 数组；Table 不自动请求、排序或分页 | 组件只负责交互状态，消费方保留数据所有权 | 消费方需自行排序、切片和请求 |
| D-08 | Tag 显隐使用 `visible/defaultVisible/onVisibleChange`，保留原 `onClose` | 既有关闭调用不破坏，受控标签可稳定隐藏 | 一次关闭可能同时触发显隐回调与旧关闭回调 |
| D-09 | Empty 预设使用 `Inbox/Search/FilterX/CircleAlert` 等本地图标 | 不增加图片资源或依赖，仍可被 `icon` 覆盖 | 视觉复杂度低于插画，但符合当前库语言 |
| D-10 | 样式集中在 `styles.css`，测试按交互族新增文件，Playground 展示全部新组件 | 与 1063 构建和发布链路一致 | 样式文件继续增长，需要清晰分区 |

【约定】Menu 的 inline 模式在 DOM 内展开子列表；vertical/horizontal 模式的子菜单通过 Portal 浮层展示。两种模式共享同一套 key、禁用、选中和回调契约。

【约定】Popconfirm 确认回调可返回 `Promise<void>`；组件在 pending 期间禁用确认与取消，Promise resolve 后关闭，reject 后关闭气泡并恢复触发器焦点，错误提示由消费方通过既有 message/Alert 负责。

## 5. 风险与缓解

| 触发条件 | 影响 | 检测方式 | 缓解与恢复 |
| --- | --- | --- | --- |
| 递归 Menu 焦点进入已卸载子菜单 | 焦点丢失或键盘失效 | 嵌套菜单键盘测试与浏览器实点 | 打开时聚焦首个可用项，关闭后回到父项，Escape 逐层关闭 |
| Popconfirm 异步回调重复触发 | 重复删除或重复请求 | 连续点击测试与 pending 计数 | ref 防重 + 按钮 loading，resolve/reject 后复位 |
| Portal 浮层脱离触发器主题作用域 | 颜色回退或对比度错误 | 三主题计算样式检查 | 主题变量位于根节点，浮层只消费 `--ui-*` |
| Table 选择列破坏表头吸顶或列对齐 | 滚动错位、全选误触 | 选择/展开测试与滚动容器测量 | 选择与展开列参与同一 table 布局，表头继续 sticky |
| 受控 Table 选中 key 不存在于当前 data | 半选状态误判 | 跨页数据测试 | 仅对当前可勾选行计算全选/半选，保留消费方 key 所有权 |
| Tag 关闭事件触发两次 | 业务重复移除 | 事件计数测试 | 关闭处理器只调用一次旧回调与一次显隐回调 |
| Descriptions/Timeline/Space 在 390px 撑破页面 | 页面横向滚动 | Playground 390px iframe 与 DOM 测量 | 单列收敛、`min-width:0`、`overflow-wrap:anywhere` |
| 新导出未进入 pack check | 发布后消费方导入失败 | 动态导入构建产物 | 同批更新 `src/index.ts` 与 `scripts/check-package.mjs` |
| 缺少 STD/ARC 文档导致术语或格式偏差 | 后续维护者无法复核 | 五件套一致性检查 | 文档显式记录缺失，不伪造引用 |

## 6. 未决事项

【约定】本批没有阻塞实现的未决事项。真实 npm 发布、版本号变更和许可证确认不在本需求内；Table 高级列能力、Menu 折叠模式、Tree/Form/Upload 等后续组件也不在本批实现。
