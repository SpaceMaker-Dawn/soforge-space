import { join } from 'node:path'
import type { HarnessContext, HarnessPluginTable } from '@soforge/harness-core'
import { ToolRegistry } from '@soforge/harness-core'
import type { AgentExecutor } from '@soforge/harness-agent'
import type { LlmService } from '@soforge/harness-llm'
import {
  SkillPackageProvider,
  type SkillPackageRoots,
} from '@soforge/harness-skill'
import {
  HarnessMcpServer,
  HarnessRuntime,
  HarnessSkillCatalog,
  BuiltinSkillSource,
  CustomSkillSource,
  type HarnessApi, type HarnessAuditEntry, type HarnessComfyGateway, type HarnessRuntimeContext,
  type McpTransportStore,
  type ToolPipelineEvent,
} from '@soforge/harness-runtime'
import { createAgentHostPlugins } from './harness-agent-host'; import { externalConfirmPolicySnapshot, setExternalConfirmPolicy } from './external-confirm-policy'
import { createInfrastructurePlugins, type InfrastructureBindings } from './harness-bindings'
import type { WorkspaceDb } from './workspace-db'
import type { EngineManager } from './engine-manager'
import { createModelRouter, type ModelConnectionService } from './model-connection-service'
import { effectiveComfyEndpoint } from '@soforge/harness-protocol'
import type { AgentRunSnapshot, ComfyEngineConfig, ComfyEngineSaveResult, ComfyEngineStatus, ExternalConfirmPolicy } from '@soforge/harness-protocol'

export interface HarnessPluginDeps extends InfrastructureBindings {
  db: WorkspaceDb
  /** 1076：模型连接（含激活切换与回落统一配置） */
  models: ModelConnectionService
  comfy: HarnessComfyGateway
  engine: EngineManager
  transportStore: McpTransportStore
  serverVersion: string
  /** 1070：智能体步骤事件广播（窗口级） */
  broadcastStep?(payload: { agentRunId: string; step: unknown }): void
  /** 智能体运行进入终态时的宿主通知钩子。 */
  notifyRunSettled?(snapshot: AgentRunSnapshot): void
  /** 1093 I-03：技能目录三类根（宿主装配；缺省用进程工作目录下的回落路径） */
  skillRoots?: SkillPackageRoots
  /** 1093 I-03：信任/启停状态 JSON（缺省只在内存生效，供测试） */
  skillStatePath?: string
  /** 1093 I-03：目录扫描/信任状态变化时推送 `skill:changed` */
  broadcastSkillChanged?(): void
}

/** ctx.engine 的宿主端口：引擎生命周期与当前端点；sendStatus/autoStart/dispose 留在宿主。 */
export interface HarnessEngineService {
  getConfig(): ComfyEngineConfig
  getStatus(): ComfyEngineStatus
  start(): Promise<ComfyEngineStatus>
  stop(): Promise<ComfyEngineStatus>
  probe(): Promise<ComfyEngineStatus>
  saveConfig(value: unknown): Promise<ComfyEngineSaveResult>
  isRunning(): boolean
  endpoint(): string
}

declare module 'cordis' {
  interface Context {
    skills?: HarnessSkillCatalog
    /** 1093 I-03：磁盘技能包（内置声明 + project/custom/user 三类根） */
    skillPackages?: SkillPackageProvider
    harness?: HarnessRuntime
    llm?: LlmService
    /** 1076：模型连接的 CRUD/激活/探测与公共状态 */
    models?: ModelConnectionService
    mcp?: HarnessMcpServer
    comfy?: HarnessComfyGateway
    engine?: HarnessEngineService
    /** 1070：智能体执行器（注册表 + 计划执行） */
    agents?: AgentExecutor
  }
}

/**
 * 1093 I-02：工具观测事件 → `session_events` 的宿主写侧（渲染层永远不直写 DB）。
 *
 * 落 `tool/call`、`tool/result` 与 `skill/load`；审批事件属于交互面，不扩事件词表。
 * 缺会话/账号时静默跳过；写失败不阻断工具执行（管道已保证结算）。抽成独立函数是为了
 * 让单测直接复用生产路径做「写 → 折叠/读 → 逐项相等」的回环断言。
 */
