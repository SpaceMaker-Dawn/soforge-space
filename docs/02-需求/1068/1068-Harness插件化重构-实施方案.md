# 1068 Harness 插件化重构 — 实施方案

- 文档编号：1068
- 状态：待评审
- 版本：0.1
- 日期：2026-11-27
- 适用范围：包拆分、Cordis 装配、协议与投影、智能体与技能承载、Electron 绑定收口、迁移批次
- 关联文档：[1068 需求清单](1068-Harness插件化重构-需求清单.md)、[1068 方案评估](1068-Harness插件化重构-方案评估.md)、[1068 方案验收](1068-Harness插件化重构-方案验收.md)、[1068 前端对接文档](1068-Harness插件化重构-前端对接文档.md)、[ARC-07 Harness 技能与智能体架构](../../04-架构全景/ARC-07-Harness技能与智能体架构.md)、[ARC-08 项目级 Harness 架构](../../04-架构全景/ARC-08-项目级Harness架构.md)

## 1. 目标与交付物

【约定】本期把现有能力搬到目标包结构，并保证外部行为不变：I-01–I-05 只改边界与调用路径，I-06–I-07 才引入文本技能与智能体骨架，I-09 删除旧路径。交付物以包为单位，不以目录搬迁为目标。

| 交付物 | 计划落点 | 对应需求/决策 |
| --- | --- | --- |
| 客户端协议：方法、事件、错误、版本协商 | `packages/harness-protocol` | R-06；D-04、D-13 |
| 内核：根上下文、服务声明、Profile/Bundle/Patch、`ctx.effect` 规范 | `packages/harness-core` | R-03、R-04、R-08；D-01、D-02、D-09 |
| 技能定义与分层注册表 | `packages/harness-skill` | R-02；D-06 |
| 内置技能描述符 | `packages/harness-skill-builtin` | R-02；D-06 |
| 自定义 ComfyUI 技能提供方 | `packages/harness-skill-comfy` | R-02；D-06 |
| `comfy.*` 工具 | `packages/harness-tool-comfy` | R-03；D-02、D-06 |
| `llm.*` 工具与模型适配 | `packages/harness-tool-llm`、`packages/harness-llm` | R-03；D-02 |
| 智能体运行时与最小预设 | `packages/harness-agent`、`packages/harness-agent-ip-character` | R-05；D-07、D-08 |
| 存储端口 | `packages/harness-store` | R-01；D-11 |
| MCP 投影 | `packages/harness-transport-mcp` | R-01、R-06；D-04、D-13 |
| Electron 绑定：安全存储、工作台库、原生确认、用户目录、IPC | `apps/desktop/src/main/bindings/` | R-07、R-12；D-03 |
| 装配与开关 | `apps/desktop/src/main/harness/`、`config/harness.*` | R-08、R-09；D-05、D-09 |
| 边界检查与契约快照脚本 | `scripts/check-package-boundaries.mjs`、`scripts/contract-snapshot.mjs` | E-02、E-05 |
| 文档修正 | `AGENTS.md`、`docs/README.md`、`docs/02-需求/README.md` | R-10；D-12 |

## 2. 领域与责任

| 模块 | 职责 | 禁止事项 |
| --- | --- | --- |
| `harness-protocol` | 方法与事件的纯类型、参数校验、错误分类、版本区间 | 不依赖 Node、Electron、内核；不定义业务规则 |
| `harness-core` | 根上下文、服务声明、装配、`ctx.effect` 约定、Fiber 状态诊断 | 不内置具体技能；不读密钥；不依赖 Electron |
| `harness-skill` | 分层注册表、快照、`skills/change`、完整性语义 | 不执行技能；不访问网络与文件系统 |
| `harness-skill-builtin` / `-comfy` | 把来源转成描述符并注册 | 不持有执行器；不读密钥 |
| `harness-tool-comfy` / `-tool-llm` | 工具执行、参数映射、结果归一 | 不发终态；不写库；不读密钥 |
| `harness-llm` | 适配器、能力协商、外发与配额钩子 | 不向调用方返回密钥或原始请求头 |
| `harness-agent` | 预设解析、计划推进、准入事件、三层聚合 | 不直连引擎与模型；不持有存储句柄 |
| `harness-store` | 运行、绑定、授权、会话日志的端口 | 不实现具体数据库；不含 Electron |
| `harness-transport-mcp` | MCP 协议与四工具投影 | 不改写参数语义；不实现业务规则 |
| `apps/desktop/src/main/bindings` | 系统能力实现与 IPC 映射 | 不复制包内规则；不新增业务判断 |
| `apps/desktop/src/main/harness` | 装配根、开关、诊断 dump | 不成为第二个内核 |

