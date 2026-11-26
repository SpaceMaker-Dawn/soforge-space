---
name: realtime-tracing
description: >-
  在本仓实现或排障「实时调用链追踪与拓扑看板」时使用：OpenTelemetry 埋点、业务级 span、
  调用开始/结束事件、Redis Stream 投影、SSE 拓扑推送与管理端图形渲染；也用于判断实时数据
  与 Jaeger 历史链路的口径差异。触发词：实时追踪、调用链、trace、span、OTel、OpenTelemetry、
  拓扑图、可观测性、Jaeger、SSE 实时状态、进行中、每秒/每分钟调用速率。
version: v1.0
---

# 实时调用链追踪与拓扑看板

## 0. 先记住两条口径

【约定】OTel trace 负责「完整链路、耗时、错误、历史回放」，实时拓扑负责「此刻谁在调谁、进行中多少、窗口内多少次」。两者是两套数据，不能互相替代。

【约定】标准 OTel SDK 在 span **结束时** 才批量导出。靠它显示「进行中」一定滞后；实时状态必须由独立的 `started/finished` 轻量事件驱动，并用 `trace_id/span_id` 与 OTel 对齐。

【约定】拓扑统计不能依赖 OTel 采样率。`observability.sample_ratio` 默认 `0.1`，用它算「次/分」会把 10% 当成全量。实时事件默认全量或独立采样，采样口径必须显式记录。

本技能是技术落地指南。若该能力会改变管理端用户可见行为、新增对外接口契约或跨服务事件，先按[新需求五件套交付](../new-requirement-five-piece/SKILL.md)完成 `docs/02-需求/{需求号}/` 五件套，再进入实现。只做排障或验证现有链路时，不要顺带建看板。

## 1. 本仓已有什么（2026-11 核实）

| 能力 | 位置 | 现状 |
| --- | --- | --- |
| OTel 三信号与 OTLP 导出 | `pkg/platform/telemetry/telemetry.go:70` | 已实现；`enabled=false` 或 endpoint 为空时整体 no-op |
| 配置段 | `pkg/platform/config/config.go:27`、`config/config.yaml:136` | `observability` 段已有 traces/metrics/logs、协议、采样率 |
| 业务 HTTP span | `business/internal/router/server.go:84` | `tel.Middleware()` 在最外层，早于 Recover/访问日志 |
| 身份 HTTP span | `account/internal/router/server.go:55`、`oauth2/internal/router/server.go:52` | 同样挂 `tel.Middleware()`；登录/授权请求的审计与日志都能拿到服务端 span |
| GORM / Redis span | `pkg/platform/telemetry/instrument.go:42`、`:182` | 已接入，且不记录 SQL 文本与参数 |
| 日志关联 trace | `pkg/logger/trace.go:16`、`pkg/platform/telemetry/zapcore.go:29` | 日志自动带 `trace_id/span_id` |
| 审计关联 trace | `pkg/platform/httpapi/auditmw.go:56`、`business/internal/repository/models_audit_event.go:18` | 写路由从请求 span 取 TraceID；account 经 outbox 投影时保留同一值 |
| SSE 实时通道 | `business/internal/handler/realtime_http.go:49`、`business/internal/adapter/realtime_hub.go:16` | 进程内 Hub，按用户一条连接，目前只有 `notification` 事件 |
| 一次性 ticket | `business/internal/adapter/realtime_ticket.go:17` | 30 秒 TTL、GETDEL 单次消费、每用户限频 |
| Redis Stream 消费范式 | `business/internal/adapter/projection_stream.go:37` | `XGroupCreateMkStream` / `XReadGroup` / `XAutoClaim` / `XAck` 可直接复用 |
| 本地遥测后端 | `docker-compose.yml:92`、`config/otel-collector.yaml:1` | collector + Jaeger；trace→Jaeger，metrics→Prometheus 文本 |
| 生产遥测后端 | `deploy/compose.prod.yaml`、`deploy/otel-collector.yaml` | collector + Jaeger；trace 全量采样，Jaeger 内存上限 2 万条、UI 仅绑 `127.0.0.1:16686` |
| 管理端图表 | `apps/console/package.json:17` | 只有 `chart.js`，无图/拓扑库 |
| 前端实时消费者 | `apps/mweb/src/composables/useLiveNotifications.ts:36` | 唯一 EventSource 使用点；console 尚未接入 |

