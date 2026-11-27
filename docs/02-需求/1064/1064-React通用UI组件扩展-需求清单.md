# 1064 React通用UI组件扩展 — 需求清单

- 文档编号：1064
- 状态：已确认
- 版本：0.1
- 日期：2026-11-27
- 适用范围：`@spaceforge/react-ui` 的常用组件、组件增强、示例、测试与发布前校验
- 关联文档：[1064 React通用UI组件扩展 — 方案评估](1064-React通用UI组件扩展-方案评估.md)、[1064 React通用UI组件扩展 — 实施方案](1064-React通用UI组件扩展-实施方案.md)、[1064 React通用UI组件扩展 — 方案验收](1064-React通用UI组件扩展-方案验收.md)、[1064 React通用UI组件扩展 — 前端对接文档](1064-React通用UI组件扩展-前端对接文档.md)、[ARC-06 三主题 UI 框架设计规范](../../04-架构全景/ARC-06-三主题UI框架设计规范.md)

## 1. 需求来源

【事实】用户要求“完善组件库，添加更多常用组件”，点名 Menu、Breadcrumb、Tag、Popconfirm、Empty、Table，并希望覆盖常规 UI 框架常见组件；采集方式为本次会话原始请求。

【事实】用户在范围选择中确认“推荐首批 13 个”：新增 Menu、Breadcrumb、Popconfirm、Avatar、Badge、Radio、Descriptions、Collapse、Timeline、Divider、Space、Result、Segmented，并增强已有 Tag、Empty、Table；采集方式为本次会话选项答复。

【约定】本需求把 Radio 视为一个组件族，包含独立 `UiRadio` 与组合控件 `UiRadioGroup`；因此交付为 13 个组件族、14 个新增运行时组件，不把组合控件扩成额外需求范围。

## 2. 产品意图（技术栈无关）

- 使用者与情境：前端开发者在工作台、管理端、内容站点和移动 Web 中复用通用组件；最终使用者通过菜单、面包屑、单选、折叠面板、表格与确认气泡完成导航、选择和操作。
- 操作与期望结果：开发者按统一 API 组合组件，无需重写主题色、键盘行为或浮层定位；使用者得到与现有三主题一致的视觉和状态反馈。
- 业务规则与状态变化：主题只改变皮肤；选中、展开、加载、禁用、危险和空态具有稳定语义；受控值由消费方更新；浮层关闭后焦点归还触发入口；确认操作失败时保持可恢复状态。
- 反馈、失败与恢复：Escape、取消和允许的外部点击关闭非模态浮层；异步确认期间禁止重复提交，失败后恢复按钮并保留上下文；图片加载失败回退到头像文字或图标；空结果提供可理解的下一步。
- 产品判据：13 个组件族均有类型、示例和测试；Tag、Empty、Table 的增强不破坏既有调用；三主题关键状态一致；键盘可完成核心操作；390px 视口无页面横向溢出，主要触控目标不小于 44×44px。

## 3. 现状基线

| 事实 | 来源与采集方式 |
| --- | --- |
| React 入口当前导出 26 个 `Ui*` 组件，包检查列出 31 个运行时导出 | `packages/react-ui/src/index.ts:4-55`、`packages/react-ui/scripts/check-package.mjs:54-90` 文件读取 |
| Menu、Breadcrumb、Popconfirm、Avatar、Badge、Radio、Descriptions、Collapse、Timeline、Divider、Space、Result、Segmented 均无独立实现 | `packages/react-ui/src/components/` 文件枚举与入口导出核对 |
| UiDropdown 只处理平面动作项，不具备多级菜单与导航菜单模式 | `packages/react-ui/src/components/UiDropdown.tsx:15-51,166-197,296-331` 文件读取 |
| UiTag 已有六种 tone、三档 size、mono、dot、closable 与 onClose | `packages/react-ui/src/components/UiTag.tsx:5-58` 文件读取 |
| UiEmpty 已有 icon、title、description、action 与 className | `packages/react-ui/src/components/UiEmpty.tsx:4-29` 文件读取 |
| UiTable 已有列渲染、宽度、对齐、省略、排序、加载、空态、斑马纹、悬浮、边框、吸顶、最大高度与最小宽度 | `packages/react-ui/src/components/UiTable.tsx:6-261` 文件读取 |
| 现有组件统一使用 `Ui*` 命名、`useControllableState`、BEM 类名、Portal 与 Floating UI | `packages/react-ui/src/utils.ts:15-45,55-58`、`UiDropdown.tsx`、`UiModal.tsx` 文件读取 |
| Vue 基线没有 Menu、Breadcrumb、Popconfirm、Empty 独立组件；Tag 与 Table 可作视觉参考 | 参照仓 `D:/code/github/isolo-spaceforge/packages/ui/src/index.ts` 与组件文件读取 |
| Playground 当前硬编码组件数为 26，包检查运行时导出清单需要同步维护 | `packages/react-ui/playground/src/main.tsx:160`、`packages/react-ui/scripts/check-package.mjs:54-90` 文件读取 |
| 本 checkout 缺少 AGENTS 引用的 STD-01、STD-02、STD-06 与其他 ARC 文档 | `docs/` 文件枚举与读取结果；本需求以现存 ARC-06、1063 五件套和技能规范为基线并登记偏差 |

