# SoForge Harness 现行架构

> 本文描述 checkout 的**当前真实状态**（2026-12-01，1070/1078 智能体域扩展后）。
> 历史需求五件套（1063–1068）与架构规划（ARC-06/07/08）已从工作区清理，按提交 `ceb3edb` 及其后各提交在 git 历史中可回溯。

## 分层总览

依赖单向：**形态层 → core → 协议栈；宿主 ↔ 形态层只经协议交互**。
五条判据由 `node scripts/check-package-boundaries.mjs` 复算：

1. `packages/*` 零 electron 引用；包之间只经入口导入，无深路径；
2. `core/` 零 `@desktop/*`、零 `apps/*`、零 `host/*` 引用（自包含）；
3. `host/src` 零 core、零 apps、零 `@desktop/*`/渲染层别名引用；
4. `apps/desktop` 的 electron 代码只在产品装配与 `host/`；
5. Harness 包全部 `private` 且 `type: module`，单一入口。

```
形态层    apps/desktop（Electron UI + 产品装配）；未来 apps/web|cli|mobile 只自带 UI 交互层与适配装配
客户端核心 core/        领域(domain) 端口(ports) 应用服务(application) 云端 BFF(api) 协议数据层(workspace) 词表(types)
宿主层    host/src/main  内核装配(harness-kernel-host/plugins/bindings) 系统绑定 bindings/ipc/*(63 handler)
协议栈    packages/harness-{core,protocol,runtime,domain,llm}  packages/react-ui
```

## 运行时（Cordis）

内核 = `packages/harness-core`（`cordis@4.0.0-rc.14` 精确锁定）。**Harness 是内核，不是应用**：
全部产品能力以插件形式装配，注册走 `ctx.effect`/`ctx.on`，卸载自动撤销；依赖用 `inject` 声明，
未就绪保持 `PENDING`，提供方消失时依赖方自动卸载、恢复后重载。

- **插件清单（22 个实现 / 27 个编译期 id，1078 起）**：`store-workspace-db`、`auth-bridge`、`audit-jsonl`、
  `confirm-native`、`llm-gateway`、`comfy-gateway`、`engine-comfyui`、`tool-registry`、`skill-registry`、
  `skill-provider-builtin`、`skill-provider-custom`、`runtime-core`、`tool-comfy-image`、`agent-runtime`、
  `agent-ip-character`、`agent-scene`、`agent-monster`、`agent-weapon`、`agent-vehicle`、`transport-mcp`、
  `transport-ipc`、`dev-hmr`（仅未打包装配）。桌面 profile 21 个、dev profile 22 个。
  已声明未实现：`tool-llm-text`、`skill-provider-extension`、`policy-approval/quota/egress`
  （归属策略批次）。
- **根服务（13）**：`store`、`auth`、`audit`、`confirm`、`skills`、`tools`、`harness`、`llm`、`models`、`comfy`、`engine`、
  `mcp`、`agents`（1070：智能体注册表 + 计划执行器，落位 `packages/harness-agent`；预设插件
  `packages/harness-agent-ip-character`（IP 角色创作）与 1078 新增的 `agent-scene`/`agent-monster`/`agent-weapon`/
  `agent-vehicle`（内容资产 `packages/harness-agent-visual`，四预设统一五步计划、技能步骤受 `skillScope`（`t2i`/`edit`）约束并由执行器强制校验、提示词由 LLM 优化并与 1079 预设提示词注入协同；执行面经封闭 `AgentGateway` 访问宿主能力，单测断言无 llm/comfy/store/secrets 句柄）。
  `KernelHostStatus.services` 布尔投影仍为 12 项——`models` 未进状态位，经内核根上下文 `ctx.models` 提供）。
- **重载**：`reloadPlugin(id)` / `disposePlugin(id)`——内核 Promise 队列串行化 dispose/reload/stop，卸载触发
  cordis 原生依赖级联（依赖方自动 PENDING→重提供自动 ACTIVE）；停止后不得重载复活；
  宿主 `status()` 每次按 Fiber 与服务事实重算，运行中关键依赖 PENDING 报 degraded，启动时 fail closed。
