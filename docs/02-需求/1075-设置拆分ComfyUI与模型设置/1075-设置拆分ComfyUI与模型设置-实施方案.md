# 1075 设置拆分 ComfyUI 与模型设置 — 实施方案

| 项 | 值 |
| --- | --- |
| 需求号 | 1075 |
| 状态 | 方案已确认并实施；验收结果见[方案验收](1075-设置拆分ComfyUI与模型设置-方案验收.md)（2026-11-29） |
| 关联文档 | [需求清单](1075-设置拆分ComfyUI与模型设置-需求清单.md) · [方案评估](1075-设置拆分ComfyUI与模型设置-方案评估.md) · [方案验收](1075-设置拆分ComfyUI与模型设置-方案验收.md) · [前端对接文档](1075-设置拆分ComfyUI与模型设置-前端对接文档.md) |

## 1. 实施范围

只动渲染层（`apps/desktop/src/renderer`）与文档；不触及协议、宿主、IPC、MCP、存储。

## 2. 实施步骤

| 编号 | 步骤 | 文件 | 要点 |
| --- | --- | --- | --- |
| I-01 | 新建模型设置页 | `components/settings/SettingsModelPanel.tsx`（新增） | 页头（`settings.model.aria/eyebrow/title/desc`）+ 「当前模型」卡片：模型名取 `sfConfig()?.llm.model`，空则显示 `settings.model.unset`；「测试模型」按钮调用 `testLlmConnection`，结果行沿用旧 LLM 块结构（在线/离线/未配置 + 延迟/样例/错误码）；另附配置来源说明（config.yaml / config.local.yaml / 环境变量，只读） |
| I-02 | 摘除连接页 LLM 块 | `components/settings/SettingsConnectionPanel.tsx` | 删除 `settings.connection.llm*` 区块与相关状态/处理器/导入（`testLlmConnection`、`LlmProbeResult`、`llmProbing/llmProbe/probeLlm`）；保留引擎与通道；组件名与分区 id 不变（方案评估 2.2-A） |
| I-03 | 设置导航 | `components/SettingsScreen.tsx` | `connection` 项关键词补充 comfyui 重命名语境；其文案改由词条值提供「ComfyUI 设置」；新增 `model` 项（icon `i-link`，`settings.nav.model`，关键词 `model llm 模型 连接 语言模型 api 测试`），排在 `connection` 之后；渲染 `<SettingsModelPanel style={visibility('model')} />` |
| I-04 | 1074 入口改向 | `components/WorkspaceView.tsx`、`WorkspaceRail.tsx`、`workspace/RailAccountCard.tsx` | 设置联合类型补 `'model'`；`onOpenModelSettings` 改为 `onOpenSettings('model')`；侧栏快捷入口仍指 `connection`（ComfyUI 设置） |
| I-05 | 六语言词条 | `locales/{zh-CN,zh-TW,en-US,ja-JP,ko-KR,de-DE}/desktop.json` | `settings.nav.connection` 值改「ComfyUI 设置」；新增 `settings.nav.model`；`settings.connection` 内 `llm*` 删除、`aria/title` 改 ComfyUI 文案、`desc` 去模型化；新增 `settings.model` 块（aria/eyebrow/title/desc/modelLabel/modelDesc/model/unset/probe/checking/online/offline/unconfigured/probeFailed/sourceTitle/sourceMono/sourceDesc） |
| I-06 | 1074 文案联动 | `locales/*/workspace.json` 的 `composer.model.unsetHint/settingsHint` | 「设置 → 连接」改为「设置 → 模型设置」；说明 `settings.model.settings` 菜单名保持不变 |
| I-07 | 文档 | `docs/README.md`、`docs/REQUIREMENTS.md`、1074 前端对接文档 | 登记 1075；1074 FE 文档加「1075 调整」注记（跳转目标与文案变更），不改其验收历史证据 |

## 3. 关键实现约束

- 模型页不提供地址/密钥/模型编辑，全部沿用统一配置（`config/config.yaml` → `config.local.yaml` → 环境变量）。
- `sfConfig()` 在 web 预览返回 null，模型名降级为「未配置」；不新增 IPC。
- 探测按钮失败时 toast `settings.model.probeFailed`；探测结果状态仅存组件内，不持久化。
- 删除 `settings.connection.llm*` 前全仓检索确认仅 `SettingsConnectionPanel` 引用。
- 新分区 id `model` 加入 `WorkspaceView`/`WorkspaceRail`/`RailAccountCard` 的联合类型，保持类型链一致。

## 4. 验证计划

1. `npm run typecheck`、`npm run build`、`npm test --workspaces --if-present`。
2. `node scripts/check-package-boundaries.mjs`、`node scripts/contract-snapshot.mjs --check`（应无差异）。
3. `npm run smoke:desktop`。
4. 浏览器 `dev:web`：设置导航出现「ComfyUI 设置」「模型设置」；ComfyUI 页无模型块；模型页显示「未配置」与测试按钮；从工作台输入区模型菜单「模型设置…」直达模型设置页；两视口（1320×860、1024×700）截图核对。
5. 六语言键完整性脚本核对（zh-CN 为基准比对其余五语言）。
