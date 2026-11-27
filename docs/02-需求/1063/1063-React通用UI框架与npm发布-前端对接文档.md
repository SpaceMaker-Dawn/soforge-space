# 1063 React通用UI框架与npm发布 — 前端对接文档

- 文档编号：1063
- 状态：已实现
- 版本：0.1
- 日期：2026-11-26
- 适用范围：Web、React 桌面端与移动 Web 消费方的安装、主题、组件和验收
- 关联文档：[1063 React通用UI框架与npm发布 — 需求清单](1063-React通用UI框架与npm发布-需求清单.md)、[1063 React通用UI框架与npm发布 — 实施方案](1063-React通用UI框架与npm发布-实施方案.md)、[1063 React通用UI框架与npm发布 — 方案验收](1063-React通用UI框架与npm发布-方案验收.md)

## 1. 适用消费者与范围

【约定】本包面向使用 React 18.2 及以上、ReactDOM 18.2 及以上的 Web 与桌面渲染消费者；移动 Web 复用同一组件，不改变接口契约。

【约定】消费方继续拥有业务数据、页面路由、权限和接口错误映射；组件库不直接访问后端，不新增认证要求。

## 2. 用户流程与权限

| 流程 | 前置条件 | 操作 | 可见结果 | 失败与恢复 | 权限 |
| --- | --- | --- | --- | --- | --- |
| FE-01 | 包与样式已安装 | 在应用根部放置 ThemeProvider | 当前主题应用到全部组件 | 无效主题回退默认主题 | 无 |
| FE-02 | 表单数据已准备 | 输入、选择、切换开关 | 值更新，错误与禁用状态可见 | 校验失败显示关联错误，修正后可重试 | 由消费方业务决定 |
| FE-03 | 列表数据已准备 | 排序、翻页、调整页大小 | 表格与分页状态一致 | 空结果显示下一步，加载时禁止重复操作 | 由消费方业务决定 |
| FE-04 | 需要确认或补充信息 | 打开 Modal/Drawer 并确认或取消 | 浮层显示，关闭后焦点归还 | Escape、取消或允许的遮罩点击关闭 | 由消费方业务决定 |
| FE-05 | 需要反馈操作结果 | 调用 message 或使用 UiAlert | 显示类型图标、文本与关闭入口 | 自动关闭或显式关闭，不影响后续操作 | 无 |

## 3. 消费契约

### 3.1 安装与入口

```bash
npm install @spaceforge/react-ui react react-dom
```

```tsx
import { ThemeProvider, UiButton, UiField, UiInput } from '@spaceforge/react-ui'
import '@spaceforge/react-ui/styles.css'

export function App() {
  return (
    <ThemeProvider defaultTheme="ironcore">
      <UiField label="工作区名称" forId="workspace-name" required>
        <UiInput id="workspace-name" placeholder="输入工作区名称" clearable />
      </UiField>
      <UiButton variant="primary">保存</UiButton>
    </ThemeProvider>
  )
}
```

### 3.2 主题

| 属性 | 值 | 必填 | 语义 |
| --- | --- | --- | --- |
| `theme` | `ironcore\|nexus\|daylight` | 否 | 受控主题 ID |
| `defaultTheme` | `ironcore\|nexus\|daylight` | 否 | 非受控初始主题，默认 `ironcore` |
| `mode` | `dark\|light` | 否 | 受控有效模式，未传时使用主题默认模式 |
| `storageKey` | string | 否 | 非受控主题持久化键，默认 `spaceforge-react-ui-theme` |

【约定】主题切换只改变外观，不改变按钮、表单、表格或权限语义。消费方禁止在业务组件中写死 `#F0A030`、`#00F0FF` 等主题色。

### 3.3 组件 API 摘要

| 组件 | 关键属性 | 关键回调 |
| --- | --- | --- |
| UiButton | `variant`、`size`、`loading`、`disabled`、`block` | `onClick` |
| UiInput / UiTextarea | `value`、`size`、`clearable`、`showCount`、`error` | `onValueChange`、原生 `onChange` |
| UiSelect | `options`、`value`、`searchable`、`clearable`、`invalid` | `onValueChange`、`onChange` |
| UiCheckbox / UiSwitch | `checked`、`disabled`、`indeterminate` | `onCheckedChange`、原生 `onChange` |
| UiTabs / UiDropdown | `items`、`value`、`placement` | `onValueChange` / `onSelect` |
| UiPagination | `total`、`currentPage`、`pageSize` | `onValueChange({page,pageSize})` |
| UiTable | `columns`、`data`、`rowKey`、`loading`、`sortKey`、`sortOrder` | `onRowClick`、`onSortChange` |
| UiModal / UiDrawer | `open`、`title`、`size`、`confirmLoading` | `onOpenChange`、`onConfirm` |
| message | `success/error/warning/info/loading` | `close/clear` |

## 4. 交互反馈

【约定】加载中的按钮与确认操作保留尺寸并禁止重复提交；禁用控件使用原生 `disabled` 或 `aria-disabled`；错误状态同时提供危险色边框、文字与 `aria-invalid`。

【约定】表格空态、加载遮罩与骨架保持容器高度；分页页码越界时钳制到有效范围；消息最多 5 条且 loading 必须显式关闭。

【约定】弹窗打开时锁定背景滚动，Tab 焦点限制在面板内，Escape 按配置关闭，关闭后焦点归还触发元素；嵌套弹窗按栈处理。

## 5. 端侧差异与验证

| 场景 | 桌面 Web | 移动 Web | 验证方法 |
| --- | --- | --- | --- |
| 控件密度 | 默认 34px，小/大 28/40px | coarse pointer 下触控目标不小于 44px | 浏览器测量与视口检查 |
| 浮层 | 触发元素附近，边界碰撞翻转 | 小屏使用可滚动面板，保留关闭按钮 | 390px 与桌面实点 |
| 表格 | 表头吸顶，容器内横向滚动 | 复杂列不撑破页面 | 390px 无页面横向溢出 |
| 动效 | 160ms–180ms 状态过渡 | 减少动态时停止流光与脉冲 | 系统减少动态模拟 |
| 主题 | 三主题完整皮肤 | 同一主题 ID 与模式 | 三主题截图与属性断言 |

【约定】消费方完成对接后必须分别验证类型、交互、浏览器和真实业务接口；组件库测试通过不代表业务页面验收通过。
