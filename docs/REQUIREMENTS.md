# SoForge Harness 项目需求

| 项 | 值 |
| --- | --- |
| 文档版本 | v2（2026-12-11 全量重写，取代原「需求台账」形制） |
| 事实源 | 当前 checkout 的源码 + 可复算门禁脚本；不取自历史轮次台账 |
| 引用写法 | 一律「路径 + 符号名」，**不钉行号**——本文入闸，由 `scripts/check-doc-refs.mjs` 的 `LIVE_ROOT_DOCS` 复算 |
| 历史过程文档 | 1069–1097 五件套、逐轮 `变更说明-*`、`ARCHITECTURE-REVIEW-*` 评审、`docs/test-evidence/` 取证件与 `docs/test-report.md` 已于 2026-12-11 清理出仓，按提交回溯：`git log --oneline --stat -- docs/` |
| 同批文档面 | [README.md](README.md)（索引）/ [ARCHITECTURE.md](ARCHITECTURE.md)（架构现状）/ [CONTRACTS.md](CONTRACTS.md)（契约事实源）/ [DESIGN.md](DESIGN.md)（UI 规范）/ [AI-CONSTRAINTS.md](AI-CONSTRAINTS.md)（约束文档规范）/ [DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md)（智能体与技能职责） |

状态词表（本文与后续需求文档共用，不得另造）：

| 状态 | 含义 |
| --- | --- |
| 已实现 | 代码在场且有门禁/测试固定 |
| 部分实现 | 主干在场，某个分支面（写侧、读回、真机、UI）缺失 |
| 未接线 | 定义在场但生产链路不消费它（自称 experimental 的面属此类） |
| 未实现 | 只有编号与意图，无代码 |
| 待拍板 | 存在互斥选择，需用户裁决后才能进入实现 |

---

## 1. 终极需求

**把 ComfyUI 交给智能体驾驭，并把这套驾驭能力做成一套执行体、多形态接入的 Harness 工程。**

一切需求、批次与红线都服务于这条。它拆成四段可验链路，缺任一段即未达成：

| 段 | 要求 | 当前落点 | 状态 |
| --- | --- | --- | --- |
| N1 | 用户意图进入智能体的**运行期自主循环**，计划是会话内一等数据而非代码常量 | `packages/harness-agent/src/loop.ts` 自主循环；`packages/harness-domain/src/session-projection.ts` 的 `foldSessionEvents` 投影 | 已实现 |
| N2 | 智能体的每一次工具调用都必须过 `policy → approval → guard → exec`，在**调用边界**而非步骤边界收口 | `packages/harness-runtime/src/tool-pipeline.ts` 的 `ToolExecutionPipeline`；策略解析在 `packages/harness-tool/src/tool-policy.ts` | 已实现 |
| N3 | 工具绑定 ComfyUI 工作流模板，经宿主通道驱动本机引擎出图 | `packages/harness-workflow/src/workflows.ts` 的 `TOOL_WORKFLOW_TEMPLATES` 与 `prepareWorkflow`；`comfy.*` 五枚原语在 `host/src/main/harness-plugins.ts` 注册 | 已实现 |
| N4 | 产出与会话过程可回看、可续跑、可审计，且不泄漏凭据 | `host/src/main/workspace-db.ts` 的 `session_events` 表；`persistRun` / `persistStep` 写侧；`audit-jsonl` 插件 | 已实现（出图参数阶梯未接线，见 GAP-02） |

终极需求的四条评审问句：

1. 这一步是让智能体**更能自主驾驭** ComfyUI，还是只是多了一个界面按钮？
2. 能力是否落在正确的 seam（内核 / 能力包 / 宿主绑定 / 客户端），而不是塞进渲染层？
3. 约束是否由**判据**保证（脚本退出码 / 断言），而不是靠调用方自觉与按钮禁用？
4. 卸掉桌面形态后，这套执行体是否仍然成立？

## 2. 产品形态与边界

| 面 | 要求 |
| --- | --- |
| 形态 | 一套核心执行体 + 即插即用瘦客户端。已落地：桌面（Electron 45.4.1 + React 19）；待落地：Web / CLI / 移动 |
| 分层职责 | UI 交互层不影响工程执行判据——由 `scripts/check-package-boundaries.mjs` 复算（core 自包含、host 不引用客户端层、`packages/*` 与 `ui/*` 零 electron 引用） |
| 本机能力 | `127.0.0.1` 的 Ollama / llama.cpp / ComfyUI 只在宿主可用；宿主显式声明能力，客户端据此降级，不提供「点了才失败」的入口 |
| 空目录 | `backend/` 与 `apps/mobile/` 当前为空占位，不代表任何已交付能力 |
| 发布面 | `ui/react-ui` 是本仓唯一待发布 npm 包 |

## 3. 分层与归属（能力 seam）

