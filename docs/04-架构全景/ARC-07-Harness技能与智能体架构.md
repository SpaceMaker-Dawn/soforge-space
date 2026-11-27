# ARC-07 Harness 技能与智能体架构

- 文档编号：ARC-07
- 状态：草案
- 版本：0.2
- 日期：2026-11-27
- 适用范围：桌面主进程 Harness 的 Cordis 微内核、服务拓扑、技能与工具子系统、智能体预设、信任隔离、装配分层，以及它对渲染层 IPC 与外部 MCP 的契约
- 关联文档：[ARC-08 项目级 Harness 架构](ARC-08-项目级Harness架构.md)、[ARC-06 三主题 UI 框架设计规范](ARC-06-三主题UI框架设计规范.md)、[1066 桌面技能 MCP 调用 — 方案评估](../02-需求/1066/1066-桌面技能MCP调用-方案评估.md)、[1067 AI 模型管理与 IP 角色创作 — 方案评估](../02-需求/1067/1067-AI模型管理与IP角色创作-方案评估.md)、[1067 实施方案](../02-需求/1067/1067-AI模型管理与IP角色创作-实施方案.md)、[1067 前端对接文档](../02-需求/1067/1067-AI模型管理与IP角色创作-前端对接文档.md)

【事实】0.1 版采用「静态分层 + 封闭执行器 kind + 手写装配」，只有服务分层的外观，没有插件运行时的实质：没有插件生命周期、没有依赖注入、没有作用域隔离、没有服务失效与重载、没有发现失效事件，也没有配置分层。对照 Cordis/dsh 的能力清单，0.1 版**不能**称为支持 Cordis 运行时特性。采集方式为本文件 0.1 版第 3–5 章与下述公开文档比对。

【事实】Cordis 的核心语义是：插件是带可选 `inject` 与 `apply(ctx)` 的函数或 Service 子类；上下文是服务容器，插件按 `ctx.<name>` 查找服务而非 import 实现；`inject` 声明依赖，依赖就绪才加载，依赖消失则自动卸载、恢复后重新加载；插件拥有 Fiber，状态为 `PENDING → LOADING → ACTIVE → FAILED/UNLOADING → DISPOSED`；`ctx.on`、`ctx.effect`、工具与适配器注册都是可逆副作用，卸载时自动撤销；`ctx.plugin` 创建子 Fiber，`ctx.dispose` 递归卸载；`ctx.extend` 原型继承，`ctx.isolate(name)` 为指定服务开辟隔离域且不回退父级；事件支持 `emit`、`waterfall`、`parallel`、`serial`、`bail`；开发期可由 HMR 插件卸载旧实例后重载。采集方式为 Cordis 与 DSH 公开文档检索（2026-11-27）。

【事实】DSH（DeepSeek Harness）以 Cordis 为基座践行「一切皆插件」：模型适配、工具注册表、Agent 循环、会话持久化、沙箱、审批、凭据、UI 都是插件，没有特权内核；装配按 Profile → Bundle → Patch 三层叠加，按插件 `id` 覆盖；扩展方式是「把插件挂在别的插件旁边」，而不是给内核打补丁。其技能子系统由四个包协作：`dsh-skill` 提供服务定义（`ctx.skills`）、`dsh-skill-filesystem` 是文件系统提供方、`dsh-skill-badge` 是可选徽章提供方、`dsh-tool-skill` 是消费方（会话目录与面向模型的 skill 工具）。注册表为「宿主层 + 按作用域分层」，读取时合并全局层与观察作用域链，最近层重名胜出，层内依次按 rank、提供方顺序、本地顺序裁决；发现缓存以解析后的作用域链为键；`invalidate()` 与 `skills/change` 负责失效，`list()` 有显式完整性语义，不完整快照不缓存。采集方式为公开文档检索（2026-11-27）。

【事实】DSH 的工具子系统把 Tool Registry、Tool Schema、Tool Executor、Tool Runtime 分开：`defineTool` 声明名称、说明、参数与输出约定，`ctx.tools.register` 注册，`ctx.tools.execute` 经策略、执行与结果处理调度；模型只看到 schema，不知道实现。其 Agent 循环也是插件，`turn` 由零或多个 `step` 组成，`agent/pre-step`、`agent/request`、`tools/pre-execute`、`tools/post-execute` 等事件构成可拦截的流水线，会话日志是模型可见上下文的唯一来源（`deriveMessages()` 从日志投影），模型可见即已记录。采集方式同上。

【事实】本项目约束不变：Electron 主进程持有账号、许可、ComfyUI 与凭据；1066 的四工具 MCP 契约已对外交付（待真实环境验收）；1067 要求凭据只留在主进程、扩展不得携带可执行代码、图片逐次原生确认；`apps/desktop/src/renderer/src/core/application/generation-coordinator.ts` 仍是第二条 ComfyUI 编排链路；插件清单目前只允许 UI 类权限（`apps/desktop/src/shared/ipc.ts:41-62`、`apps/desktop/src/main/plugins.ts:1-191`）。采集方式为源码读取。

## 1. 结论：0.1 版缺什么，0.2 版怎么补

