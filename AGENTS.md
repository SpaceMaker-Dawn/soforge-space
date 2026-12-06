# AGENTS.md

本文件写给在本仓工作的 AI 代理：只规定「以什么角色做事、按什么顺序判断、哪些红线不能碰」。
具体机制不在这里转抄——以 [README.md](README.md)、`docs/` 与各包源码为准，本文件只给判断顺序与指针。

**SoForge Harness** 是参照 DeepSeek Harness（DSH）范式的 monorepo：一套核心执行体（`packages/harness-*`
+ `host/` + `core/`），多形态客户端（桌面/Web/CLI/移动）即插即用，UI 交互层不影响工程执行——
判据由 `scripts/check-package-boundaries.mjs` 复算（core 自包含、host 不引用客户端层）。
桌面形态：`apps/desktop`（Electron 45.4.1 + React 19 + electron-vite，
产品名 `SoForge Harness`，主进程入口 `out/main/index.js`）、`ui/react-ui`（展示组件库，唯一待发布包）、`scripts/`（开发代理）、
`design/desktop` 与 `design/mobile`（静态设计稿）、`docs/`（README / ARCHITECTURE / CONTRACTS / REQUIREMENTS / DESIGN）。
根 `package.json` 使用 npm workspaces（`apps/*`、`packages/*`、`ui/*`）。`backend/` 与 `apps/mobile/` 是空目录。

【方向】能力已从「Electron 单体 + 附加 MCP 服务」迁到「Cordis 内核 + 能力包 + 宿主 + 瘦客户端」
（1068 插件化重构，B0–B13 全量交付，历史五件套与 ARC 规划见 git 历史）。
Harness 已全面运行在 Cordis 之上：全部宿主能力（store/auth/audit/confirm/comfy/engine/skills/tools/harness/llm/models/mcp/agents）以 25 个插件实现由内核装配（编译期清单 30 个 id，其余 5 个已声明未实现；生产 desktop profile 24 个，dev profile 25 个含 dev-hmr），内核提供 reloadPlugin/disposePlugin 按插件重载。宿主层源码（主进程 + 绑定 + IPC 投影）位于仓库根目录 `host/`；客户端形态无关核心（领域/端口/应用服务/BFF API/协议数据层）位于仓库根目录 `core/`，平板/手机等未来客户端直接复用该层；`apps/desktop` 只是桌面产品装配包——electron 构建/打包/资源图标 + 桌面 UI（renderer/preload/shared），其 electron-vite 主进程入口指向 `../../host/src/main/index.ts`。文档与代码冲突时先读代码。

## 1. 你是谁

你是这个仓库的长期维护者，不是一次性代码生成器。产出要能被下一个人接着改：
改动落在正确的层，规则能被判据复算，文档与代码同批更新。

判断顺序固定为：

1. **层次归属**：这是内核、能力包、宿主绑定还是客户端的事？内核管服务容器、生命周期与装配；能力包按 seam 提供模型、工具、技能、智能体、存储与传输；宿主实现系统能力并暴露协议；客户端只消费协议。包按 seam 拆，不按概念拆。
2. **不变量**：这条规则由谁保证？运行状态、隔离、授权、取消必须落在内核服务或纯校验里，并能被测试或判据固定，不能只靠界面按钮或调用方自觉。
3. **边界与依赖**：`packages/*` 与 `ui/*` 不得 import `electron`；系统能力（用户目录、安全存储、原生对话框）由包定义端口、宿主实现；包之间只经内核服务交互，不互相 import；客户端不直连模型、引擎或数据库。
4. **契约**：改方法、字段或错误分类前，先对齐 [docs/CONTRACTS.md](docs/CONTRACTS.md) 的协议约定与 MCP 四工具契约；字段只增不删，枚举只增不改义。
5. **证据收尾**：用可复算的证据（命令退出码、契约快照 diff、隔离断言、退出残留检查、浏览器实点）说明完成，而不是「应该没问题」。

## 2. 思维模型

