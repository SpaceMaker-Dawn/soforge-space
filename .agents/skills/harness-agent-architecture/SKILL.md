---
name: harness-agent-architecture
description: >-
  本仓新增或改动智能体、技能、工具、宿主绑定、事件、隔离/授权/取消等运行期行为时使用：
  以 DeepSeek Harness（DSH）的智能体项目架构为标准，规定能力 seam 三件套、插件化装配、
  轮次与步骤归属、工具管道、会话日志事实源与验收判据，并给出「这个能力放哪一层」的判定表。
  终极需求锚点：SoForge Harness 是「智能体驾驭 ComfyUI」的 Harness 应用。
  不用于纯文档勘误、纯样式调整或独立缺陷修复（那些直接按 AGENTS.md 的红线走）。
---

# Harness 智能体项目架构标准（以 DSH 为基准）

## 0. 适用范围与优先级

本技能是本仓**行为约束的架构基准**，取代此前散落的 Go 布局、生产部署、实时追踪等外来约定
（那些技能描述的是本仓不存在的 `go.work`、站点发布与 OTel 链路，已随 2026-12-11 文档收口删除）。

优先级：根 `AGENTS.md` 的红线与验收口径 > 本技能 > `docs/` 各文 > 历史提交里的写法。
代码与本技能冲突时以代码为准，并在同批把本技能改过来——文档里的数量与符号名都是断言。

事实源在这些地方，本文件只给判定顺序，不复制细节：

- 需求真值：[docs/REQUIREMENTS.md](../../../docs/REQUIREMENTS.md)（终极需求 N1–N4、`REQ-*`、`GAP-*`、`OPEN-*`）
- 分层现状：[docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md)
- 契约闭集：[docs/CONTRACTS.md](../../../docs/CONTRACTS.md)
- 智能体/技能职责划分：[docs/DESIGN-AGENTS-SKILLS.md](../../../docs/DESIGN-AGENTS-SKILLS.md)
- `AGENT.md` / `SKILL.md` 写作规则：[docs/AI-CONSTRAINTS.md](../../../docs/AI-CONSTRAINTS.md)

## 1. 十条架构标准（DSH → 本仓落点）

1. **无特权内核**。内核只做容器、生命周期与装配；产品能力一律是挂在旁边的插件。本仓内核是
   `packages/harness-core/src/kernel.ts`（`reloadPlugin` / `disposePlugin`），装配清单是
   `packages/harness-core/src/assembly.ts` 的 `PROFILE_BUNDLES` 与 `host/src/main/harness-bundles.ts`
   的 `HARNESS_BUNDLES`。禁止为某个功能开第二条装配根。
2. **一切能力皆插件，且是编译期清单**。Profile 决定装哪些 bundle，Bundle 是代码内常量，
   Patch 只能按已知插件 `id` 覆盖配置。不做文件系统扫描、不加载第三方可执行代码。
   唯一受控例外：目录技能包按 `project` / `custom` / `user` 三类根装载
   （`packages/harness-skill/src/skill-fs.ts`），含可执行内容须一次显式信任确认并记审计。
3. **注册即副作用**。任何贡献走 `ctx.effect(...)` 或 `ctx.on(...)`，卸载时自动撤销；
   `register()` 的 disposer 必须被 effect 收回（见 `host/src/main/harness-plugins.ts` 的
   `ctx.effect(() => unregister)`）。禁止全局单例、禁止绕过 `ctx` 的静态持有。
4. **能力 seam 三件套**。一项可替换能力 = Service Definition（声明接口）+ Service Provider
   （实现）+ Consumer（通常是面向模型的工具）。只写其中一件不算交付了该能力；只有当三种角色会
   独立演化时才再拆包。接口声明落 `packages/harness-core/src/services.ts` /
   `packages/harness-core/src/tools.ts` 的 `declare module 'cordis'`，实现落宿主绑定
   `host/src/main/bindings/`，消费方按 `ctx.<service>` 定位。
