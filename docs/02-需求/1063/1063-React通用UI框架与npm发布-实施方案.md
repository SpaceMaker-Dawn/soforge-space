# 1063 React通用UI框架与npm发布 — 实施方案

- 文档编号：1063
- 状态：已完成
- 版本：0.1
- 日期：2026-11-26
- 适用范围：`packages/react-ui` 的实现、示例、测试与发布脚本
- 关联文档：[1063 React通用UI框架与npm发布 — 需求清单](1063-React通用UI框架与npm发布-需求清单.md)、[1063 React通用UI框架与npm发布 — 方案评估](1063-React通用UI框架与npm发布-方案评估.md)、[1063 React通用UI框架与npm发布 — 方案验收](1063-React通用UI框架与npm发布-方案验收.md)、[1063 React通用UI框架与npm发布 — 前端对接文档](1063-React通用UI框架与npm发布-前端对接文档.md)

## 1. 目标与交付物

| 交付物 | 落点 | 对应需求 |
| --- | --- | --- |
| 19 个 Vue3 对等组件 | `packages/react-ui/src/components/` | R-01 |
| Card、Progress、Empty、Skeleton、Tooltip、MobileNav、Alert 原语 | `packages/react-ui/src/components/` | R-04 |
| 三主题语义令牌与组件皮肤 | `packages/react-ui/src/styles/` | R-02、R-05 |
| ThemeProvider、主题 Hook 与消息存储 | `packages/react-ui/src/` | R-02、R-06 |
| 可运行示例页 | `packages/react-ui/playground/` | R-08 |
| 类型、交互、主题与 SSR 测试 | `packages/react-ui/src/**/*.test.tsx` | R-03、R-08 |
| npm 构建、打包检查与发布脚本 | `packages/react-ui/scripts/`、`package.json` | R-07、R-09 |

## 2. 领域与责任

【事实】本需求是前端基础设施，不新增业务记录、数据库表、账号权限或事务；采集方式为范围确认与现有目录。

【约定】组件库负责视觉原语、可访问交互、主题表达和本地消息；消费方负责业务数据、权限、接口错误映射和页面布局。

## 3. 用户与系统流程

### 3.1 安装与组合

【约定】消费方安装包后显式导入 `@spaceforge/react-ui/styles.css`，在应用根部放置一个 `ThemeProvider`，然后组合 `Ui*` 组件。未传受控值时组件使用内部状态，传入受控值时只发回调并由消费方更新。

### 3.2 主题切换

【约定】`ThemeProvider` 接收主题 ID 与可选模式，在挂载前布局阶段写入 `data-theme-style`、`data-theme-mode` 和 `color-scheme`；卸载时恢复进入前属性。主题切换禁止重建子组件。

### 3.3 浮层与消息

【约定】Select、Dropdown、Tooltip、Modal、Drawer 与 MessageHost 通过 Portal 挂到 body；弹层维护滚动锁引用计数、焦点陷阱、Escape 关闭和焦点归还。消息最多保留 5 条，普通消息 3200ms 自动关闭，loading 常驻直到显式关闭。

### 3.4 失败与恢复

【约定】无效主题回退到默认主题；表单错误使用 `aria-invalid` 与关联描述；空结果保留容器高度并提供操作入口；浮层定位失败时回退到触发元素下方并限制在视口内。

## 4. 契约与数据

### 4.1 npm 导出契约

| 导出 | 目标 | 说明 |
| --- | --- | --- |
| `.` | `dist/index.js` / `dist/index.d.ts` | 组件、类型、ThemeProvider、消息 API |
| `./styles.css` | `dist/styles.css` | 令牌与全部组件样式 |
| `./theme.css` | `dist/styles.css` | 兼容按语义导入的主题样式 |
| `./package.json` | `package.json` | 工具读取包元数据 |

【约定】运行时依赖仅为图标与浮层定位；React 与 ReactDOM 作为 peerDependencies。包不包含后端 API 或业务数据结构。

### 4.2 组件契约

| 组件 | 受控入口 | 关键行为 |
| --- | --- | --- |
| UiInput / UiTextarea | `value`、`onValueChange` | 原生事件同时保留，错误信息与计数可关联 |
| UiSelect | `value`、`onValueChange` | 搜索、清空、键盘列表、禁用选项 |
| UiCheckbox / UiCheckboxGroup / UiSwitch | `checked` 或 `value` | 原生语义、indeterminate、禁用 |
| UiTabs / UiSteps / UiDropdown | `value` 或 `current` | 当前项具备颜色与形状反馈 |
| UiPagination | `currentPage`、`pageSize` | 页码越界钳制，页大小变化回到第一页 |
| UiTable | `sortKey`、`sortOrder` | 表头吸顶、容器内滚动、空态与加载 |
| UiModal / UiDrawer | `open`、`onOpenChange` | 焦点陷阱、滚动锁、Escape、遮罩规则 |
| UiMessageHost / message | Provider store | 类型图标、关闭、时限与上限 |

### 4.3 主题契约

【约定】主题 ID 为 `ironcore|nexus|daylight`，模式为 `dark|light`；无效组合回退到主题支持的模式。组件只引用 `--ui-*` 语义令牌，状态色不随品牌色改变含义。

## 5. 实施步骤

| 步骤 | 改动批次 | 完成判据 |
| --- | --- | --- |
| I-01 | 建立包清单、TypeScript、构建与测试配置（D-01、D-06） | 独立目录可安装，脚本可解析 |
| I-02 | 实现语义令牌、基础样式与 ThemeProvider（D-03） | 三主题根属性切换，类型检查通过 |
| I-03 | 实现表单与选择组件（D-02、D-05） | 受控/非受控、错误、禁用、键盘测试通过 |
| I-04 | 实现导航、标签、加载、分页与表格（D-02、D-05） | 当前态、空态、排序与滚动测试通过 |
| I-05 | 实现浮层、弹窗、抽屉与消息（D-04、D-05） | Portal、焦点、滚动锁、Escape 与消息上限测试通过 |
| I-06 | 实现设计稿扩展原语（D-03、D-05） | 卡片、进度、空态、骨架、提示、移动导航可组合 |
| I-07 | 实现示例页并完成浏览器实点 | 三主题、桌面与 390px 视口可操作 |
| I-08 | 完成类型、测试、构建、打包清单与文档回填 | prepublishOnly 全链路通过，验收文档记录实际证据 |

## 6. 发布与恢复

【约定】发布前依次执行 `npm run typecheck`、`npm test`、`npm run build`、`npm run build:playground`、`npm run pack:check`；`prepublishOnly` 重复关键门禁。

【约定】真实发布命令为 `npm publish --access public`，必须由发布者在确认版本、许可证、npm 组织权限和当次发布范围后执行。若发布后发现严重问题，优先发布修复版本；回退消费方通过锁定上一版本完成，不自动执行 npm 撤销或删除。

【事实】本需求不涉及数据库、持久化数据或共享环境迁移；采集方式为交付物范围。

## 7. 未决与偏差

【事实】正式许可证与 npm 发布凭据待所有者确认；采集方式为仓库无许可证文件且未读取发布凭据。

【约定】该未决项不阻塞 `UNLICENSED` 状态的本地包与 dry-run，但阻塞真实公开分发。