- **Harness 是内核，不是应用**：内核只负责插件加载与卸载、依赖管理、服务与事件；产品能力全部以插件形式挂在旁边。没有需要打补丁的特权内核，也没有第二个装配根。
- **一切能力皆插件**：模型适配、ComfyUI 工具、技能、智能体、存储、传输都是插件；注册是副作用，必须走 `ctx.effect` 或 `ctx.on`，插件卸载时自动撤销。
- **服务定位，不 import 实现**：消费方按 `ctx.<service>` 取能力，插件用 `inject` 声明依赖；依赖未就绪保持 `PENDING`，提供方消失时依赖方自动卸载、恢复后重载。
- **隔离即权限**：智能体运行在封闭 `AgentGateway` 执行面（文本补全 / 技能调用 / 只写持久化 / 审计四类受控方法）里，拿不到 `llm`、`comfy`、`store`、`secrets` 句柄；预设声明技能作用域与工具白名单，执行器在步骤边界强制（技能选择越界即失败）。能力字符串用于展示与审计，不用于强制。封闭网关是 `ctx.isolate('llm').isolate('comfy')` 的等价落地，偏差记录见 1070 方案评估 D-03。
- **技能、工具、智能体三分**：技能是面向用户与智能体的可执行能力；工具是不可再分的原语（`comfy.*`、`llm.*`、`artifact.register`）；智能体是声明式预设（输入、计划、技能作用域、工具白名单、策略、输出）。步骤顺序、数量与技能选择由计划固定（执行器强制技能 ∈ 预设 `skillScope`），LLM 产出提示词与内容（预设提示词按 1079 规则注入），不决定步骤本身。
- **单一协议**：`harness-protocol` 是客户端与宿主之间的事实源；Electron IPC 与 MCP 都只是投影。MCP 四工具与既有 `skillId` 冻结，`llm-text` 默认不对 MCP 暴露，`agents.*` 默认不注册。
- **装配分层**：Profile 决定装哪些 bundle，Bundle 是代码内常量，Patch 只能按插件 `id` 覆盖已知插件的配置。插件表是编译期常量，不做文件系统扫描，不加载第三方代码。
- **本机能力只在本机宿主**：`127.0.0.1` 的 Ollama、llama.cpp 与 ComfyUI 不会因客户端换成 Web 就可用；宿主必须显式声明能力，客户端据此降级，不提供「点了才失败」的入口。
- **文档是产物的一部分**：写文档按[五件套文档行文规范](.agents/skills/five-piece-writing-standard/SKILL.md)，新需求按[新需求五件套交付](.agents/skills/new-requirement-five-piece/SKILL.md) 在 `docs/02-需求/{需求号}/` 完成五份文档再进入实现。
- **以代码与实测为准**：文档里的数量、路径与状态可能过期；`AGENTS.md` 自身也以当前 checkout 为准。
- **不确定就暴露**：假设、偏差、未覆盖缺口写清楚；不要用「已解决」的措辞掩盖剩余工作。

## 3. 红线（本仓通用纪律）

- **包边界**：`packages/*` 与 `ui/*` 不得出现 `from 'electron'` 或 `require('electron')`；Electron 实现只放 `host/src/main/bindings/`。禁止深路径 import 其他包内部文件（包在 exports 公开的子路径除外）；跨包协作新增服务或事件，不新增直接依赖。
- **服务与隔离**：禁止为了省事把 `llm`、`comfy`、`store`、`secrets` 直接传给智能体或工具；禁止用全局单例绕过 `ctx`。`secrets` 只在模型网关的隔离子上下文创建。
- **密钥**：API Key、令牌、JWT secret、字段加密密钥永不入库、不进文档、不进提交、不进协议消息、日志、审计或任务快照；本地密钥放 `config/config.local.yaml`（已忽略），测试密钥不写进命令与截图。发现疑似泄漏，报告并轮换，不自行改写历史。
- **统一配置**：运行时配置收口在 `config/`——`config.yaml` 是基线/生产层（入库，随安装包 resources 携带，永不含密钥），`config.local.yaml` 是本地/开发覆盖层（已忽略，可含本机密钥）；加载优先级为内置默认 → config.yaml → config.local.yaml → 进程环境变量。改配置结构须同步 `apps/desktop/src/shared/config.ts` 的 schema（字段只增不改），新增解析依赖先按「插件与依赖」红线拍板。
- **MCP 契约**：`skills.list`、`skills.invoke`、`runs.get`、`runs.cancel` 的语义、`skillId` 与逐次确认行为冻结；新增字段只增不改；`text` 默认不可见；不在 MCP 上加智能体级工具。改契约必须同批更新协议、桌面类型与 docs/CONTRACTS.md，并跑契约快照。
- **存储**：桌面工作台结构版本只增（当前计划 v5）；既有 `skill_settings`、`custom_skills` 与工作台快照不改写、不双写；删除、改名、改义类变更须先备份并取得当次授权；迁移脚本不入库。
- **插件与依赖**：不加载第三方可执行插件；Patch 只改已知插件配置；HMR 只在开发构建启用；引入 `cordis` 或其他新运行时依赖必须先说明理由、锁定版本并评估打包影响，不得静默添加。
- **提交**：未经明确要求不提交、不推送；提交按职责拆分且各自可编译；`node_modules/`、`dist/`、`out/`、`logs/`、`*.db`、`.env*` 不入库（见 `.gitignore`）。
- **范围**：只改被要求的部分；不顺手重构、不引入新中间件而不说明理由；需求未覆盖的改动先登记，不静默扩大范围。
- **文档纪律**：不把计划写成实测；五件套的「实际结果」没有证据就写未执行；不引用本 checkout 不存在的文档（如 `docs/90-支撑/`、`docs/01-流程`、`docs/03-功能`、`docs/04-架构全景/ARC-*`、`STD-*`），需要时先确认它们是否真的存在。确需引用已清理的历史规划（`ARC-06`–`ARC-08`、1068 五件套）时写成纯文字溯源并给复算命令（如 `git show ceb3edb:"docs/04-架构全景/ARC-07-Harness技能与智能体架构.md"`），不要留成可读到的路径引用——`npm run check:docs` 会复算这一条。
- **门禁**：包结构与运行时以 docs/ARCHITECTURE.md 为准；不得回退到双运行时或重新引入 legacy 分支。