| 层 | 归属 | 权威常量 / 入口 | 一句话职责 |
| --- | --- | --- | --- |
| 内核 | `packages/harness-core` | `HARNESS_PLUGIN_IDS`（30 枚）、`HARNESS_PROFILES`（3 个）、`PROFILE_BUNDLES`、`resolveAssembly` | 服务容器、生命周期、依赖与装配；不含产品能力 |
| 宿主装配 | `host/src/main/harness-bundles.ts` | `HARNESS_BUNDLES`（8 个 bundle） | 编译期插件成员表；启动时不再另传插件 id |
| 宿主绑定 | `host/src/main/bindings/ipc/` | 各 `*-ipc.ts` 的 `handle(IPC.*, …)` | 系统能力实现与协议投影（Electron IPC / MCP） |
| 形态无关核心 | `core/` | `domain/*`、`ports/*`、`application/*`、`workspace/data/*` | 领域、端口、应用服务与同步；未来客户端直接复用 |
| 协议 | `packages/harness-protocol` | `IPC`、`AGENT_RUN_MODES`、`EXTERNAL_CONFIRM_POLICIES`、`DEFAULT_EXTERNAL_CONFIRM_POLICY` | 客户端与宿主之间唯一事实源 |
| 能力包 | `packages/harness-agent` / `-skill` / `-tool` / `-workflow` / `-llm` / `-runtime` / `-domain` | 见 §4 与 §5 | 智能体、技能、工具、工作流、模型、执行管道、领域投影 |
| 桌面装配 | `apps/desktop` | `electron-vite` 主进程入口指向 `../../host/src/main/index.ts` | 只是桌面装配包：electron 构建 + renderer / preload / shared |
| 组件库 | `ui/react-ui` | 展示组件与语义令牌 | 不含工程判据 |

## 4. 五层调用链真值

**模式 → 智能体 → 技能 → 工具 → ComfyUI 工作流** 是本仓唯一的调用链。任一层不得跳过相邻层被界面直接驱动。

| 层 | owner 包 | 权威真值 | 当前读数 |
| --- | --- | --- | --- |
| 模式 | `packages/harness-protocol` → `packages/harness-agent` → 渲染层 | `AGENT_RUN_MODES` / `AGENT_RUN_MODE_SPECS` / `COMPOSER_MODES` | 线上三值 `analyze` `create` `extract`；渲染层另有内部值 `minimal`（不进契约）；缺省档 `BUILTIN_DEFAULT_MODE = 'create'` |
| 智能体 | `packages/harness-agent` | `AGENT_PRESET_MANIFEST` | 8 条预设；`AgentPreset` 形如 `{ descriptor, steps, suggestedCalls? }` |
| 技能 | `packages/harness-skill` | `BUILTIN_SKILL_SPECS` + `SKILL_ROOT_NAMES` | 内置 3 条（`t2i` / `edit` / `archive`，`archive` 的 `agentCallable` 为假）；目录包三根 `project` / `custom` / `user` |
| 工具 | `packages/harness-tool` | `IMAGE_TOOL_IDS` + `SKILL_LOAD_TOOL_ID` + `PLAN_TOOL_IDS` | `image.t2i` `image.edit` `image.archive` `image.custom`（缺省策略 `archive` 为 `allow`，其余 `ask`）、`skill_load`、`enter_plan` `exit_plan_mode` |
| 工作流 | `packages/harness-workflow` | `TOOL_WORKFLOW_TEMPLATES` / `WorkflowTemplateId` / `prepareWorkflow` | 静态模板三枚 `t2i` `edit` `archive`；`image.custom` 显式映射为 `null`（无静态模板） |

引擎侧另有 5 枚 `comfy.*` 原语（`comfy.probe` / `comfy.upload` / `comfy.queue` / `comfy.history` / `comfy.stop`），由宿主插件 `tool-comfy-image` 注册进 Cordis `ctx.tools`；`image.*` 目录**不进**该注册表，两者通道不同（引擎生命周期与 endpoint 只经宿主通道）。

**档位轴已退役**：`PRODUCT_MODES`、`stepsByMode`、`AgentStepsByMode`、`MODE_AGENT_IDS`、`resolveRunTier` 只存在于退役断言清单里（`apps/desktop/tests/domain/tier-axis-retired.test.ts`），不得复活。档位差异表现为**可用能力面与入参不同**，不是步骤数不同。

## 5. 需求清单

