# 1063 React通用UI框架与npm发布 — 方案验收

- 文档编号：1063
- 状态：部分通过
- 版本：0.5
- 日期：2026-11-26
- 适用范围：React UI 框架的静态、类型、交互、浏览器与 npm 打包验收
- 关联文档：[1063 React通用UI框架与npm发布 — 需求清单](1063-React通用UI框架与npm发布-需求清单.md)、[1063 React通用UI框架与npm发布 — 方案评估](1063-React通用UI框架与npm发布-方案评估.md)、[1063 React通用UI框架与npm发布 — 实施方案](1063-React通用UI框架与npm发布-实施方案.md)、[1063 React通用UI框架与npm发布 — 前端对接文档](1063-React通用UI框架与npm发布-前端对接文档.md)

## 1. 验收范围和环境

【事实】验收对象为工作区中的 `@spaceforge/react-ui@0.1.0`，基线提交为 `4713c4d0d7497f535ff4d8157fb0eaf1bebf2af9`，实现与验收改动尚未提交；采集方式为 `git rev-parse HEAD`、`git status --short` 与包清单。

【事实】命令验证于 2026-11-26 在 Windows、Git Bash、Node.js `v24.22.1` 下执行，工作目录为 `packages/react-ui`；浏览器验证使用 Qoder 内置浏览器访问 `http://127.0.0.1:5173/`，桌面视口宽度 888px，移动验证使用 390×844px 的示例页 iframe。

【约定】仓库根目录没有 `package.json`，因此不执行根目录 `bun run check:arch` 与 `bun run build`；本需求使用组件包自己的类型、测试、构建、示例与打包门禁。真实 `npm publish` 已两次尝试：首次因未登录返回 `ENEEDAUTH`，登录后因 npm 要求双重验证或启用 bypass 2FA 的 granular access token 返回 `E403`，均未上传任何包；生产部署和 npm 组织权限不在本轮执行范围内。

## 2. 判据映射表