**缺口**：业务级 span、实时事件投影、拓扑端点、管理端页面、独立可观测性文档。不要重新引入第二套 OTel SDK 或日志库，先扩展 `pkg/platform/telemetry`。

## 2. 与 Agent/工具调用拓扑的对应关系

Qoder 任务里的「Agent → 模型 → 工具」节点，在本仓等价映射为：

| 通用拓扑元素 | 本仓节点 |
| --- | --- |
| Agent / 入口 | `http.server`（按 `http.route` 区分） |
| 业务动作 | `service.<域>.<动作>`，如 `service.asset.list` |
| 工具 / 外部 API | `adapter.identity`、`adapter.smtp`、`adapter.storage`、`adapter.oauth` |
| 数据依赖 | `db.postgres`、`redis` |
| 连线 | 同一 trace 内的父子 span；节点键由 `service + node` 组成 |
| 进行中 | 收到 `span.started`、尚未收到同 `spanId` 的 `span.finished` |
| 次数 / 速率 | 滑动窗口内的 `span.finished` 数量 / 窗口分钟数 |
| 状态色 | `status=error`、错误率阈值、P95 延迟阈值 |

## 3. 事件契约（先定契约，再写代码）

实时事件只覆盖**业务边界**：HTTP 入口、用例、外部依赖。不要为每条 SQL、每次 Redis 调用发事件，否则 Redis Stream 和 SSE 会被淹没。

推荐信封（跨业务与身份服务共用，放 `pkg/contract/traceevent`；只服务一侧则留在本侧）：

```json
{
  "event": "span.finished",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "spanId": "00f067aa0ba902b7",
  "parentSpanId": "a3ce929d0e0e4736",
  "parentNode": "service.asset.list",
  "service": "business",
  "node": "db.postgres",
  "nodeKind": "datastore",
  "status": "ok",
  "startedAt": 1762500000123,
  "endedAt": 1762500000180,
  "durationMs": 57,
  "attrs": { "db.system": "postgresql", "db.operation.name": "SELECT" }
}
```

- `node` 必须是代码里的固定字符串，不能拼用户输入（基数和注入风险）。
- `attrs` 只放低基数、非敏感字段：`http.route`、`http.method`、`db.system`、`rpc.system`、`error.type`。
- `status` 只允许 `ok | error`；枚举只增不改义。
- 开始事件没有 `endedAt/durationMs`；结束事件必须带同 `spanId`。
- 契约同批更新 `packages/types/src/schema.ts`、`pkg/contract/traceevent` 与 [ARC-03 接口与事件契约](../../../docs/04-架构全景/ARC-03-接口与事件契约.md)。

SSE 帧沿用现有格式（`business/internal/adapter/realtime_hub.go:118`）：

```text
event: trace.delta
data: {"nodes":[...],"edges":[...],"ts":1762500000180}

event: trace.snapshot
data: {"nodes":[...],"edges":[...],"windowSeconds":60,"ts":1762500000180}
```

## 4. 聚合口径

| 指标 | 计算方式 | 注意 |
| --- | --- | --- |
| 节点键 | `service + ":" + node` | 不用显示名做键 |
| 边键 | `parentNode + "->" + node` | 父节点缺失时用 `parentNode` 补齐，避免断边 |
| 进行中 | `started` 计数 − `finished` 计数，按 `spanId` 集合维护 | 孤儿 span 到期清理，建议 TTL ≥ 2× 窗口（默认 60 秒窗、120 秒 TTL） |
| 60 秒次数 | 窗口内 `finished` 计数 | 环形桶或 Redis `ZSET`，不要只存累计值 |
| 次/分 | 窗口计数 ÷ 窗口分钟数 | 累计值不得标成「次/分」 |
| 错误率 | 窗口内 `error` ÷ `finished` | 分母为 0 时显示 `—` |
| P95 | 窗口内直方图或分桶近似 | 不要为省事只报平均值，尾部延迟会被掩盖 |

