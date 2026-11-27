# 1064 React通用UI组件扩展 — 方案验收

- 文档编号：1064
- 状态：部分通过
- 版本：0.2
- 日期：2026-11-27
- 适用范围：13 个新增组件族、14 个新增运行时组件、Tag/Empty/Table 增强与发布前校验
- 关联文档：[1064 React通用UI组件扩展 — 需求清单](1064-React通用UI组件扩展-需求清单.md)、[1064 React通用UI组件扩展 — 方案评估](1064-React通用UI组件扩展-方案评估.md)、[1064 React通用UI组件扩展 — 实施方案](1064-React通用UI组件扩展-实施方案.md)、[1064 React通用UI组件扩展 — 前端对接文档](1064-React通用UI组件扩展-前端对接文档.md)

## 1. 验收范围和环境

【事实】验收对象为 `packages/react-ui` 工作区包，包版本为 `0.1.0`；采集方式为包清单与构建输出。代码基线为 `main` 分支 `4713c4d` 之上的未提交工作树改动，未创建提交。

【事实】执行环境为 Windows、Git Bash、Node.js `v24.21.0`、npm `11.19.0`；采集方式为 `node --version` 与 `npm --version`。测试实际使用 Vitest `3.2.7`，构建实际使用 Vite `6.4.6`，以命令输出为准，不把包清单中的范围版本当作已安装版本。

【约定】本验收覆盖源码、类型、Vitest/jsdom、库构建、Playground 构建、npm dry-run 包、文档静态检查与内置浏览器可读取的 DOM/可访问性结构。未覆盖真实业务接口、生产部署、数据库、真实指针操作、截图、三主题人工视觉走查和真实 390×844px 布局。

【事实】内置浏览器最终报告的视口为 `innerWidth=0`、`innerHeight=0`、`clientWidth=0`；截图激活返回 `NATIVE_BROWSER_VIEWPORT_UNAVAILABLE`。因此 DOM、计算样式和媒体规则读取只作为静态证据，不能替代桌面或 390×844px 视觉与指针验收。

## 2. 判据映射表