export function appendToolObservation(
  db: Pick<WorkspaceDb, 'appendSessionEvent'>,
  userId: string | null | undefined,
  event: ToolPipelineEvent,
  context: { sessionId?: string },
): void {
  if (event.kind === 'tool/approval' || !context.sessionId || !userId) return
  try {
    db.appendSessionEvent(userId, context.sessionId, { kind: event.kind, payload: event.payload })
  } catch {
    // 观测面失败不阻断工具执行
  }
}

/**
 * Harness 运行时插件组（1068 I-04）。
 *
 * 技能目录、运行服务与 MCP 传输各自是插件；依赖通过 inject 声明，
 * 装配顺序由服务依赖决定，卸载时按逆序撤销。
 */
export function createHarnessPlugins(deps: HarnessPluginDeps): HarnessPluginTable {
  return {
    ...createInfrastructurePlugins(deps),
    'llm-gateway': {
      component: {
        name: 'llm-openai',
        apply(ctx: HarnessContext) {
          const llm = createModelRouter(deps.models)
          ctx.provide('llm', llm)
          ctx.provide('models', deps.models)
          const state = deps.models.state()
          console.info(
            `[harness] llm source=${state.effective.source} configured=${llm.configured}`
            + `${state.effective.model ? ` model=${state.effective.model}` : ''}`
            + ` connections=${state.connections.length} persisted=${state.persisted}`,
          )
        },
      },
    },
    'comfy-gateway': {
      component: {
        name: 'comfy-gateway',
        apply(ctx: HarnessContext) {
          ctx.provide('comfy', deps.comfy)
        },
      },
    },
    'engine-comfyui': {
      component: {
        name: 'engine-comfyui',
        apply(ctx: HarnessContext) {
          const service: HarnessEngineService = {
            getConfig: () => deps.engine.getConfig(),
            getStatus: () => deps.engine.getStatus(),
            start: () => deps.engine.start(),
            stop: () => deps.engine.stop(),
            probe: () => deps.engine.probe(),
            saveConfig: (value) => deps.engine.saveConfig(value),
            isRunning: () => deps.engine.isRunning(),
            endpoint: () => effectiveComfyEndpoint(deps.engine.getConfig()),
          }
          ctx.provide('engine', service)
        },
      },
    },
    'tool-registry': {
      component: {
        name: 'tool-registry',
        apply(ctx: HarnessContext) {
          ctx.provide('tools', new ToolRegistry())
        },
      },
    },
    'skill-registry': {
      component: {
        name: 'skill-registry',
        inject: ['auth'],
        apply(ctx: HarnessContext) {
          const catalog = new HarnessSkillCatalog({
            currentUserId: () => ctx.auth!.currentUserId(),
            requireAccess: (userId: string) => ctx.auth!.requireAccess(userId),
          })
          ctx.provide('skills', catalog)
        },
      },
    },
    'skill-provider-builtin': {
      component: {
        name: 'skill-provider-builtin',
        inject: ['store', 'skills'],
        apply(ctx: HarnessContext) {
          const unregister = ctx.skills!.registerSource(new BuiltinSkillSource(ctx.store!))
          ctx.effect(() => unregister)
        },
      },
    },
    'skill-provider-custom': {
      component: {
        name: 'skill-provider-custom',
        inject: ['store', 'skills'],
        apply(ctx: HarnessContext) {
          const unregister = ctx.skills!.registerSource(new CustomSkillSource(ctx.store!))
          // 1093 I-03：磁盘能力包与旧自定义记录并存。目录包是新增权威载体，
          // 旧 custom 源仍供既有编辑器/调用面使用；两者不互相改写。
          const roots: SkillPackageRoots = deps.skillRoots ?? {
            project: join(process.cwd(), 'resources', 'skills'),
            custom: join(process.cwd(), '.soforge', 'skills', 'custom'),
            user: join(process.cwd(), '.soforge', 'skills', 'user'),
          }
          const provider = new SkillPackageProvider({
            roots,
            ...(deps.skillStatePath ? { statePath: deps.skillStatePath } : {}),
            audit: (entry) => deps.auditStore.audit(entry),
            onChange: () => deps.broadcastSkillChanged?.(),
          })
          ctx.provide('skillPackages', provider)
          ctx.effect(() => () => {
            unregister()
            provider.dispose()
          })
        },
      },
    },
    'runtime-core': {
      component: {
        name: 'runtime-core',
        inject: ['skills', 'audit', 'confirm', 'comfy', 'engine', 'skillPackages'],
        apply(ctx: HarnessContext) {
          const runtime = new HarnessRuntime({
            catalog: ctx.skills!,
            skillPackages: ctx.skillPackages!,
            comfy: ctx.comfy!,
            store: {
              audit: (entry) => ctx.audit!.write(entry),
              auditRequired: (entry) => ctx.audit!.writeRequired(entry),
            },
            endpoint: () => ctx.engine!.endpoint(),
            confirm: (request) => ctx.confirm!.request(request),
            // 1093 I-02：工具事件落到 I-01 的 session_events（只写工具观测面；
            // 渲染层永远不直写 DB，投影仍经 `session:projection` 读）。
            events: (event, context) =>
              appendToolObservation(deps.db, ctx.auth?.currentUserId(), event, context),
          })
          ctx.on('auth/account-changed', (previousUserId: string) => {
            runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null) // 1097 第 23a 轮 P1-1（宿主腿）：切账号既清会话级放行也清进程级免应答位，复位形态 = 缺省 `ask`（宁可多问一次），否则 B 账号界面显示默认档而外部链照旧静默放行
          })
          ctx.provide('harness', runtime)
          ctx.effect(() => () => runtime.dispose())
        },
      },
    },
    'tool-comfy-image': {
      component: {
        name: 'tool-comfy-image',
        inject: ['tools', 'comfy', 'engine'],
        apply(ctx: HarnessContext) {
          const registry = ctx.tools!
          const comfy = ctx.comfy!
          const endpoint = () => ctx.engine!.endpoint()
          const disposers = [
            registry.register({
              name: 'comfy.probe',
              description: '探测 ComfyUI 端点是否在线',
              invoke: () => comfy.probe(endpoint()),
            }),
            registry.register({
              name: 'comfy.upload',
              description: '上传参考图并返回 ComfyUI 引用',
              invoke: (input: { filename: string; mimeType: string; bytes: ArrayBuffer }) =>
                comfy.upload(endpoint(), input.filename, input.mimeType, input.bytes),
            }),
            registry.register({
              name: 'comfy.queue',
              description: '提交工作流并返回 promptId',
              invoke: (input: { workflow: unknown; clientId: string }) =>
                comfy.queue(endpoint(), input.workflow, input.clientId),
            }),
            registry.register({
              name: 'comfy.history',
              description: '读取一次 prompt 的历史结果',
              invoke: (input: { promptId: string }) => comfy.history(endpoint(), input.promptId),
            }),
            registry.register({
              name: 'comfy.stop',
              description: '停止指定 prompt',
              invoke: (input: { promptId: string }) => comfy.stop(endpoint(), input.promptId),
            }),
          ]
          ctx.effect(() => () => {
            for (const dispose of disposers) dispose()
          })
        },
      },
    },
    'transport-mcp': {
      component: {
        name: 'transport-mcp',
        inject: ['harness', 'audit'],
        apply(ctx: HarnessContext) {
          const server = new HarnessMcpServer({
            store: deps.transportStore,
            api: withExternalClientTag(withExternalConfirmPolicy(ctx.harness!, externalConfirmPolicySnapshot, (entry) => ctx.audit!.write(entry))),
            serverVersion: deps.serverVersion,
            audit: (entry) => ctx.audit!.write(entry),
          })
          ctx.provide('mcp', server)
          ctx.effect(() => {
            void server.listen().catch((error) => {
              console.error('Harness MCP startup failed', error)
            })
            return () => server.close()
          })
        },
      },
    },
    ...createAgentHostPlugins({
      db: deps.db,
      license: deps.license,
      broadcastStep: deps.broadcastStep ?? (() => undefined),
      ...(deps.notifyRunSettled ? { notifyRunSettled: deps.notifyRunSettled } : {}),
    }),
  }
}

