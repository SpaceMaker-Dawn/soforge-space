---
name: go-project-layout
description: >-
  本仓新增、迁移或重构 Go 代码时使用：确定业务与身份两个模块统一的 MVC 分层布局、
  HTTP handler/route/middleware 的写法、文件命名与依赖方向。触发词：包布局、分层、DDD/MVC、
  新增上下文、迁移端点、router/handler/service/repository、Huma、路由声明。
---

# Go 包布局与分层约定

本仓两个能力模块使用**同一套 MVC 分层**，不存在两套布局。

## 1. 模块布局

```text
business/internal/ 与 identity/internal/
├── router/      # 路由声明、路由汇总、HTTP 生命周期、全局中间件
├── handler/     # HTTP handler、middleware、请求/响应结构、SSE 与文件出口
├── service/     # 用例服务、存储端口与消费方端口
├── repository/  # GORM 仓储、Redis store、GORM 模型、schema
├── domain/      # 实体、值对象、领域错误、仓储接口、纯业务规则
├── adapter/     # 存储实现、outbox、邮件、实时通道、外部客户端、跨上下文适配
├── bootstrap/   # 组合根
└── cli/         # 命令树
```

层依赖方向（两侧一致）：

| 层 | 允许依赖 |
| --- | --- |
| `domain` | 仅 `pkg` 契约/领域定义 |
| `service` | `domain` |
| `repository` | `service`、`domain` |
| `adapter` | `service`、`domain`、`repository` |
| `handler` | `service`、`domain`、`adapter` |
| `router` | `handler`、`service`、`domain`、`adapter` |
| `bootstrap` | 全部 |
| `cli` | `bootstrap` |

- 每层一个 Go 包，不按上下文再拆子包；业务语义靠 `<context>_<topic>.go` 文件名与类型前缀保留。
- `adapter` 与 `repository` 都是外层；只有 `bootstrap` 可以同时引用二者。
- `handler` 直接消费 adapter 端口仅限 SSE 连接与对象存储流式响应，不得把业务规则搬进 handler。
- 新增内部层必须同时更新 `scripts/check-architecture.mjs` 的 `layers` / `layerDeps`，否则门禁会拒绝未登记目录。
- 存储端口（`Storage`、`StorageConfig`、`FileInfo`、`Object`、`UsageGuard`）定义在 `service`，`adapter` 提供实现与同名别名，避免 service 反向依赖 adapter。

## 2. HTTP 写法

统一使用 **chi + 标准 net/http**，不引入 Huma 或其它 HTTP 框架。

### 路由声明

```go
{Group: httpapi.Authed, Method: http.MethodGet, Path: "/api/v1/prompts",
    Handler: h.List, Permission: "asset:prompt:read"},
{Group: httpapi.Self, Method: http.MethodPost, Path: "/api/v1/submissions",
    Handler: h.Submit, Audit: &httpapi.AuditTarget{...}},
```

- `Group`：`Public` / `Self` / `Authed` / `Internal`。
- `Permission` 必须与 `pkg/authz/endpoint/route_permissions.go` 一致；Self/Public 不填。
- `Audit` 随路由声明，不再维护 method+path 映射表。
- 启动时 `httpapi.VerifyRoutes(service, routes)` 校验路由、权限码与静态表一致。

### Handler

```go
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
    var in ListInput
    if err := httpapi.Bind(r, &in); err != nil {
        httpapi.Error(w, r, err)
        return
    }
    if err := httpapi.Validate(&in); err != nil {
        httpapi.Error(w, r, err)
        return
    }
    // 业务调用
    httpapi.OK(w, data)
}
```

- 绑定 `path/query/header/Body/multipart`；校验用 `validate` 标签（validator/v10）。
- 错误统一 `httpapi.Error`，成功统一 `httpapi.OK`；不要手写信封。
- CSV/SSE 直接写 `http.HandlerFunc`；multipart 用 `httpapi.MultipartFiles[T]`（文件从 `Form.File` 取）。
- 中间件一律 `func(http.Handler) http.Handler`；鉴权、权限、审计、限流均已在 `pkg/platform/httpapi` 提供。

## 3. 文件命名

- 两侧统一用 `<context>_<topic>.go`；`topic` 已含上下文名时不重复：
  - `auth.go`、`asset.go`、`account.go`
  - `account.go`、`auth_public.go`、`asset.go`
  - `models.go`、`schema.go`、`email.go`、`events.go`、`outbox.go`、`audit_recorder.go`
- 合并后冲突的类型按上下文加前缀（`AssetHandler`、`AccountRepository`、`RBACRepository`、
  `NotificationService`）；语义相同的类型合并为一份。
- 测试文件与被测文件同前缀，例如 `asset_test.go`、`auth_sessions_test.go`。

## 4. 契约与前端

- 不生成 OpenAPI；`/api/v1/openapi.json` 与 `/api/v1/docs` 已删除。
- 前端类型在 `packages/types/src/schema.ts` 手写；路径在 `packages/api/src/paths.ts` 用字面量联合维护。
- 改端点、字段或枚举时，后端路由/结构、`schema.ts`、`paths.ts` 与前端使用点同批更新；`bun run build` 必须通过。

## 5. 验证

```bash
source ~/.go.env
go build ./business/... ./identity/... ./pkg/...
go vet ./business/... ./identity/... ./pkg/...
go test -count=1 -p 1 ./business/... ./identity/... ./pkg/...
bun run check:arch
bun run build
```

- `check:arch` 用同一条 `layer` 判据校验两侧的层方向与未登记目录。
- 新增路由后补 `VerifyRoutes` 或路由表测试；写操作要检查审计声明。
- 路由/权限/审计的现状以 `business/internal/router`、`identity/internal/router` 和 `pkg/authz/endpoint/route_permissions.go` 为准。

## 6. 指针

- [AGENTS.md](../../AGENTS.md)
- [STD-03 技术规范](../../docs/90-支撑/规范/STD-03-技术规范.md)
- [ADR-0019 身份模块采用MVC分层布局](../../docs/90-支撑/决策记录/ADR-0019-身份模块采用MVC分层布局.md)
- [ADR-0020 移除Huma改用显式net-http](../../docs/90-支撑/决策记录/ADR-0020-移除Huma改用显式net-http.md)