| AC | 关联需求 | 场景与前置条件 | 操作或命令 | 预期结果 | 实际结果 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AC-01 | R-01 | 嵌套 Menu 已挂载 | 点击父项、方向键、Home/End、Enter/Space、Escape | 展开/选中/关闭符合模式，焦点逐层归还 | 自动测试覆盖 inline 展开与单选、horizontal ArrowDown、ArrowLeft/Right、Home/End、Escape、禁用项跳过和面板关联；Enter/Space 与真实键盘未实测 | `src/overlay-navigation.test.tsx:40-107`；67 项测试通过 | 部分通过 |
| AC-02 | R-02 | Breadcrumb 含链接、文字、禁用与当前页 | 键盘 Tab/Enter 与 DOM 语义检查 | 当前页 `aria-current=page`，禁用项不可激活 | 自动测试确认导航、链接、中间项折叠、当前页和禁用项非交互；真实 Tab/Enter 未实测 | `src/selection-navigation.test.tsx:93-137` | 部分通过 |
| AC-03 | R-03 | Popconfirm 同步与异步确认 | 连续点击、取消、Escape、外部点击、Promise reject | pending 防重，关闭归还焦点，失败恢复 | 自动测试覆盖触发器处理保留、取消焦点、Escape、取消、外部 pointerdown、异步防重、resolve/reject 与焦点归还 | `src/overlay-navigation.test.tsx:110-217` | 通过 |
| AC-04 | R-04 | Avatar 有正常图片与失败图片 | 加载成功、触发 error、读取回退 | 失败后显示 fallback/icon，名称不丢失 | 自动测试覆盖正常图片 DOM、重复 error 去重、不同失败源、fallback 文字、尺寸、形状与具名状态 | `src/display-primitives.test.tsx:10-80` | 通过 |
| AC-05 | R-05 | Badge count=120/max=99/showZero | 读取文本与独立模式 | 显示 99+，0 按配置显示/隐藏 | 自动测试确认 99+、完整可访问计数、0、dot、standalone、offset 与非法计数隐藏 | `src/display-primitives.test.tsx:82-109` | 通过 |
| AC-06 | R-06 | RadioGroup 含禁用项 | 点击与方向键选择 | 组内唯一选中，禁用项跳过，回调一次 | 自动测试确认原生同名分组、互斥选择、禁用状态与单次回调；原生方向键行为未在真实浏览器执行 | `src/selection-navigation.test.tsx:10-43` | 部分通过 |
| AC-07 | R-07 | Descriptions 含跨列项 | 桌面与 390px 布局测量 | 跨列正确，移动端单列且无横向溢出 | 自动测试确认列数/跨度钳制与 `dl/dt/dd` 语义；已读取 480px 单列 CSS 规则，但未完成真实布局测量 | `src/selection-navigation.test.tsx:139-165`；`src/styles/styles.css:3268-3315` | 部分通过 |
| AC-08 | R-08 | Collapse 多项与 accordion | 展开、收起、受控 key、销毁面板 | `aria-expanded` 与 region 同步，accordion 只开一项 | 自动测试覆盖手风琴、受控 key 不自行变更、保留/销毁覆盖与 region 关联 | `src/overlay-navigation.test.tsx:220-272` | 通过 |
| AC-09 | R-09 | Timeline 交替、反向与 pending | DOM 顺序与 390px 样式检查 | 顺序正确，移动端收敛左侧，pending 可识别 | 自动测试确认反向顺序、pending、语义状态与点击；已读取移动端收敛规则，未完成 390px 实测 | `src/selection-navigation.test.tsx:167-195`；`src/styles/styles.css:3288-3315` | 部分通过 |
| AC-10 | R-10 | Divider 横纵与文字对齐 | role/aria-orientation 与布局检查 | separator 语义正确，不产生焦点 | 自动测试确认横纵方向、separator、文字方向、虚线与无 tabindex；真实文字对齐未截图 | `src/display-primitives.test.tsx:111-142`；`src/interactions.test.tsx:77-91` | 部分通过 |
| AC-11 | R-11 | Space 长文本、换行与分隔符 | 390px 与桌面布局检查 | 间距一致，换行不撑破页面 | 自动测试确认 gap、align/justify、block、wrap、split 与长文本约束；未完成真实布局测量 | `src/display-primitives.test.tsx:144-182` | 部分通过 |
| AC-12 | R-12 | Result 七种状态 | 图标、标题、描述与 extra 检查 | 图标和文案同时表达状态，操作可达 | 自动测试逐项覆盖七种状态的默认图标与标题、清空标题、自定义内容和操作区 | `src/display-primitives.test.tsx:184-236` | 通过 |
| AC-13 | R-13 | Segmented 含禁用项 | 方向键、Home/End、受控值 | 单选语义正确，只有一个 Tab 停靠点 | 自动测试覆盖方向键、Home、禁用跳过、互斥和 roving tabindex；受控值保持与真实浏览器键盘未单独实测 | `src/selection-navigation.test.tsx:45-91` | 部分通过 |
| AC-14 | R-14 | Tag 原属性与新增显隐 | 关闭、受控 visible、disabled、icon/bordered | 原调用兼容，关闭回调不重复 | 自动测试覆盖受控 visible、关闭回调、disabled 与既有测试；icon/bordered 视觉状态未单独截图 | `src/display.test.tsx:111-138`；`src/styles/styles.css:2105-2124` | 部分通过 |
| AC-15 | R-15 | Empty 各 preset 与自定义 icon | 默认、搜索、筛选、错误与隐藏图标 | 预设正确，显式 icon 优先，操作入口保留 | 自动测试覆盖 filter/search 预设、显式 icon、清空标题和 Table 自定义空态；其余预设与 showIcon 未逐项测试 | `src/display.test.tsx:140-147,191-204`；`src/components/UiEmpty.tsx` | 部分通过 |
| AC-16 | R-16 | Table 配置 rowSelection/expandable | 全选、半选、禁用行、展开、空态、滚动 | key 回调正确，展开关联，吸顶不回退 | 自动测试覆盖半选/全选、禁用行排除、key/rows 回调、展开区域、不触发行点击、自定义空态和 sticky 样式；真实滚动未实测 | `src/display.test.tsx:149-204`；浏览器读取表头 `position=sticky` | 部分通过 |
| AC-17 | R-17、R-19 | 源码入口与构建产物 | 枚举导出、动态导入 dist、检查类型 | 13 族 14 个新运行时组件全部导出，总 `Ui*` 组件数为 40 | 入口与包清单同步；动态导入 `dist/index.js` 得到 40 个 `Ui*` 导出，React 可渲染类型校验无无效项 | `src/index.ts:4-101`；`scripts/check-package.mjs:55-103`；动态导入输出 `count=40, invalid=[]` | 通过 |
| AC-18 | R-17 | 包检查脚本 | `npm run pack:check` | dry-run 包只含 dist/元数据，新增导出存在 | dry-run 包校验通过，共 48 个文件；未执行 npm publish | 命令输出 `Package check passed: spaceforge-react-ui-0.1.0.tgz, 48 files.` | 通过 |
| AC-19 | R-18 | 三主题与 390px Playground | 切换主题、测量布局、检查控制台 | 无语义令牌回退，无页面横向溢出，主要触控目标 ≥44px | DOM 读取确认三主题主色/色彩方案/浮层阴影令牌、40 组件、菜单 z-index=60、表头 sticky、控制台 0 错误/警告；视口为 0×0，390px 溢出与真实触控尺寸未验证 | 内置 Browser `ax.get`、`evaluateScript`、`listConsoleMessages`；`NATIVE_BROWSER_VIEWPORT_UNAVAILABLE` | 部分通过（视觉阻断） |
| AC-20 | R-18 | 系统减少动态 | 模拟或读取 `prefers-reduced-motion` | 新增动效停止，状态仍可区分 | 已读取 `(prefers-reduced-motion: reduce)` 规则；未执行媒体模拟，不能声明真实减少动态通过 | `src/styles/styles.css:3446-3464`；浏览器 SDK 未提供本轮媒体模拟证据 | 未执行 |
| AC-21 | R-20 | 测试配置存在 | `npm test` | 新增测试与现有 31 项全部通过 | 8 个测试文件、67 项测试全部通过 | `npm test --workspace=@spaceforge/react-ui`，退出码 0 | 通过 |
| AC-22 | R-20 | TypeScript 配置存在 | `npm run typecheck` | `tsc --noEmit` 退出码 0 | 类型检查通过 | `npm run typecheck --workspace=@spaceforge/react-ui`，退出码 0 | 通过 |
| AC-23 | R-17、R-20 | 构建脚本存在 | `npm run build` 与 `npm run build:playground` | ESM、声明、CSS 与示例产物生成 | 库构建 43 个模块，生成 ESM、声明与 CSS；Playground 构建 1631 个模块，均通过且无警告 | 两条 workspace 构建命令，退出码 0 | 通过 |
| AC-24 | R-21 | 五件套与索引存在 | `git diff --check` 与相对链接检查 | 无空白错误，所有相对链接目标存在 | 五件套标题、末尾换行、行尾空白、互链、AC-01–AC-25 与两份索引状态检查无错误；共检查 5 文件、36 个相对链接。`git diff --check` 退出码 0，仅提示既有无关文件的 LF→CRLF | 静态检查输出 `files=5, links=36, acceptanceCriteria=25, errors=[]`；`git diff --check` 退出码 0 | 通过 |
| AC-25 | R-22 | 变更范围 | `git status --short` 与 diff 审查 | 未修改 apps/后端/数据库，未提交或发布 | 本任务写入范围仅 `packages/react-ui` 与 1064 五件套、两份索引；未执行业务应用、后端、数据库、提交、推送、部署或发布 | 任务操作记录、`git status --short` 与文件差异审查；既有无关工作树内容未改动 | 通过 |