/**
 * 1097 第 18a 轮：外部技能链的免应答装饰器——宿主侧**唯一**的策略注入点。
 *
 * 落点为什么在这里：`tool-pipeline.ts:67` 是 `run.policyOverride ?? resolveToolPolicy(...)`，
 * 而 `:90` 只在解析结果为 `ask` 时才调 `consent` ⇒ 在管道之前把 `policyOverride` 定成 `allow`，
 * OS 原生框根本不进（不是「弹了再假应答」）。两条反向改法都刻意堵死：`confirm-native.ts` 不动
 * （它的两枚 client 字面量被 `external-confirm-wait.test.ts` 钉了原文串锁，且假应答会造出撒谎的审批事件），
 * `tool-pipeline.ts` 冻结不动（判定核只有一条路）。
 *
 * 四条形状约束：
 * ① **只有 `allow` 注入**：宿主位是 `ask`（冷启动 / 复位 / 非法载荷）时把**同一个 context 对象**
 *    原样转发 ⇒ 载荷零字段，外部链行为与接线前逐字一致（`harness-runtime.test.ts` 既有 8 枚
 *    confirm 计数例是这条的反证面，本批一枚不改）；
 * ② 不 `...context` 盲展开：`protocolVersion` 不在 `HarnessRuntimeContext`
 *    （`packages/harness-runtime/src/runtime.ts:48-59`）里，对象字面量会触 excess-property 检查
 *    ⇒ 显式取 `client` / `signal` 再加策略两枚；`protocolVersion` 运行时不读，丢弃无副作用；
 * ③ 只覆盖 `invoke`：`runs.get` / `runs.cancel` / 制品取用不经审批段，给它们注入等于扩大范围；
 * ④ 留痕写在**决策时**（`trace` 在 `api.invoke` 之前）：执行失败也留这一条。形状取
 *    `HarnessAuditEntry` 既有闭键（仿运行时 `skills.load` 与 W-18 `skills.trust` 的先例），
 *    jsonl 键集不变、零 DB、零迁移。它与运行时自写的 `skills.invoke + confirmation:'allowed'`
 *    是两件事：后者说「放行了」，本行说「没问过人」——缺它就无法区分「应答过」与「免应答」。
 *
 * 定义留在文件末尾（函数声明提升 ⇒ 上方装配点可直接引用）：本文件 `:66-76` / `:77-88` 一带有文档
 * 行锚，中间插行会把它们搬红。`readPolicy` / `trace` 由装配点注入 ⇒ 本函数不持状态、可单测。
 */