| Cordis / DSH 特性 | 0.1 版状态 | 0.2 版机制 | 落地位置 |
| --- | --- | --- | --- |
| 插件生命周期与递归卸载 | 无；装配与清理手写在 `index.ts` | Cordis Fiber + `ctx.effect` + `ctx.plugin` 子 Fiber | `main/harness/context.ts`、各插件 |
| 服务定位与依赖注入 | 无；构造函数注入、静态 import | `ctx.*` 服务 + `inject` 声明，启动顺序由依赖图决定 | `main/harness/services.ts`、插件 `inject` |
| 依赖消失自动卸载/恢复 | 无 | 提供方撤销 → 依赖插件 `PENDING`/`DISPOSED`，恢复后重载 | 注册表与 LLM 提供方插件 |
| 作用域隔离与不回退 | 无；只靠运行时字符串校验 | 智能体运行上下文用 `ctx.isolate` 隐藏 `llm`、`comfy`，只保留受控 `skills`/`tools` 视图 | `plugins/agents/*`、`port.ts` |
| 类型化事件与可拦截流水线 | 仅自定义回调与 Promise | `ctx.on` 与 `waterfall` 用于 `agent/pre-step`、`tools/pre-execute` 等准入点 | `plugins/policy/*`、`plugins/agents/*` |
| 注册即副作用、卸载即撤销 | 无；注册与注销成对手写 | 全部注册走 `ctx.effect`，工具、适配器、监听器随插件撤销 | 所有插件 |
| 能力缝三角色（定义/提供方/消费方） | 部分；执行器封闭枚举，无提供方契约 | 8 条 seam：`llm`、`comfy`、`skills`、`tools`、`store`、`confirm`、`transport`、`prompts` | 第 5 章 |
| 分层作用域注册表与发现失效 | 无；一次性 `listSkills()` | `ctx.skills` 宿主层 + 智能体预设层，`snapshot()`、`skills/change`、`invalidate()`、完整性语义 | 第 6 章 |
| 工具注册表与 schema 投影 | 无；技能参数与执行耦合 | `ctx.tools` + `defineTool` + `tools/pre-execute` 策略 | 第 7 章 |
| Agent 循环插件化 | 无；无智能体 | `ctx.agents` + 预设插件；`declarative` 与 `tool-loop` 两种循环 | 第 8 章 |
| Profile / Bundle / Patch 分层 | 无 | `desktop`、`mcp-only`、`dev` 三个 profile，代码内 bundle，用户目录 patch | 第 10 章 |
| HMR 与配置热替换 | 无 | 仅开发构建启用；生产禁用并先 drain | 第 10 章 |
| 第三方插件代码 | 明确禁止 | 仍禁止；插件表是编译期常量，不做目录扫描 | 第 9 章 |

【约定】0.1 版的能力字符串（`skill.call:text` 等）保留，用于 UI 展示与审计可读性；执行期的强制不再依赖这些字符串，而由「子上下文里根本读不到该服务」保证。字符串是解释，隔离是判据。

【约定】本文件定义运行时内部结构；仓库怎么拆包、宿主与客户端怎么分工、非 Electron 客户端怎么接入，以 [ARC-08 项目级 Harness 架构](ARC-08-项目级Harness架构.md) 为准。两者冲突时，运行时语义按本文件，包边界与协议按 ARC-08。

## 2. 从 DSH 借什么、不借什么

| 借 | 理由 | 不借 | 理由 |
| --- | --- | --- | --- |
| Cordis 微内核与服务容器 | 让技能、执行器、模型适配、传输都可替换，且卸载可逆 | 从文件系统扫描并加载第三方插件 | Electron 主进程可执行任意代码即等于放弃密钥边界 |
| seam 三角色（定义/提供方/消费方） | 换实现不动消费方，MCP 与 IPC 契约稳定 | 任意 Shell、PTY、LSP、沙箱执行世界 | 本项目不需要通用执行世界，1066/1067 也未授权 |
| 分层作用域技能注册表 | 内置、自定义、扩展、智能体私有技能可共存且可失效 | 社区插件市场与远程插件索引 | 供应链与审计成本超出本期范围 |
| 事件准入流水线（pre/post） | 审批、配额、外发确认有统一卡点，不靠调用方自觉 | 默认开启的模型驱动自由工具循环 | 费用与越权不可控；本期以声明式计划为主 |
| 会话日志作为模型可见上下文唯一来源 | 可重建、可对账、可回放 | 196 插件式的完整 UI 插件树 | 渲染层已有 React 结构，重写 UI 插件体系无收益 |
| Profile/Bundle/Patch 装配分层 | 桌面、纯 MCP、开发三种形态共用一套代码 | 命令行 `dsh` 多形态启动 | 本期只有 Electron 应用 |

【约定】DSH 的 `skill` 指「向模型上下文注入可选指令」，本项目的 `skill` 指「可执行能力」。同名不同义，文档中一律写「本项目技能」或「DSH skill」。指令片段归 `ctx.prompts`（智能体预设的 `instructions` 与提示词片段），不塞进技能描述符。

## 3. 内核与服务拓扑

【约定】主进程只创建一个根上下文，所有能力以服务形式挂载。服务名稳定，实现可替换；服务类型通过 TypeScript 声明合并挂到 `Context` 上，消费方按 `ctx.<name>` 使用，不 import 具体插件。