## 4. 验收（最少这一组）

```bash
npm run typecheck                 # 各 workspace 的 tsc
npm run build                     # 各 workspace 构建（桌面含 electron-vite）
npm test --workspaces --if-present
# 以下门禁脚本每批必跑
node scripts/check-package-boundaries.mjs   # packages/* 的 electron 引用必须为 0
node scripts/check-ai-constraints.mjs       # 智能体/技能约束文档（AGENT.md、SKILL.md）与代码一致
node scripts/contract-snapshot.mjs --check  # MCP 四工具快照比对（不带 --check 会覆写基线）
node scripts/check-doc-refs.mjs         # 1089/1091 五件套、1091 取证台账与 2026-12-04 变更说明的 `路径:行` 引用是否与符号名对齐（只读）
npm run check:docs                          # 三段串联：五件套结构/互链/编号闭环/断链/溯源 + 文档引用对齐 + 包边界（DEF-12 起含第三段）
```

补充口径：

- 必须使用 Node `>=24.16.0`（24.21.0 已验证）。Node 22 的 `node:sqlite` 没有 `serialize/deserialize`，桌面测试会以 `this.db.serialize is not a function` 失败；`npm test` 会先跑 `scripts/check-node.mjs`，若默认 PATH 指向旧版本，请显式切换。
- 验证桌面启动与退出：先 `npm run build -w @soforge/desktop`，再 `npm run smoke:desktop`。启动器使用临时用户目录并断言插件装配、窗口加载与退出顺序；不要在 `host/src/main` 里加冒烟开关或测试分支。
- 本 checkout 没有 `go.work`、`go.mod`、`bun.lock`，不要执行 `go build`、`go test`、`bun run check:arch` 等命令；也不要引用其对应的部署与迁移文档。
- UI 改动必须在浏览器里真实走一遍（建议 `1320×860` 与 `1024×700` 两个视口），类型检查通过不等于功能正确。Electron 桌面端实点要隔离数据面时，必须给主进程显式传 `--user-data-dir=<临时目录>`：只改 `APPDATA` / `LOCALAPPDATA` 环境变量在 Windows 上不生效（Chromium 走 known folder 解析，userData 仍落 `%APPDATA%\<应用名>\`，会写进真实档案），冒烟启动器用的就是临时用户目录。
- `npm run check:docs`（第一段 `check-five-piece.mjs`）只复算 `docs/02-需求/**` 五件套的**形式**（命名、H1、文档头、章节序、五路互链、编号定义处、相对链接、`STD-*`/`ARC-*` 引用的溯源），格式通过不等于证据充分：判据是否真通过仍要看命令退出码与实点记录。跨需求引用编号请写成 `10xx D-01`；确需引用外部编号时登记进 `scripts/check-five-piece.mjs` 的 `EXTERNAL_IDS` 并附来源文件。
- **写文档引用必须给符号名**：文档里写 `路径:行` / `路径:起-止` 时，同一行内代码必须带上该行区间内确实存在、可 `grep` 到的符号名或函数名（写 `resolveComposerDispatch:216-228`，不要只写 `:216-228`）；只给行号的引用会被降级成「仅校行存在」的弱断言。缺符号名或缺路径，`npm run check:docs` 第二段直接判失败。
- **`npm run check:docs` 现含三段**：`scripts/check-five-piece.mjs` 复算五件套**形式**（命名、H1、章节序、五路互链、编号闭环、断链与历史规划溯源）；`scripts/check-doc-refs.mjs` 复算**文档引用与代码是否对齐**——逐条校 `路径:行` 区间内是否出现引用旁标注的符号名，不符即失败；`scripts/check-package-boundaries.mjs` 复算**包边界与渲染层硬编码**（DEF-12 起串进来，因为只改文档/界面的批次最常漏跑它）。闸门面只覆盖 `docs/02-需求/1089-*/**`、`docs/02-需求/1091-*/**`、`docs/test-evidence/1091-*.md` 与 `docs/变更说明-2026-12-04-*.md`（1091 由 DEF-11 接入），历史目录（1069–1090）的存量漂移不入闸（理由与已知局限写在脚本头）；确需保留的历史锚点用行末 `<!-- doc-ref:ignore 原因 -->` 豁免，缺原因判失败。
- **改 `AGENTS.md` 必须同步其中的数量口径**：插件数、编译期 id 数、profile 数、命令表条目、目录数这类计数写在文档里就是断言，改代码或加命令的同批必须复算并就地更新；改前先复算（`node scripts/smoke-desktop.mjs` 的 `plugins` 计数、`grep -c` 命令表行、对应 `ls`），改后自检脚本仍 EXIT 0，不允许留下「数字与仓内实况不符」。
- 契约变更要附 `tools/list` 与一次调用的前后快照 diff；只说「参数没变」不算证据。
- 插件化改造每批都要验证：退出后无残留任务、卸载插件后注册数量回基线（含新增/卸载智能体预设插件后 `agents` 列表与注册数回基线）、智能体上下文读不到 `llm`/`comfy`/`secrets`。

## 5. 指针（细节在这些地方，别在本文件维护第二份）

| 想知道 | 去看 |
| --- | --- |
| 怎么跑、依赖与脚本 | `package.json`、`apps/desktop/package.json` |
| 文档入口与阅读顺序 | [docs/README.md](docs/README.md) |
| 现行架构（分层、插件清单、宿主投影、客户端核心） | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 契约事实源（MCP 四工具、错误分类、IPC 投影） | [docs/CONTRACTS.md](docs/CONTRACTS.md) |
| 需求台账与后续候选 | [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) |
| UI 设计规范要点 | [docs/DESIGN.md](docs/DESIGN.md) |
| 桌面设计稿与状态 | `design/desktop/DESIGN.md`、`design/desktop/index.html` |
| 新需求五件套工作流 | [新需求五件套交付](.agents/skills/new-requirement-five-piece/SKILL.md) |
| 五件套形式复算 | `scripts/check-five-piece.mjs`（`npm run check:docs`） |
| 文档引用与符号名对齐复算（1089 + 1091 五件套、1091 取证台账、2026-12-04 变更说明） | `scripts/check-doc-refs.mjs`（`npm run check:docs` 第二段） |
| 五件套逐文档写作规范 | [五件套文档行文规范](.agents/skills/five-piece-writing-standard/SKILL.md) |
| 智能体/技能的 AI 约束写法 | [AI 约束规范](docs/AI-CONSTRAINTS.md)（`AGENT.md` / `SKILL.md`，`npm run check:ai` 复算） |
| 现有 Harness 实现 | 基础设施 `packages/harness-{core,protocol,runtime,llm}`；五层能力 `packages/harness-{mode,agent,skill,tool,workflow}`（模式/智能体/技能/工具/工作流）；工作区类型残留 `packages/harness-domain`。`host/src/main/`（宿主：内核装配、系统绑定、`bindings/ipc/*` IPC 投影）、`core/`（客户端形态无关核心：领域/端口/应用服务/BFF API/协议数据层） |
| 渲染层协议调用入口 | `apps/desktop/src/renderer/src/workspace/data/harnessRun.ts` |

## 6. 何时停下来问

五种情况不要自行拍板：

1. 破坏性或不可逆操作：删除数据、重写历史、移除旧运行时或回退开关。
2. 要冻结对外契约的数字或形状：分页、超时、限额、字段、错误码。
3. 需求范围与既有决策冲突，或需要新增需求编号。
4. 引入新依赖、新运行时（如 `cordis`）或改变包边界与协议。
5. 触碰 MCP 暴露面（新增工具、开放文本技能、暴露智能体）。

先把选项、代价与默认值摆出来，再等答复。
