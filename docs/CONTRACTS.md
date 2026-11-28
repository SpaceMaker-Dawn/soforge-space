# SoForge Harness 契约

> 客户端与宿主之间的**事实源**是 `packages/harness-protocol`（方法、事件、错误码、词表、
> 结构校验器）。Electron IPC 与 MCP 都只是它的投影。改契约前先读本文件；
> **字段只增不删，枚举只增不改义**，改契约必须同批更新协议、投影类型与本文。

## MCP 四工具（冻结）

MCP 传输（`packages/harness-runtime` → `transport-mcp` 插件，HTTP on 127.0.0.1 + Bearer token +
Origin/Host 校验）暴露且仅暴露四个工具；`skillId` 与逐次确认行为冻结：

| 工具 | 语义 |
| --- | --- |
| `skills.list` | 列出宿主层 `comfyui` 类别技能（含启停过滤与不可用原因） |
| `skills.invoke` | 逐次确认后提交生成；`params` 封闭，未知字段拒绝 |
| `runs.get` | 按 `runId` 取运行快照（幂等，终态不可逆） |
| `runs.cancel` | 取消在途运行并回传 ComfyUI stop 结果（失败进快照与审计） |

- 协议版本串：`2025-03-26` / `2025-06-18` / `2025-11-25` / `2026-07-28`（legacy 与 modern 双分发）。
- `llm-text` 类技能默认不对 MCP 暴露；`agents.*` 默认不注册。
- 快照基线：`gates/mcp-tools.snapshot.json`（`contract-snapshot.mjs` 默认比对，
  `--write` 显式覆写；基线变更必须随契约变更同批提交）。

## 错误分类

协议侧定义 18 类（`HarnessErrorCode`，唯一定义源 `harness-protocol`）：
`invalid_arguments`、`not_authenticated`、`access_denied`、`skill_disabled`、`permission_denied`、
`capability_denied`、`extension_disabled`、`confirmation_denied`、`run_limit`、`quota_exceeded`、
`engine_offline`、`provider_offline`、`run_not_found`、`parent_cancelled`、`execution_failed`、
`service_unavailable`、`plugin_unavailable`、`forbidden`。

运行时冻结发射面为其中 10 类子集：`invalid_arguments`、`not_authenticated`、`access_denied`、
`skill_disabled`、`permission_denied`、`run_limit`、`engine_offline`、`run_not_found`、`forbidden`、
`execution_failed`。新增错误码只增不改义。

## 方法与事件（目标 RPC 契约）

`HARNESS_METHODS`：`host.describe`、`skills.list`、`skills.invoke`、`runs.get`、`runs.cancel`、
`agents.list`、`agents.run`、`agents.run.get`、`agents.run.cancel`、`sessions.list`。
事件：`run/updated`、`skills/changed`、`host/status`、`agent/step`。
`agents.*` 与 `sessions.list` 为类型级声明，宿主尚未实现（对应智能体批次）。

## IPC 投影（桌面）

- channel 常量与桌面专属类型：`apps/desktop/src/shared/ipc.ts`；
- 信封与工作台数据词表唯一定义源：`core/types/ipc.ts`（桌面侧 re-export）；
- 云端 BFF 词表：`core/types/schema.ts`（与后端路由表同批维护）+ `core/types/index.ts`
  （ApiResponse/PageResult 信封与语义别名）；
- handler 分域：`host/src/main/bindings/ipc/{app,window,auth,harness,comfy,engine,files,
  workspace,session,data,skill,plugins}-ipc.ts`。

## 隔离与安全

- 智能体上下文按 ARC-07 目标：`ctx.isolate('llm').isolate('comfy')`，只拿作用域 `skills`、
  白名单 `tools`、只写 `persist`（落地于智能体批次）。
- MCP 传输安全：Bearer token `timingSafeEqual`、Host/Origin 校验、72MB body 上限。
- 密钥：API Key/令牌/加密密钥不进协议消息、日志、审计与任务快照；本地密钥走
  `config/config.local.yaml`（已忽略）。