重连与丢帧：

- 连接建立先发 `trace.snapshot`，之后发 `trace.delta`；每 10 秒补一次快照做对账。
- 订阅者缓冲满时丢 delta 并标记 `stale`，下一次快照恢复；**不得阻塞生产者**。
- 现有 Hub 没有 `Last-Event-ID` 续传，不要假设浏览器能自动补齐；靠快照对账。

## 5. 落点（严格按本仓分层）

| 层 / 包 | 做什么 | 不能做什么 |
| --- | --- | --- |
| `pkg/platform/telemetry` | 复用现有 tracer provider；如需统一属性，加薄封装 | 不改变 `enabled=false` 的 no-op 语义 |
| `pkg/contract/traceevent` | 两服务共用的实时事件信封与常量 | 不放业务规则 |
| `business/internal/service` | 在用例边界开 span、结束时发实时事件；事件端口接口定义在 service | 不 import `adapter`、不直接碰 Redis |
| `business/internal/adapter` | Redis Stream 生产/消费、拓扑聚合、Hub 广播、ticket | 不写业务规则 |
| `business/internal/handler` | SSE 端点、ticket 端点、快照端点；绑定/校验/响应 | 不把聚合逻辑搬进 handler |
| `business/internal/router` | 路由声明、权限、审计、启动装配 | 不在 router 写 handler 内部逻辑 |
| `business/internal/bootstrap/serve.go` | 装配 producer/projector/hub，`go projector.Run(ctx)` | 不跨服务复用装配图 |
| `apps/console` | 看板页面、EventSource、SVG 渲染 | 不新增图库依赖而不说明 |
| `packages/api`、`packages/types` | 路径、类型、客户端同批维护 | 不自创字段或错误码 |

新增目录必须同步 `scripts/check-architecture.mjs` 的 `layers` 判据；能放进现有层就不要新建顶层目录。

## 6. 实施顺序与完成判据

| 步骤 | 改动 | 完成判据 |
| --- | --- | --- |
| I-01 契约与权限 | 定 `traceevent` 字段、SSE 事件名、窗口与采样口径；权限码入 `pkg/authz/endpoint/route_permissions.go` | 字段/枚举评审通过；`VerifyRoutes` 启动不报错 |
| I-02 业务 span | 在入口、用例、外部依赖边界埋点；identity 补 `tel.Middleware()` | Jaeger 能看到完整父子链；无敏感属性 |
| I-03 实时事件 | service 端口 + adapter 的 `XAdd`；只发业务边界 | 事件数与业务调用数可对账；`MAXLEN` 生效 |
| I-04 投影 | `XReadGroup` 消费、聚合、快照、TTL 清理 | 进行中数会归零；重连后快照一致 |
| I-05 SSE 端点 | ticket、stream、snapshot；复用 Origin 校验与逐个写续期 | `curl -N` 能收到 snapshot/delta；无 ticket 得 401 |
| I-06 前端 | console 页面 + composable；空态/断线/重连 | 浏览器实跑无 console 错误；断线后能恢复 |
| I-07 配置与部署 | 开关、endpoint、窗口参数；本地与生产差异写清 | 关闭开关时业务无感；生产未部署后端时明确降级 |

埋点示例（`service` 层）：

```go
ctx, span := otel.Tracer("spaceforge/business").Start(ctx, "service.asset.list",
    trace.WithAttributes(
        attribute.String("http.route", route),
        attribute.String("asset.type", string(kind)),
    ),
)
defer span.End()

items, err := s.repo.List(ctx, query)
if err != nil {
    span.RecordError(err)
    span.SetStatus(codes.Error, "list assets failed")
    return nil, err
}
```

- `RecordError` 只记录真正需要排障的错误；不要把用户输入、完整 URL、SQL 文本塞进属性。
- 属性值枚举化；自由文本会制造高基数并拖垮后端。