【约定】依赖方向：`apps → packages`，`packages` 之间只经内核服务；`harness-core` 只依赖 `harness-protocol`；能力包不得互相 import。每个包只暴露单一入口，深路径引用视为违规。

## 3. 用户与系统流程

### 3.1 启动与装配

1. 主进程读取 `harness.runtime` 开关与 profile（`desktop`、`mcp-only`）。
2. `cordis` 为 `cordis` 时创建根上下文，按 bundle 顺序装配插件；为 `legacy` 时走旧入口。
3. 基础设施插件提供 `store`、`auth`、`audit`、`confirm`；网关提供 `llm`、`comfy`。
4. 技能与工具注册表就绪，提供方注册描述符并发出 `skills/change`。
5. 智能体预设注册；MCP 与 IPC 传输开始接入。
6. 任一插件失败时记录 Fiber 状态与原因，依赖方保持 `PENDING`，其余功能可用。

### 3.2 外部 MCP 调用（行为不变）

1. 传输层校验 Host、Origin、Bearer 令牌与协议版本。
2. 取宿主层 `comfyui` 技能视图，解析 `skillId` 与参数。
3. 运行时创建 `SkillRun`，检查账号、许可、并发与配额。
4. `tools/pre-execute` 流水线完成逐次原生确认；拒绝则审计并返回 `confirmation_denied`。
5. 执行 `comfy.*` 工具，事件推进进度；终态写审计与元数据。
6. `runs.get` 返回结构化结果、图片内容与 artifact 地址；地址仍需令牌。

### 3.3 工作台本地生成（渲染层去编排）

1. 渲染层经协议调用 `skills.invoke`，`origin` 由宿主判定为 `workbench`。
2. 运行时走同一套并发、取消与产物登记；确认策略为 `none`（用户已在界面主动发起）。
3. 进度与产物经 `run/updated` 事件推送；渲染层不再 import 工作流与 ComfyUI 模块。
4. 失败与取消的提示与重构前一致，不新增弹窗。

### 3.4 智能体最小运行

1. 经协议 `agents.run` 提交，`requestId` 幂等。
2. 创建 `AgentRun`，派生隔离上下文：`isolate('llm')`、`isolate('comfy')`。
3. 仅在子上下文提供作用域 `skills`、白名单 `tools`、只写 `persist`。
4. 按声明式计划推进步骤；每步经 `agent/pre-step` 准入，结果落会话日志。
5. 取消传播到步骤与技能运行；终态聚合，失败步骤不覆盖已成功产物。

### 3.5 退出、账号切换与开关回退

1. 停止接入 → 取消非终态运行 → 停止 ComfyUI 任务 → `ctx.dispose()` 递归撤销。
2. 顺序敏感的清理放在同一 `ctx.effect` 中串行等待。
3. 开关切回 `legacy` 时先 drain，再销毁根上下文；数据不迁移、不回滚，旧实现读取同一份存储。
4. 重启后非终态运行标记为 `interrupted`，不恢复网络请求。

## 4. 契约与数据

### 4.1 协议方法