### 5.1 装配与生命周期（REQ-A）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-A-01 | 宿主插件表是编译期常量，不做文件系统扫描，不加载第三方可执行代码 | 已实现 | `packages/harness-core/src/assembly.ts` 的 `HARNESS_PLUGIN_IDS` | 枚数 30；`node scripts/smoke-desktop.mjs` |
| REQ-A-02 | Profile 决定装哪些 bundle，Bundle 是代码内常量，Patch 只按插件 id 覆盖已知插件配置 | 已实现 | 同文件 `PROFILE_BUNDLES` | desktop 24 / dev 25（含 `dev-hmr`）/ mcp-only 13 |
| REQ-A-03 | 装配是纯函数：bundle 缺失记 `unknown_bundle`，重复记 `duplicate_plugin`，patch 指向未装配记 `unknown_patch_target` | 已实现 | `resolveAssembly` | `host/tests` 装配用例 |
| REQ-A-04 | 运行期按打包态选 profile：打包取 `desktop`，开发取 `dev` | 已实现 | `host/src/main/index.ts` 的 `app.isPackaged ? 'desktop' : 'dev'` | 冒烟读数 |
| REQ-A-05 | 能力以插件形式挂载，注册是副作用，走 `ctx.effect` / `ctx.on` 并在卸载时撤销 | 已实现 | `host/src/main/harness-plugins.ts` | 卸载后注册数回基线 |
| REQ-A-06 | 按插件重载与销毁（`reloadPlugin` / `disposePlugin`） | 已实现 | `packages/harness-core/src/kernel.ts` | 内核用例 |
| REQ-A-07 | 依赖未就绪保持 `PENDING`，提供方消失则依赖方自动卸载、恢复后重载 | 已实现 | 内核依赖图 | `core` / `host` 用例 |
| REQ-A-08 | 声明但未装配的策略类插件位（`policy-approval` / `policy-quota` / `policy-egress`）与 `tool-llm-text` / `skill-provider-extension` | 未实现 | 仅存在于 `HARNESS_PLUGIN_IDS`，不在任何 bundle | 见 GAP-01 |

### 5.2 智能体（REQ-G）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-G-01 | 智能体 = 运行期自主循环 + 可选人格/配置，差异表现为可用能力面与参数 | 已实现 | `packages/harness-agent/src/loop.ts` | `apps/desktop/tests/domain/agent-preset-manifest.test.ts` |
| REQ-G-02 | 8 个内置预设：角色 / 场景 / 怪物 / 武器 / 载具 / 电商 / 食品 / 家具 | 已实现 | `packages/harness-agent/src/presets/index.ts` 的 `AGENT_PRESET_MANIFEST` | `node scripts/check-ai-constraints.mjs` |
| REQ-G-03 | 每份计划恰含 1 个确认门（`kind: 'gate'`），步骤为 `llm` / `skill` / `gate` / `persist` 四类 | 已实现 | `packages/harness-agent/src/preset.ts` 的 `AgentPlanStep` | `check-ai-constraints` 汇总行 |
| REQ-G-04 | `toolWhitelist`、`skillBindings`、`suggestedCalls` 全部由计划派生，不得手写第二份 | 已实现 | `toolWhitelistOf` / `suggestedCallsFromSteps` / `skillBindingsOf` | 同一批断言 |
| REQ-G-05 | 一轮无调用即判完成；步骤顺序与数量不由计划固定 | 已实现 | `packages/harness-agent/src/loop.ts` | 循环用例 |
| REQ-G-06 | 预设的 `toolWhitelist` 是**暴露面与审计**，不构成授权；授权一律来自运行期管道 | 已实现 | `capabilitySurfaceOf` + `packages/harness-runtime/src/tool-pipeline.ts` | 见 §6 红线表 |
| REQ-G-07 | 智能体分派词表与预设清单同源，每个 preset ≥3 条可溯源独占词，一级槽 ≥144 | 已实现 | `scripts/check-agent-keywords.mjs` | 该脚本 EXIT 0（现读 8 键 / 158 槽 / 一级 144） |
| REQ-G-08 | 8 份 `AGENT.md` 承载角色/职责/边界/计划/系统提示词并与代码逐项比对 | 已实现 | `packages/harness-agent/agents/*/AGENT.md` | `npm run check:ai` |
| REQ-G-09 | 预设目录化（磁盘上的 preset 包） | 未实现 | — | 仍是编译期清单 |

### 5.3 技能（REQ-S）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-S-01 | 技能是磁盘上的能力包（`SKILL.md` + frontmatter + 可选资源），模型可在任务中途自行加载 | 已实现 | `packages/harness-skill/src/skill-fs.ts` 的 `SKILL_ROOT_NAMES` / `scanSkillRoot` | 装载用例 |
| REQ-S-02 | 三类根：`project` 默认启用、`custom` / `user` 默认关闭 | 已实现 | `packages/harness-skill/src/skill-provider.ts` | `host/tests` |
| REQ-S-03 | 含可执行内容的技能包首次启用须一次显式信任确认并记审计；哈希变化即失效 | 已实现 | `SkillPackageProvider.confirmTrust` / `revokeTrust`，错误码 `SKILL_TRUST_REQUIRED` | IPC `skill:trust-confirm` / `skill:trust-revoke` |
| REQ-S-04 | frontmatter 为闭集（9 键）、正文上限 128 KiB | 已实现 | `SKILL_FRONTMATTER_KEYS` / `SKILL_BODY_MAX_BYTES` | `skill-fs` 用例 |
| REQ-S-05 | 内置技能声明留在编译期词表，`skill_settings` 只承载启停与默认参数，`custom_skills` 只服务 legacy 编辑器，不与目录包双写 | 已实现 | `packages/harness-skill/src/skill-specs.ts` | `node scripts/check-ai-constraints.mjs` |
| REQ-S-06 | `skill_load` 作为工具让模型自行加载技能包 | 已实现 | `packages/harness-tool/src/skills/skill-load.ts` 的 `SKILL_LOAD_TOOL_ID` | 装配用例 |