## 3. 分层结果

| 层级 | 当前结果 | 说明 |
| --- | --- | --- |
| 文档静态检查 | 通过 | `git diff --check` 退出码 0；五件套 5 文件、36 个相对链接、25 条 AC 与索引状态检查无错误；不称为构建或测试 |
| 类型检查 | 通过 | `tsc --noEmit` 退出码 0 |
| 单元与交互测试 | 通过 | Vitest/jsdom 8 文件 67 项；覆盖受控/非受控、键盘事件、ARIA、失败恢复与 CSS 回归 |
| 浏览器结构检查 | 部分通过 | 可访问性树 258 行，40 组件与关键计算样式可读取，控制台 0 错误/警告；视口为 0×0 |
| 浏览器视觉与真实指针 | 阻断/未执行 | 缺少可用原生视口，未执行三主题人工切换、桌面/390×844 截图、指针、Tab 走查与横向溢出测量 |
| 减少动态 | 未执行 | 只读取静态媒体规则，未模拟系统偏好 |
| npm 打包 | 通过 | dry-run 48 文件与 40 个 `Ui*` 运行时导出；不执行真实发布 |
| 真实服务与生产观察 | 不适用 | 本需求不新增端点、不部署服务、不操作生产数据库 |

## 4. 缺陷与复验

