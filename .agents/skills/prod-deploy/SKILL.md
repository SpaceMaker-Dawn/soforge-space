---
name: prod-deploy
description: 用于部署或排障 SpaceForge 生产环境——单库三服务（business/account/可选 oauth2）镜像发布、单库初始化与双库迁移、gateway 切流、Cloudflare Pages/Tunnel、站点 522、管理端深链、_redirects 回退、R2 建桶、compose 起不来、邮件 501、发布核对失败时使用
version: v1.4
---

# SpaceForge 生产部署

仓库 `/Users/johana/Codes/github/isolo-spaceforge`。设计基线 `docs/90-支撑/实施与验收/OPS-01-部署与运维设计.md`；
**当前生产步骤以仓内 `deploy/README.md` 为准**（本技能只收敛口令、判据与平台坑）；历史上线记录见 OPS-02～OPS-05。

## 拓扑（2026-11-08 起为单库三服务）

| 面 | 形态 |
| --- | --- |
| 前端 | Pages 项目 `spaceforge`：C 端 `/`、PWA `/app/`、静态 `/public/*`、`/website/workflows/*`；项目 `spaceforge-console`：管理端 `console.krado.cn/`。`spaceforge.krado.cn/admin` 与 `/admin/*` 301 到管理端域名；作品图在 R2 |
| 后端 | `api-backend`（uid 10001）+ `account` + 可选 `oauth2`，各绑回环端口；`gateway`（Caddy）按路径分流并屏蔽 `/internal/*` |
| 入口 | Tunnel ingress 固定 `http://api:8080` → **gateway 持有网络别名 `api`**，业务服务叫 `api-backend`；改架构时别动控制台 |
| 数据 | `postgres:16-alpine`（单库 `spaceforge_v2`）+ `redis:7-alpine`，均不发布端口 |
| 遥测 | `otel-collector`（仅内部网络）+ `jaeger`（UI 仅 `127.0.0.1:16686`）；三后端 `observability` 只开 trace，采样 1.0 |
| 文件 | R2 私有桶 `content` + `account`；浏览器经 `/files/<逻辑桶>/<key>` 由 api 流式出 |

## 发布版本号（强制）

【约定】后端 `api`、`account` 与 `oauth2` 的镜像 tag 必须为 `YYYYMMDD-<提交短哈希>`：UTC 日期 8 位 + `-` + 当次发布提交的短哈希（至少 7 位小写十六进制），例如 `20261102-a0e1be5`。
【约定】禁止使用 `v1008`、`latest`、手工序号，禁止三个后端镜像使用不同 tag；发布记录必须同时写明 tag 与源提交。
【约定】发布前工作树必须干净，tag 必须指向实际部署的提交；`make check-api-tag` 校验格式，`make image-api` / `image-account` / `image-oauth2` 会自动执行该校验。

## 发布命令

```bash
# 版本号由当前提交生成（UTC 日期-短哈希），三个镜像共用同一个 tag
TAG="$(date -u +%Y%m%d)-$(git rev-parse --short HEAD)"
make check-api-tag API_TAG="$TAG"
# 后端：三个镜像共用 API_TAG
make image-api image-account image-oauth2 IMAGE_PREFIX=registry.cn-hangzhou.aliyuncs.com/krado API_TAG="$TAG"
# registry 无本机登录态：走 save | ssh | load，不要指望 push/pull
docker save <api>:"$TAG" <account>:"$TAG" <oauth2>:"$TAG" | gzip -1 | ssh root@47.79.21.99 'gunzip | docker load'
# 服务器改 deploy/.env 的 API_TAG 后
# 首次升级到 SSE 版本：挂载的 business/config.yaml 必须把 ws: 段改成 realtime:（viper 静默忽略旧段）
#   改完保持 10001:10001 + 600，否则跨域 EventSource 直接 403
cd /opt/spaceforge/deploy && docker compose -f compose.prod.yaml --profile tunnel up -d --remove-orphans

# 前端：两个 VITE 变量必须给；--branch main 才是生产，缺省会落到 develop 预览域名
VITE_API_BASE_URL=https://api.krado.cn/api/v1 VITE_MEDIA_BASE_URL=https://api.krado.cn VITE_SITE_ORIGIN=https://spaceforge.krado.cn bun run build:pages
bunx wrangler pages deploy dist/pages --project-name spaceforge --branch main
# 管理端独立项目：同一份产物里的 dist/pages-console
bunx wrangler pages deploy dist/pages-console --project-name spaceforge-console --branch main
```

