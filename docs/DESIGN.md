# UI 设计规范要点

> 本文是设计规范的现行摘要。静态设计稿与逐屏细则见 `design/desktop/DESIGN.md`
> 与 `design/desktop/index.html`；移动端设计稿见 `design/mobile/`。

## 主题

`packages/react-ui` 内置**三主题**（按 ARC-06 规划落地）：深色（默认）、浅色、跟随系统。
主题经 CSS 语义令牌驱动，组件不写死颜色值；令牌覆盖背景/前景/主色/状态色/圆角/间距/字体。

## 组件与宿主

- 展示组件库：`packages/react-ui`（46 组件，含 overlay 与选择导航；playground 在包内
  `npm run dev --workspace=@spaceforge/react-ui` 可视化核对）。
- 桌面壳：`apps/desktop/src/renderer/src/ui/` 插件贡献宿主（ShellHost/SlotHost/
  ContributionHost），业务组件挂载于 `components/`；窗口为无边框自绘标题栏
  （`WindowBar`），布局骨架见 `layouts/`。

## 语义令牌与适配

- 令牌定义与主题切换实现在 `runtime/services/theme.ts` + `locales/`（六语言：
  zh-CN/zh-TW/en-US/ja-JP/ko-KR/de-DE）。
- 视口验收基线：桌面 `1320×860` 与 `1024×700` 两档（UI 改动必须浏览器实点）。
- 移动形态遵循 `design/mobile` 稿；组件层通过语义令牌与布局断点适配，不复制桌面 DOM 结构。