## 7. SSE 端点与授权

沿用现有实时通道的授权模式（EventSource 不能带 `Authorization` 头）：

```text
POST /api/v1/admin/traces/ticket   Authed + 权限码，签发一次性 ticket
GET  /api/v1/admin/traces/stream   Public + ticket 查询参数 + Origin 校验
GET  /api/v1/admin/traces/snapshot Authed + 权限码，用于首屏与对账
```

- 授权门在 **ticket 签发**：Authed 端点校验权限后才发 ticket；stream 只核销 ticket 与热状态。这样 Public 的 SSE 端点不会变成匿名入口。
- 复用 `TicketService` 的 30 秒 TTL 与单次消费语义；不要为拓扑另造弱化版。
- 权限码优先复用 `system:log:read`；若要独立授权则新增 `system:trace:read`，必须同批更新 `pkg/authz/endpoint/route_permissions.go` 与 `deploy/business/init.sql` 的 Casbin 种子，已有库另交付可复核 SQL。
- 前端 EventSource 出错后要**重新取 ticket** 再连；ticket 单次消费，直接重连必然 401。
- 跨域仍受 `realtime.allowed_origins` 逐字匹配约束；开发端口 3300 已在模板里。

## 8. 前端渲染（apps/console）

- MVP 不新增依赖：用 SVG + 计算布局即可。按 `entry → service → datastore/external` 分层排布，节点顺序按稳定键排序，避免每次刷新跳动。
- 状态来自 `trace.snapshot` + `trace.delta`；本地维护有界 map，按 TTL 清理；不要无限追加历史事件。
- 展示项：`进行中`、`60 秒次数`、`次/分`、`错误率`、`P95`；空态与断线态用中文明示，不要只显示空白画布。
- 活动边可用 `stroke-dashoffset` 动画；动画只是视觉层，状态必须由事件驱动。
- 链接 Jaeger 时从配置拼 URL，不硬编码主机；没有 `traceId` 的节点不要伪装成可跳转。
- 需要拖拽、缩放、minimap 时才考虑 `@vue-flow/core`；新增依赖先在方案里说明理由并取得确认（AGENTS 第 3 节红线）。

composable 骨架：

```ts
async function connect() {
  const { ticket } = await issueTraceTicket()
  const es = new EventSource(apiPath.adminTraceStream + `?ticket=${ticket}`)
  es.addEventListener('trace.snapshot', onSnapshot)
  es.addEventListener('trace.delta', onDelta)
  es.onerror = () => { es.close(); setTimeout(connect, backoff.next()) }
}
```

## 9. 配置、运行与生产差异

本地：

```bash
docker compose up -d otel-collector jaeger
# config.local.yaml：observability.enabled=true，endpoint=http://127.0.0.1:4318
make run
# Jaeger UI: http://127.0.0.1:16686
```

- 实时事件开关建议独立于 `observability.enabled`：collector 没起时，拓扑仍可只靠 Redis Stream + SSE 工作。
- 新增配置字段必须同时改 `pkg/platform/config/config.go` 的结构体、默认值、`BindEnv` 与 `config/config.yaml` / `deploy/*/config.yaml` 模板。只在 yaml 加键，viper 的 Unmarshal 读不到；只加 `AutomaticEnv` 也不够（`config.go:399-403` 已记录该坑）。
- 窗口长度、速率单位、事件保留条数是会冻结的产品/运维口径；先给默认值与代价，确认后再写死。
- 生产 `deploy/compose.prod.yaml` 当前没有任何遥测后端。开启生产追踪前先决定 collector/Jaeger 的部署与保留策略；在决定前，拓扑页必须能明确显示「未接入」，而不是空图。

## 10. 安全与隐私

- 拓扑与 trace 仅管理端可见；非管理员不得通过 SSE 或快照拿到他人请求的链路。
- 禁止进入事件的字段：令牌、口令、Authorization、邮箱、完整 URL 与查询串、请求/响应体、SQL 文本与参数、文件 key、内部密钥。
- 节点名与属性值来自代码常量；来自用户的字符串必须先映射成枚举或哈希，不能直接当节点键。
- 生产 OTLP endpoint 只走内网；不要把 4317/4318 暴露到公网。
- 任何 trace 数据导出或截图交付前，先剔除个人信息与内部地址。