| AC | 关联需求 | 场景与前置条件 | 操作或命令 | 预期结果 | 实际结果 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AC-01 | R-01 | 包依赖已安装并完成构建 | 枚举入口导出、动态导入构建产物与示例引用 | 19 个迁移组件全部导出且类型可解析 | 26 个组件全部导出；包检查动态导入并校验 31 个运行时导出，声明文件可解析 | E-01、E-06 | 通过 |
| AC-02 | R-02 | 三主题 CSS 已构建 | 切换根主题属性并读取颜色、圆角、边框、阴影与原生配色 | 色板、圆角、边框、阴影符合 ARC-06，切换不重建组件树 | IRONCORE 深浅、NEXUS 深浅、DAYLIGHT 浅色五组令牌均符合预期；单元测试确认主题切换保留子组件状态 | E-03、E-02、E-10 | 通过 |
| AC-03 | R-03 | 表单与选择组件挂载 | Tab、方向键、Enter、Space、Escape 与错误关联检查 | 焦点可见，选择与关闭行为正确 | 单元测试覆盖键盘、受控状态与 ARIA；浏览器实测 Select 方向键加 Enter 选择、DatePicker 方向键移动与指针选日 | E-02、E-04 | 通过 |
| AC-04 | R-03、R-06 | Modal/Drawer 可打开 | 打开、Tab 循环、Escape、再次打开 | 焦点进入、限制、关闭并归还，滚动恢复 | Modal 焦点在关闭、取消、发布间循环；Escape 关闭后焦点归还触发按钮；Drawer 同样恢复焦点与 body 滚动 | E-02、E-04 | 通过 |
| AC-05 | R-06 | MessageProvider 与 Host 挂载 | 连续创建 6 条消息并关闭 loading | 最多 5 条，普通消息自动关闭，loading 可显式关闭 | 连续 6 条后保留 5 条；3400ms 后普通消息消失；loading 仍保留并可显式关闭 | E-04 | 通过 |
| AC-06 | R-05 | 桌面与 390px 视口 | 浏览示例页与移动导航并测量布局、字号和目标尺寸 | 无页面横向溢出，触控目标不小于 44px | 桌面 888px 视口内容宽 873px；390px 视口内容宽 375px；移动正文 14px，最小主要触控目标 44px，无小于 44px 的目标 | E-05、E-07 | 通过 |
| AC-07 | R-02、R-08 | 系统或用户减少动态 | 切换主题并触发流光、脉冲、骨架 | 非必要动画停止，状态仍可区分 | 已确认 CSS 存在 `prefers-reduced-motion` 规则；浏览器 SDK 不能模拟该媒体条件，实测值为 `false`，未完成动态行为验收 | E-08 | 未执行 |
| AC-08 | R-07 | TypeScript 配置存在 | `npm run typecheck` | 退出码 0 | `tsc --noEmit` 退出码 0 | E-01 | 通过 |
| AC-09 | R-08 | 测试配置存在 | `npm test` | 退出码 0，关键交互断言通过 | 5 个测试文件、30 项测试全部通过 | E-01、E-02 | 通过 |
| AC-10 | R-07、R-09 | 源码与构建脚本存在 | `npm run build` | 产出 ESM、声明与 CSS | 产出 `dist/index.js`、source map、声明文件、`dist/styles.css` 与 `dist/tokens.css` | E-01、E-06 | 通过 |
| AC-11 | R-09 | 构建已完成 | `npm run pack:check` | 包清单只含 dist 与元数据，关键导出存在 | dry-run 包共 35 个文件，压缩包 77,476 字节；未包含源码、测试、示例或依赖目录；31 个运行时导出全部存在 | E-01、E-06 | 通过 |
| AC-12 | R-08 | 示例可运行 | `npm run build:playground` | 退出码 0 | Vite 生产构建退出码 0，转换 1,616 个模块并产出 HTML、CSS 与 JS | E-01 | 通过 |
| AC-13 | R-02、R-03 | Node 服务端环境 | 渲染 ThemeProvider 与 UiButton，读取消息服务端快照 | 无 document/window 访问错误 | `src/ssr.test.tsx` 的 2 项 Node 环境测试通过 | E-02 | 通过 |
| AC-14 | R-10 | 五件套与索引存在 | `git diff --check` 与相对链接检查 | 无空白错误，相对链接目标存在 | 7 份文档通过标题、末尾换行、行尾空白与 29 个相对链接检查；`git diff --check` 退出码 0 | E-09 | 通过 |
| AC-15 | R-02、R-08 | 按钮与 Vue3 参照实现一致 | 对比原项目源码，并在三主题读取普通、悬停、禁用与加载状态 | 晨曦主按钮文字为白色；禁用与加载保留变体前景色；主题专属字重、圆角与流光不回归 | 晨曦主按钮四种状态文字均为 `rgb(255, 255, 255)`；禁用与加载透明度为 0.55；IRONCORE 与 NEXUS 特征保留；新增 2 项 CSS 回归断言 | E-02、E-10 | 通过 |

## 3. 分层结果

| 层级 | 当前结果 | 说明 |
| --- | --- | --- |
| 文档静态检查 | 通过 | `git diff --check` 与 7 份文档的自定义链接、标题和空白检查均通过 |
| 类型检查 | 通过 | `tsc --noEmit` 退出码 0 |
| 单元与 SSR 测试 | 通过 | 5 个文件、30 项测试通过，包含 2 项 SSR 测试 |
| 浏览器实点 | 部分通过 | 三主题、按钮状态、键盘、浮层、消息与移动布局已实测；减少动态未执行 |
| npm 打包 | 通过 | `npm pack --dry-run --json` 与包内容校验通过，未执行真实发布 |
| 生产观察 | 不适用 | 本需求不部署服务，也不操作生产数据库 |

### 3.1 证据索引

