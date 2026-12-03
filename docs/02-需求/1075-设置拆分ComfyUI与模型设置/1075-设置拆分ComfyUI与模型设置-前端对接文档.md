# 1075 设置拆分 ComfyUI 与模型设置 — 前端对接文档

| 项 | 值 |
| --- | --- |
| 需求号 | 1075 |
| 状态 | 已实现（部分验收，2026-11-29） |
| 关联文档 | [需求清单](1075-设置拆分ComfyUI与模型设置-需求清单.md) · [方案评估](1075-设置拆分ComfyUI与模型设置-方案评估.md) · [实施方案](1075-设置拆分ComfyUI与模型设置-实施方案.md) · [方案验收](1075-设置拆分ComfyUI与模型设置-方案验收.md) |

## 1. 分区与导航

| 分区 id | 导航文案（zh-CN） | 图标 | 承载组件 | 说明 |
| --- | --- | --- | --- | --- |
| `connection` | ComfyUI 设置 | `i-cpu` | `SettingsConnectionPanel` | id 不变，仅文案与内容收窄为 ComfyUI（引擎/端点/托管/通道） |
| `model` | 模型设置 | `i-link` | `SettingsModelPanel`（新增） | 语言模型展示与连通性测试；只读 |

- 两项同属「工作区」分组，`model` 紧随 `connection`。
- 窗口标题由 `App.tsx` 的 `t('settings.nav.{section}')` 提供，六语言必须同步新增 `settings.nav.model`。

## 2. 组件接口

### 2.1 `SettingsModelPanel`

```ts
export interface SettingsModelPanelProps {
  style?: CSSProperties
}
```

- 模型名：`sfConfig()?.llm.model ?? ''`；空串显示 `settings.model.unset`。
- 探测：`testLlmConnection()`（既有 IPC 投影），返回 `LlmProbeResult`；失败 `showToast(t('settings.model.probeFailed'))`。
- 不新增任何 IPC、preload 或协议字段。

### 2.2 `SettingsConnectionPanel`

- 保留 props 不变；删除 LLM 相关状态与 JSX；`testLlmConnection`、`LlmProbeResult` 导入移除。
- 页面文案键：`settings.connection.{aria,eyebrow,title,desc}` 值改为 ComfyUI 语境；其余键不变。

## 3. 词条变更（六语言同步）

| 键 | 变更 | zh-CN 值 |
| --- | --- | --- |
| `settings.nav.connection` | 值修改 | ComfyUI 设置 |
| `settings.nav.model` | 新增 | 模型设置 |
| `settings.connection.llm*`（llmTitle/llmMono/llmDesc/llmProbe/llmOnline/llmOffline/llmUnconfigured/llmModel/llmProbeFailed） | 删除 | — |
| `settings.connection.title` / `aria` | 值修改 | ComfyUI 设置 |
| `settings.connection.desc` | 值修改 | 选择附着已有 ComfyUI 或由 SoForge Harness 托管本机引擎；保存后立即探活。 |
| `settings.model.*` | 新增 | 见下 |

`settings.model` 键（zh-CN 基准）：

- `aria`：模型设置
- `eyebrow`：WORKSPACE // MODEL
- `title`：模型设置
- `desc`：查看当前语言模型并测试 OpenAI 兼容接口连通性；地址、密钥与模型由统一配置注入。
- `modelDesc`：当前模型的可连通性测试；模型配置请在 config.yaml 或 config.local.yaml 中修改。
- `unset`：未配置
- `probe`：测试模型
- `checking`：检测中…
- `online`：模型可用（{latency}ms）
- `offline`：模型不可用
- `unconfigured`：未配置模型（config.yaml → llm）
- `probeFailed`：模型探测失败
- `sourceTitle`：配置来源
- `sourceMono`：CONFIG SOURCES
- `sourceDesc`：优先读取 config.local.yaml 覆盖层，其次 config.yaml，最后进程环境变量；密钥只在宿主使用，不进入界面。

工作台词条 `composer.model.unsetHint` / `composer.model.settingsHint` 中「设置 → 连接」改为「设置 → 模型设置」。

## 4. 调用方调整

| 调用方 | 原行为 | 新行为 |
| --- | --- | --- |
| `WorkspaceView.onOpenModelSettings`（1074 模型控件菜单） | `onOpenSettings('connection')` | `onOpenSettings('model')` |
| `WorkspaceView` / `WorkspaceRail` / `RailAccountCard` 设置联合类型 | `'profile'|'general'|'appearance'|'connection'` | 追加 `'model'` |
| `RailAccountCard` 快捷齿轮（未登录/登录态） | 打开 `connection` | 不变（ComfyUI 设置） |
| `WorkspaceGenerationCard` 离线提示按钮 | `t('settings.connection.title')`（原「连接设置」） | 自动变为「ComfyUI 设置」，无代码改动 |

## 5. 验收对接（FE 判据）

| 编号 | 关联需求 | 场景/操作 | 判据 | 状态 |
| --- | --- | --- | --- | --- |
| FE-01 | R-01、R-03 | 打开设置中心，分别点击导航两项 | 设置导航出现「ComfyUI 设置」「模型设置」两项，点击分别进入对应页面 | 通过（AC-01，CDP 点击 + 两视口截图） |
| FE-02 | R-01、R-02 | 逐页浏览内容 | ComfyUI 设置页不含语言模型块；模型设置页不含引擎/端点/通道块 | 通过（AC-02、AC-03，AX 输出） |
| FE-03 | R-02 | 模型页看模型名并点击「测试模型」 | 模型页展示当前模型名或「未配置」；「测试模型」可触发探测并显示结果/错误提示 | 部分通过：web 预览下模型名降级「未配置」、探测按既有降级提示桥不可用（AC-03）；桌面窗口内真实模型名与真实探测未执行（验收 §3 真实桌面联调） |
| FE-04 | R-04 | 工作台输入区模型菜单 →「模型设置…」 | 落点为模型设置页，页面标题与 aria 为「模型设置」 | 通过（AC-04，AX 实点） |
| FE-05 | R-05 | 切六语言、查窗口标题与搜索 | 词条完整，无原始键或旧「连接」误引；窗口标题随分区正确切换 | 通过（AC-05、AC-06，键比对脚本 + 全仓检索） |
| FE-06 | R-01、R-02 | 1320×860 与 1024×700 视口 | 两页布局正常，无溢出 | 通过（AC-08，四张截图） |
