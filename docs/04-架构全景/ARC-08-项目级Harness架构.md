# ARC-08 项目级 Harness 架构

- 文档编号：ARC-08
- 状态：草案
- 版本：0.1
- 日期：2026-11-27
- 适用范围：仓库分层、包拓扑、宿主形态、智能体与技能的统一管理方式、客户端协议与控制面边界
- 关联文档：[ARC-07 Harness 技能与智能体架构](ARC-07-Harness技能与智能体架构.md)、[ARC-06 三主题 UI 框架设计规范](ARC-06-三主题UI框架设计规范.md)、[1068 Harness 插件化重构 — 需求清单](../02-需求/1068/1068-Harness插件化重构-需求清单.md)、[1066 桌面技能 MCP 调用 — 方案评估](../02-需求/1066/1066-桌面技能MCP调用-方案评估.md)、[1067 AI 模型管理与 IP 角色创作 — 方案评估](../02-需求/1067/1067-AI模型管理与IP角色创作-方案评估.md)、[1067 实施方案](../02-需求/1067/1067-AI模型管理与IP角色创作-实施方案.md)

【事实】当前 checkout 的实际构成与 `AGENTS.md` 的描述不一致。根 `package.json` 使用 npm workspaces（`apps/*`、`packages/*`）；`apps/` 只有 `desktop`，`packages/` 只有 `react-ui`；`backend/` 与 `apps/mobile/` 是空目录；没有 `go.work`、`business/`、`account/`、`oauth2/`、`console/`、`site/`、`mweb/`、`apps/native`。采集方式为目录枚举与根 `package.json` 读取（2026-11-27）。

【事实】桌面应用的产品名已经是 `SoForge Harness`（`apps/desktop/package.json` 的 `productName`），技术栈为 Electron 45.4.1 + React 19 + electron-vite，主进程入口 `out/main/index.js`。Harness 能力集中在 `apps/desktop/src/main/harness-*.ts`：MCP 四工具、仅 ComfyUI 的技能目录、内存运行表、`harness.json` 令牌与 JSONL 审计；`apps/desktop/src/shared/harness.ts` 是这些能力的共享类型。采集方式为源码与配置读取。

【事实】渲染层仍持有第二条 ComfyUI 编排链路（`apps/desktop/src/renderer/src/core/application/generation-coordinator.ts`），并通过 preload 暴露的 Electron 桥直接调用主进程方法；没有独立的客户端协议包，也没有可供非 Electron 客户端复用的传输层。采集方式为源码读取。

【事实】`docs/` 现有 `02-需求`（1063–1067）与 `04-架构全景`（ARC-06、ARC-07）。ARC-07 v0.2 已把 Harness 定义为 Cordis 微内核，但只覆盖桌面主进程内部；它没有回答「仓库怎么分层、包怎么切、非桌面客户端怎么接、控制面归谁」。采集方式为文档枚举。

【约定】本次调整只回答架构与落点，不修改应用代码。代码重组的前置门是 1067 D-16（先完成原型评审再改应用）与仓库新需求五件套；本文件第 9 节给出可分批执行的批次，但不代表已授权实施。

## 1. 结论

【约定】项目从「Electron 单体应用 + 附加 MCP 服务」调整为「Harness 内核 + 能力包 + 宿主 + 瘦客户端」：内核负责服务容器、生命周期与装配；能力包以插件形式提供模型、工具、技能、智能体、存储与传输；宿主负责把包装起来并暴露协议；客户端只经协议使用宿主，不持有业务编排。

【约定】智能体与技能是内核的一等公民，而不是 UI 里的功能页：技能由提供方插件注册进分层注册表，智能体是预设插件，二者都由 Profile/Bundle/Patch 组合，可被任何宿主与任何客户端以同一份契约使用。

【约定】三条硬边界：

1. 能力包不得 import `electron`。需要系统能力（用户目录、安全存储、原生对话框）时，由包定义端口，宿主提供实现。
2. 宿主是唯一持有密钥、模型连接、ComfyUI 连接与运行状态的地方。客户端不直连模型或引擎，也不保管凭据。
3. 客户端只经 `harness-protocol` 访问宿主。MCP 是面向外部 harness 的兼容层，不是内部协议；Electron IPC 是宿主绑定，不是产品协议。

## 2. 现状与目标形态