| 方法 | 输入 | 结果 | 主要错误 |
| --- | --- | --- | --- |
| `host.describe` | 无 | 宿主形态、能力清单、`schemaVersion` | `service_unavailable` |
| `skills.list` | 作用域、类别过滤 | 技能条目、来源、可用性与原因 | `not_authenticated`、`access_denied` |
| `skills.invoke` | `skillId`、输入、`requestId` | `runId` 与初始快照 | `invalid_arguments`、`skill_disabled`、`run_limit` |
| `runs.get` | `runId` | 状态、进度、产物引用、错误 | `run_not_found`、`forbidden` |
| `runs.cancel` | `runId` | 当前或取消后的快照 | `run_not_found`、`cancel_failed` |
| `agents.list` | 无 | 预设、版本、能力、可用性 | `not_authenticated` |
| `agents.run` | `presetId`、输入、`requestId` | `agentRunId` 与计划快照 | `capability_denied`、`model_required` |
| `agents.run.get` / `cancel` | `agentRunId` | 运行、步骤与错误 | `run_not_found`、`forbidden` |
| `sessions.list` | 过滤 | 会话与事件游标 | `not_authenticated` |

【约定】事件为 `skills/changed`、`run/updated`、`agent/step`、`host/status`，只推状态、阶段、进度与产物引用，不推 prompt 原文、密钥或完整模型响应。

### 4.2 投影关系

| 外部入口 | 投影到 | 规则 |
| --- | --- | --- |
| MCP `skills.list` | 协议 `skills.list` | 只取宿主层 `mcpExposure=true`；字段只增不改 |
| MCP `skills.invoke` | 协议 `skills.invoke` | 参数校验与逐次确认保持 1066 口径 |
| MCP `runs.get` / `cancel` | 协议 `runs.get` / `cancel` | 结果附加图片内容与 artifact 地址 |
| Electron IPC | 同名方法映射 | 只做参数校验与 `IpcResult` 信封；错误分类与协议一致 |

【约定】`origin`、`ownerId`、端点与路径不进入协议参数：由宿主的传输绑定判定与注入，客户端不能自称 `workbench`。

### 4.3 数据

【计划】沿用 1067 的结构版本 v5，只新增：`agent_runs`、`agent_steps`、`skill_runs`、`harness_events`、`agent_grants`、`egress_grants`、`harness_skill_bindings`。既有 `skill_settings`、`custom_skills`、`workspace` 快照不改写、不双写。

【约定】密钥仍由 `ai-secrets.bin` 承载，只在宿主的 `llm-gateway` 隔离子上下文可读；运行快照与会话日志不保存密钥、Authorization 或未脱敏响应。

## 5. 实施步骤

| 步骤 | 关联决策 | 改动批次 | 完成判据 | 对应验收 |
| --- | --- | --- | --- | --- |
| I-01 | D-14 | 记录基线：构建产物、MCP 契约样本、现有测试结果、主进程启动耗时 | 基线文件入库，后续每批可比对 | AC-01、AC-02 |
| I-02 | D-01、D-02、D-04 | 新建 `harness-protocol`、`harness-core` 空壳与边界检查脚本 | `packages/*` 无 electron import；类型检查通过 | AC-03、AC-04 |
| I-03 | D-01、D-03、D-09 | 根上下文与基础设施插件；旧运行时委托；加 `harness.runtime` 开关 | 两种开关下启动、退出、账号切换行为一致 | AC-05、AC-06 |
| I-04 | D-02、D-05、D-06 | 技能/工具拆包；MCP 传输迁为包；注册表归一三类来源 | 四工具契约快照一致；技能列表含不可用原因 | AC-07、AC-08 |
| I-05 | D-04、D-14 | 渲染层去编排，本地生成改走协议 | 浏览器实点生成、取消、产物一致 | AC-09、AC-10 |
| I-06 | D-02、D-13 | 模型网关、适配器与 `text` 技能（与 1067 共用批次） | 连接测试与结构化校验通过；文本默认不对 MCP 暴露 | AC-11、AC-12 |
| I-07 | D-07、D-08 | 智能体运行时骨架与最小预设；隔离与准入事件 | 隔离断言通过；运行、取消、重试可复现 | AC-13、AC-14 |
| I-08 | D-03、D-05 | Electron 绑定收口；patch 与诊断 dump（仅开发构建） | 绑定外无 `electron` 引用；dump 可读 | AC-15、AC-16 |
| I-09 | D-09、D-13 | 删除旧路径与开关；全量回归 | 单运行时；构建、测试、MCP 快照一致 | AC-17、AC-18 |
| I-10 | D-12 | 复核 `AGENTS.md`（初稿已于 2026-11-27 重写）与索引，补齐过期描述 | 文档与目录一致，链接有效 | AC-19、AC-20 |