### 5.4 工具与执行管道（REQ-T）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-T-01 | 工具是可被模型直接调用的能力，带入参形状、策略与错误码 | 已实现 | `packages/harness-tool/src/tools.ts` 的 `IMAGE_TOOLS` / `manifestOf` | 契约快照 |
| REQ-T-02 | 策略闭集 `allow` / `ask` / `deny`，判定发生在**调用边界** | 已实现 | `packages/harness-tool/src/tool-policy.ts` 的 `resolveToolPolicy` | 管道用例 |
| REQ-T-03 | 封闭 `AgentGateway` 执行面：可直接持有工具句柄，但每次调用必须先过管道 | 已实现 | `packages/harness-runtime/src/tool-pipeline.ts` | 负探针：绕过管道即判红 |
| REQ-T-04 | 审批结果闭集 `allowed-once` / `allowed-session` / `rejected` / `cancelled` / `unavailable` | 已实现 | `ToolApprovalOutcome` | `host/tests/main/confirm-agent-approval.test.ts` |
| REQ-T-05 | `allowed-session` 只授予当前管道会话内存，账号切换即清空 | 已实现 | `ToolSessionGrants`，作用域键 `run.sessionId` 回退 `client:<id>` | 同上 |
| REQ-T-06 | 执行面不得持有 `secrets`；`llm` 不开放句柄（只经 `completeText`）；`comfy` 不开放句柄 | 已实现 | `ctx.isolate('llm')` / `ctx.isolate('comfy')` 的等价落地 | 隔离断言 |