| 维度 | 现状 | 目标 |
| --- | --- | --- |
| 仓库 | `apps/desktop` 单体 + `packages/react-ui`；`backend/`、`apps/mobile/` 为空 | `apps/` 只放宿主与客户端，`packages/` 放内核、协议与能力包 |
| 能力归属 | 技能、工具、模型、运行全部写在 `main/harness-*.ts` | 拆成可独立装卸的能力包，宿主只做装配 |
| 智能体 | 无运行时；1067 计划写在实施方案里 | `harness-agent` 运行时 + 预设包，支持声明式与（预留）工具循环 |
| 客户端 | 渲染层直接 import 业务编排与 `window.desktop` 桥 | 只经协议；Web/移动端复用同一协议 |
| 传输 | MCP（对外）+ Electron IPC（对内），各自实现规则 | 协议为单一事实源；MCP 与 IPC 都是适配器 |
| 控制面 | 无（`backend/` 空） | 只承担身份、许可、资产、计费与可选远程技能目录，不承担推理与执行 |
| 文档 | AGENTS.md 描述三 Go 服务与多前端，实际不存在 | 以代码与 ARC-07/ARC-08 为准，逐步修正文档偏差 |

【约定】目标形态下，「装了什么」由 Profile 决定，「谁能用」由作用域与能力授予决定，「怎么跑」由内核生命周期决定；三者分离，新增能力不需要改宿主，新增客户端不需要改内核。

## 3. 分层与依赖方向

| 层 | 内容 | 允许依赖 | 禁止 |
| --- | --- | --- | --- |
| 协议 | `harness-protocol`：方法、事件、错误、版本协商的纯类型与校验 | 无 | 不依赖 Node、Electron、内核 |
| 内核 | `harness-core`：Cordis 封装、`ctx.*` 服务声明、生命周期、装配入口 | 协议 | 不依赖 Electron；不内置具体技能或模型 |
| 能力包 | 技能、工具、模型适配、智能体、存储端口、MCP 传输 | 内核、协议 | 不依赖 Electron；不跨包 import 内部路径 |
| 宿主 | `apps/desktop/src/main`（未来 `apps/host`）：装配、系统能力实现、传输监听 | 全部包 + Electron | 不复制包内业务规则 |
| 客户端 | `apps/desktop/src/renderer`、`packages/react-ui`、未来 Web/移动 | 协议、UI 包 | 不直连模型/引擎；不持有密钥；不自行编排技能 |

【约定】依赖单向：客户端 → 协议 → 宿主；宿主 → 能力包 → 内核 → 协议。能力包之间只通过内核服务交互，不互相 import；需要跨包协作时新增服务或事件，不新增直接依赖。

## 4. 目标包拓扑

| 包 | 职责 | 迁移自 | 是否依赖 Electron |
| --- | --- | --- | --- |
| `packages/harness-protocol` | 客户端与宿主的方法、事件、错误、`schemaVersion` | 新拆，类型取自 `shared/harness.ts` 与 `shared/ipc.ts` | 否 |
| `packages/harness-core` | Cordis 根上下文、服务声明、`Profile/Bundle/Patch` 装配、`ctx.effect` 规范 | 新拆 | 否 |
| `packages/harness-skill` | 技能定义、分层注册表、`snapshot`/`skills/change`/`invalidate` | 新拆，逻辑取自 `main/harness-skills.ts` | 否 |
| `packages/harness-skill-builtin` | `t2i`、`edit`、`archive`、`text` 描述符 | `main/harness-skills.ts` 的 `BUILTIN_SKILLS` | 否 |
| `packages/harness-skill-comfy` | 自定义 ComfyUI 技能提供方，读取绑定并注册 | `harness-skills.ts` 的 custom 分支 | 否（绑定经 `store` 端口） |
| `packages/harness-tool-comfy` | `comfy.*` 工具，工作流构建与图片生命周期 | `main/harness-runtime.ts` + `shared/workflow/*` | 否（引擎经 `ctx.comfy` 端口） |
| `packages/harness-tool-llm` | `llm.chat`、`llm.structured` 工具 | 新拆，来自 1067 I-04 | 否 |
| `packages/harness-llm` | 提供方适配器、能力协商、外发与配额钩子 | 新拆 | 否（密钥经端口） |
| `packages/harness-agent` | 预设运行时、计划执行、准入事件、三层运行聚合 | 新拆，来自 1067 I-08 | 否 |
| `packages/harness-agent-ip-character` | IP 角色创作预设与计划 | 新拆，来自 1067 | 否 |
| `packages/harness-store` | 运行、绑定、授权、会话日志的端口定义 | 新拆 | 否 |
| `packages/harness-transport-mcp` | MCP 协议与四工具适配 | `main/harness-mcp.ts` | 否（Node HTTP，可跑在任意宿主） |
| `packages/react-ui` | 展示组件 | 现状保留 | 否 |
| `apps/desktop` | Electron 宿主绑定：安全存储、用户目录、原生确认、IPC 绑定、装配 | 现状 | 是 |
| `apps/host`（未来） | headless 宿主：同一批包，无 UI | 未建 | 否 |
| `apps/mobile`、`backend`（未来） | 客户端与控制面 | 空目录 | — |