【约定】步骤与 [ARC-08](../../04-架构全景/ARC-08-项目级Harness架构.md) 的批次对应：I-02→P-01、I-03→P-02、I-04→P-03、I-05→P-04、I-06→P-05、I-07→P-06、I-08→P-07、I-09→P-09；P-08（headless 宿主）不在本期（Q-04），I-01 是新增的基线步骤，I-10 并入 P-09 的文档收尾。

【约定】I-01–I-05 不改变调用结果，只改边界与路径；I-06 起才引入新能力。每批完成后必须删除或降级旧路径，不保留第三份规则。

【约定】与 1067 的交错：1067 的 I-04（模型适配）起落在本需求的 `harness-llm`、`harness-tool-llm` 包；1067 的 I-08（角色创作）落在 `harness-agent` 与预设包。1067 的功能判据不变，本需求只提供承载。

## 6. 发布与恢复

【约定】本需求随桌面应用发布，不涉及远端服务与共享数据库。迁移期通过配置开关选择运行时，开关写在本机配置，不通过命令行覆盖生产行为。

【计划】发布顺序：先在开发构建启用 `cordis`，跑完回归后设为默认；`legacy` 保留一个发布周期；确认无回退需求后在 I-09 移除。

【计划】回退：把开关切回 `legacy` 即可恢复旧实现；新增表可留在快照中不被旧版读取；不自动降级结构、不删除密钥文件与既有产物。

【约定】结构变更只在实施期以临时库验证；文档阶段不执行迁移、不启动真实付费模型、不修改用户配置。

## 7. 未决与偏差

| 项目 | 状态 | 影响与处理 |
| --- | --- | --- |
| Q-01 包发布范围 | 待确认 | 阻塞 I-02 的包命名与 `exports`；先按私有包 |
| Q-02 协议承载顺序 | 待确认 | 阻塞 I-05；先做 IPC 映射 |
| Q-03 与 1067 交错 | 待确认 | 阻塞 I-04 之后的排期 |
| Q-04 headless 宿主 | 待确认 | 本期不建，ARC-08 P-08 另立需求 |
| Q-05 Patch 开放范围 | 待确认 | 阻塞 I-08 的配置面 |
| Q-06 Cordis 版本策略 | 待确认 | 阻塞 I-02 依赖锁定 |
| 仓库描述过期 | 已记录偏差 | I-10 修正 `AGENTS.md`；期间以 ARC-07/08 为准 |
| 后端与移动端为空目录 | 已记录偏差 | 不在本期新建，等对应需求 |

## 8. 实施进展（滚动）

### 8.1 2026-11-28：I-01、I-02

| 项 | 结果 |
| --- | --- |
| 基线 | [baseline.md](baseline.md)；`baseline/mcp-tools.snapshot.json` 记录 4 个工具，sha256 `d031e51e6129…` |
| 新增包 | `packages/harness-protocol`（协议类型与纯校验）、`packages/harness-core`（Profile/Bundle/Patch 纯装配，不含 Cordis） |
| 新增脚本 | `scripts/check-package-boundaries.mjs`、`scripts/contract-snapshot.mjs` |
| 命令结果 | `npm run typecheck` 0、`npm run build` 0、包边界检查 0、契约快照 check 0 |
| 已知失败 | desktop 7 项测试失败：Node 22.23.4 的 `node:sqlite` 无 `serialize`，见 baseline 第 2 节 |
| 未做 | Cordis 依赖、应用接入、运行时开关、旧代码迁移 |

【约定】Q-01 按建议 A（Harness 包全部私有）执行；Q-03 按建议 A（1068 的包骨架先于 1067 的功能批次）执行；Q-06 按用户决定锁定 `cordis@4.0.0-rc.14`（精确版本）。

