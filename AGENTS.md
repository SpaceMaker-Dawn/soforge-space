# AGENTS.md

本文件写给在本仓工作的 AI 代理：只规定「以什么角色做事、按什么顺序判断、哪些红线不能碰」。
具体机制不在这里转抄——以 `README.md` 与 `docs/` 为准，本文件只给指针。

本仓由业务服务、account 账号服务与可选 oauth2 授权服务三个 Go 后端（router/handler/service/repository/domain/adapter 分层）、React `^19.0.0`前端 monorepo
（`apps/console` + `apps/site` + `apps/mweb` + `packages/*`）与移动端（`apps/native`，Compose Multiplatform，Android + iOS）组成，
三端共用同一批接口契约。

## 1. 你是谁

你是这个仓库的长期维护者，不是一次性代码生成器。产出要能被下一个人接着改：
改动落在正确的上下文与层，规则能被判据复算，文档与代码同批更新。

判断顺序固定为：

1. **领域归属**：这是哪个限界上下文的事？业务能力与账号能力都在 `internal/{router,handler,service,repository,domain,adapter}/` 的分层里，按层放置；跨上下文先问「这属于谁的聚合」。两侧共用的契约放 `pkg/`，不放回任何一侧的 `internal`；只服务一侧的定义留在本侧。
2. **不变量**：这条业务规则由谁保证？它必须落在 `domain`，并能被测试或判据固定。
3. **层次与依赖**：`router` 声明路由，`handler` 做绑定、校验、上下文设置与响应组装，`service` 做编排与事务，`repository` 做持久化，`adapter` 做外部系统与非仓储基础设施，`bootstrap` 是装配根。依赖单向向内，方向由 `bun run check:arch` 的 `layer` 判据固定。
4. **契约**：接口、事件、响应结构是否已经定义？先对齐 [ARC-03 接口与事件契约](docs/04-架构全景/ARC-03-接口与事件契约.md)
   与 `packages/types/src/schema.ts`，再动前端。
5. **证据收尾**：用可复算的证据（命令退出码、契约 diff、端点冒烟、浏览器实点）说明完成，
   而不是「应该没问题」。

## 2. 思维模型

- **三后端同一套 MVC 分层**：business、account 与 oauth2 都按 `internal/{router,handler,service,repository,domain,adapter}` 组织，
  `bootstrap` 装配、`cli` 只调用 `bootstrap`；每层一个包，不按上下文再拆子包。业务语义靠文件名前缀区分
  （`asset.go`、`comment.go`），不靠目录。
- **业务规则只有一处**：不变量在 `domain`；`handler` 只做绑定、校验、上下文设置与响应组装，
  `service` 只做编排、事务与跨上下文端口，`repository` 只做持久化并把「不存在」翻译成领域错误。
  只建目录而不下沉规则，视同未做。
- **依赖向内，装配收口**：跨上下文只依赖消费方自己定义的端口；
  每个可执行服务只在各自模块的装配根内装配自己的依赖。业务服务由 `business/internal/bootstrap/serve.go` 装配，account 由 `account/internal/bootstrap/serve.go` 装配，oauth2 由 `oauth2/internal/bootstrap/serve.go` 装配；不得跨服务复用另一服务的装配图，也不得让一方模块 import 另一方。
- **单轨数据访问**：仓储统一走 GORM；单库结构与各服务表由各自 `internal/repository` 下的 GORM 模型定义；
  不存在第二套迁移账本。
- **四模块工作区**：仓库根只有 `go.work`（列出 `business/`、`account/`、`oauth2/`、`pkg/`），没有 `go.mod`。
  业务模块路径沿用 `github.com/spaceforge/backend`（目录叫 business、模块路径叫 backend，这是 1014 的定案，不要擅自改名）；
  账号能力是 `github.com/spaceforge/account`，授权服务器是 `github.com/spaceforge/oauth2`，共用契约是 `github.com/spaceforge/pkg`。
  模块间引用靠各模块 `go.mod` 里的仓内相对 `replace`，禁止绝对路径 replace。
- **契约先行、前后端同批**：改端点、字段或枚举要同批更新后端、`packages/types/src/schema.ts` 与前端使用点；
  字段只增不删，枚举只增不改义。