- **装配**：Profile（`desktop`/`mcp-only`/`dev`）→ Bundle（`host/src/main/harness-bundles.ts` 代码内常量）
  → Patch（按插件 id 覆盖配置）；桌面 profile 经 `transport-desktop` 同时装配 IPC 与 MCP，dev 额外装配 `dev-hmr`。
  插件表编译期常量，不做目录扫描、不加载第三方代码。

## 宿主（host/）

- **装配根**：`host/src/main/index.ts`——构造 WorkspaceDb/EngineManager/ComfyBridge/AuthStore/License
  等宿主对象 → 组装插件表 → `kernelHost.start()`；退出链 `kernelHost.stop() → engine.dispose()`
  （冒烟断言：插件全 ACTIVE、退出无残留）。
- **共享契约独立**：宿主只从 `harness-protocol` 消费 IPC/DTO/配置/引擎类型，工作区词表从
  `harness-domain` 消费；不反向依赖 `apps/desktop` 或 `core/`。
- **IPC 投影**：63 个 handler 按域拆在 `bindings/ipc/*`，由 `transport-ipc` 插件在 effect 内注册、
  卸载即逐个 `removeHandler`；重复 channel 拒绝覆盖，部分注册失败整体回滚。信封统一
  `{ok,data}/{ok:false,error:{code,message}}`，`HarnessToolError`/`AgentError` 的协议错误码原样保留。
  每次 invoke 建立请求级 AbortSignal，
  sender 销毁即取消；harness 请求信号中止会取消对应运行。
  内核服务（harness/llm/comfy/engine）调用期解析，宿主自有能力（db/authStore/license/tray）构造期绑定——
  内核失败时桌面数据链路仍可用。
- **确认语义**：`client === 'desktop'`（工作台 UI 起源）豁免原生确认，MCP 客户端逐次弹原生确认
  （`bindings/confirm-native.ts`，1066 登记决策）。
- **媒体协议**：`sf-media://`（工作区产物/缩略图/ComfyUI 预览），宿主投影，每请求现查账号。

## 客户端（core/ + apps/desktop）

- `core/` 自包含（判据 2）：领域、端口、应用服务、云端 BFF 客户端、协议数据层
  （`workspace/data/harnessRun.ts` 协议轮询、`workspaceSync.ts` 云端同步引擎）、词表（`types/`）。
  平板/手机/iPad 等未来客户端 = `packages/harness-*` + `core/` + 自带 UI 交互层与适配装配，
  工程执行层一行不改（门禁判据 2/3 保证）。
- `apps/desktop`：renderer（components/ui/layouts/locales/styles）、preload（桌面桥）、
  `src/shared` 作为协议类型/配置的兼容 re-export 垫片；IPC channel 与 DTO 事实源在协议包。

## 数据与引擎

- **WorkspaceDb**：`:memory:` SQLite + AES-256-GCM 整库加密快照（`workspace.db.enc`，
  密钥经 Electron safeStorage 封装）；每次变异即落盘；全表 `user_id` 键控、逐请求校验归属；
  结构版本只增（当前 v5，见 `host/src/main/workspace-db.ts` 的 `SCHEMA_VERSION`）。
- **ComfyUI 引擎**：`EngineManager` 托管子进程（managed）或外接（attach）；`ctx.engine` 暴露
  生命周期与 `endpoint()`；探活统一走 `bindings/comfy-probe.ts`。
- **模型网关**：`ctx.llm` 为委派路由（`createModelRouter`），每次调用解析当前生效来源：
  激活的用户连接（`ctx.models`，整份清单经 safeStorage 加密持久化于 `userData/models.bin`）优先，
  否则回落 `SOFORGE_LLM_*` 环境变量与 `config/` 统一配置；切换激活无需重载插件。
  未配置时 `configured=false` 且调用抛 `not_configured`。运行时配置收口 `config/`（基线层入库，
  `config.local.yaml` 本地覆盖层不入库）。

## 门禁

```bash
npm run typecheck            # 10 workspace
npm test                     # desktop/host/core/react-ui 四棵测试树
npm run build                # 各 workspace 构建
npm run smoke:desktop        # 桌面冒烟：dev profile 22 插件 ACTIVE（生产 desktop 21）、窗口加载、退出无残留
node scripts/check-package-boundaries.mjs   # 分层门禁（判据 1–5）
node scripts/contract-snapshot.mjs          # MCP 契约快照比对（默认；--write 显式覆写基线）
```