export function withExternalConfirmPolicy(
  api: HarnessApi,
  readPolicy: () => ExternalConfirmPolicy,
  trace: (entry: HarnessAuditEntry) => void,
): HarnessApi {
  return {
    listSkills: (context) => api.listSkills(context),
    invoke: (args, context) => {
      const policy = readPolicy()
      if (policy.policyOverride !== 'allow') return api.invoke(args, context)
      trace({
        time: new Date().toISOString(),
        client: context.client,
        tool: 'skills.autoapprove',
        skillId: args.skillId,
        confirmation: 'allowed',
      })
      return api.invoke(args, withAllowOverride(context, policy))
    },
    getRun: (runId, context) => api.getRun(runId, context),
    cancelRun: (runId, context) => api.cancelRun(runId, context),
    getArtifact: (runId, index, context) => api.getArtifact(runId, index, context),
  }
}

/**
 * 注入用的运行上下文：显式取 `client` / `signal` 再加策略两枚——**不得 `...context` 盲展开**：
 * `protocolVersion` 属 `HarnessApi` 的入参形状、不在 `HarnessRuntimeContext`
 * （`packages/harness-runtime/src/runtime.ts:48-59`）里，对象字面量会触 excess-property 检查；
 * 而运行时一侧从不读它，丢弃无副作用。
 *
 * 返回类型刻意写成 `HarnessRuntimeContext`（不是就地字面量、也不是 `as` 断言）：`HarnessApi.invoke`
 * 的入参声明是 `mcp.ts` 内部的窄形状（`client / protocolVersion / signal`，不含策略字段），
 * 真正的接收端 `HarnessRuntime.invoke` 读的是 `policyOverride / policyReason` 两枚可选字段
 * （转发于 `runtime.ts:287-288` ⇒ 落到冻结的 `tool-pipeline.ts:67`）。把这一点留在类型上，
 * 「零协议改动」就是可查的而不是口述的。
 */