【约定】Electron 专属实现留在 `apps/desktop/src/main/bindings/`：`secret-store`、`workspace-db`（含加密封装）、`confirm-native`、`user-data-paths`、`transport-ipc`。这些是能力包定义的端口的宿主实现，不进入 `packages/`，从而保证同一批包可以被 headless 宿主复用。

【约定】包之间通过 `exports` 暴露单一入口，禁止 `@spaceforge/harness-skill/internal/...` 这类深路径引用；内部结构变化不得影响下游。

【事实】（2026-11-28 收敛态，1068 B0–B7）实际落地为 6 个包：`harness-protocol`（当前代线上契约 + 目标代 RPC 契约的唯一定义源）、`harness-core`（Cordis 内核与装配）、`harness-domain`（可移植领域词表，单入口）、`harness-runtime`（技能注册表+提供方、运行、MCP 传输）、`harness-llm`、`react-ui`。规划中的 `harness-skill`/`harness-skill-builtin`/`harness-tool-comfy`/`harness-store`/`harness-transport-mcp` 等细粒度包收敛为 runtime 内的插件组件（`skill-provider-*`、`tool-comfy-image`、`transport-*`），拆包触发条件：`harness-agent` 落地时（I-07）强制拆出智能体包。协议对 `harness-domain` 分阶段词表的 type-only 引用是登记偏差（「领域词表即协议词表」）。`check-package-boundaries.mjs` 为单一入口的机械判据。

【事实】（2026-11-28，1068 B9，用户拍板）宿主层源码提级到仓库根目录 `host/`（纯源码目录，非 npm workspace）：主进程、系统绑定、`bindings/ipc/*` IPC 投影、宿主测试全部随迁；`apps/desktop` 收敛为桌面产品装配包——仅保留 renderer/preload/shared 与 UI 测试，electron-vite 主进程入口指向 `../../host/src/main/index.ts`。本规划 §4 中「未来 `apps/host`」的 headless 宿主如需独立包，届时按 P-08 单独立项；在此之前 `host/` 即宿主层的唯一所在，其 electron 归属由拥有构建与打包的 `apps/desktop` 承载。

【事实】（2026-11-28，1068 B10，用户拍板）客户端形态无关核心提级到仓库根目录 `client-core/`（纯源码目录，与 `host/` 对称）：领域（domain）、端口（ports）、应用服务（application）、BFF API 客户端、协议数据层（harnessRun 协议轮询、workspaceSync 云端同步引擎）。平板/手机/iPad 等未来客户端复用该层 + `packages/harness-*` 协议栈，仅自带各形态的 UI 交互层与适配装配（desktop 的 `runtime/` 即桌面形态的适配装配层，其他形态自带等价物）。client-core 的 IPC 类型词表暂经 desktop 的 `@desktop/shared` 别名解析（与 host 同模式）；独立客户端立项时下沉为共享类型包。

## 5. 宿主形态与能力可见性

| 宿主 | 装配 Profile | 可用能力 | 典型客户端 | 密钥位置 |
| --- | --- | --- | --- | --- |
| 桌面宿主（本期） | `desktop` | 本机模型、本机 ComfyUI、云端模型、全部技能与智能体 | Electron 渲染层 | 桌面安全存储 |
| 纯 MCP 宿主（本期可产） | `mcp-only` | ComfyUI 技能（对外四工具），不含智能体与文本 | 外部 harness | 桌面安全存储 |
| headless 宿主（未来） | `headless` | 与桌面同能力，无 UI、无原生确认（用策略替代） | CLI、SDK | 宿主密钥库 |
| 远程宿主（未来） | `remote` | 云端模型与云端技能；本机能力不可用 | Web、移动端 | 服务端密钥库 |

【约定】「本机能力」只在本机宿主可用：`127.0.0.1` 的 Ollama/llama.cpp 与 ComfyUI 不会因为客户端换成 Web 就变成可用。远程宿主必须显式声明自己不具备本机能力，客户端据此隐藏或标注技能，不提供「点了才失败」的入口。

