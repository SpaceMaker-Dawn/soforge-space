# SoForge Harness

SoForge Harness 是一套参照 DeepSeek Harness（DSH）架构范式构建的 AI 工作台工程：
**一套核心执行体，多形态客户端即插即用**——桌面端之外，Web、CLI、平板与手机等
未来客户端复用同一批核心架构层，各形态只自带自己的 UI 交互层与适配装配，
不影响工程执行。

## 架构总览

```
┌───────────────────────── 形态层（UI 交互，互不影响执行） ─────────────────────────┐
│  apps/desktop   桌面形态：Electron UI（renderer/preload）+ 产品装配与打包         │
│  ui/react-ui           展示组件库（39 个 Ui* 组件 + 三主题令牌），只被形态层引用  │
│  （未来）apps/web、apps/cli、apps/mobile —— 只自带 UI 交互层与适配装配           │
├───────────────────────── 客户端核心（形态无关，跨形态复用）──────────────────────┤
│  core/   领域（domain）/ 端口（ports）/ 应用服务（application）/          │
│                 云端 BFF 客户端（api/）/ 协议数据层（harnessRun、workspaceSync）/ │
│                 词表（types/）—— 纯 TS，零 DOM/Electron，零 @desktop 依赖        │
├───────────────────────── 宿主层（系统能力绑定，按形态提供）──────────────────────┤
│  host/src/main/  内核装配（harness-kernel-host/plugins/bindings）+ 系统绑定 +    │
│                  bindings/ipc/* IPC 投影（66 个 handler，transport-ipc 插件承载）│
├───────────────────────── 协议栈（一切能力的唯一来源）────────────────────────────┤
│  packages/harness-mode      五层·模式：档位与输入形态路由词表                    │
│  packages/harness-agent     五层·智能体：注册表、执行器与 8 份编译期预设         │
│  packages/harness-skill     五层·技能：内置技能声明与 SKILL.md 约束              │
│  packages/harness-tool      五层·工具：能力标签、工具目录与 id 词表              │
│  packages/harness-workflow  五层·工作流：ComfyUI 工作流唯一编译入口              │
│  packages/harness-domain    工作区类型残留（会话/工作区/锁/提示词预设）          │
│  packages/harness-core      Cordis 内核：插件装配/重载/级联（25 插件实现）       │
│  packages/harness-protocol  契约唯一定义源（线上契约 + RPC 目标契约）            │
│  packages/harness-runtime   执行引擎、技能注册表与 MCP 传输                      │
│  packages/harness-llm       模型网关与 OpenAI 兼容适配器                         │
└──────────────────────────────────────────────────────────────────────────────┘
```

## DSH 式分层契约（机械判据）

依赖单向：**形态层 → core → 协议栈；宿主 ↔ 形态层只经协议交互**。
以下判据由 `node scripts/check-package-boundaries.mjs` 复算，任何违规都会让门禁变红：

1. `packages/*` 与 `ui/*` 零 electron 引用；包之间只经入口导入，无深路径；
2. `core/` 零 `@desktop/*`、零 `apps/*`、零 `host/*` 引用（自包含）；
3. `host/src` 零 core、零渲染层引用（宿主与客户端只经协议交互）；
4. `apps/desktop` 的 electron 代码只在产品装配与 `host/`；
5. 密钥不进协议消息、日志、审计与任务快照；本地密钥走 `config/config.local.yaml`（已忽略）。

运行时配置统一收口在 `config/`：`config.yaml` 为基线/生产层（入库，随安装包 resources 携带，永不含密钥），
`config.local.yaml` 为本地/开发覆盖层（已忽略，可含本机密钥），加载优先级为
内置默认 → config.yaml → config.local.yaml → 进程环境变量；模板见 `config/config.local.example.yaml`。

## 多形态接入路径（UI 交互层不影响工程执行）

| 形态 | 宿主 | 客户端复用 | 状态 |
| --- | --- | --- | --- |
| 桌面（Electron） | `host/`（desktop profile，24 插件） | core + 协议栈 | ✅ 本期交付 |
| CLI / Web / 移动 | 同一批 `packages/`，headless/远程宿主按需求立项 | core + 协议栈 + 自带 UI | 架构就绪，立项即接 |

新增形态时：只新建 `apps/<form>/`（UI 交互层 + 适配装配），或为无系统能力的形态
启用 headless/远程宿主 profile；内核、协议、宿主装配与 core 一行不改——
这是 `core` 自包含门禁（判据 2/3）保证的。

## 工程命令

```bash
npm run typecheck            # 全 workspace 类型检查
npm test                     # 桌面/host/core/react-ui 四棵测试树
npm run build                # 各 workspace 构建
npm run smoke:desktop        # 桌面冒烟：装配/窗口/退出顺序 + 插件数断言
node scripts/check-package-boundaries.mjs   # 分层门禁（见上）
node scripts/contract-snapshot.mjs --check  # MCP 四工具契约快照比对
```

要求 Node `>=24.16.0`（24.21.0 已验证）。开发调试：`npm run dev:desktop`
（Electron）与 `npm run dev:desktop:web`（浏览器设计态核对，端口 5199）。

## 文档

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 现行架构（分层、插件、宿主、客户端核心、门禁）
- [docs/CONTRACTS.md](docs/CONTRACTS.md) — 契约事实源（MCP 四工具、错误分类、IPC 投影）
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — 需求台账
- [docs/DESIGN.md](docs/DESIGN.md) — UI 设计规范要点
- [AGENTS.md](AGENTS.md) — AI 代理协作约定