| 服务 | 接口职责 | 提供方插件 | 主要消费方 | 隔离策略 |
| --- | --- | --- | --- | --- |
| `ctx.harness` | 运行创建、状态机、幂等、取消树、配额、终态聚合 | `runtime-core` | MCP 传输、IPC 传输、智能体 | 根层提供；智能体只拿受限门面 |
| `ctx.skills` | 分层技能注册表：`list/snapshot/resolve/invalidate` | `skill-registry` | 传输、智能体、设置页 | 智能体上下文提供绑定作用域的视图 |
| `ctx.tools` | 原语注册表：`register/execute/describe` | `tool-registry` | 技能执行器、tool-loop | 智能体上下文提供白名单过滤视图 |
| `ctx.agents` | 预设解析、运行、事件 | `agent-runtime` | IPC 传输、内部入口 | 根层提供 |
| `ctx.llm` | 模型发现、连接测试、文本与结构化生成、能力协商 | `llm-gateway` + 各 provider 适配器 | `tool-llm-text` | 智能体上下文隔离，读不到 |
| `ctx.comfy` | 探活、上传、排队、进度、历史、停止、读图 | `comfy-gateway` | `tool-comfy-image` | 智能体上下文隔离，读不到 |
| `ctx.store` | 运行元数据、绑定、授权、档案读写端口 | `store-workspace-db` | runtime、领域服务 | 智能体只拿 `persist` 受限端口 |
| `ctx.auth` | 当前账号、许可、账号切换事件 | `auth-bridge` | runtime、传输、设置页 | 根层提供 |
| `ctx.confirm` | 原生确认请求与结果 | `confirm-native` | `policy-approval` | 根层提供；智能体不直接调用 |
| `ctx.audit` | 审计追加（脱敏） | `audit-jsonl` | runtime、传输、策略 | 根层提供 |
| `ctx.prompts` | 提示词片段与系统指令组装 | `prompt-sections` | 智能体预设 | 根层提供 |
| `ctx.mcp` / `ctx.ipc` | 传输生命周期与注册 | `transport-mcp`、`transport-ipc` | 主进程装配 | 根层提供 |

【约定】`secrets` 不是根服务。密钥存储只在 `llm-gateway` 自己的隔离子上下文里 `provide`，根上下文与其他插件读取 `ctx.secrets` 得到 `undefined`。这是「读不到」而不是「不许读」，任何新增插件都不会因为忘记检查而拿到密钥。

| 插件 | `inject` | 关键副作用（`ctx.effect`） | 失败后的可见状态 |
| --- | --- | --- | --- |
| `runtime-core` | `store`、`auth`、`audit` | 运行索引、取消订阅、退出钩子 | 运行入口不可用，技能仍可列出 |
| `skill-registry` | `store` | 提供方注册、`skills/change` 事件 | 技能列表为空并给出原因 |
| `skill-provider-builtin` | `skills` | 注册 `t2i/edit/archive/text` 描述符 | 该提供方技能缺失，其余可用 |
| `skill-provider-custom` | `skills`、`store` | 读取 `custom_skills` 并注册 | 自定义技能缺失 |
| `tool-registry` | 无 | 提供 `ctx.tools` | 技能执行失败，列表仍可读 |
| `tool-comfy-image` | `tools`、`comfy` | 注册 `comfy.*` 工具 | 图片技能不可执行 |
| `tool-llm-text` | `tools`、`llm` | 注册 `llm.*` 工具 | 文本技能不可执行 |
| `llm-gateway` | `store`、`audit` | 提供 `llm`；在隔离子上下文 `provide('secrets')` | 文本能力不可用，图片不受影响 |
| `llm-openai-compatible` / `-ollama` / `-llama-cpp` | `llm` | 注册适配器 | 对应提供方类型不可用 |
| `agent-runtime` | `harness`、`skills`、`tools`、`prompts`、`store` | 提供 `agents`、运行事件 | 智能体不可用，技能仍可用 |
| `agent-ip-character` | `agents` | 注册预设与计划 | 该预设缺失，其余智能体可用 |
| `transport-mcp` | `skills`、`harness`、`auth` | 监听回环端口、注册四工具 | 外部 MCP 不可用，应用内创作不受影响 |
| `transport-ipc` | `skills`、`agents`、`harness` | 注册 IPC 方法、事件推送 | 渲染层显示不可用 |
| `policy-approval` | `confirm`、`audit` | 挂 `tools/pre-execute` 与 `agent/pre-step` | 拒绝全部需确认调用（失败即关闭） |
| `policy-quota` | `harness`、`auth` | 挂配额与并发检查 | 超限拒绝，不静默排队 |
| `policy-egress` | `llm`、`confirm`、`audit` | 挂外发确认与授权校验 | 拒绝全部外发（失败即关闭） |
| `dev-hmr` | 无 | 监听源码变更并重载插件 | 仅开发构建存在 |

## 4. 装配分层

| 层 | 本项目形态 | 内容 | 覆盖规则 |
| --- | --- | --- | --- |
| Profile | `desktop`、`mcp-only`、`dev` | 有序 bundle 列表与用户 patch 路径 | 决定「装哪些 bundle」 |
| Bundle | 代码内常量：`desktop-core`、`mcp-transport`、`dev-tools` | 插件 id、模块引用、默认配置 | 上层 patch 可按 id 覆盖配置 |
| Patch | `userData/harness.patch.json`（高级/企业，默认无 UI） | 按 `id` 替换配置或插入插件 | 后加载优先；想保留的设置必须重述 |