## 11. 验收

```bash
go build ./business/... ./identity/... ./pkg/...
go vet ./business/... ./identity/... ./pkg/...
go test -count=1 -p 1 ./business/... ./identity/... ./pkg/...
bun run check:arch
bun run build
```

逐项证据：

1. Jaeger 里同一次请求能看到 `http.server → service.* → adapter/db/redis` 的完整父子链。
2. SSE 的 `traceId` 能在 Jaeger 中查到同一条 trace；结束事件耗时与 Jaeger span 一致。
3. 断开 SSE 后重连，先收到快照，进行中数与次数回到正确值。
4. 浏览器实跑管理端页面：无 console 错误、无布局跳动、断线有提示、空数据有文案。
5. 关闭实时事件开关后，业务请求不报错、延迟无可测变化。
6. `system:trace:read`（或复用的权限码）对非管理员返回 403；无 ticket 的 stream 返回 401。

命令退出码、SSE 原始帧、Jaeger trace ID 与浏览器截图要能复算；类型检查通过不等于功能正确。

## 12. 坑（本仓真实约束）

| 现象 | 根因 / 处置 |
| --- | --- |
| 拓扑一直看不到「进行中」 | 只用了 OTel，span 结束时才导出；补 `span.started` 轻量事件 |
| 「次/分」明显偏低 | 用 Jaeger 采样数据算速率；实时统计改用独立事件 |
| 身份服务节点缺失 | `identity/internal/router/server.go` 未挂 `tel.Middleware()`；补上并确认在最外层 |
| span 名称全是 `GET /api/v1/...` 具体路径 | 自定义 span 名称要放在 chi 路由匹配后；复用 `telemetry.Middleware` 的 `RoutePattern` 口径 |
| SSE 30 秒后断开 | `WriteTimeout` 不随写重置；每次写前 `SetWriteDeadline`，沿用 `writeFrame` |
| 浏览器重连后 401 | ticket 单次消费；`onerror` 后重新申请 ticket |
| 跨域 SSE 403 | Origin 必须逐字命中 `realtime.allowed_origins`；vite 代理会改写 Host |
| 改了 yaml 但代码读不到新配置 | viper Unmarshal 只认结构体/默认值/BindEnv；同步补结构与绑定 |
| 启动时报权限映射不一致 | Authed 路由必须在 `route_permissions.go` 有映射；新增权限码同步种子 |
| Redis 内存持续上涨 | 事件流未设 `MAXLEN`；只发业务边界事件并定期裁剪 |
| 多实例时拓扑数字对不上 | 现有 Hub 是进程内的，跨实例不共享；明确单实例口径或改用共享投影 |
| 生产打开后页面空白 | 生产没有 collector/Jaeger；先接后端，或让页面明确显示未接入 |

## 13. 指针

- [AGENTS.md](../../../AGENTS.md)：分层、红线、验收命令
- [Go 包布局与分层约定](../go-project-layout/SKILL.md)：router/handler/service/repository/adapter 的写法
- [ARC-03 接口与事件契约](../../../docs/04-架构全景/ARC-03-接口与事件契约.md)：SSE 信封与实时事件
- [ADR-0017 实时通道由 WebSocket 改为 SSE](../../../docs/90-支撑/决策记录/ADR-0017-实时通道由WebSocket改为SSE.md)
- `pkg/platform/telemetry/`：provider、HTTP/GORM/Redis 埋点、日志桥接
- `business/internal/adapter/realtime_hub.go`、`realtime_http.go`：SSE 连接、帧格式、ticket 鉴权
- `config/otel-collector.yaml`、`docker-compose.yml`：本地 collector 与 Jaeger
- [新需求五件套交付](../new-requirement-five-piece/SKILL.md)：涉及新接口契约或用户可见行为时先走文档阶段