管理端域名变更/首次上线时，先同步认证登记再发前端：`deploy/account/config.yaml` 的 `oauth.return_urls.admin` 与 `qrcode.allowed_origins`，以及 `oauth_clients` 预置客户端 `sf_01M6KCZMG0896TAVKAXMBA1KHN` 的 `redirect_uris` / `homepage_url`（SQL 见 `docs/90-支撑/实施与验收/OPS-08-管理端独立域名切流.md`）。

## 单库迁移（1030）

1. 维护窗口停写，备份 `spaceforge_v2` 与旧 `spaceforge_identity`，恢复到临时库核对行数。
2. 目标库补 `users` 凭据列；`accounts` 按 ID 合并进 `users`（账号侧邮箱/角色/状态/凭据优先）。
3. 表改名：`account_oauth_identities`→`user_social_identities`、`identity_outbox`→`account_outbox`、`identity_event_inbox`→`account_event_inbox`；删除 `accounts` 与 `identity_updated_at`。
4. 三服务 DSN 切到单库，按 account → api-backend → oauth2（可选）→ gateway 启动。
5. 对账：用户数、ID/邮箱/角色/状态、密码可用性、`oauth_clients` 行数；旧库只读保留 14 天。
6. 首次启动后旧平台令牌全部失效，用户需重新登录；回滚按迁移前 dump 与旧镜像执行。

详细 SQL 顺序见 `deploy/README.md` 第 8 节与 1030 实施方案。

## 高地雷（都真实踩过）

| 现象 | 根因 / 处置 |
| --- | --- |
| `first record not found` 或接口 500 但表在 | 迁移表清单是手写的，漏了表（如 `user_settings`）。必须用**备份临时库做全表 diff**，不要凭记忆列清单 |
| `COPY` 报 generated column | `assets.search_text` 是生成列，列清单里必须剔除 |
| 搬迁循环只跑第一张表 | 循环体内 `docker exec -i psql -c "\copy ... TO STDOUT"` 会吞掉喂给 `while read` 的 stdin；计划文件走 `<&3`、源端 `< /dev/null` |
| 容器读配置 `permission denied` | 挂载的 `business/config.yaml`、`account/config.yaml`、`oauth2/config.yaml` 必须是 `10001:10001` + `600`；`sed -i` 后要重新 chown |
| compose 去 pull account/oauth2 失败 | 三个后端镜像共用 `API_TAG`；缺哪个就补建该镜像，不能用旧 tag 顶替 |
| 找回/注册验证码 500「服务暂时不可用」 | `smtp.from` 与 `smtp.user` 不一致，QQ 回 `501 Mail from address must be same as authorization user`；两处配置都要 `SpaceForge <发信账号>`，服务启动已加不一致告警 |
| 个人资料页停在「加载中…」 | `user_settings` 无伴随行时接口曾 500；代码已改为返回默认值并在首次保存补建，迁移仍要搬这张表 |
| C 端个人中心 `JOINED —`、`XP 0/0` | 登录响应来自 account，不含业务侧 XP/加入时间；前端进个人中心时用 `/user/profile` 回填 |
| account/oauth2 连不上库/缓存 | `deploy/account/config.yaml` 与 `deploy/oauth2/config.yaml` 容器内应为 `postgres:5432` / `redis:6379` |
| Tunnel 通但 502/503 | ingress 固定 `http://api:8080`，必须由 gateway 以网络别名 `api` 承接；写回环或写 api-backend 都不对 |
| 站点 522 | 项目没有任何部署（对照 `<项目>.pages.dev`）；有部署再查 Tunnel/DNS |
| 管理端深链显示 C 端首页 / 登录后不跳转 | 管理端已迁到 `console.krado.cn`：先确认主站 `/admin/*` 301 规则在 `/*` 之前，再确认 `spaceforge-console` 有部署、`/* /index.html 200` 生效；修完清边缘缓存并硬刷新 |
| `/admin/*` 301 到 console 后 404 | `spaceforge-console` 未部署、自定义域未绑定，或管理端构建仍带 `/admin/` 前缀（`apps/console/vite.config.ts` 的 `base` 必须是 `/`） |
| `/app/sw.js`、manifest、离线页返回 HTML | `/app/*` 回退先于静态文件匹配；`/app/assets/*`、`sw.js`、manifest、`offline/*`、`icons/*` 都要排在 `/app/*` 前；离线页用 `offline/index.html` 目录形式，避开 `.html` 308 |
| SW/manifest 响应头是 `max-age=14400` | zone Browser Cache TTL 覆盖源站 `_headers`；需窄 Cache Rule（`/app/sw.js` 与 manifest，`cache=false`、`browser_ttl=bypass`），改完 purge 验证 |
| `up` 报 `Required variable not set` | compose 的 `${VAR:?}` 不区分 profile；JWT 密钥已改为可选（走挂载配置），其余键仍需齐 |
| 图片 503 | Redis 配额到停止线；用 `redis-cli` 读配额键或看配额告警日志 |
| Jaeger 16686 公网打不开 | 设计如此，UI 只绑服务器回环；用 `ssh -L 16686:127.0.0.1:16686` 隧道访问 |
| 审计 TraceID 为空 | 该请求没有被采样或 `observability.enabled=false`；生产应为 trace 开、采样 1.0，并确认 `otel-collector` 健康 |
| 线上工作台连不上本机 ComfyUI（OFFLINE） | 线上站点服务器转发不到用户机器：公网域名下工作台默认浏览器直连 `http://127.0.0.1:8188`（只有回环页面才走 `/comfyui` 代理）。ComfyUI 必须以 `--enable-cors-header` 启动（否则带生产 Origin 的请求 403），首次连接还要在浏览器的本地网络访问弹窗点允许 |