| 证据 | 采集方式 | 结果 |
| --- | --- | --- |
| E-01 | 在 `packages/react-ui` 执行 `npm run prepublishOnly` | 依次通过 typecheck、30 项测试、库构建、示例构建与 pack check；最终输出 `Package check passed: spaceforge-react-ui-0.1.0.tgz, 35 files.` |
| E-02 | `npm test` 的分文件结果 | `ssr` 2 项、`theme` 4 项、`utils` 3 项、`display` 8 项、`interactions` 13 项，合计 30 项通过 |
| E-03 | 内置浏览器设置根属性后读取计算样式 | 五组主题令牌见 3.2；IRONCORE 深浅与 NEXUS 深浅的 `color-scheme` 均正确，DAYLIGHT 为浅色 |
| E-04 | 内置浏览器 AX/自动化实点 | Select、DatePicker、Modal、Drawer、消息上限与自动关闭行为见 3.3 |
| E-05 | 390×844px iframe 内测量 DOM 与计算样式 | `scrollWidth=375`、正文 14px、最小主要触控目标 44px、undersized 目标为空 |
| E-06 | `npm pack --dry-run --json` 与 `scripts/check-package.mjs` | 35 个文件全部位于 `dist/` 或为 `package.json`，压缩包 77,476 字节；入口、CSS、声明和 31 个运行时导出校验通过 |
| E-07 | 全新加载示例页后读取控制台和布局 | 控制台 error/warn 为 0；桌面 `innerWidth=888`、`scrollWidth=873`，无横向溢出 |
| E-08 | 读取 CSS 规则与 `matchMedia('(prefers-reduced-motion: reduce)')` | 规则存在；浏览器媒体查询返回 `false`，且 SDK 未提供媒体模拟能力 |
| E-09 | `git diff --check` 与 Node 文档校验脚本 | 已跟踪改动无空白错误；7 份文档标题、末尾换行、行尾空白与 29 个相对链接全部通过 |
| E-10 | 原项目 Vue3 源码对比与内置浏览器三主题计算样式采集 | 晨曦主按钮普通、悬停、禁用、加载均为白色文字；四种变体、尺寸、铁核字重与圆角、Nexus 流光见 3.4 |
| E-11 | `npm publish --access public --registry=https://registry.npmjs.org/` | 发布前 typecheck、30 项测试、构建与 pack check 全部通过；首次上传前返回 `ENEEDAUTH`，登录后再次上传返回 `E403`（需要双重验证或启用 bypass 2fa 的 granular access token），未产生 npm 发布 |

### 3.2 主题令牌实测

| 主题 | 模式 | primary | page | control radius | control border | color-scheme |
| --- | --- | --- | --- | --- | --- | --- |
| IRONCORE | dark | `#f0a030` | `#1a1a1a` | 4px | 2px | dark |
| IRONCORE | light | `#985600` | `#eef1f3` | 4px | 2px | light |
| NEXUS | dark | `#00f0ff` | `#0a0a14` | 6px | 1px | dark |
| NEXUS | light | `#007a86` | `#f1f5fa` | 6px | 1px | light |
| DAYLIGHT | light | `#0e7490` | `#f4f7fa` | 8px | 1px | light |

【事实】阴影同时按主题读取：IRONCORE 深浅保留内阴影，NEXUS 深浅为 `none`，DAYLIGHT 使用浅色 elevation；采集方式为内置浏览器计算样式。

### 3.3 关键交互实测

【事实】Select 使用方向键移动选项、Enter 选择“角色”后关闭 listbox 并恢复触发按钮焦点；DatePicker 使用 ArrowRight 将焦点从 2026-11-26 移至 2026-11-27，指针选择后更新输入并关闭日历。浏览器 SDK 的 Enter 未触发 DatePicker 选日，因此选日回调由单元测试覆盖，浏览器以指针路径补验。

【事实】Modal 打开后焦点进入关闭按钮，Tab 顺序为关闭、取消、发布、关闭；Escape 关闭后焦点归还触发按钮且 body 溢出恢复。Drawer 打开时焦点位于浮层内并锁定滚动，Escape 关闭后恢复焦点与滚动。

【事实】连续触发 6 条成功消息后页面保留 5 条；等待 3400ms 后普通消息全部消失；loading 消息在 3400ms 后仍保留，点击关闭后消失。

### 3.4 按钮样式与原项目对比

【事实】样式基线为参照仓 `packages/ui/src/UiButton.vue`、`packages/theme/src/ui-kit.css`、`packages/theme/src/theme-styles.ts`，并核对 `design/soforge/assets/soforge.css` 与 `design/mobile/assets/soforge.css` 的晨曦主按钮前景色；采集方式为源码读取与内置浏览器计算样式。