【约定】Node 运行时已确认：Node 24.21.0 下 `node:sqlite` 提供 `serialize/deserialize`，全部测试转绿；仓库 `engines.node` 设为 `>=24.16.0`，`npm test` 前执行 `scripts/check-node.mjs`。

### 8.2 2026-11-28：I-03（内核部分）

| 项 | 结果 |
| --- | --- |
| 依赖 | `cordis@4.0.0-rc.14` 安装到 `packages/harness-core`，精确锁定 |
| 内核 | `createHarnessKernel()`：Profile/Bundle/Patch 装配、issue 收集、逆序卸载、Fiber 状态快照 |
| 测试 | `packages/harness-core/test/kernel.test.ts` 4/4：装配顺序、patch 覆盖、`ctx.effect` 可逆、监听器撤销、`isolate` 隔离、`inject` PENDING→ACTIVE |
| 打包 | `apps/desktop/out/main/index.js` 内联 Cordis 与 `harness-core`，无 `require` 外置；主进程产物 419 KB |
| 应用接线 | `resolveHarnessRuntimeMode()` 读 `SOFORGE_HARNESS_RUNTIME`，默认 `legacy`；`cordis` 时以四个基础设施插件跑内核探针（`harness-kernel-probe.ts`），不接管现有运行时 |
| 基础设施插件 | `apps/desktop/src/main/harness-bindings.ts`：`store`（技能绑定与自定义技能只读适配）、`auth`（当前账号与许可）、`audit`（普通/强制写入）、`confirm`（原生确认）；`packages/harness-core/src/services.ts` 定义四个端口 |
| 绑定测试 | `tests/main/harness-bindings.test.ts`：四个插件 ACTIVE、服务可读、字段映射正确、卸载后服务撤销、数据库不被关闭 |
| 未完成 | 旧 `HarnessRuntime` 委托到服务、`legacy|cordis` 双模式在 Electron 窗口内的启停与退出验证（AC-05、AC-06） |

【约定】I-03 剩余部分在下一批完成：先把 `store`、`auth`、`audit`、`confirm` 以插件形式装配，再让旧 `HarnessRuntime` 委托到服务；在 Electron 窗口内分别跑两种模式，补 AC-05、AC-06 的证据。

### 8.3 2026-11-28：I-03 运行时开关与退出收敛（AC-05/AC-06 代码就绪）

| 项 | 结果 |
| --- | --- |
| 内核宿主 | `apps/desktop/src/main/harness-kernel-host.ts`：`start/stop/status`；关键插件失败时整体卸载并置 `failed`，不留半装配内核；`stop` 幂等 |
| 应用接线 | `cordis` 模式启动宿主并保持存活；`legacy` 模式不创建宿主实例；启动失败只记录，不阻断应用，业务仍走旧路径 |
| 退出顺序 | `before-quit`：关闭 MCP → 取消非终态运行 → 卸载内核 → 停止引擎 → 退出；`quit` 兜底再次 `stop()`（幂等） |
| 测试 | `tests/main/harness-kernel-host.test.ts` 3/3：启动后四插件 ACTIVE、停止收敛且可重复、停止后可重启、缺插件时 `failed` 且服务全空 |
| 验证 | typecheck 0、build 0（`[harness] cordis kernel running` 已进产物）、desktop 174/174 |

【约定】AC-05、AC-06 的窗口实点仍未执行，状态保持未执行。实点方式：分别以 `SOFORGE_HARNESS_RUNTIME=legacy` 与 `cordis` 启动应用，登录并进入设置；`cordis` 模式应在主进程日志看到 `[harness] cordis kernel running` 与四个服务 `true`；退出时应依次完成关闭 MCP、取消运行、卸载内核，进程无残留。

【约定】`legacy` 与 `cordis` 都不改变现有业务调用路径：本批只证明内核可与应用同生共死，不把技能/运行迁移到内核。真正切换调用路径在 I-04 之后。