| 问题 | 修复与复验 | 结果 |
| --- | --- | --- |
| Descriptions 使用含 CSS 变量的 `nth-child()`，构建告警 | 删除无效选择器，改用普通边框规则；最终 Playground 构建无警告 | 已复验 |
| Divider 左右文字线、竖线高度、Table 焦点令牌、Menu 层级与浮层阴影不符合约束 | 修正方向、高度、焦点和 z-index；阴影收口为 `--ui-shadow-popover`；静态回归断言通过 | 已复验 |
| Menu 收起后保留悬空 `aria-controls`，horizontal 顶层不能用 ArrowDown 展开 | 仅展开时输出面板关联，补齐 ArrowDown 与子项焦点、Escape 回归 | 已复验 |
| Popconfirm reject 后需要恢复触发器并传递原始异常 | 增加 `onConfirmError`、关闭与焦点恢复测试；前端契约同步 | 已复验 |
| Result 显式清空标题时仍产生空容器 | 改为 `null` 时不渲染标题容器，并增加回归测试 | 已复验 |
| 首次导出核验只统计 `typeof function`，遗漏 memo 类型 `UiButton` | 校验脚本改为同时接受 React memo/forwardRef 类型；最终输出 40 个导出、0 个无效项 | 已复验 |
| 内置浏览器无有效原生视口 | 保留阻断事实，不改用脚本点击或另一设备绕过；等待所有者打开浏览器面板后补做视觉验收 | 未关闭 |

## 5. 结论与限制

【事实】类型检查、67 项自动化测试、库构建、Playground 构建、npm dry-run 包、40 个运行时组件导出与文档静态检查均已通过；证据与范围见 AC-17–AC-24。

【约定】本需求当前结论为“部分通过”：代码与自动化交付完成，但浏览器真实视觉、指针、390×844px、Tab/Enter 走查和减少动态仍未取得证据，不得据此声明完整浏览器验收或发布验收通过。

【约定】剩余验收由所有者在可用浏览器视口中执行 AC-19、AC-20，并补做各“部分通过”行中的真实键盘、布局、滚动和视觉场景；真实 npm 发布仍需单独授权。
