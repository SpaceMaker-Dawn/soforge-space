# SoForge Harness 文档索引

> 文档集按 1068 插件化重构交付后的**当前状态**维护（2026-11-28）。
> 历史文档（1063–1068 五件套、ARC-06/07/08 架构规划、工作日志）已清理，
> 按对应提交在 git 历史中可回溯；历史架构规划中被后续批次取代或延期处，
> 以 [ARCHITECTURE.md](ARCHITECTURE.md) 的当前状态为准。

| 文档 | 内容 |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 现行架构：分层、Cordis 插件清单与服务、宿主投影、客户端核心、数据与引擎、门禁 |
| [CONTRACTS.md](CONTRACTS.md) | 契约事实源：MCP 四工具（冻结）、错误分类、目标 RPC 方法与事件、IPC 投影、隔离与安全 |
| [REQUIREMENTS.md](REQUIREMENTS.md) | 需求台账：1063–1068 交付物现状、后续候选 |
| [DESIGN.md](DESIGN.md) | UI 设计规范要点：三主题、语义令牌、组件宿主、视口验收基线 |
| [../README.md](../README.md) | 项目入口：架构总览、多形态接入路径、工程命令 |
| [../AGENTS.md](../AGENTS.md) | AI 代理协作约定：角色、判断顺序、红线 |

## 在研需求

- [1069 登录后置与窗口初始尺寸](02-需求/1069-登录后置与窗口初始尺寸/1069-登录后置与窗口初始尺寸-需求清单.md)（已交付，登出/过期补验待后端环境）：
  窗口初始尺寸 1366×768；登录后置到 AI 工作台（左下登录入口 + 发起生成时提醒未登录）。
  五件套位于 [docs/02-需求/1069-登录后置与窗口初始尺寸/](02-需求/1069-登录后置与窗口初始尺寸/)。

## 文档策略

- 文档与代码同批更新；「实际结果」没有可复算证据不得写成已通过。
- 门禁判据以脚本为准（`scripts/check-package-boundaries.mjs`、
  `scripts/contract-snapshot.mjs`），不靠文档描述。
- 新需求按 `.agents/skills/new-requirement-five-piece` 工作流交付五件套后进入实现。