### 8.4 2026-11-28：AC-05/AC-06 冒烟实点与退出修复（历史：双运行时阶段，已被 8.5 取代）

| 项 | 结果 |
| --- | --- |
| 方法 | 临时 `APPDATA`/`LOCALAPPDATA` 隔离用户数据；清空 `ELECTRON_RUN_AS_NODE`；`npm run smoke:desktop -- --mode legacy|cordis` 启动，`--quit-ms` 控制自动退出，启动器负责断言与日志 |
| legacy | exit 0；`mode=legacy` → `smoke quit` → `closing mcp` → `disposing runs` → `disposing kernel` → `disposing engine` → `done` |
| cordis | exit 0；`cordis kernel running {plugins:4, active:4, services all true, issues:[]}`，退出顺序同上 |
| 残留 | 运行结束后无 electron 进程 |
| 缺陷与修复 | 首次实点发现清理完成后进程不退出：`app.quit()` 关闭窗口时被「关闭到托盘」拦截。已在 `before-quit` 清理前调用 `tray.beginQuit()` 放行，复测两模式均 exit 0 |
| 冒烟注入 | 只在 `apps/desktop/smoke-main.cjs` 与 `scripts/smoke-desktop.mjs`；主进程无冒烟环境变量、无文件写入；`smoke-main.cjs` 不在 `electron-builder.yml` 的 `files` 白名单内 |

【约定】AC-05 的登录与设置页交互未执行（临时目录无账号），保持部分通过；AC-06 的「重启显示中断」仍依赖 1067 的运行持久化，不属于本批。


### 8.5 2026-11-28：Harness 运行时整体迁入 Cordis（I-04、I-09）

| 项 | 结果 |
| --- | --- |
| 领域包 | 新增 `packages/harness-domain`：workspace 契约、workflow 构建与三份模板；应用 `shared/workspace`、`shared/types/workspace`、`shared/workflow/*` 改为再导出垫片 |
| 运行时包 | 新增 `packages/harness-runtime`：`contracts`（技能/运行/审计类型）、`skills`（目录）、`runtime`（运行与 Comfy 执行）、`mcp`（四工具服务，端口改为 `McpTransportStore`） |
| 插件装配 | `apps/desktop/src/main/harness-plugins.ts`：store/auth/audit/confirm/skill-registry/runtime-core/transport-mcp 七个插件；`inject` 声明依赖，effect 负责监听与卸载 |
| 单一运行时 | 删除 `harness-mode.ts`、旧 `harness-mcp/runtime/skills` 与双运行时开关；主进程只走 Cordis，MCP 与取消链路由服务提供 |
| 验证 | typecheck 0、build 0；desktop 174/174；`npm run smoke:desktop` PASS：plugins 7、active 7、七服务全 true、窗口 599ms 加载、退出 exit 0；MCP 快照 `tools` 与迁移前逐字节一致 |
| 未完成 | 渲染层去编排（I-05）、模型与智能体（1067）、patch 与诊断 dump（I-08） |

【约定】本批把「技能/运行/MCP」从 Electron 主进程搬进包，并让 Cordis 成为唯一装配方式；业务行为由原有 174 个测试覆盖，接口契约由 MCP 快照固定。渲染层仍走自有 ComfyUI 调用，属 I-05。


### 8.6 2026-11-28：渲染层生成改走协议 + 技能调用（I-05 主体）