5. **服务定位，不 import 实现**。`packages/*` 与 `ui/*` 不得出现 `electron`；包之间不互相
   import，只经内核服务与事件协作；客户端（`apps/desktop` renderer、`core/`）不直连模型、
   引擎或数据库。跨包协作新增服务或事件，而不是新增依赖边——由
   `scripts/check-package-boundaries.mjs` 复算。
6. **事件分三面**。会话事实（`session_events` 的具名 kind，追加后可重放、由投影消费）、
   调用留痕（`packages/harness-runtime/src/tool-pipeline.ts` 的 `ToolPipelineEvent`，
   策略/审批/限额逐次记录）、内核总线（`ctx.on` 的具名事件，现仅 `auth/account-changed` 一族）。
   要在重载后仍然存在的事实进会话事件；只观察当前调用用管道留痕；不要用「写进快照」代替事件。
7. **轮次与步骤**。一个步骤 = 一次模型请求 + 它触发的工具；一个轮次在领取首条输入前打开、
   在不再欠工作时关闭。步骤数与顺序由运行期决定（一轮无调用即判完成），不由计划固定；
   计划、目标相位与任务清单是会话内一等数据。改循环行为必须同步
   `docs/ARCHITECTURE.md` 与本文件第 2 条的归属表。
8. **模型可见 ⟺ 已记录**。凡是进入模型请求的内容，都必须能从会话日志重建；新增模型可见输入
   就要新增对应会话事件（投影见 `packages/harness-domain/src/session-projection.ts` 的
   `ctx.sessionProjections`）。不满足这条的「顺手注入上下文」一律拒绝。
9. **强制点在调用边界**。策略判定走 `packages/harness-runtime/src/tool-pipeline.ts` 的
   `ToolExecutionPipeline`（`policy → approval → guard → exec`），审批结果闭集
   `allowed-once / allowed-session / rejected / cancelled / unavailable`。能力字符串（技能/工具 id）
   用于展示与审计，不用于强制；预设的 `toolWhitelist`（`capabilitySurfaceOf`）只是暴露面，不是授权。
10. **不硬编码可调项、错误用闭集**。会随部署变化的取值进插件 `config` 并在装载处校验，
    `DEFAULT_*` 常量不算可配置；协议常量、外部规范与安全不变量保持固定。失败用
    `packages/harness-protocol/src/index.ts` 的 `HarnessErrorCode` 闭集（`isHarnessErrorCode` 复算），
    不开自由文本错误面；判别式联合要穷尽分支，未预期值走显式失败而不是静默兜底。

## 2. 「这个能力放哪一层」判定表

| 目标 | 本仓机制 |
| --- | --- |
| 添加/替换模型提供方 | 在模型网关的隔离子上下文注册适配器；凭据不进执行面、协议、日志、审计或快照 |
| 添加面向模型的能力 | 经 `ctx.tools` 注册工具（带 schema、策略、错误码），提示词组装自动带上 |
| 让某个会话拥有不同能力集合 | 组装智能体 preset（`packages/harness-agent/src/presets/index.ts` 的 `AGENT_PRESET_MANIFEST`，编译期清单）+ 隔离 realm |
| 添加一段可复用的任务方法论 | 写 `SKILL.md` 能力包（内置/项目/自定义/用户四类根），不是新工具 |
| 添加 ComfyUI 工作流动作 | `ctx.comfy` / `ctx.engine` 宿主通道 + `harness-workflow`；生命周期与 endpoint 不开放句柄 |
| 拦截一次工具调用或抬降档位 | 工具管道策略 + 宿主侧确认策略（`host/src/main/external-confirm-policy.ts`），不是客户端自觉 |
| 添加持久会话状态 | 扩展会话事件闭集并从日志投影渲染，不给工作台快照偷偷加列 |
| 添加客户端可见数据 | `packages/harness-protocol` 定义单一事实源，桌面 IPC 投影；MCP 只在四工具语义内 |
| 添加界面 | `apps/desktop` renderer + `ui/react-ui` 展示组件，只消费协议，不直连能力层 |