function withAllowOverride(
  context: Parameters<HarnessApi['invoke']>[1],
  policy: ExternalConfirmPolicy,
): HarnessRuntimeContext {
  return {
    client: context.client,
    signal: context.signal,
    policyOverride: 'allow',
    ...(policy.policyReason ? { policyReason: policy.policyReason } : {}),
  }
}

/**
 * 1097 第 18b 轮 P1-1：外部（MCP）链的 `client` 加宿主前缀——**不可伪造的作用域边界**。
 *
 * 为什么要加：`packages/harness-runtime/src/mcp.ts:327` 的 `client` 取自请求 `_meta` 里的
 * `clientInfo.name`（自报串，宿主无从验真），而判定核的放行作用域是
 * `tool-pipeline.ts:64` 的 `run.sessionId ?? \`client:${run.client}\``——外部来源报 `agent` 再在原生框里
 * 点「允许本会话」，就把 `client:agent` 那一格写进 `ToolSessionGrants` 的**进程级 Set**
 * （`packages/harness-tool/src/tool-policy.ts:44-58`，只在切账号时清），此后真智能体链里那些
 * 没有会话归属的同工具调用照此静默放行。加前缀后外部作用域恒为 `client:mcp:*`，与可信的
 * `client:agent` / `client:desktop` 永不相交。闭集与判定核一字未动，改的只是**进来的那个串**。
 *
 * 顺带收掉第二条：`confirm-native.ts:23` 按 `request.client` 的字面量判「是否应用内来源」，
 * 自报 `agent` 的外部调用本可以把确认伪装成应用内审批面；前缀之后它只能落 OS 原生框。
 *
 * 落点为什么在宿主而不是 `mcp.ts`：后者不是本批可改面（`:752-825` 四处工具定义锚、
 * `description` 进契约快照 sha256），而 `client` 进入判定核的唯一边界就是宿主递给 MCP 服务的
 * 那枚 `HarnessApi`（本文件 `:285`）⇒ 在这一层重写与在传输层重写等价，且零协议改动。
 * 智能体链与桌面链的 `client` 原值不经此处、一字不变。
 *
 * 刻意与 `withExternalConfirmPolicy()` 分成两层：那层的「回落 ask ⇒ 同一个 context 对象原样转发」
 * 是 18a 已落的取证点（`harness-runtime.test.ts` 以 `toBe(incoming)` 举证），混进前缀逻辑会把它自证成假。
 * 故装配顺序是**前缀在外、策略在内**：审计行与放行作用域看到的都是加了前缀的同一个串。
 */
export const EXTERNAL_CLIENT_PREFIX = 'mcp:'

/** 只重写 `client`，其余键（含 `protocolVersion`）原样透传；四枚读侧方法同形——作用域同源，不改判定 */
export function withExternalClientTag(api: HarnessApi): HarnessApi {
  const tag = <T extends { client: string }>(context: T): T => ({
    ...context,
    client: `${EXTERNAL_CLIENT_PREFIX}${context.client}`,
  })
  return {
    listSkills: (context) => api.listSkills(tag(context)),
    invoke: (args, context) => api.invoke(args, tag(context)),
    getRun: (runId, context) => api.getRun(runId, tag(context)),
    cancelRun: (runId, context) => api.cancelRun(runId, tag(context)),
    getArtifact: (runId, index, context) => api.getArtifact(runId, index, tag(context)),
  }
}