| 项 | 结果 |
| --- | --- |
| 协议参数 | `HarnessInvokeArguments` 增加 `stagePrompts`、`stageSampling`、`skillConfig`，按次覆盖优先于库内配置；`skills.prepareBuiltin` 合并并保持默认值 |
| IPC | 新增 `harness:skills`、`harness:invoke`、`harness:run-get`、`harness:run-cancel`；主进程从 `ctx.harness` 取运行服务，错误由既有 `IpcResult` 包装 |
| 确认策略 | `client === 'desktop'` 跳过原生确认；MCP 调用仍逐次确认 |
| 渲染层 | `WorkspaceView` 生成改为 `skills.invoke` + 700ms 轮询；取消下发 `runs.cancel`；图片按快照回填并用 `comfyViewUrl` 预览；`runSkillInvocation` 抽出并覆盖成功、失败、取消、中止四类测试 |
| 清理 | `comfyClient` 删除直连执行函数（queue/connect/history/stop/upload），只剩预览地址；工作台不再自己拼 workflow 执行 |
| 验证 | typecheck 0、build 0；desktop 178/178（新增 4 个）；`npm run smoke:desktop` PASS（7 插件、窗口 378ms、exit 0） |
| 未验证 | 真实 ComfyUI 生图、取消、产物保存（AC-10）；`prepareWorkflow` 仍参与标签元数据，未完全移除 |

【约定】渲染层现在只有一条生成入口：`skills.invoke`。但 `ElectronComfyGateway` / `GenerationCoordinator` 仍作为未被工作台使用的另一条适配路径存在，删除它需要一并清理 account runtime，留到下一批。


### 8.7 2026-11-28：删除渲染层旧 Comfy 生成路径

| 删除 | 说明 |
| --- | --- |
| `core/application/generation-coordinator.ts`（296 行） | 旧生成协调器，工作台已改 skills.invoke |
| `core/ports/comfy-gateway.ts`（39 行） | 仅协调器使用的端口 |
| `runtime/adapters/electron/comfy.ts`（227 行） | ElectronComfyGateway，走 comfy:queue/history/stop |
| `tests/core/generation-coordinator.test.ts` | 7 个用例随实现删除 |

| 修改 | 说明 |
| --- | --- |
| `runtime/account.ts` | 去掉 comfy/coordinator 服务与 comfy 工厂；账号作用域只剩 sessions/skills/workspace |
| `core/application/workspace-service.ts` | 去掉 coordinator 依赖与 startGeneration/stopGeneration；`runningSessionIds` 恒为空 |
| `core/index.ts` | 移除 comfy-gateway 与 generation-coordinator 导出 |
| `tests/core/fakes.ts`、`workspace-service.test.ts` | 删除 FakeComfyGateway 与生成用例；reset 用例改为只测账号与选择 |

【事实】删除后 typecheck 0、build 0；desktop 测试 178 → 170（-7 协调器、-1 生成入口）；渲染层产物 1,802 KB → 1,787 KB；smoke PASS（7 插件、窗口 431ms、exit 0）。

【约定】`WorkspaceService.runningSessionIds` 自本批起恒为空：运行态归主进程 `ctx.harness`，插件若需要运行数量应改走协议查询，不再依赖渲染层服务。


### 8.8 2026-11-28：收敛渲染层与 IPC 表面

| 项 | 结果 |
| --- | --- |
| 元数据 | domain 新增 `describeGeneration`，只解析 seed/count/ratio/labels/imageRatios，不构建 workflow；WorkspaceView 改用该函数 |
| IPC 清理 | 删除未被渲染层使用的 `comfy:upload/queue/connect/disconnect/stop/history/queue-state` 与 `onComfyEvent`；保留 `comfy:configure/probe` 供引擎设置 |
| 影响 | 渲染层不再调用 `prepareWorkflow`/`build`；产物 1,787 KB → 1,777 KB |
| 验证 | typecheck 0、build 0；desktop 170/170；smoke PASS（7 插件、exit 0） |

【约定】AC-09 的「渲染层无 workflow 引用」仍未完全满足：标签与比例元数据仍由 `harness-domain` 的 workflow 模块解析。彻底达成需要把图片标签、比例与阶段信息下沉到技能描述（协议字段），属于下一批协议演进。


### 8.9 2026-11-28：技能描述承载元数据 + ctx.tools