### 5.5 授权与确认（REQ-P）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-P-01 | 三档授权：`ask-every-time` / `auto-approve` / `full-access`，渲染层为档位事实源 | 已实现 | `apps/desktop/src/renderer/src/workspace/authTiers.ts` 的 `AUTH_TIER_IDS` | `auth-tier-registry` 用例 |
| REQ-P-02 | 缺省档取 `auto-approve` 且 `policy: null`（不注入覆盖，与既上线行为逐字相同） | 已实现 | `BUILTIN_DEFAULT_TIER` | `auth-tier-run-payload` |
| REQ-P-03 | 只有 `ask-every-time`→`ask` 与 `full-access`→`allow` 产生 `policyOverride` | 已实现 | `authTierPolicyOverride` | 同上 |
| REQ-P-04 | 受管面闭集 `tool.approval` / `plan.gate` / `skill.trust`；`engine.start` / `engine.stop` / `net.agent` 明确**不受管**、任何档位都不得静默 | 已实现 | `AUTH_SURFACES` / `UNGOVERNED_SURFACES` | 注册表断言 |
| REQ-P-05 | 每档必须声明红线键（`AUTH_RED_LINE_KEYS` 的 R-01…R-07），空集视为假话 | 已实现 | `redLineKeys` 校验分支 | `auth-tier-registry` |
| REQ-P-06 | 档位按会话与工作区作用域记忆，并可落盘（命名空间 `spaceforge.authRunTier`，零迁移零新表零新通道） | 已实现 | `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | `auth-tier-storage` / `auth-tier-host-mirror-reset` |
| REQ-P-07 | 回收腿齐备：挂载同步、登出、令牌过期、同机换账号，外加会话收敛裁剪 | 已实现 | `resetAuthTierMemory` / `pruneSessionTiers` / `pruneWorkspaceTierDefaults` | `auth-tier-scope-mirror-r36` |
| REQ-P-08 | 外部（MCP）链的免应答位是宿主**进程级单值**，缺省 `ask`，切账号打回缺省 | 已实现 | `host/src/main/external-confirm-policy.ts`；`host/src/main/harness-plugins.ts` 的 `withExternalConfirmPolicy` | `external-policy-account-reset.test.ts` |
| REQ-P-09 | 外部链进入判定核的 `client` 加 `mcp:` 前缀 | 已实现 | `EXTERNAL_CLIENT_PREFIX` / `withExternalClientTag` | `host/tests/main/harness-runtime.test.ts` |
| REQ-P-10 | 推送通道只有写侧、无重试无读回 → 回收落空是 fail-open，只能靠下一次成功推送纠正 | 部分实现 | `IPC.externalConfirmPolicySet` 为 `handle`，无对应 invoke 读回 | 见 GAP-04 |
| REQ-P-11 | 抬档需一次行内确认（`confirmOnSelect`，载体是行内展开而非第二层模态） | 已实现 | `apps/desktop/src/renderer/src/components/SettingsAgentsPanel.tsx` 的 `SettingsAuthTierSection` | DOM 用例 `auth-tier-composer-dom.test.tsx` |

### 5.6 引擎与工作流（REQ-W）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-W-01 | ComfyUI 引擎生命周期与 endpoint 只经宿主通道，不进协议消息、不进日志 | 已实现 | `comfy-gateway` / `engine-comfyui` 插件与 `comfy:*`、`engine:*` 通道组 | `node scripts/contract-snapshot.mjs --check` |
| REQ-W-02 | 第五环取键由绑定表驱动，不做第二份 `if` 链 | 已实现 | `resolveWorkflowTemplate`（`packages/harness-workflow/src/workflows.ts`） | `packages/harness-workflow` 用例 |
| REQ-W-03 | `variantKey` 是技能身份，当前**不参与选表**；按变体分叉属后续入参化 | 部分实现 | `TOOL_WORKFLOW_TEMPLATES` 注释与 `prepareWorkflow` 入参 | 勿在 UI 宣称「按变体取模板」 |
| REQ-W-04 | 分辨率阶梯（1K/2K/4K/8K 按短边定级） | 未接线 | `packages/harness-workflow/src/resolution.ts` 的 `RESOLUTION_TIERS` / `resolutionFor`（自标 experimental）；生产 sizing 仍走 1 MP 基准 | `packages/harness-domain/RESOLUTION.md` 须持续写明未接线 |
| REQ-W-05 | 出图产出落进会话（一条终态消息 + 产物只读端口） | 已实现 | `persistRun` / `persistStep`；只读白名单端口如 `readArtifact` | 会话用例 |

### 5.7 模型网关（REQ-L）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-L-01 | 凭据只进模型网关的隔离子上下文，不进执行面/协议/日志/审计/快照 | 已实现 | `llm-gateway` 插件与 `secrets` 端口 | 隔离断言 + 人工评审 |
| REQ-L-02 | 模型目录、手动添加与持久化；品牌图标与友好名称 | 已实现 | `models:*` 通道组与 `packages/harness-llm` | 设置页模型面板 |
| REQ-L-03 | `llm-text` 默认不对 MCP 暴露；`agents.*` 默认不注册到 MCP | 已实现 | `packages/harness-runtime/src/mcp.ts` | `node tools/…` 不适用；以契约快照 4 工具为准 |
| REQ-L-04 | 运行时配置收口 `config/`：内置默认 → `config.yaml` → `config.local.yaml` → 环境变量 | 已实现 | `apps/desktop/src/shared/config.ts` 的 schema | 字段只增不改 |

### 5.8 会话、计划与事件（REQ-H）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-H-01 | 计划、目标相位与任务清单是会话内一等数据（事件载体），可重放可续跑 | 已实现 | `host/src/main/workspace-db.ts` 的 `session_events` + `SESSION_EVENT_KINDS`（10 种） | `host/tests/main/agent-loop-session-events.test.ts` |
| REQ-H-02 | 投影只折叠不落盘 | 已实现 | `foldSessionEvents`（`packages/harness-domain/src/session-projection.ts`） | domain 用例 |
| REQ-H-03 | 事件上界：单会话 2000 条、单载荷 64 KiB、单批 200 条 / 1 MiB，超限裁剪 `tool/call` `tool/result` 并记 `system/trim` | 已实现 | `SESSION_EVENT_BATCH_MAX` / `SESSION_EVENT_MAX_PER_SESSION` | `session-events-db.test.ts` |
| REQ-H-04 | 三条只读通道 `session:events` / `session:plan` / `session:todo` + 写侧 `session:plan-set` | 已实现 | `packages/harness-protocol/src/desktop-ipc.ts` 的 `IPC` | 同上 |
| REQ-H-05 | 会话锁定：模式与智能体在首条消息处定档，锁定后界面不再提供可写回控件 | 已实现 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` | DOM 判据 |
| REQ-H-06 | 极简态也必须先确认草稿再出图 | 已实现 | 唯一决策链（模式 → 智能体 → 技能 → 工具） | `apps/desktop/tests/renderer/minimal-mode-gate.test.ts` |

### 5.9 存储、加密与重建（REQ-D）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-D-01 | 工作台结构版本单向只增，当前 6；旧库不逐级迁移，命中即隔离重建 | 已实现 | `host/src/main/workspace-db.ts` 的 `SCHEMA_VERSION` | `node scripts/check-doc-refs.mjs`（本文不钉行号） |
| REQ-D-02 | 10 张表：`workspaces` `sessions` `sync_state` `skill_settings` `custom_skills` `assets` `agent_settings` `agent_runs` `agent_steps` `session_events` | 已实现 | 同文件的建表段与 `LIVE_TABLES` 形状检查 | 存储用例 |
| REQ-D-03 | 存档整体加密，密钥由 `WorkspaceKeyProtector` 封护并覆盖 `-wal` / `-shm` sidecar | 已实现 | `isSealedBlob` / `sealedByteLength` / `WorkspaceUnsealableError` | 吸回/降级读用例 |
| REQ-D-04 | 版本不符 / 损坏 / 不可解 → 告知后隔离重建，隔离件名事前定名且可被同一把未轮换 key 解回 | 已实现 | `rebuildArchive` / `quarantineStore` / `quarantineBase` | `workspace-db` 用例 |
| REQ-D-05 | 不可解分支不得静默移件；`unsealable` 是第四种结局 | 已实现 | `WorkspaceUnsealableError` 的 `header` / `auth` 分类 | 探针用例 |
| REQ-D-06 | 只读探针在临时副本上做，不回写存档 | 已实现 | `inspectArchiveCopy` | WAL 相关用例 |
| REQ-D-07 | 删除、改名、改义类变更须先备份并取得当次授权；迁移脚本不入库 | 已实现（纪律） | `AGENTS.md` §3 红线 | 人工 + 评审 |

