# 1064 React通用UI组件扩展 — 实施方案

- 文档编号：1064
- 状态：草案
- 版本：0.1
- 日期：2026-11-27
- 适用范围：`packages/react-ui` 的组件实现、样式、示例、测试与文档回填
- 关联文档：[1064 React通用UI组件扩展 — 需求清单](1064-React通用UI组件扩展-需求清单.md)、[1064 React通用UI组件扩展 — 方案评估](1064-React通用UI组件扩展-方案评估.md)、[1064 React通用UI组件扩展 — 方案验收](1064-React通用UI组件扩展-方案验收.md)、[1064 React通用UI组件扩展 — 前端对接文档](1064-React通用UI组件扩展-前端对接文档.md)

## 1. 目标与交付物

| 交付物 | 落点 | 对应需求 |
| --- | --- | --- |
| Menu、Breadcrumb、Popconfirm | `src/components/UiMenu.tsx`、`UiBreadcrumb.tsx`、`UiPopconfirm.tsx` | R-01–R-03 |
| Avatar、Badge、Radio、RadioGroup | `src/components/UiAvatar.tsx`、`UiBadge.tsx`、`UiRadio.tsx` | R-04–R-06 |
| Descriptions、Collapse、Timeline | `src/components/UiDescriptions.tsx`、`UiCollapse.tsx`、`UiTimeline.tsx` | R-07–R-09 |
| Divider、Space、Result、Segmented | `src/components/UiDivider.tsx`、`UiSpace.tsx`、`UiResult.tsx`、`UiSegmented.tsx` | R-10–R-13 |
| Tag、Empty、Table 增强 | 现有三个组件文件 | R-14–R-16 |
| 入口导出与发布清单 | `src/index.ts`、`scripts/check-package.mjs` | R-17 |
| 样式与主题回归 | `src/styles/styles.css`、相关测试 | R-18–R-20 |
| 可操作示例与设计预览 | `playground/src/main.tsx`、`playground/src/playground.css` | R-17、R-18 |
| 五件套与索引 | `docs/02-需求/1064/`、`docs/README.md`、`docs/02-需求/README.md` | R-21 |

## 2. 领域与责任

【事实】本需求是前端基础设施，不新增业务记录、数据库表、账号权限或事务；采集方式为交付物范围。

【约定】组件库负责通用交互、主题皮肤、可访问语义与本地状态；消费方负责业务数据、权限、路由、接口错误映射、排序、分页与请求。Table 的选择和展开 key 由组件维护默认状态，但数据始终来自消费方。

## 3. 用户与系统流程

### 3.1 Menu 导航

【约定】inline 模式点击父项切换子列表；vertical/horizontal 模式点击、悬停或方向键打开浮层子菜单。方向键在可用同级项间移动，Home/End 跳到首尾，Enter/Space 选择或切换，Escape 关闭当前层并归还父项焦点。选中回调只触发一次。

### 3.2 Popconfirm 确认

【约定】点击触发器打开气泡，打开后焦点进入取消按钮；Escape、取消或外部 pointerdown 关闭并归还焦点。确认回调同步或异步执行，pending 期间防重；resolve 后关闭，reject 后关闭并恢复触发器，消费方负责错误反馈。

### 3.3 Radio 与 Segmented 选择

【约定】两者使用互斥选择模型。RadioGroup 依赖原生 radio 的同名分组；Segmented 使用 radiogroup/radio 语义和 roving tabindex，方向键移动选中项，Home/End 跳转，禁用项跳过。

### 3.4 Table 选择与展开

【约定】启用 `rowSelection` 后显示选择列；表头支持全选和半选，行级 disabled 阻止选择。启用 `expandable` 后显示展开列，父行与展开区域通过 ID 关联。选择/展开均支持受控 key 数组和默认 key 数组；数据变化后只对当前可见行计算批量状态。

### 3.5 失败与恢复

【约定】Avatar 图片失败切换到 fallback/icon；Badge 非有限计数按 0 处理；Menu 找不到受控展开项时只渲染有效项；Popconfirm Promise reject 后恢复按钮；Collapse/Table 受控 key 不匹配时保持无展开/无选择，不伪造内部状态。

## 4. 契约与数据

### 4.1 公共组件契约

| 组件 | 关键属性 | 关键回调 | 语义与状态 |
| --- | --- | --- | --- |
| UiMenu | `items`、`mode`、`selectedKey`、`defaultSelectedKey`、`openKeys`、`defaultOpenKeys`、`collapsed` | `onSelect`、`onOpenChange` | 递归菜单、当前项、展开、禁用、危险 |
| UiBreadcrumb | `items`、`separator`、`maxItems`、`ariaLabel` | item `onClick` | `nav/ol`、当前页、链接/文字 |
| UiPopconfirm | `title`、`description`、`okText`、`cancelText`、`placement`、`okVariant`、`disabled`、`open/defaultOpen` | `onOpenChange`、`onConfirm`、`onConfirmError`、`onCancel` | 非模态气泡、pending、Escape、焦点归还 |
| UiAvatar | `src`、`alt`、`fallback`、`icon`、`size`、`shape`、`status` | `onError` | 图片回退、状态点、可访问名称 |
| UiBadge | `count`、`dot`、`max`、`showZero`、`tone`、`offset`、`standalone` | 无 | 计数上限、语义色、独立徽标 |
| UiRadio | `checked/defaultChecked`、`label`、`description`、`disabled` | `onCheckedChange` | 原生 radio |
| UiRadioGroup | `options`、`value/defaultValue`、`name`、`direction`、`disabled` | `onValueChange` | radiogroup、互斥、方向键 |
| UiDescriptions | `items`、`columns`、`bordered`、`size`、`layout`、`title`、`extra` | 无 | `dl/dt/dd`、跨列、响应式 |
| UiCollapse | `items`、`activeKey/defaultActiveKey`、`accordion`、`bordered`、`ghost`、`destroyInactive` | `onChange` | 展开按钮、region、受控 key |
| UiTimeline | `items`、`mode`、`reverse`、`pending` | item `onClick` | `ol/li`、状态色、自定义节点 |
| UiDivider | `type`、`orientation`、`dashed`、`plain`、`children` | 无 | `separator`、横纵方向 |
| UiSpace | `direction`、`size`、`align`、`wrap`、`block`、`split` | 无 | flex 布局、语义令牌间距 |
| UiResult | `status`、`title`、`description`、`icon`、`extra` | 由 `extra` 提供 | 状态图标 + 文案 + 操作区 |
| UiSegmented | `options`、`value/defaultValue`、`size`、`block`、`disabled` | `onValueChange` | radiogroup、roving tabindex |