| 项 | 结果 |
| --- | --- |
| 描述符 | `HarnessSkillDescriptor` 增加 `imageLabels`、`imageRatios`；archive 返回三段标签与比例，其余沿用请求比例 |
| 渲染层 | WorkspaceView 用描述符生成消息占位，不再 `import` workflow；`describeGeneration` 删除 |
| 工具表 | `packages/harness-core` 新增 `ToolRegistry`/`defineTool` 形态的 `register/get/list/execute`，挂到 `ctx.tools` |
| 工具提供方 | `tool-registry` + `tool-comfy-image` 两个插件，注册 `comfy.probe/upload/queue/history/stop`，卸载时成对注销 |
| 装配 | desktop 内核 9 个插件：4 基础设施 + tools + skills + runtime + comfy 工具 + mcp |
| 验证 | typecheck 0、build 0；desktop 170/170、harness-core 7/7；smoke PASS：active 9、八服务全 true |

【约定】`ctx.tools` 已可用，但当前消费方只有未来的 tool-loop/智能体；MCP 四工具契约按 AC-07 保持冻结，不随工具表扩张。


### 8.10 2026-11-28：ctx.llm 与 OpenAI 兼容适配器

| 项 | 结果 |
| --- | --- |
| 包 | 新增 `packages/harness-llm`：`LlmService` 契约、错误分类、OpenAI 兼容 `chat/completions` 适配器 |
| 插件 | `llm-gateway` 提供 `ctx.llm`；配置来自环境变量 `SOFORGE_LLM_BASE_URL`、`SOFORGE_LLM_API_KEY`、`SOFORGE_LLM_MODEL` |
| 行为 | 未配置也可装配，`configured=false`，调用时抛 `not_configured`；401/403、429、超时、非法 JSON、缺 content 分别映射错误码 |
| 装配 | desktop 内核 10 个插件，宿主状态增加 `llm` |
| 验证 | typecheck 0、build 0；desktop 170/170、harness-core 7/7、harness-llm 13/13；smoke PASS：plugins 10、active 10、九服务全 true |

【约定】本批只做配置项与环境变量，不做模型列表 UI；`llm.text` 工具与文本技能按用户口径留到下一批，MCP 仍不暴露 `text`。


### 8.11 2026-11-28：模型可达性（AC-11）

| 项 | 结果 |
| --- | --- |
| 服务 | `LlmService.testConnection()`：一次最小补全，返回 `ok/latencyMs/model/sample/error`，不抛错；未配置直接返回 `not_configured` 且不发请求 |
| IPC | 新增 `llm:test`；主进程从 `ctx.llm` 取服务，沿用 `IpcResult` |
| 设置页 | 连接设置新增「模型连接」卡片：测试按钮、ONLINE/OFFLINE、延迟 + 模型 + 样例或错误码；六语言文案齐备 |
| 测试 | 适配器 16/16（新增可达性成功、401 失败、未配置不发请求）；desktop 170/170、core 7/7 |
| 验证 | typecheck 0、build 0；smoke PASS（10 插件、窗口 253ms、exit 0） |
| 未验证 | 真实模型端点：本机无密钥，UI 只验证到 IPC 与错误分支；延迟与样例需接入真实端点后回填 |

【约定】设置页只做连接测试，不做模型列表/切换；模型仍由 `SOFORGE_LLM_*` 环境变量决定。


### 8.12 2026-11-28：接入 DeepSeek 实点（AC-11）

| 项 | 结果 |
| --- | --- |
| 配置 | `apps/desktop/.env.local`（gitignore）写入 `SOFORGE_LLM_BASE_URL=https://api.deepseek.com/v1`、`SOFORGE_LLM_MODEL=deepseek-chat` 与本地密钥；主进程仅在非打包时读取，不入境安装包与仓库 |
| 探测 | `scripts/llm-probe.mjs` 实调：`testConnection` 656ms、model=deepseek-flash、sample=Pong；结构化输出 `{"city":"北京","tempC":26}` 合法 |
| 应用内 | 冒烟日志 `llm configured=true model=deepseek-chat`；preload 调 `llmTest` 返回 `ok:true`（4266ms，冷启动） |
| 证据 | 密钥不入库；`git check-ignore` 确认 `.env.local` 被忽略 |

【约定】开发期读取 `apps/desktop/.env.local` 与 `.env`，打包构建不读取；密钥轮换只需替换本地文件，不需要改代码。