### 5.10 同步（REQ-Y）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-Y-01 | 整篇采纳语义（同步一次覆盖一篇），冲突本地优先 | 已实现 | `core/workspace/data/workspaceSync.ts` 的 `createWorkspaceSync` / `WorkspaceSyncCursor` | `core/tests` |
| REQ-Y-02 | 生成中跳过（`WorkspaceSyncSkipReason = 'generating'`） | 已实现 | 同文件 | 同上 |
| REQ-Y-03 | 游标列 `sync_state` / `last_synced_at` / `sync_remote_revision` | 已实现 | `host/src/main/workspace-db.ts` | 存储用例 |

### 5.11 协议与传输（REQ-K）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-K-01 | 单一协议：`harness-protocol` 是事实源，Electron IPC 与 MCP 都只是投影 | 已实现 | `packages/harness-protocol/src/index.ts` 与 `desktop-ipc.ts` | 契约快照 |
| REQ-K-02 | MCP 恰好四工具：`skills.list` / `skills.invoke` / `runs.get` / `runs.cancel`，形状不变；`skills.list` 返回体 11 字段冻结 | 已实现 | `packages/harness-runtime/src/mcp.ts` | `node scripts/contract-snapshot.mjs --check` |
| REQ-K-03 | 新能力只走桌面 IPC，不留兼容投影、不做过渡期双读 | 已实现（纪律） | `AGENTS.md` §「单一协议」；`docs/CONTRACTS.md` | 快照零 diff |
| REQ-K-04 | 桌面 IPC 通道按域分组（`app:` `window:` `auth:` `comfy:` `engine:` `harness:` `llm:` `models:` `agents:` `tool:` `workspace:` `session:` `asset:` `data:` `skill:` `plugins:` `confirm:` 等） | 已实现 | `packages/harness-protocol/src/desktop-ipc.ts` 的 `IPC` | 复算：`grep -oE "'[a-z][a-zA-Z]*(:[a-zA-Z0-9-]+)+'" packages/harness-protocol/src/desktop-ipc.ts \| sort -u \| wc -l`（现读 100 枚通道字面量；宿主侧 `handle`/`on` 注册点 80 处） |
| REQ-K-05 | 字段只增不删、枚举只增不改义；改契约同批更新协议、桌面类型与 `docs/CONTRACTS.md` | 已实现（纪律） | `docs/CONTRACTS.md` | 快照 + 评审 |
| REQ-K-06 | `harness:*` 通道是 MCP 四工具的镜像投影，不引入第五种语义 | 已实现 | `desktop-ipc.ts` 与 `host/src/main/bindings/ipc/` | 快照 |