【约定】跨宿主不共享凭据。远程宿主与桌面宿主各自持有自己的模型配置与密钥；客户端切换宿主时重新拉取能力快照，不复用另一宿主的授权。

## 6. 智能体与技能的统一管理

| 管理对象 | 定义位置 | 组合方式 | 变更生效 |
| --- | --- | --- | --- |
| 技能提供方 | 能力包 | Profile 选择 bundle | 插件卸载/重载，`skills/change` |
| 技能条目 | 提供方注册（内置、自定义、扩展） | 宿主层 + 智能体预设层 | 注册即生效，运行中冻结快照 |
| 智能体预设 | 能力包 | bundle 装配 | 预设版本变化需重新确认能力 |
| 工具 | 能力包 | 随技能提供方装配 | 插件生命周期 |
| 模型提供方 | 适配器包 + 用户配置 | 配置与 patch | 下一次请求生效 |
| 策略 | 策略插件 | bundle 固定顺序 | 插件重载 |

【约定】管理面（设置页、技能页、智能体页）只读宿主快照并提交变更请求，不在客户端维护第二份目录。宿主返回的每一项都带「来源、作用域、可用性、不可用原因」，客户端不得自行推断。

【约定】扩展路径分三级，且逐级需要新评审：

1. 本期：能力包由仓库内置，插件表是编译期常量；用户只能改配置与启停。
2. 下一阶段：允许声明式扩展包（只含描述符与参数映射，引用已注册工具），仍不加载第三方代码。
3. 远期：第三方代码插件与远程技能目录，需要独立信任模型与签名体系，另立需求。

【约定】技能与智能体的版本都参与授权：`descriptorVersion`（技能）与预设 `version`（智能体）变化后，旧的能力授予失效，必须重新确认；不允许「升级即扩权」。

## 7. 客户端协议

| 项 | 约定 |
| --- | --- |
| 传输 | stdio（headless）、HTTP + SSE（远程/浏览器）、Electron IPC（桌面绑定）；三者为同一协议的不同承载 |
| 编码 | JSON-RPC 2.0；每个请求带 `schemaVersion`，服务端返回自身支持的区间 |
| 方法 | `skills.list/invoke`、`runs.get/cancel`、`agents.list/run`、`agents.run.get/cancel`、`sessions.list`、`host.describe` |
| 事件 | `skills/changed`、`run/updated`、`agent/step`、`host/status`；单向推送，不带密钥与 prompt 原文 |
| 错误 | 稳定分类 + 可读消息 + 是否可重试；不返回堆栈与内部标识 |
| 鉴权 | 桌面：进程内绑定；远程：宿主签发的一次性令牌 + 会话；不使用长期共享密钥 |
| 兼容 | 只增不改；新增方法由 `host.describe` 的 `capabilities` 声明，客户端按能力降级 |

【约定】MCP 四工具在协议之上做兼容投影，不复制业务规则：`skills.list` 对应协议的 `skills.list` 过滤 `mcpExposure`，`runs.get` 对应 `runs.get`。这样 1066 的外部契约与内部协议解耦，改协议不会破坏外部客户端。

【约定】Electron IPC 只做「方法名映射 + 参数校验 + `IpcResult` 信封」，不实现业务判断；渲染层看到的错误分类与远程客户端一致。

## 8. 客户端与控制面

| 端 | 本期职责 | 不做 |
| --- | --- | --- |
| 桌面渲染层 | 设置、技能目录、角色工作区、运行状态；经协议调用宿主 | 不 import `shared/workflow`、不直连 ComfyUI、不保管密钥 |
| `packages/react-ui` | 纯展示组件与主题令牌 | 不含业务状态与 IPC |
| 未来 Web / 移动端 | 连接远程或已配对宿主；按 `host.describe` 渲染可用能力 | 不假设桌面能力存在 |
| `backend/`（控制面） | 身份、许可、资产（R2）、计费、可选远程技能目录 | 不做推理、不做工具执行、不代理本机模型 |

【约定】控制面不进入请求主链路：技能执行与模型调用的延迟、取消、重试都由宿主负责；控制面只回答「你是谁、能不能用、资产在哪」。这保证断网或控制面故障时，本地创作仍可继续。

【约定】未来若提供远程技能目录，控制面只提供元数据与签名，技能执行仍由宿主完成；目录不可用时宿主保持上一份可用目录，不清空。

## 9. 迁移批次