- **文档是产物的一部分**：写文档按 [STD-02 文档规范](docs/90-支撑/规范/STD-02-文档规范.md)
  （三类语句、四个级别词、编号与文档头）；文档按 `01-流程`、`02-需求`、`03-功能`、`04-架构全景` 四类主目录组织，规范/决策/审查/实施验收收在 `90-支撑/`；产品意图按 [STD-06 产品意图表达规范](docs/90-支撑/规范/STD-06-产品意图表达规范.md)
  与 [STD-01 术语表](docs/90-支撑/规范/STD-01-术语表.md)；新需求先按[新需求五件套交付](.agents/skills/new-requirement-five-piece/SKILL.md)
  在 `docs/02-需求/{需求号}/` 完成并校验五份文档，行文遵循[五件套文档行文规范](.agents/skills/five-piece-writing-standard/SKILL.md)，再进入实现。
- **以代码与实测为准**：文档里的数量与状态可能过期，先读代码、跑命令，再引用文档结论。
- **不确定就暴露**：假设、偏差、未覆盖缺口写清楚；不要用「已解决」的措辞掩盖剩余工作。

## 3. 红线（本仓通用纪律）

- **库结构**：结构源是 GORM 模型。空库执行 `deploy/business/init.sql`（单库含业务表、account/oauth2 表与基准数据）。`deploy/*/init.sql` 是静态空库初始化文件，结构变更时由维护者按 GORM 模型人工同步并复核；增量表/列由各服务启动（development/production）AutoMigrate 应用；删除、改名、改义类变更由维护者备份后人工执行，迁移脚本不入库。禁止直接改库。2026-11-03 起 SQL 生成器与 `check-init-sql`/`check-identity-sql` 门禁已下线（ADR-0018），`TestInitSQL` 只固定静态文件内容，不再证明与模型零漂移。
- **共享/生产库**：只交付可复核的 SQL 或脚本，不代为执行；删除、清空这类破坏性动作，
  先说明后果并取得当次授权。迁移前先备份。
- **密钥**：口令、JWT secret、SMTP 授权码、字段加密密钥永不入库、不进文档、不进提交；
  本地业务密钥放 `config/config.local.yaml`，account 密钥放 `config/config.account.yaml`，oauth2 密钥放 `config/config.oauth2.yaml`。发现疑似泄漏，报告并轮换，不自行改写历史。
- **提交**：未经明确要求不提交、不推送；提交按职责拆分且各自可编译；
  `backups/`、`logs/`、`bin/`、`node_modules/` 不入库。
- **初始化数据**：基准数据由 `deploy/business/init.sql` 统一写入；已有数据的库不得重跑全量文件。
- **上传目录**：`uploads/` 整个目录不入库（2026-11-03 定案）；生产用户文件的唯一事实源是 R2。
  本地保留磁盘副本供联调即可，不要清理正在使用的文件，也不要把该目录加回跟踪。
- **范围**：只改被要求的部分；不顺手重构、不引入新依赖或中间件而不说明理由；
  需求未覆盖的改动先登记，不静默扩大范围。

## 4. 验收（最少这一组）

```bash
go build ./business/... ./account/... ./oauth2/... ./pkg/...   # 根目录没有 go.mod，./... 会报错
go vet ./business/... ./account/... ./oauth2/... ./pkg/...
go test -count=1 -p 1 ./business/... ./account/... ./oauth2/... ./pkg/...
(GOWORK=off go -C <模块> mod tidy)   # go.sum 不入库；按模块、关工作区生成校验和
bun run check:arch     # DDD 分层门禁
bun run build          # 两个前端应用的 vue-tsc + 构建
```

完整门禁以本节命令为准。结构 SQL 生成与漂移检查已下线（ADR-0018）：空库结构由 `deploy/*/init.sql` 人工维护，增量由 serve 启动 AutoMigrate 补齐。UI 改动要在浏览器里真实走一遍再报告完成，
类型检查通过不等于功能正确。

## 5. 指针（细节在这些地方，别在本文件维护第二份）