【约定】Profile 与 Bundle 是编译期常量，不接受运行时下载。Patch 只允许调整已注册插件的配置与开关，不能引入新模块路径；`name` 字段必须命中插件表，否则整条 patch 被拒绝并记录原因。这样保留了 DSH 的分层装配能力，又不把「装插件」变成「执行任意代码」。

【计划】`mcp-only` profile 只装配 `runtime-core`、`skill-*`、`tool-comfy-image`、`store`、`auth`、`audit`、`confirm`、`transport-mcp`，用于外部 harness 场景与回归对比；`desktop` 额外装配 IPC、智能体、模型网关；`dev` 额外装配 `dev-hmr` 与调试 dump。

## 5. 能力缝

| seam | 服务定义 | 提供方 | 消费方 | 替换后的影响 |
| --- | --- | --- | --- | --- |
| 模型 | `ctx.llm` | 三个适配器插件 | `tool-llm-text`、设置页 | 换提供方不动技能与智能体 |
| 图片引擎 | `ctx.comfy` | `comfy-gateway` | `tool-comfy-image` | 未来可换成本地其他引擎 |
| 技能目录 | `ctx.skills` | 三个技能提供方 | 传输、智能体、设置页 | 新增技能来源不改消费方 |
| 原语 | `ctx.tools` | `tool-comfy-image`、`tool-llm-text` | 技能执行器、tool-loop | 换执行实现不改技能描述符 |
| 持久化 | `ctx.store` | `store-workspace-db` | runtime、领域服务 | 可换测试内存实现 |
| 确认 | `ctx.confirm` | `confirm-native` | 策略插件 | 测试可换自动拒绝/允许桩 |
| 传输 | `ctx.mcp`、`ctx.ipc` | 两个传输插件 | 主进程 | 关掉 MCP 不影响应用内使用 |
| 指令 | `ctx.prompts` | `prompt-sections` | 智能体预设 | 调整系统指令不动计划 |

【约定】每条 seam 必须同时存在定义、提供方与消费方三件；只加一个「工具」而没有消费方，或只改提供方而消费方 import 具体实现，都视为未完成 seam。评审时按此表逐行核对。

## 6. 技能子系统

【约定】技能子系统按 DSH 的四包结构落地，但载荷是「可执行能力」而不是「提示词注入」：

| 层 | 本项目包 | 职责 | 禁止 |
| --- | --- | --- | --- |
| 定义 | `shared/skill/definition.ts` | 描述符、参数、结果、`SkillCategory`、`SkillScope` 纯类型与校验 | 不 import Node/Electron |
| 服务 | `main/harness/plugins/skill-registry.ts` | 分层注册表实现，提供 `ctx.skills` | 不执行技能、不访问网络 |
| 提供方 | `plugins/providers/skill-builtin.ts`、`skill-custom.ts`、`skill-extension.ts` | 把不同来源转成描述符并注册 | 不持有执行器；不读密钥 |
| 消费方 | `main/harness/consumers/skill-tool.ts`、传输插件 | 列表、解析、调用、面向模型/界面的目录 | 不自行拼装执行逻辑 |

【约定】注册表分层与裁决沿用 DSH 语义：

| 规则 | 内容 |
| --- | --- |
| 层 | 宿主层（全局：内置 + 自定义 + 扩展）与智能体预设层（预设自带技能） |
| 合并 | 读取时合并全局层与当前作用域链；最近层同名技能胜出 |
| 层内裁决 | `rank` → 提供方注册顺序 → 本地注册顺序 |
| 提供方命名 | 提供方名在层内唯一，不要求进程级唯一 |
| 注册时机 | 注册同步；远程/磁盘发现允许在 `list()` 内 `await` |
| 缓存 | 发现缓存以「解析后的作用域链」为键；作用域父级变化后自然失效 |
| 失效 | 提供方或运行时变更发出 `skills/change`，事件不带差异，消费方自行重取 `snapshot()` |
| 完整性 | `list()` 返回数组视为完整发现；返回观测对象时可声明「候选可用但本次不权威」，不完整快照不缓存，消费方保留上一份可用目录 |
| 取消 | 提供方工厂拿到 `invalidate()` 与 `AbortSignal`，注册释放或失败时中止 |

【约定】描述符字段与 0.1 版一致（`skillId`、`category`、`source`、`capabilities`、`sideEffects`、`confirmation`、`parameters`、`result`、`mcpExposure`、`descriptorVersion`），新增 `scope` 与 `rank`：`scope` 标识归属层，`rank` 只在同层裁决重名。`t2i/edit/archive/text` 的 `skillId` 与自定义技能 id 保持稳定。

【约定】MCP 消费方只读宿主层的 `comfyui` 类别，智能体消费方读「宿主层 + 自身预设层」的合并视图。技能不可用的原因（描述符缺失、提供方失败、执行器缺失、被停用）随列表返回，不隐藏为「不存在」。

## 7. 工具子系统

【约定】工具是不可再分的原语，技能是面向用户与智能体的能力。技能描述符通过 `toolRefs` 指向一个或多个工具；执行器只做参数映射与结果归一，不承载业务规则。这样同一套工具既能服务声明式计划，也能在将来服务 tool-loop。

