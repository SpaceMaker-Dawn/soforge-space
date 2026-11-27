# 1064 React通用UI组件扩展 — 前端对接文档

- 文档编号：1064
- 状态：草案
- 版本：0.1
- 日期：2026-11-27
- 适用范围：Web、React 桌面端与移动 Web 消费方
- 关联文档：[1064 React通用UI组件扩展 — 需求清单](1064-React通用UI组件扩展-需求清单.md)、[1064 React通用UI组件扩展 — 方案评估](1064-React通用UI组件扩展-方案评估.md)、[1064 React通用UI组件扩展 — 实施方案](1064-React通用UI组件扩展-实施方案.md)、[1064 React通用UI组件扩展 — 方案验收](1064-React通用UI组件扩展-方案验收.md)

## 1. 适用消费者与范围

【约定】本包继续面向 React 18.2 及以上、ReactDOM 18.2 及以上的 Web 与桌面渲染消费者；移动 Web 复用同一组件，不改变 API。

【约定】消费方继续拥有业务数据、路由、权限、排序、分页和接口错误映射。本需求不新增后端端点、认证要求或数据库字段，也不要求既有应用立即替换 Tag、Empty、Table。

## 2. 用户流程与权限

| 流程 | 前置条件 | 操作 | 可见结果 | 失败与恢复 | 权限 |
| --- | --- | --- | --- | --- | --- |
| FE-01 | 菜单数据已准备 | 选择父项、子项或动作 | 展开子菜单并高亮当前项 | Escape 逐层关闭，焦点回到父项 | 由消费方业务决定 |
| FE-02 | 页面层级已准备 | 点击面包屑链接 | 进入对应层级，当前页不可重复导航 | 禁用项不响应，链接失败由消费方处理 | 由消费方业务决定 |
| FE-03 | 需要就地确认 | 打开 Popconfirm 并确认 | pending 防重，成功后关闭 | 取消/Escape 关闭；reject 后关闭并恢复焦点，消费方提示错误 | 由消费方业务决定 |
| FE-04 | 需要展示头像或计数 | 渲染 Avatar/Badge | 图片、回退、状态点和计数可见 | 图片失败回退；计数按 max 截断 | 无 |
| FE-05 | 需要互斥选择 | 操作 RadioGroup/Segmented | 当前项更新且仅一项选中 | 禁用项跳过，受控值由消费方更新 | 无 |
| FE-06 | 需要详情或时间序列 | 渲染 Descriptions/Timeline | 标签值或节点顺序清晰 | 长文本换行，移动端布局收敛 | 无 |
| FE-07 | 需要按需展开内容 | 操作 Collapse | 展开/收起对应区域 | accordion 自动关闭其他项，销毁模式移除内容 | 无 |
| FE-08 | 需要布局或结果反馈 | 组合 Space/Divider/Result | 间距、分隔和状态操作区一致 | 长内容不撑破页面，状态同时有图标与文案 | 无 |
| FE-09 | 需要表格选择与展开 | 勾选行或展开详情 | 选择 key、展开 key 与区域同步 | 禁用行不可选，空态可提供操作 | 由消费方业务决定 |
| FE-10 | 需要标签显隐或空态 | 关闭 Tag 或渲染 Empty | 标签消失或显示对应空态 | 受控 visible 不自行改变；空态操作由消费方处理 | 无 |

## 3. 消费契约

### 3.1 安装与入口

```bash
npm install @spaceforge/react-ui react react-dom
```

```tsx
import {
  ThemeProvider,
  UiBreadcrumb,
  UiMenu,
  UiPopconfirm,
  UiTable,
  UiTag
} from '@spaceforge/react-ui'
import '@spaceforge/react-ui/styles.css'

export function Workspace() {
  return (
    <ThemeProvider defaultTheme="ironcore">
      <UiBreadcrumb items={[
        { key: 'home', title: '工作区', href: '/' },
        { key: 'assets', title: '资产' }
      ]} />
      <UiMenu
        mode="inline"
        defaultSelectedKey="assets"
        defaultOpenKeys={['workspace']}
        items={[
          { key: 'workspace', label: '工作区', children: [
            { key: 'assets', label: '资产' },
            { key: 'members', label: '成员' }
          ] }
        ]}
      />
      <UiTag visible closable onVisibleChange={() => {}}>可关闭标签</UiTag>
      <UiPopconfirm title="删除资产？" onConfirm={() => Promise.resolve()}>
        <button type="button">删除</button>
      </UiPopconfirm>
      <UiTable
        columns={[{ key: 'name', title: '名称' }]}
        data={[{ id: '1', name: '轨道维修站' }]}
        rowKey="id"
        rowSelection={{}}
        expandable={{ expandedRowRender: (row) => <div>{row.name} 详情</div> }}
      />
    </ThemeProvider>
  )
}
```

### 3.2 新增组件 API 摘要