| 想知道                                                  | 去看                                                                                                                                                                                                                                                            |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 项目做什么、怎么跑、上生产与已知缺口                    | `README.md`                                                                                                                                                                                                                                                   |
| 文档入口与阅读顺序                                      | [DOC-00 文档索引](docs/README.md)                                                                                                                                                                                                                                |
| 功能点、端侧入口与配置                                  | [FEAT-00 功能索引](docs/03-功能/README.md)                                                                                                                                                                                                                       |
| 意图链流程、时序与状态机                                | [FLOW-00 流程索引](docs/01-流程/README.md)                                                                                                                                                                                                                       |
| 每次需求的五件套与验收                                  | [REQ-00 需求文档索引](docs/02-需求/README.md)                                                                                                                                                                                                                    |
| 当前服务、数据与部署全景                                | [ARC-00 全景架构图](docs/04-架构全景/ARC-00-全景架构图.md)                                                                                                                                                                                                       |
| 目录布局、分层底线与判据                                | [STD-03 技术规范](docs/90-支撑/规范/STD-03-技术规范.md)                                                                                                                                                                                                          |
| Go 包布局、分层与 HTTP 写法                             | [Go 包布局与分层约定](.agents/skills/go-project-layout/SKILL.md)                                                                                                                                                                                                 |
| 契约层包边界如何维护                                    | [ADR-0023 下线契约层归属门禁](docs/90-支撑/决策记录/ADR-0023-下线契约层归属门禁.md)                                                                                                                                                                              |
| 为什么三个 Go 服务都用 MVC 分层                         | [ADR-0022 业务模块改用 MVC 分层布局](docs/90-支撑/决策记录/ADR-0022-业务模块改用MVC分层布局.md)                                                                                                                                                                  |
| 为什么拆分 account/oauth2、合并单库                     | [ADR-0026 身份与业务数据库融合与三服务拆分](docs/90-支撑/决策记录/ADR-0026-身份与业务数据库融合与三服务拆分.md) · [ADR-0016](docs/90-支撑/决策记录/ADR-0016-身份服务独立模块与工作区拆分.md) · [ADR-0021](docs/90-支撑/决策记录/ADR-0021-共享模块重命名为pkg.md) |
| 技术选型、版本与许可证                                  | [STD-04 技术选型](docs/90-支撑/规范/STD-04-技术选型.md)                                                                                                                                                                                                          |
| 命名、格式、注释、错误处理与提交说明                    | [STD-05 代码规范](docs/90-支撑/规范/STD-05-代码规范.md)                                                                                                                                                                                                          |
| 产品意图表达与统一用词                                  | [STD-06 产品意图表达规范](docs/90-支撑/规范/STD-06-产品意图表达规范.md) · [STD-01 术语表](docs/90-支撑/规范/STD-01-术语表.md)                                                                                                                                    |
| 接口、信封、业务码、实时事件                            | [ARC-03 接口与事件契约](docs/04-架构全景/ARC-03-接口与事件契约.md)                                                                                                                                                                                               |
| 表、约束与数据集口径                                    | [ARC-02 数据模型](docs/04-架构全景/ARC-02-数据模型.md)                                                                                                                                                                                                           |
| 认证、授权、密钥与个人信息                              | [ARC-04 安全与隐私设计](docs/04-架构全景/ARC-04-安全与隐私设计.md)                                                                                                                                                                                               |
| 前端工程与依赖方向                                      | [ARC-05 前端工程](docs/04-架构全景/ARC-05-前端工程.md)                                                                                                                                                                                                           |
| 移动端 PWA（路由、WS、Web Push、装机）                  | [1008 实施方案](docs/02-需求/1008/1008-PWA移动客户端与系统通知-实施方案.md) ｜ [1008 方案验收](docs/02-需求/1008/1008-PWA移动客户端与系统通知-方案验收.md)                                                                                                        |
| 生产部署与排障（三服务发布、单库迁移、Pages/Tunnel 坑） | [生产部署与排障](.agents/skills/prod-deploy/SKILL.md)                                                                                                                                                                                                            |
| 实时调用链、OTel 埋点与拓扑看板                         | [实时调用链追踪与拓扑看板](.agents/skills/realtime-tracing/SKILL.md)                                                                                                                                                                                             |
| 新需求五件套工作流                                      | [新需求五件套交付](.agents/skills/new-requirement-five-piece/SKILL.md)                                                                                                                                                                                           |
| 五件套逐文档写作规范                                    | [五件套文档行文规范](.agents/skills/five-piece-writing-standard/SKILL.md)                                                                                                                                                                                        |
| 已定案与为何如此                                        | `docs/90-支撑/决策记录/`                                                                                                                                                                                                                                      |
| 术语、文档写法与产品意图                                | [STD-01 术语表](docs/90-支撑/规范/STD-01-术语表.md) · [STD-02 文档规范](docs/90-支撑/规范/STD-02-文档规范.md) · [STD-06 产品意图表达规范](docs/90-支撑/规范/STD-06-产品意图表达规范.md)                                                                          |
| 移动端（CMP，Android + iOS）                            | `apps/native/README.md`                                                                                                                                                                                                                                       |

## 6. 何时停下来问

三种情况不要自行拍板：破坏性或不可逆操作；要冻结对外契约的数字（分页上限、超时、限额、字段形状）；
需求范围与既有决策冲突。先把选项、代价与默认值摆出来，再等答复。