| 工具 | 输入要点 | 输出 | 策略卡点 |
| --- | --- | --- | --- |
| `comfy.probe` | 端点（由服务注入，不接受覆盖） | 在线状态、版本 | 无副作用，可缓存 |
| `comfy.upload` | 文件名、MIME、字节 | 引用 | 大小与 MIME 校验 |
| `comfy.queue` | 工作流、客户端 id | `promptId` | 并发、付费、逐次确认 |
| `comfy.history` / `comfy.stop` | `promptId` | 结果或停止状态 | 归属校验 |
| `llm.chat` | 用途、材料、采样上限 | 文本与用量 | 外发确认、配额 |
| `llm.structured` | 用途、材料、schema | 校验后的结构 | 外发确认、schema 校验 |
| `artifact.register` | 运行 id、图片引用 | artifact 地址 | 只允许运行时调用 |

【约定】`defineTool` 声明名称、说明、参数 schema、输出约定与 `execute`；`ctx.tools.execute` 统一走「归属校验 → 参数校验 → `tools/pre-execute` 准入 → 执行 → `tools/post-execute` → 结果归一」。`tools/pre-execute` 是 `waterfall`，任一策略插件可返回拒绝并给出错误分类；拒绝后不执行、不重试、不产生费用。

【约定】工具不直接暴露给 MCP 或渲染层。面向模型的工具 schema 只在 tool-loop 场景投影；本期智能体使用声明式计划，模型不接触工具 schema。

## 8. 智能体子系统

【约定】智能体是预设插件：注册 `AgentPreset`，由 `ctx.agents` 解析并运行。预设不是自由代码，也不持有服务实现，只声明「用哪些技能、哪些工具、什么策略、什么循环、输出什么」。

| 字段 | 语义 | 约束 |
| --- | --- | --- |
| `id` / `name` / `version` | 标识 | 内置 `ip-character`；版本变更需重新确认能力 |
| `loop` | `declarative` 或 `tool-loop` | 本期只启用 `declarative`；`tool-loop` 需 HQ-02 |
| `plan` | 步骤：`skill`、`gate`、`persist` | 每步含 `key`、`dependsOn`、`inputMap`、`failurePolicy`、`retryPolicy` |
| `skillScope` | 预设私有技能层 | 只能引用已注册技能或本层注册的技能 |
| `toolWhitelist` | 允许的工具 | 为空表示不直接使用工具，只经技能 |
| `policy` | 审批、配额、外发 | 与全局策略取交集，不能放宽全局 |
| `instructions` | 系统指令引用 | 由 `ctx.prompts` 组装，不写进技能 |
| `outputs` | 输出契约 | 必须可校验；写回由 `persist` 步骤调用领域端口 |

【约定】两种循环的边界：

| 循环 | 控制流 | 模型可见内容 | 本期 |
| --- | --- | --- | --- |
| `declarative` | 计划固定步骤顺序；LLM 只产出内容 | 当前步骤的材料摘要 | 启用（`ip-character`） |
| `tool-loop` | 模型请求工具 → 运行时执行 → 结果回写 → 下一 step，直到模型停止或触顶 | 系统指令、历史消息、工具 schema 与结果 | 不启用；需把 `llm` 暴露给智能体上下文并单独评审 |

【约定】`tool-loop` 采用 DSH 的会话日志原则：会话日志是模型可见上下文的唯一来源，每次请求的 system/messages 都能从日志重建；失败与重试尝试单独记录，不进入模型历史。本期 `declarative` 也遵守同一原则：每个文本步骤的输入快照、模型输出与校验结果都落日志，保证可回放、可对账。

【约定】智能体运行上下文由 `ctx.isolate('llm').isolate('comfy')` 派生，再局部 `provide` 三个受限服务：绑定作用域的 `skills` 视图、白名单过滤的 `tools` 视图、只写档案与提示词的 `persist` 端口。它读不到 `llm`、`comfy`、`secrets`、`store`，也无法通过 import 取得——能力边界即上下文边界。

【约定】准入事件：`agent/pre-step`（`waterfall`，可拒绝进入某步）、`tools/pre-execute`（`waterfall`，可拒绝调用）、`step/start`、`step/end`、`turn/end`。策略插件、审计插件与前端事件推送都挂在这些事件上，不各自在业务代码里插检查。

## 9. 信任与隔离

| 风险 | Cordis 机制 | 具体做法 | 失败时 |
| --- | --- | --- | --- |
| 密钥泄漏 | 服务隔离 | `secrets` 只在 `llm-gateway` 的隔离子上下文提供；根层与智能体读不到 | 网关不可用，文本能力失败 |
| 智能体直连 ComfyUI | `isolate('comfy')` | 智能体上下文无 `comfy` 提供方，读到 `undefined` | 计划步骤失败，不降级绕过 |
| 越权技能 | 作用域 + 白名单 | 预设层与宿主层合并视图；工具白名单过滤 | `capability_denied` |
| 未确认外发/付费 | 事件准入 | `policy-egress` 与 `policy-approval` 挂 `tools/pre-execute` | 拒绝执行，不自动重试 |
| 第三方代码 | 编译期插件表 | 不做目录扫描；patch 只能引用已知模块 | patch 整条拒绝并记录 |
| 服务缺失被静默忽略 | 依赖驱动生命周期 | 必需 `inject` 未就绪则插件保持 `PENDING`，不进入 `ACTIVE` | 功能标记为不可用，不假装成功 |
| 卸载竞态 | 可逆副作用 | 退出与 HMR 前先 drain：停止新调用，等在途终态，再 dispose | 进行中运行标记中断 |
| 审计缺失 | 统一事件 | 运行、确认、拒绝、终态都由 runtime 与 `ctx.audit` 落一条 | 确认写入失败则拒绝高危调用 |