## 4. 需求拆解

### 4.1 产品需求

| 编号 | 参与者与触发 | 期望结果 | 产品判据 | 状态 |
| --- | --- | --- | --- | --- |
| R-01 | 开发者需要多级导航或动作菜单 | Menu 支持嵌套项、选中、展开、禁用、危险项与键盘导航 | 方向键、Home/End、Enter/Space、Escape 与子菜单进退可复现 | 已确认 |
| R-02 | 开发者需要展示页面层级 | Breadcrumb 使用导航语义，当前页可识别，链接与禁用项行为明确 | 当前项具备 `aria-current="page"`，390px 不撑破页面 | 已确认 |
| R-03 | 使用者需要就地确认危险或重要操作 | Popconfirm 跟随触发按钮，支持取消、确认、异步加载与失败恢复 | 重复点击只触发一次；Escape/取消关闭并归还焦点；失败后保留内容 | 已确认 |
| R-04 | 开发者需要展示用户或实体头像 | Avatar 支持图片、文字、图标、形状、尺寸、状态点与加载失败回退 | 图片失败后仍有可访问名称与可见回退，状态点不只靠颜色 | 已确认 |
| R-05 | 开发者需要展示计数或状态标记 | Badge 支持计数上限、圆点、独立模式、语义色与偏移 | 99+ 显示正确，0 的可读性可配置，无子节点时仍可独立使用 | 已确认 |
| R-06 | 使用者需要从互斥选项中选择 | Radio 与 RadioGroup 使用原生单选语义，支持受控/非受控、禁用、描述和横纵布局 | 同一组只能选中一项，键盘与组语义正确 | 已确认 |
| R-07 | 开发者需要展示键值详情 | Descriptions 支持标题、扩展操作、列数、跨列、边框、尺寸与横纵布局 | 跨列不溢出，移动端收敛为单列，标签与值关联清晰 | 已确认 |
| R-08 | 使用者需要按需展开内容 | Collapse 支持多项或手风琴、受控/非受控、禁用、自定义扩展与销毁面板 | `aria-expanded`、区域关联与展开状态一致，重复操作不抖动 | 已确认 |
| R-09 | 开发者需要展示时间或状态序列 | Timeline 支持左右/交替模式、反向、待处理节点、语义色与自定义节点 | 节点顺序与文案可读，移动端交替布局收敛为左侧 | 已确认 |
| R-10 | 开发者需要分隔内容 | Divider 支持横纵方向、文字、虚线、朴素样式与对齐 | 分隔线具备 separator 语义，不占据无效交互焦点 | 已确认 |
| R-11 | 开发者需要控制一组元素的间距 | Space 支持横纵方向、尺寸、对齐、换行、块级与分隔符 | 间距令牌一致，长内容换行而不产生页面横向溢出 | 已确认 |
| R-12 | 开发者需要展示操作结果 | Result 支持成功、错误、信息、警告与 403/404/500 状态及操作区 | 状态同时有图标和文案，操作入口可达 | 已确认 |
| R-13 | 使用者需要在紧凑视图中切换互斥模式 | Segmented 支持选项、图标、受控/非受控、禁用、尺寸与块级 | 方向键切换且只移动一个 Tab 停靠点，选中态有形状和颜色反馈 | 已确认 |
| R-14 | 开发者使用 Tag 表达归档、状态或可关闭标签 | Tag 增加图标、描边、禁用与受控/非受控显隐 | 原有 tone/size/mono/dot/closable/onClose 调用保持有效 | 已确认 |
| R-15 | 使用者遇到搜索、筛选、错误或空数据 | Empty 增加尺寸与内置预设，可覆盖图标并保留操作入口 | 不同空态有不同图标和下一步，隐藏图标时不产生空容器 | 已确认 |
| R-16 | 使用者在表格中选择、展开和批量处理数据 | Table 增加行选择、展开行、密度与自定义空态 | 全选/半选、禁用行、展开关联、吸顶与空态可复现 | 已确认 |
| R-17 | 开发者从包入口发现并使用新组件 | 新组件同步导出运行时与类型，Playground 有可操作示例，包检查覆盖新增导出 | 类型、构建、示例与 dry-run 包校验通过 | 已确认 |
| R-18 | 使用者在三主题、键盘和移动端使用新组件 | 新组件遵循 ARC-06 的令牌、密度、焦点、触控与减少动态约束 | 三主题无硬编码业务色；390px 无页面横向溢出；控制台无错误 | 已确认 |