新增一行判定的前提是它对应**已落码**的扩展点；规划中的机制写进 `docs/REQUIREMENTS.md` 的
`OPEN-*` / `GAP-*`，不要伪装成现状。

## 3. 动代码前的五个判定

1. **层次归属**：内核 / 能力包 / 宿主绑定 / 客户端——写不出归属就不要开工。
2. **谁保证不变量**：运行状态、隔离、授权、取消必须由内核服务或纯校验保证，并能被测试或判据固定；
   靠界面按钮或调用方自觉的实现不通过。
3. **契约影响**：动方法、字段或错误分类前对齐 `docs/CONTRACTS.md`；字段只增不删、枚举只增不改义；
   改契约同批更新协议、桌面类型与文档，并跑 `node scripts/contract-snapshot.mjs --check`。
4. **是否已存在同类 seam**：先复用既有服务与事件面；并行的同类值不对称通常意味着漏了一次抽取。
5. **包装器是否真挂上**：改装饰器/透传类代码，必须回查唯一生产调用点并配装配锁——
   只测被包装体自身会让「写了但没挂上」全绿通过。

## 4. 与 DSH 的已知偏差（不要照抄）

本仓参照 DSH 的**架构范式**，但不是它的移植，以下差异按当前 checkout 复算：

- DSH 的 `ctx.commands`、`ctx.jobs`、subagent、sandbox、terminal/PTY、computer-use 等 seam
  在本仓**不存在**；本仓的宿主服务面是 `ctx.{auth,audit,confirm,comfy,engine,harness,llm,
  sessionProjections,skillPackages,skills,store,tools}`。
- DSH 用 `agent/pre-step`、`tools/pre-execute` 等 **waterfall 事件**做拦截点（监听器必须调 `next()`）；
  本仓的拦截点是 `ToolExecutionPipeline` 内部的 `policy → approval → guard → exec` 三段与
  `ctx.confirm`，总线事件面薄得多。不要把 DSH 的事件名写进本仓代码或文档当作既有扩展点。
- 本仓的 `store` 只按当前 workspace/session 命名空间开放只读白名单端口，写只走宿主侧
  `persistRun` / `persistStep`；DSH 的会话存储 provider 模型更宽。
- 本仓工具执行面允许**直接持有工具句柄**但必须先过管道；DSH 的等价点是
  `ctx.tools.execute()` 背后的带把关流水线。措辞不同，判据相同：不得绕过管道直调。
- 本仓 preset 仍是编译期清单（目录化未开工），技能目录包是唯一运行期装载例外。
- 本仓 HMR 仅开发构建启用（`host/src/main/bindings/dev-hmr.ts`），生产 desktop profile 不含它。
- 本仓没有 `assertNever` 之类的穷尽助手，闭集判定靠显式 default 分支与错误码闭集表达。

## 5. 验收（本类改动的最小证据组）

```bash
npm run typecheck
npm test --workspaces --if-present
node scripts/check-package-boundaries.mjs
node scripts/check-ai-constraints.mjs
node scripts/contract-snapshot.mjs --check
node scripts/check-agent-keywords.mjs
npm run check:docs
node scripts/smoke-desktop.mjs        # 先 npm run build -w @soforge/desktop
```

插件化相关批次另需三项：退出后无残留任务、卸载插件后注册数回基线、执行面读不到
`llm` / `comfy` / `secrets`。冒烟与实点要隔离数据面时给主进程显式 `--user-data-dir=<临时目录>`。

## 6. 写作与提交纪律

- 本文件与 `docs/` 一样遵守「引用给符号不给行号」：写「`harness-agent-host.ts` 的
  `policyOverride`」，不要写 `:219`。
- 不把计划写成实测；未执行的判据显式标「未执行」。
- 新增或修改受约束包的 `AGENT.md` / `SKILL.md` 按 `docs/AI-CONSTRAINTS.md`，
  并由 `scripts/check-ai-constraints.mjs` 复算；本技能自身不在该门禁射程内。
- 未经用户明确要求不提交、不推送；只改被要求的部分。