【约定】以下不变量取代 0.1 版的字符串式约束，并给出可测判据：

| 编号 | 不变量 | 判据 |
| --- | --- | --- |
| INV-01 | 只有一条执行链：`transport → harness → tools` | 代码检索不存在第二条 ComfyUI 编排 |
| INV-02 | 服务按 `ctx.*` 获取，禁止跨插件 import 实现 | import 图检查 + 评审 |
| INV-03 | 所有注册必须可逆 | 卸载插件后注册表、监听器、适配器数量回到基线 |
| INV-04 | 执行器不发终态，终态只由 runtime 写 | 工具接口无 `status` 写入；终态唯一来源 |
| INV-05 | 智能体上下文读不到 `llm`、`comfy`、`secrets` | 单元测试断言 `undefined` |
| INV-06 | 技能参数封闭，未知字段拒绝 | schema 用例 |
| INV-07 | 三层运行各自收敛，父不覆盖子 | 聚合用例 |
| INV-08 | `requestId` 幂等 | 重放返回同一 `agentRunId` |
| INV-09 | 取消传播且不自动重试 | 取消树用例 |
| INV-10 | 能力授予绑定 `descriptorVersion` | 版本变化后旧授予失效 |
| INV-11 | MCP 只读宿主层 `comfyui` | 传输层过滤用例 |
| INV-12 | `runId` 只指技能运行，`agentRunId` 只指智能体运行 | 契约用例 |

## 10. 装配、配置与热替换

【约定】启动顺序由依赖图决定，不手写编排：根上下文 → 基础设施插件（store、auth、audit、confirm）→ 能力提供方（llm、comfy）→ 注册表（skills、tools）→ 智能体 → 传输。任一插件失败只让其依赖方保持 `PENDING` 并记录原因，传输仍启动，列表标出不可用项。

【约定】`Profile` 选择 bundle；`Bundle` 是插件 id 与默认配置的代码常量；`Patch` 是用户目录 JSON，按插件 `id` 覆盖配置。生产构建不接受命令行 overlay，避免「改一个文件就换掉模型端点」。开发构建提供 `harnessDebugDump`（仅 IPC，仅 dev）输出装配树与每个插件的 Fiber 状态，作为 DSH `--dump-config` 的等价物。

【约定】HMR 只在 `dev` profile 启用，且必须先 drain：停止接受新运行，等待在途运行进入终态，再卸载旧插件并重载新代码。生产禁用 HMR；打包产物不包含源码监听与动态 import 路径。

【约定】退出与账号切换走同一套顺序：`transport` 先停止接入 → `harness` 取消该账号非终态运行 → 工具停止 ComfyUI 任务 → `ctx.dispose()` 递归撤销注册与监听。存在顺序依赖的清理放在同一个 `ctx.effect` 返回的处置器里串行等待，因为 Cordis 的多个异步处置器会并发执行、不保证逐个完成。

## 11. 任务、会话与存储

| 数据 | 事实源 | 生命周期 | 备注 |
| --- | --- | --- | --- |
| 技能绑定（ComfyUI） | 既有 `skill_settings`、`custom_skills` | 用户可编辑 | 不重写、不双写 |
| 技能绑定（文本与扩展） | 新增 `harness_skill_bindings` | 按账号 | 含启用、配置、`rank` |
| 智能体启用与授予 | `extension_states`、`agent_grants` | 版本变化即失效 | 授予绑定 `descriptorVersion` |
| 运行元数据 | `agent_runs`、`agent_steps`、`skill_runs` | 终态保留 | 在途仅内存 |
| 会话日志 | `harness_events`（新增） | 按运行保留 | 模型可见内容可重建；不含密钥 |
| 外发授权 | `egress_grants` | 配置或模型变化失效 | 供 `policy-egress` 读取 |
| 模型与密钥 | `ai_providers`、`ai-secrets.bin` | 见 1067 D-03 | 密钥仅密文 |
| 审计 | 本机 JSONL | 追加 | 只记元数据 |

【约定】0.1 版的三层运行模型不变：`AgentRun`（`agentRunId`）→ `AgentStep`（`stepId`、`attempt`）→ `SkillRun`（`runId`）。新增 `harness_events` 保存步骤事件与文本往返，使 `declarative` 与将来的 `tool-loop` 共用同一套回放基础。

## 12. 对外契约

| 入口 | 变化 | 兼容要求 |
| --- | --- | --- |
| MCP `skills.list` | 结果新增可选 `scope`、`rank`、`category`、`capabilities` | 既有字段与 `skillId` 不变 |
| MCP `skills.invoke` | 只解析宿主层 `comfyui`；智能体预设层技能不可见 | 参数与逐次确认行为不变 |
| MCP `runs.get` / `runs.cancel` | 结果可带 `agentRunId`、`stepKey` | 终态幂等不变 |
| MCP `agents.*` | 不注册 | 需 HQ-02 |
| IPC 通用面 | `skillList`、`agentList`、`agentRunStart/Get/Cancel/RetryStep`、`harnessDebugDump`（dev） | 参数不含 `userId` |
| IPC 领域 façade | `character*` 保持 1067 命名 | 内部走智能体与技能，不直连 ComfyUI |
| IPC 事件 | `agentRunUpdated`、`skillRunUpdated`、`skillsChanged` | 只推状态与引用，不推 prompt/密钥 |