| 场景 | 预期 | 实测 | 状态 |
| --- | --- | --- | --- |
| DAYLIGHT 主按钮普通与悬停 | 使用 `--accent-ink` / `--ui-color-on-primary` 白色文字 | 文字均为 `rgb(255, 255, 255)`；悬停背景由主色与白色混合 | 通过 |
| DAYLIGHT 主按钮禁用与加载 | 仅降低透明度，保留主按钮背景与白色文字 | 文字均为 `rgb(255, 255, 255)`，`opacity=0.55`；加载按钮 `aria-busy=true` | 通过 |
| DAYLIGHT 次级、文字与危险按钮 | 次级透明底与主色文字，文字按钮弱化色，危险按钮半透明红底红字 | 分别为主色文字透明底、`rgb(91, 107, 124)`、`rgb(220, 38, 38)`；危险背景与边框透明度为 14% / 45% | 通过 |
| 按钮尺寸与加载结构 | 默认、小、大分别为 12.5px、11.5px、13.5px；加载图标位于内容区且不改变可访问名称 | 三档字号一致；大尺寸加载图标 16×16px 且位于 `.ui-button__content` 内 | 通过 |
| IRONCORE 与 NEXUS 主题特征 | 保留铁核三段渐变、700 字重、0.05em 字距、8px 圆角与 2px 危险边框；保留 Nexus 流光 | 计算样式与上述特征一致；NEXUS 主按钮 `::after` 存在，DAYLIGHT 不存在流光 | 通过 |

【事实】最终晨曦页面全新检查的浏览器 error/warn 数量为 0；禁用、加载与三主题回归由静态 CSS 断言和真实浏览器计算样式分别验证。

## 4. 缺陷与复验

| 缺陷 | 失败证据 | 修复 | 复验结果 |
| --- | --- | --- | --- |
| BUG-01 | Select 与 DatePicker 初始实现不完整，类型或交互验证失败 | 补齐受控状态、Portal、浮层定位、键盘、禁用、清空、日期范围与 ARIA 关联 | typecheck、11 项交互测试与浏览器 Select/DatePicker 实点通过 |
| BUG-02 | UiTable 未传排序属性时无法进入非受控排序，测试得到 `aria-sort="none"` | 区分外部受控值与内部状态，排序循环同时更新内部状态和回调 | `display` 测试与表格浏览器示例通过 |
| BUG-03 | 示例页 CSS 相对路径错误且未挂载 React root，构建失败或页面空白 | 修正样式路径并调用 `createRoot(...).render(...)` | 示例生产构建通过，全新加载后 h1 与 26 个组件示例可见 |
| BUG-04 | 库构建未产出独立 CSS；打包脚本使用早期 Node 18 不支持的 API | 构建时输出 `styles.css` 与 `tokens.css`，脚本改用 `fileURLToPath(new URL(...))` | Node 动态导入、CSS 导出和 pack check 通过 |
| BUG-05 | 390px 实测 UiSwitch 宽度为 42px | 移动端设置 `min-width: var(--ui-touch-target)` | 复测最小主要触控目标为 44px |
| BUG-06 | DAYLIGHT 接受无效深色组合；浅色主题计算得到 `color-scheme: dark` | ThemeProvider 将 DAYLIGHT 固定回退为 light，并为 IRONCORE/NEXUS 浅色补充 `color-scheme: light` | 主题单元测试与五组浏览器令牌实测通过 |
| BUG-07 | 热更新期间浏览器历史控制台出现重复 root 与 ThemeProvider 临时错误 | 不修改历史记录；对最终代码执行全新页面加载 | 新加载的 error/warn 数量为 0，页面结构与主题状态正常 |
| BUG-08 | DAYLIGHT 主按钮普通、禁用或加载时出现黑色文字；字重与三档字号也被重置 | 全局表单重置改用零优先级 `:where(...)`；禁用与加载仅设置透明度；主按钮统一使用 `--ui-color-on-primary` | 30 项测试通过；晨曦主按钮四种状态均为白色文字，三档字号与三主题特征经浏览器复测通过 |

【事实】上述失败均来自本轮工具输出；修复后使用对应单元测试、构建、包检查或浏览器实点复验，未以单一验证层级替代其他层级。

## 5. 结论与限制

【事实】AC-01–AC-06、AC-08–AC-15 已通过；AC-07 的 CSS 规则已确认，但减少动态的浏览器行为未执行。当前结论为「本地实现与发布打包部分通过」。

【约定】在宣称完整验收通过前，需要在支持 `prefers-reduced-motion` 模拟的浏览器或真实系统设置中复验流光、脉冲与骨架动画。真实 npm 发布仍需所有者确认正式许可证、`@spaceforge` 组织权限、版本范围和当次发布授权；2026-11-26 的发布尝试分别因未登录和 npm 双重验证要求失败，未产生发布、提交或推送。