## Pages 回退（最容易踩）

Root directory：主站 `spaceforge` 与开发者站 `krado-developer` 指向仓库根，构建命令用 `build:pages` / `build:developer`；`spaceforge-console` 与 oauth2 门户不用 Git 构建，分别发 `dist/pages-console` 与 `apps/oauth2-portal/dist`。不要把 Root 设成 `apps/<app>`（workspace 依赖解析不可靠）。

主站 `_redirects`：`/app/assets/*`、`/app/sw.js`、`/app/manifest.webmanifest`、`/app/offline/*`、`/app/icons/*` 自映射 → `/app/*`、`/app` → `/app/shell/` → `/admin` 与 `/admin/*` 301 到 `https://console.krado.cn/:splat` → 最后 `/* /index.html 200`。
管理端 `_redirects`：根部署，只有 `/* /index.html 200`；`/assets/*` 与 `/public/*` 走 `_headers` 长缓存。
规则先于静态资源匹配，缺 app 静态规则时 `sw.js`/manifest/离线页会变 HTML；`/admin/*` 301 必须排在 `/*` 之前，否则旧管理端深链会落到 C 端首页。
PWA 回退目标写成 `index.html` 会被「去扩展名 308」；离线页与 shell 都用目录形式（`offline/`、`shell/`）；无扩展名单文件会被当 `application/octet-stream` 下载。管理端根路径回退用 `/* /index.html 200`（与主站一致，根路径无目录索引 308 问题）。
`scripts/collect-pages.mjs` 与 `collect-pages-console.mjs` 生成产物并自检规则顺序与旧 `/admin/` 前缀残留。坏响应会被 `immutable` 缓存，修完必须 `purge_cache` + 硬刷新。

## 验收（切流后逐项）

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://api.krado.cn/health
curl -s -o /dev/null -w '%{http_code}\n' https://api.krado.cn/api/v1/site-config          # 200
curl -s -o /dev/null -w '%{http_code}\n' https://api.krado.cn/api/v1/user/permissions     # 401，不是 404（网关分流生效）
curl -s -o /dev/null -w '%{http_code}\n' https://account.krado.cn/.well-known/jwks.json   # 200（account 公钥）
curl -s -o /dev/null -w '%{http_code}\n' https://oauth2.krado.cn/oauth/jwks.json          # 200（启用 oauth2 时）
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"email":"<真实邮箱>","scene":"reset"}' https://api.krado.cn/api/v1/auth/email-code/send   # 200 才说明真发得出信
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://spaceforge.krado.cn/admin/system/users  # 301 → console
curl -s -o /dev/null -w '%{http_code}\n' https://console.krado.cn/system/users                # 200 HTML
curl -s -o /dev/null -w '%{http_code}\n' https://console.krado.cn/public/admin-shell.css      # 200
```

浏览器实跑：`node verify-pages.mjs`（同目录，Node 直连 Chrome CDP）检查标题、正文长度、console 错误、失败请求与截图。
需登录的页面用真实账号走一遍，重点看：管理端 `console.krado.cn/profile` 不再停在加载中、`console.krado.cn/system/users` 有账号、旧 `/admin/system/users` 跳转后保留路径、C 端 `/me` 的 JOINED 与 XP 是真实值。

## 纪律

- 发布版本号按「发布版本号（强制）」生成，不得手写 `v1008` / `latest`。
- 口令、JWT、Tunnel token、R2 密钥不进仓库、不进文档、不贴进命令（工具层会把字面量改成 `***`，造成「服务端吞参数」的假象）。
- 生产删库前必须有**已验证可恢复**的备份；删除前先改名并复验公网，删除后保留备份文件。
- 不擅自开 Worker、不把 R2 桶设为公开；Pages Functions 只在 oauth2 门户 `krado-oauth2-portal` 用于反代 `/oauth/*` 与 `/api/v1/oauth/*`，不得扩到其它 Pages 项目。