| 组件 | 必填/常用属性 | 受控入口 | 关键回调 |
| --- | --- | --- | --- |
| UiMenu | `items`、`mode`、`selectedKey/defaultSelectedKey`、`openKeys/defaultOpenKeys` | selected/open keys | `onSelect`、`onOpenChange` |
| UiBreadcrumb | `items`、`separator`、`maxItems` | 无 | item `onClick` |
| UiPopconfirm | `title`、`children`、`open/defaultOpen`、`placement` | `open` | `onOpenChange`、`onConfirm`、`onConfirmError`、`onCancel` |
| UiAvatar | `src`、`alt`、`fallback/icon`、`size`、`shape`、`status` | 无 | `onError` |
| UiBadge | `count`、`dot`、`max`、`showZero`、`tone`、`standalone` | 无 | 无 |
| UiRadio | `checked/defaultChecked`、`label`、`description` | `checked` | `onCheckedChange` |
| UiRadioGroup | `options`、`value/defaultValue`、`name`、`direction` | `value` | `onValueChange` |
| UiDescriptions | `items`、`columns`、`bordered`、`size`、`layout`、`title`、`extra` | 无 | 无 |
| UiCollapse | `items`、`activeKey/defaultActiveKey`、`accordion`、`destroyInactive` | active keys | `onChange` |
| UiTimeline | `items`、`mode`、`reverse`、`pending` | 无 | item `onClick` |
| UiDivider | `type`、`orientation`、`dashed`、`plain` | 无 | 无 |
| UiSpace | `direction`、`size`、`align`、`wrap`、`split` | 无 | 无 |
| UiResult | `status`、`title`、`description`、`icon`、`extra` | 无 | 由 extra 提供 |
| UiSegmented | `options`、`value/defaultValue`、`size`、`block`、`disabled` | `value` | `onValueChange` |

### 3.3 增强组件 API 摘要

| 组件 | 新增属性 | 说明 |
| --- | --- | --- |
| UiTag | `icon`、`bordered`、`disabled`、`visible/defaultVisible`、`onVisibleChange`、`closeAriaLabel` | `visible` 为受控显隐；`onClose` 保留 |
| UiEmpty | `size`、`preset`、`showIcon` | `preset=data/search/filter/error`；显式 `icon` 优先 |
| UiTable | `size`、`rowSelection`、`expandable`、`emptyContent` | 选择与展开 key 使用 `rowKey`；不自动排序或分页 |

### 3.4 枚举与边界

| 枚举 | 值 |
| --- | --- |
| Menu mode | `inline`、`vertical`、`horizontal` |
| Empty preset | `data`、`search`、`filter`、`error` |
| Result status | `success`、`error`、`info`、`warning`、`403`、`404`、`500` |
| Timeline mode | `left`、`right`、`alternate` |
| Descriptions/Table/Segmented size | `small`、`default`、`large` |
| Badge/Tag/Timeline tone | `default`、`primary`、`success`、`warning`、`danger`、`info` |

【约定】新增枚举只增不改义；消费方不得把任意 CSS 颜色传给语义 tone。尺寸数值仅用于 Avatar/Space 等允许显式数值的属性，其他尺寸使用语义档位。

## 4. 交互反馈

【约定】Menu 与 Popconfirm 浮层通过 Portal 挂载，关闭后焦点归还触发器；Popconfirm 不使用模态遮罩、滚动锁或 Tab 陷阱，因为关键确认文案必须能在不遮挡页面的情况下阅读和取消。

【约定】异步确认期间确认与取消按钮禁用，确认按钮显示 loading；Promise resolve 后关闭，reject 后关闭并恢复触发器，`onConfirmError(error)` 接收原始异常，消费方通过它配合 `message` 或 `UiAlert` 展示失败原因。组件不吞掉错误，也不伪造成功。

【约定】RadioGroup 与 Segmented 只允许一个选中值；受控值未更新时视图保持消费方传入值。Collapse accordion 最多展开一项；Table 全选只作用于当前可勾选行，禁用行不进入批量选择。

【约定】Empty 保留标题、描述和操作入口；Avatar 图片失败回退；Badge 超过 max 显示 `max+`；Result 同时使用图标与标题表达状态，不能只靠颜色。

## 5. 端侧差异与验证

| 场景 | 桌面 Web | 移动 Web | 验证方法 |
| --- | --- | --- | --- |
| Menu | inline/vertical/horizontal 均可，子菜单浮层边界翻转 | inline 单列，浮层限制视口宽度 | 键盘与指针实点，390px 无页面横向溢出 |
| Breadcrumb | 完整路径横向排列 | 长路径在自身容器内滚动或省略 | DOM 语义与布局测量 |
| Popconfirm | 触发器附近气泡 | 限制最大宽度并保留取消按钮 | 异步、Escape、外部点击与焦点检查 |
| Table | 吸顶表头、容器内滚动、选择/展开列 | 复杂列在表格容器内横向滚动 | 滚动测量与选择/展开测试 |
| 触控密度 | 默认 34px，小/大 28/40px | 主要目标不小于 44px | 计算样式与目标尺寸检查 |
| 动效 | 120ms–200ms 状态过渡 | 减少动态时停止非必要动画 | 媒体模拟或明确记录未执行 |

【约定】消费方完成对接后必须分别验证类型、交互、浏览器和真实业务接口；组件库测试通过不代表业务页面验收通过。