### 4.2 既有组件增强契约

| 组件 | 新增属性 | 兼容约束 |
| --- | --- | --- |
| UiTag | `icon`、`bordered`、`disabled`、`visible/defaultVisible`、`onVisibleChange`、`closeAriaLabel` | 原 `tone/size/mono/dot/closable/onClose` 不变；关闭时两个回调各一次 |
| UiEmpty | `size`、`preset`、`showIcon` | 原 `icon/title/description/action/className` 不变；显式 `icon` 优先于 preset |
| UiTable | `size`、`rowSelection`、`expandable`、`emptyContent` | 原 columns/data/sort/loading/scroll/rowClick 不变；选择与展开列仅在配置时出现 |

### 4.3 Table 类型契约

```ts
interface UiTableRowSelection<T> {
  selectedRowKeys?: Key[];
  defaultSelectedRowKeys?: Key[];
  onChange?: (keys: Key[], rows: T[]) => void;
  getCheckboxProps?: (row: T) => { disabled?: boolean };
}

interface UiTableExpandable<T> {
  expandedRowKeys?: Key[];
  defaultExpandedRowKeys?: Key[];
  onExpand?: (expanded: boolean, row: T) => void;
  onExpandedRowsChange?: (keys: Key[]) => void;
  expandedRowRender: (row: T) => ReactNode;
  rowExpandable?: (row: T) => boolean;
}
```

【约定】Table 选择与展开的 key 使用现有 `rowKey` 解析结果字符串；回调 rows 只包含当前 `data` 中选中的行。组件不自动排序、切片或发起请求。

### 4.4 主题与响应式契约

【约定】所有新增颜色、边框、圆角、阴影、焦点环与禁用态只引用 `--ui-*`。BEM 类名统一使用 `ui-{component}`、`ui-{component}__{part}`、`ui-{component}--{modifier}`。coarse pointer 下主要交互目标不小于 44px，390px 下 Menu/Breadcrumb/Table 在自身容器内滚动或换行。

## 5. 实施步骤

| 步骤 | 改动批次 | 完成判据 |
| --- | --- | --- |
| I-01 | 完成五件套与索引，固定 R/D/AC/FE 映射 | 五份文件互链有效，范围与未决项清楚 |
| I-02 | 实现 Divider、Space、Badge、Avatar、Result 等低耦合展示组件 | 类型检查通过，基础状态与回退有测试 |
| I-03 | 实现 Radio/RadioGroup、Segmented、Breadcrumb、Descriptions、Timeline | 互斥选择、键盘、导航与布局语义有测试 |
| I-04 | 实现 Collapse 与增强 Tag、Empty | 受控/非受控、显隐、预设与空态行为有测试 |
| I-05 | 实现递归 Menu 与 Popconfirm | Portal、方向键、Escape、焦点归还和异步防重有测试 |
| I-06 | 增强 Table 的选择、展开、密度和自定义空态 | 全选/半选、禁用行、展开关联和吸顶不回退 |
| I-07 | 同步入口导出、包检查、Playground 示例与静态设计预览 | 40 个 `Ui*` 组件可发现，新增运行时导出全部进入清单 |
| I-08 | 执行类型、测试、库构建、示例构建、包检查与浏览器实点 | 验收文档记录实际命令、视口、主题和证据 |
| I-09 | 回填验收结果并做五件套一致性检查 | 计划与实测分开，未执行项明确标注 |

## 6. 发布与恢复

【约定】本地验证顺序为 `npm run typecheck --workspace=@spaceforge/react-ui`、`npm test --workspace=@spaceforge/react-ui`、`npm run build --workspace=@spaceforge/react-ui`、`npm run build:playground --workspace=@spaceforge/react-ui`、`npm run pack:check --workspace=@spaceforge/react-ui`。

【约定】本需求不执行 `npm publish`、git commit 或 git push。若实现后需要回退，消费方继续使用上一 npm 版本；本地未提交改动由维护者审查后回退，不自动删除既有工作树内容。

【事实】本需求不涉及数据库、持久化数据或共享环境迁移；采集方式为交付物范围。

## 7. 未决与偏差

【事实】本 checkout 缺少 STD-01、STD-02、STD-06 等文档；采集方式为 `docs/` 枚举与读取。本方案以现存 ARC-06、1063 五件套与技能规范为基线，未声称引用不存在文件的内容。

【约定】`package-lock.json` 与包清单的版本漂移不在本需求修复；若实际验证暴露安装或类型问题，先记录证据，再由维护者决定是否单独处理依赖升级。