### 4.2 工程需求

| 编号 | 交付项 | 工程判据 | 状态 |
| --- | --- | --- | --- |
| R-19 | 组件实现与样式 | 每个组件族有独立实现文件；样式集中在 `src/styles/styles.css`，只消费 `--ui-*` 语义令牌 | 已确认 |
| R-20 | 自动化验证 | 新增交互、ARIA、受控状态、失败恢复和 CSS 回归测试；现有测试不回退 | 已确认 |
| R-21 | 文档与索引 | 五件套、需求索引、组件 API 与验收证据互相可追溯 | 已确认 |
| R-22 | 范围控制 | 不新增运行时依赖，不修改业务应用，不执行提交、推送或 npm 发布 | 已确认 |

## 5. 已确认口径与待确认口径

| 口径 | 决定 | 来源或影响 |
| --- | --- | --- |
| 首批范围 | 13 个组件族 + Tag/Empty/Table 增强 | 用户选项答复 |
| Radio 形态 | 组件族包含 `UiRadio` 与 `UiRadioGroup` | 沿用现有 Checkbox/CheckboxGroup 组合模式 |
| 主题与密度 | 沿用 `ironcore`、`nexus`、`daylight` 与 34/28/40px 桌面控件基线 | ARC-06 第 1–4 节 |
| Table 数据职责 | 组件维护选择/展开状态并回调；排序结果、分页数据和请求仍由消费方提供 | 避免把服务端数据逻辑塞进展示组件 |
| Tag 显隐 | 保留 `closable/onClose`，新增 `visible/defaultVisible/onVisibleChange` | 既有调用不破坏 |
| Empty 预设 | 使用本地语义图标，不引入外部图片或新依赖 | 保持包轻量与主题一致 |
| 真实发布 | 不在本需求执行；版本、许可证和组织权限沿用 1063 的待发布边界 | 不阻塞本地实现与 dry-run |

【约定】当前没有阻塞实现的未决口径。Table 虚拟滚动、列拖拽、列筛选、固定列、服务端分页，Menu 折叠图标模式，以及 Avatar/Badge 任意自定义色均列为本批非目标，不静默加入。

## 6. 范围与非目标

【约定】本需求只修改 `packages/react-ui` 与 `docs/02-需求/1064/`、两份文档索引；不修改 `apps/`、后端、数据库、部署配置或业务接口。

【约定】本需求不实现 Tree、Form、Upload、Cascader、Transfer、DateRangePicker、ColorPicker、Calendar、TimePicker、Anchor、Tour、Image、Statistic、Mentions 或 InputNumber；这些组件不在用户确认的首批范围内。

【约定】本需求不引入第三方 UI 运行时，不复制 Vue 生命周期或 Teleport 实现，不把业务数据、权限、路由或接口错误映射带进组件库。

## 7. 偏差与边界

【事实】用户原始请求使用“菜单 Menu、面包屑、标签 tag、气泡确认、空状态 Empty、表格 Table”作为示例，最终范围由推荐首批 13 个选项明确；采集方式为会话记录。

【事实】React 包清单记录 React 19 与新版类型依赖，而 `package-lock.json` 根记录仍可能是旧版本；该漂移在 1063 盘点中已发现。本需求不顺手升级或重写锁文件，只在验证时以实际安装结果为准并记录偏差。

【约定】新增能力以现有 React API 惯例为准，不为了形式上的 Vue 对等而复制参照仓缺失组件；视觉参照只使用其 Tag/Table 皮肤，不改变本仓 ARC-06 的事实源地位。