| 批次 | 改动 | 兼容与回退 | 完成判据 |
| --- | --- | --- | --- |
| `P-01` | 抽出 `harness-protocol` 与 `harness-core` 空壳；桌面仍走旧实现 | 双入口，行为不变 | 打包可启动；类型检查通过 |
| `P-02` | 内核装配基础设施插件；旧 `HarnessRuntime` 改为委托 | `runtime=legacy\|cordis` 开关 | 退出、账号切换清理与旧版一致 |
| `P-03` | 技能/工具拆包；MCP 传输迁为 `harness-transport-mcp` | 四工具与 `skillId` 不变 | 1066 验收场景重跑通过 |
| `P-04` | 渲染层去编排，本地生成走协议 | UI 行为不变 | 浏览器实点生成、取消、产物一致 |
| `P-05` | 模型网关、适配器与 `text` 技能入包 | 文本默认不对 MCP 暴露 | 连接测试与结构化校验通过 |
| `P-06` | `harness-agent` 与 `ip-character` 预设 | 领域 façade 内部改走智能体 | 部分失败、取消、重试可复现 |
| `P-07` | 宿主绑定收口到 `apps/desktop/src/main/bindings/` | 包内不出现 `electron` import | import 检查为 0 |
| `P-08` | 建 `apps/host` headless 骨架与 `mcp-only` profile | 不影响桌面 | 无 UI 可跑通图片技能 |
| `P-09` | 移除旧文件与开关，修正 `AGENTS.md` 与文档偏差 | 单运行时 | 全仓构建、测试与门禁通过 |

【约定】`P-01` 到 `P-03` 只搬边界不改行为，`P-04` 之后才允许改变调用路径。每一批都要能单独回退；不允许「先把目录搬完再修编译」。

【约定】`P-08`、`P-09` 涉及新宿主与文档体系，进入前需要单独立项（五件套或 ADR），不以本文件代替。

## 10. 风险与未决

| 风险 | 触发条件 | 影响 | 缓解 |
| --- | --- | --- | --- |
| 过度拆包 | 为「像 dsh」而拆出十几个微包 | 构建变慢、依赖环、维护成本上升 | 按 seam 拆，不按概念拆；一个包至少服务一个提供方或消费方 |
| 双模型并存 | 协议与 Electron 桥长期各写一套 | 行为分叉 | 协议为唯一事实源，桥只做映射；`P-04` 后删除旧路径 |
| Cordis 演进 | 上游破坏性变更 | 升级成本 | 锁版本；内核封装在 `harness-core`，不扩散到能力包 |
| Electron 打包 | 主进程 ESM 与包解析 | 启动失败 | 打入主 chunk；打包后冒烟 |
| 文档与代码继续背离 | `AGENTS.md` 描述的三服务与多前端不存在 | 误导后续维护者 | `P-09` 修正；在此之前以代码与 ARC-07/08 为准 |
| 控制面提前侵入主链路 | 账号/许可校验做成同步阻塞 | 离线不可用 | 本地缓存许可结果，控制面故障降级为只读 |

| 编号 | 问题 | 选项 | 建议 | 阻塞 |
| --- | --- | --- | --- | --- |
| `Q-01` | 本次重构是否立为独立需求 | A. 只保留 ARC-08；B. 开 1068 五件套 | B，便于验收与回滚 | 代码实施授权 |
| `Q-02` | 包名与发布范围 | A. 全部 `@spaceforge/*` 私有；B. 内核与协议单独发包 | A，先私有 | `P-01` |
| `Q-03` | 协议承载顺序 | A. 先 IPC 后 HTTP；B. 先 HTTP 后 IPC；C. 仅 IPC 到 P-07 | A，桌面优先 | `P-01`、`P-04` |
| `Q-04` | 是否本期建 `apps/host` | A. 不建；B. 建空骨架 | A，等远程需求 | `P-08` |
| `Q-05` | 控制面技术栈 | A. 维持 Go 计划；B. 改用 Node 复用协议 | 待控制面立项 | `backend/` |

## 11. 与既有文档的关系

| 文档 | 关系 |
| --- | --- |
| ARC-07 | 仍是 Harness 运行时内部结构的唯一来源；本文件只定义包边界与宿主/客户端分工 |
| 1066 | 四工具外部契约继续有效；MCP 变为 `harness-transport-mcp` 的投影 |
| 1067 | 交付物落点由 `apps/desktop/src/main/*` 改为对应能力包；需求与验收口径不变 |
| 1065 | 移动端界面设计不受影响；未来接入时按本文件第 5、8 节处理能力可见性 |
| `AGENTS.md` | 仓库描述过期，`P-09` 统一修正；在此之前本文件与 ARC-07 为架构事实源 |