【约定】`skills/change` 在 IPC 侧投影为 `skillsChanged`，渲染层据此重取列表；MCP 侧不推送，客户端按 `skills.list` 重新发现。错误分类沿用 0.1 版并新增 `plugin_unavailable`、`service_unavailable`。

## 13. 关键流程

**AF-01 启动**

1. 创建根上下文，装配 `desktop` profile 的 bundle。
2. 基础设施插件进入 `ACTIVE`，提供 `store`、`auth`、`audit`、`confirm`。
3. `llm-gateway` 与 `comfy-gateway` 提供 `llm`、`comfy`；`secrets` 在网关子上下文内提供。
4. 技能与工具注册表就绪，三个技能提供方注册描述符并发出 `skills/change`。
5. 智能体预设注册；传输插件开始监听。
6. 任一插件失败时记录 Fiber 状态与原因，依赖方保持 `PENDING`，应用其余功能可用。

**AF-02 MCP 技能调用**

1. `transport-mcp` 校验 Host、Origin、令牌与协议版本。
2. `ctx.skills.snapshot()` 取宿主层 `comfyui` 视图；解析 `skillId`。
3. `ctx.harness` 创建 `SkillRun`，检查并发、配额与账号归属。
4. `tools/pre-execute` 流水线：`policy-approval` 弹原生确认，`policy-quota` 校验额度。
5. `ctx.tools.execute` 执行 `comfy.*`，事件推进进度；runtime 写终态与审计。
6. `runs.get` 返回结构化结果、图片内容与 artifact 地址。

**AF-03 智能体创作**

1. `transport-ipc` 校验账号、许可与预设启用状态，`requestId` 幂等检查。
2. `ctx.agents.run('ip-character', input)` 创建 `AgentRun`，冻结计划与技能快照。
3. 派生智能体子上下文：隔离 `llm`/`comfy`，提供作用域 `skills`、白名单 `tools`、`persist`。
4. 顺序推进 `skill` 步骤；文本步骤先过 `policy-egress`，必要时弹外发确认。
5. `gate` 步骤等待用户确认或编辑；`persist` 步骤写回档案与阶段状态。
6. 聚合终态；`partial` 保留已成功产物并列出失败步骤。

**AF-04 取消、退出与账号切换**

1. 停止接受新运行。
2. 取消该账号全部非终态 `AgentRun`，传播到 `AgentStep` 与 `SkillRun`。
3. 工具收到 `AbortSignal`，图片链路调用 ComfyUI 停止。
4. 终态幂等；迟到事件只写日志。
5. `ctx.dispose()` 递归撤销注册；顺序敏感的清理在单个 `ctx.effect` 内串行。

**AF-05 服务替换与 HMR（仅开发）**

1. 先 drain，禁止新运行并等待终态。
2. 卸载目标插件，其注册随 `ctx.effect` 撤销；依赖方转入 `PENDING` 或 `DISPOSED`。
3. 加载新代码并 `apply`；依赖方在服务恢复后重新加载。
4. `skills/change` 触发消费方重取快照；在途运行不会持有旧服务引用。

## 14. 失败矩阵

| 场景 | 期望行为 | 用户可见 | 恢复 |
| --- | --- | --- | --- |
| 插件加载失败 | 记录 Fiber 失败原因，依赖方 `PENDING` | 对应能力标记不可用 | 修复配置或代码后重启/HMR |
| 必需服务缺失 | 插件不进入 `ACTIVE`，不降级为半功能 | 列表标注不可用原因 | 恢复提供方后自动重载 |
| 提供方被撤销 | 依赖方卸载；在途运行收敛为失败或中断 | 任务失败与分类 | 恢复后重新发起 |
| 技能提供方发现不完整 | 不缓存不完整快照，保留上一份目录 | 目录可能短暂陈旧 | 下次 `skills/change` 或手动刷新 |
| HMR 期间发起调用 | 拒绝新调用直至重载完成 | `service_unavailable` | 重载完成后重试 |
| 文本模型返回非法 JSON | 不标记文本成功 | 步骤失败与校验原因 | 重试或换模型 |
| 图片阶段失败 | 文本与成功图片保留 | `partial` 与失败阶段 | 仅重试失败步骤 |
| 用户拒绝确认 | 不执行、不计费 | `confirmation_denied` | 修改输入后重发 |
| 模型或引擎离线 | 分类失败，不跨域误报 | `provider_offline` / `engine_offline` | 启动服务后重试 |
| 账号切换 | 取消原账号非终态运行 | 任务显示已取消 | 用当前账号重发 |
| 应用退出 | 先 drain 再 dispose | 重启后显示中断 | 手动重试失败步骤 |
| 并发或额度超限 | 拒绝并提示现有任务 | `run_limit` / `quota_exceeded` | 等待或调整预算 |

## 15. 迁移与风险