### 5.12 客户端界面（REQ-U）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-U-01 | 设置左侧导航按五层链路补条目：智能体 / 技能 / 工具 / 工作流模板四条在场 | 部分实现 | `apps/desktop/src/renderer/src/components/SettingsScreen.tsx` 的导航分组 | **模式层无独立设置页**（见 GAP-03） |
| REQ-U-02 | 授权档位以设置内区块形态存在，无作用域时禁用 | 已实现 | `SettingsAuthTierSection`（挂在智能体面板内） | DOM 用例 |
| REQ-U-03 | 工具页默认参数只读回显；`image.archive` / `image.custom` 标注不在单段取键域 | 部分实现 | `SettingsToolsPanel.tsx`（路由骨架 + 来源徽标） | 真机复点未做 |
| REQ-U-04 | `comfy.*` 原语不在渲染层枚举（按「显式未接入」渲染） | 已实现（有意为之） | `docs/CONTRACTS.md` 与设置页取数面 | 原语计数断言 |
| REQ-U-05 | 会话输入区：band 化两枚下拉（会话前）+ 会话区顶部只读徽标（会话后），输入框内不留芯片 | 已实现 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` | DOM 判据 |
| REQ-U-06 | 界面零硬编码色值，只取语义令牌；三主题与设计稿逐面对齐 | 已实现（纪律） | `ui/react-ui` 令牌与 `docs/DESIGN.md` | 人工实点 + `design-preview` |
| REQ-U-07 | 六语词条（含档位与模式族）与 UI 同批改 | 已实现 | `apps/desktop/src/renderer/src/locales/` | 词条断言用例 |
| REQ-U-08 | UI 改动必须真机两视口（1320×860 与 1024×700）走一遍 | 未落判据（纪律） | `AGENTS.md` §4 补充口径 | 见 §9 未执行面 |

### 5.13 可观测与审计（REQ-O）

| 编号 | 需求 | 状态 | 落地位置 | 复算 |
| --- | --- | --- | --- | --- |
| REQ-O-01 | 审计以 JSONL 落盘，插件形态可卸载 | 已实现 | `audit-jsonl` 插件 | 冒烟退出残留检查 |
| REQ-O-02 | 工具调用留痕含档位、判定与原因码（`policyReason`） | 已实现 | `ToolCallRecord` / `ToolPipelineEvent` | 管道用例 |
| REQ-O-03 | 外部技能的免应答与回收都留痕（含自报 `client`） | 已实现 | `withExternalClientTag(withExternalConfirmPolicy(…))` 组合点 | `harness-runtime.test.ts` |
| REQ-O-04 | 调用链/拓扑看板与 OTel 埋点 | 未实现 | — | 属新需求，需先出 `docs/02-需求/` 五件套 |

## 6. 红线与不变量 → 判据映射

| 红线 | 由谁保证 | 复算命令 |
| --- | --- | --- |
| `packages/*` 与 `ui/*` 零 electron 引用、无未公开深路径 import | `scripts/check-package-boundaries.mjs` | `node scripts/check-package-boundaries.mjs` |
| 执行面不得绕过管道直调工具；不得持有 `secrets` | 装配 + 隔离断言 | `npm test`（`host/tests` 隔离用例） |
| 凭据面不放开：密钥不进执行面/协议/日志/审计/快照 | `secrets` 仅在模型网关隔离子上下文 | 人工评审 + 隔离断言 |
| MCP 四工具语义与 `skills.list` 字段集不变 | 契约快照 | `node scripts/contract-snapshot.mjs --check`（`--write` 需单独授权） |
| 智能体/技能约束文档与代码一致 | `scripts/check-ai-constraints.mjs` | `npm run check:ai` |
| 分派词表键集 == 预设清单、独占归属、18 句夹具零误派 | `scripts/check-agent-keywords.mjs` | `node scripts/check-agent-keywords.mjs` |
| 文档引用与代码对齐、路径不写 basename、弱断言占比 ≤45% | `scripts/check-doc-refs.mjs` | `node scripts/check-doc-refs.mjs` |
| 新需求五件套形式（恰好 5 份、章节序、五路互链、编号闭环） | `scripts/check-five-piece.mjs` | `node scripts/check-five-piece.mjs` |
| 文档不引用本 checkout 不存在的规范/规划编号 | 同上（STD/ARC/ADR 溯源规则） | `npm run check:docs` |

## 7. 缺口清单（GAP）

| 编号 | 缺口 | 影响 | 建议处置 |
| --- | --- | --- | --- |
| GAP-01 | `HARNESS_PLUGIN_IDS` 有 30 枚，但 5 枚不在任何 bundle 且无实现：`policy-approval`、`policy-quota`、`policy-egress`、`tool-llm-text`、`skill-provider-extension` | 声明面与装配面不一致，读者易误以为策略面已存在 | 要么补实现，要么从编译期清单删除并同步本文计数；不要长期留空位 |
| GAP-02 | 分辨率阶梯 `RESOLUTION_TIERS` 已定义未接入生成链路 | 出图尺寸仍按 1 MP 基准，档位语义只在文档里 | 接线需先对齐 `docs/CONTRACTS.md` 入参面；`packages/harness-domain/RESOLUTION.md` 须持续标 experimental |
| GAP-03 | 五层链路里「模式」层没有设置页（原 1091 计划的模式管理未落码，`SettingsModesPanel` 零命中，六语无 `productModes` 段） | 用户无法查看/管理模式的说明与自定义模式占位 | 属新需求，走 `docs/02-需求/` 五件套再排批 |
| GAP-04 | 外部确认策略推送只有写侧通道，无重试、无读回 | 回收（推 `ask`）落空 = 少问一次的 fail-open | 补一次读回对账或在宿主启动/切账号时强制重推并校验返回值 |
| GAP-05 | 自定义模式（用户新增模式）未实现，模式表是编译期常量 | 模式轴不可扩展 | 与 GAP-03 同批裁决 |
| GAP-06 | `app:startup-notice` 通道宿主已实现但渲染层零消费方 | 死通道，占协议面 | 补消费或删除；保留需在 `docs/CONTRACTS.md` 说明用途 |
| GAP-07 | 真实 LLM + ComfyUI 出图、两视口人工实点未在本批复现 | 「代码全绿」不等于「出图正确」 | 发布前按 §9 的未执行面补做 |
| GAP-08 | 移动 / Web / CLI 形态未落地（`apps/mobile/` 与 `backend/` 为空） | §2 的多形态承诺未兑现 | 排期决策，不静默扩面 |

## 8. 待拍板（OPEN）

| 编号 | 议题 | 备选项 |
| --- | --- | --- |
| OPEN-01 | GAP-01 的 5 枚空位：补实现 vs 删除 | A 删除并复算计数；B 补最小实现并入 bundle |
| OPEN-02 | 策略面（quota / egress / 独立 approval 插件）是否进入下一迭代 | A 只做调用边界三态；B 补配额；C 补出网管控 |
| OPEN-03 | 预设目录化（REQ-G-09）与技能包信任面是否合并交付 | A 分两批；B 合一批 |
| OPEN-04 | 出图尺寸阶梯（GAP-02）接线批次 | A 接 `prepareWorkflow`；B 等入参化一并做 |

## 9. 验收基线

最少这一组，全部 EXIT 0 才算一批收口：

```bash
npm run typecheck
npm run build
npm test --workspaces --if-present
node scripts/check-package-boundaries.mjs
node scripts/check-ai-constraints.mjs
node scripts/contract-snapshot.mjs --check
node scripts/check-doc-refs.mjs
node scripts/check-agent-keywords.mjs
npm run check:docs
node scripts/smoke-desktop.mjs        # 先 npm run build -w @soforge/desktop
```

环境要求：Node `>=24.16.0`（`npm test` 会先跑 `scripts/check-node.mjs`）。桌面实点需隔离数据面时显式传 `--user-data-dir=<临时目录>`，只改 `APPDATA` / `LOCALAPPDATA` 在 Windows 上不生效。

本批（2026-12-11，纯文档与门禁扫描面改动）读数：

| 命令 | 结果 |
| --- | --- |
| `node scripts/check-ai-constraints.mjs` | EXIT 0（8 份 `AGENT.md` / 3 内置技能 / 3 个包内检查入口 / 分辨率词表） |
| `node scripts/contract-snapshot.mjs --check` | EXIT 0（4 工具，`skills.list` 11 字段） |
| `node scripts/check-package-boundaries.mjs` | EXIT 0 |
| `node scripts/check-agent-keywords.mjs` | EXIT 0（键集 8、词条槽 158、一级 144、夹具 18 句零误派） |
| `npm run typecheck` | EXIT 0（全 workspace） |
| `npm test --workspaces --if-present` | EXIT 0，两批汇总 118 文件 / 1078 例 + 9 文件 / 73 例 |
| `npm run build` | EXIT 0（桌面含 electron-vite） |
| `node scripts/smoke-desktop.mjs` | EXIT 0，装配 `active = 25` 且 `issues` 为空（未打包 ⇒ dev profile，含 `dev-hmr`） |

未执行面（不得写成已通过）：真实 LLM + ComfyUI 出图、两视口人工实点、整库重建与回滚演练、发布链路核对。

## 10. 文档维护约定

1. 本文只写**当前态**：某需求上线即改本文对应行，不留「计划中」的旧断言；确需保留历史判断，写成日期注并给复算命令。
2. 新需求一律先在 `docs/02-需求/{需求号}/` 出五件套（见 `.agents/skills/new-requirement-five-piece/SKILL.md` 与 `.agents/skills/five-piece-writing-standard/SKILL.md`），收口后把结论回填本文，需求目录本身按批次清理进 git 历史。
3. 过程性内容（逐轮取证、批次判定、命令输出、截图）不进本文，也不回仓；需要说明结论时给可复算命令。
4. 本文引用源码一律「路径 + 符号名」，禁止 `路径:行`；改码导致行号位移不得让本文转红。
5. 计数写在本文里就是断言：改动 `HARNESS_PLUGIN_IDS`、`AGENT_PRESET_MANIFEST`、`BUILTIN_SKILL_SPECS`、`SCHEMA_VERSION`、表数、档位数的同批必须复算并就地更新本文与 `AGENTS.md`。
6. 行为约束与架构标准见 [../AGENTS.md](../AGENTS.md) 与 `.agents/skills/harness-agent-architecture/SKILL.md`（以 DSH 智能体工程架构为对照基准）。

## 11. 关联文档

| 文档 | 内容 |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 现行架构：分层、插件清单、宿主投影、数据与引擎、门禁 |
| [CONTRACTS.md](CONTRACTS.md) | 契约事实源：MCP 四工具、错误分类、方法与事件、IPC 投影、隔离与安全 |
| [DESIGN.md](DESIGN.md) | UI 设计规范要点：三主题、语义令牌、组件宿主、视口验收基线 |
| [AI-CONSTRAINTS.md](AI-CONSTRAINTS.md) | `AGENT.md` / `SKILL.md` 的位置、frontmatter、固定章节与门禁 |
| [DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md) | 智能体与技能职责设计、横切关注点归属与缺口清单 |
| [README.md](README.md) | 文档索引与阅读顺序 |
