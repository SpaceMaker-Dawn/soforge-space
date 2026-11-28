# 需求台账

> 历史需求五件套（需求清单/方案评估/实施方案/方案验收/前端对接）已从工作区清理，
> 按各需求交付提交在 git 历史中可回溯（`git log --oneline -- docs/`）。
> 新需求仍按 `.agents/skills/new-requirement-five-piece` 工作流在 `docs/02-需求/{需求号}/` 交付。

| 需求 | 主题 | 交付物现状 |
| --- | --- | --- |
| 1063 | React 通用 UI 框架与 npm 发布 | `packages/react-ui`（46 组件 + 主题/overlay，含 playground） |
| 1064 | React 通用 UI 组件扩展 | react-ui 组件扩展（同上包） |
| 1065 | 移动端主要界面改版 | `design/mobile` 静态设计稿；`apps/mobile` 待立项 |
| 1066 | 桌面技能 MCP 调用 | MCP 四工具（`transport-mcp`）+ 契约快照基线 `gates/`；契约见 [CONTRACTS.md](CONTRACTS.md) |
| 1067 | AI 模型管理与 IP 角色创作 | 模型管理：`harness-llm` + `llm-gateway` 插件 + 设置页连接测试（DeepSeek 实点）；IP 角色创作：智能体批次待立项（`agent-*` 插件 id 已预留） |
| 1068 | Harness 插件化重构 | ✅ B0–B13 全量交付：16 插件 Cordis 装配、host/ 与 core/ 提级、重载 API、契约单源、分层门禁；逐批证据见 git 历史该验收文档 §6–§10 |
| 1069 | 登录后置与窗口初始尺寸 | ✅ 已交付：窗口初始 1366×768、启动直入工作台、左下登录入口、发起生成未登录提醒；桌面实测+门禁见 `docs/02-需求/1069-登录后置与窗口初始尺寸/`（登出/过期补验待后端环境） |

## 当前进行中

- 无进行中需求。1069 登出/过期路径待后端环境补验（见其验收文档 §5）。后续候选（立项后补五件套）：智能体运行时与 IP 角色创作（1067 后半）、
  headless/远程宿主（ARC-08 P-08）、Web/CLI 形态客户端、WorkspaceView 组件化拆分。