| 阶段 | 改动 | 兼容策略 | 完成判据 |
| --- | --- | --- | --- |
| `MI-01` | 引入 Cordis 依赖与根上下文，保留旧入口，加 `harness.runtime=legacy\|cordis` 开关 | 旧实现原样运行 | 打包产物可启动，开关可回退 |
| `MI-02` | 基础设施插件化：`store`、`auth`、`audit`、`confirm`、`comfy-gateway` | 旧 `HarnessRuntime` 改为调用服务 | 退出与账号切换清理与旧版一致 |
| `MI-03` | 技能注册表与三个提供方，MCP 传输迁为插件 | 四工具语义与 `skillId` 不变 | 1066 验收场景重跑通过 |
| `MI-04` | 工具层拆分，`comfy-image` 执行器改为工具组合 | 图片行为与进度不变 | 生成、取消、产物地址无回归 |
| `MI-05` | 渲染层本地生成改走 `origin=workbench` 技能调用 | UI 行为不变 | 浏览器实点生成与取消一致 |
| `MI-06` | 模型网关、三个适配器与 `text` 技能，默认不对 MCP 暴露 | 文本仅经 IPC 与智能体 | 连接测试、结构化校验、错误分类通过 |
| `MI-07` | `agent-runtime`、`ip-character` 预设、策略插件与隔离 | 领域 façade 内部改走智能体 | 部分失败、取消、账号切换、重试可复现 |
| `MI-08` | 开发期 HMR、`harnessDebugDump` 与 `mcp-only` profile | 生产不启用 | 装配树可 dump，HMR 前后注册数量回基线 |

| 风险 | 触发条件 | 影响 | 缓解 |
| --- | --- | --- | --- |
| Cordis 处于快速演进期 | 上游破坏性变更 | 升级成本、行为漂移 | 锁定版本；只在批次内升级；封装自有 `services.ts` 适配层 |
| ESM 与 Electron 打包 | 主进程构建格式不匹配 | 启动失败或动态 import 失败 | 由 electron-vite 打包进主 chunk，不依赖运行时解析；打包后冒烟 |
| 双运行时并存 | 开关长期保留 | 两套规则、审计分叉 | 每批删除旧路径或降级为纯委托；`MI-08` 后移除开关 |
| HMR 与在途运行 | 热替换时仍有任务 | 旧服务引用悬挂 | 先 drain；不可 drain 时拒绝重载并提示 |
| 服务隐藏被绕过 | 插件直接 import 实现 | 隔离失效 | INV-02 检查 + 评审；`secrets` 只在网关子上下文创建 |
| 事件流水线顺序错误 | 策略挂载顺序不当 | 先执行后确认 | 策略按 `rank` 固定顺序；集成用例断言确认先于执行 |

## 16. 与既有决策的关系

| 既有决策 | 关系 | 说明 |
| --- | --- | --- |
| 1066 D-01/D-02/D-03 | 继续有效 | 回环监听、端口回退、`harness.json` 令牌 |
| 1066 D-04 | 继续有效 | 图片逐次原生确认；由 `policy-approval` 在 `tools/pre-execute` 实施 |
| 1066 D-05 | 部分被收紧 | 原口径为开放全部已启用技能；现只开放宿主层 `comfyui` |
| 1066 D-07/D-09/D-10/D-12 | 继续有效 | 四工具、artifact 地址、协议版本、审计口径 |
| 1066 D-08 | 部分被细化 | 在途不持久化；终态元数据与会话日志落库 |
| 1067 D-17 | 被替代 | 原「统一注册表 + 封闭执行器 kind」改为 Cordis 服务 + 技能/工具双注册表 |
| 1067 D-18 | 继续有效并加强 | 仍只交付内置受控智能体；新增预设插件化与上下文隔离 |
| 1067 D-20 | 被细化 | 父子任务由 runtime 服务统一裁决，智能体不持有 |
| 1067 实施方案 4.4 | 被调整 | `creation_tasks` 拆为三层；新增 `harness_events`；版本仍为 v5 |

## 17. 未决事项

| 编号 | 问题 | 选项 | 建议 | 阻塞 |
| --- | --- | --- | --- | --- |
| `HQ-01` | 技能参数契约表达 | A. 自研描述符；B. JSON Schema 子集；C. 并存 | B，保留 UI 提示 | `MI-03` |
| `HQ-02` | 是否启用 `tool-loop` 与 MCP `agents.*` | A. 都不启用；B. 只启用内部 tool-loop；C. 全启用 | A，先声明式 | 第 8 章与传输 |
| `HQ-03` | 文本外发确认作用域 | A. 提供方；B. 提供方 + 模型；C. 每次材料摘要 | B | `MI-06` |
| `HQ-04` | Cordis 引入方式 | A. npm 依赖锁定；B. vendor 源码；C. 自研最小内核 | A，封装自有服务层 | `MI-01` |
| `HQ-05` | Patch 是否对用户开放 | A. 仅企业/开发；B. 设置页可视化；C. 不开放 | A | `MI-08` |
| `HQ-06` | 智能体预设层技能的来源 | A. 仅代码内置；B. 允许扩展清单声明 | A，B 留接口 | `MI-07` |
| `HQ-07` | 并发与预算默认值 | 不冻结公开数值 | 图片沿用现有上限 | 运行时配额 |
| `HQ-08` | 产物写回路径 | A. runtime `persist` 端口；B. 领域服务订阅事件 | A | `MI-07` |
