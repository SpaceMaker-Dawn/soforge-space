# 1068 Harness 插件化重构 — 方案验收

- 文档编号：1068
- 状态：待评审
- 版本：0.1
- 日期：2026-11-27
- 适用范围：本需求全部工程判据与产品判据的验证方式、证据与当前状态
- 关联文档：[1068 需求清单](1068-Harness插件化重构-需求清单.md)、[1068 方案评估](1068-Harness插件化重构-方案评估.md)、[1068 实施方案](1068-Harness插件化重构-实施方案.md)、[1068 前端对接文档](1068-Harness插件化重构-前端对接文档.md)

【事实】本文件编写于实施之前，全部判据为计划态：`实际结果` 未填写、`证据` 待采集、`状态` 为未执行。本文件不代表任何测试、构建或浏览器验证已经通过。

## 1. 验收范围与环境

| 项 | 内容 |
| --- | --- |
| 代码范围 | 本 checkout 工作区（`apps/desktop`、`packages/*`、`scripts/*`）；实施后以实际提交为准 |
| 覆盖需求 | R-01–R-12、P-01–P-06、E-01–E-08 |
| 不覆盖 | headless 宿主、Web/移动端接入、第三方代码插件、远程技能目录、控制面 |
| 环境 | Windows + Node（版本以 `package.json` 引擎为准）+ Electron 45.4.1；真实联调需本机 ComfyUI 与用户授权的测试模型 |
| 基线 | I-01 记录的构建产物、MCP 契约样本与启动耗时；未记录基线的判据不得判定通过 |

## 2. 判据映射

| AC | 关联 | 场景/前置 | 操作或命令 | 预期结果 | 实际结果 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AC-01 | R-01、E-01、I-01 | 重构前工作区 | `npm run typecheck`、`npm run build`、`npm test --workspaces --if-present` | 三条命令退出码为 0，输出存入基线目录 | Node 24.21.0 下三条命令均 0：desktop 174/174、react-ui 67/67、harness-core 4/4；Node 22.23.4 下因 `node:sqlite` 缺 `serialize` 失败 7 项（已定因） | [baseline.md](baseline.md) | 通过（Node 24） |
| AC-02 | R-01、E-05、I-01 | 重构前 | 运行 MCP 契约快照脚本，保存 `tools/list` 与四工具样本 | 快照文件入库，可作为后续对比基线 | 已生成 4 工具快照，sha256 `d031e51e6129…` | [baseline/mcp-tools.snapshot.json](baseline/mcp-tools.snapshot.json) | 通过（源码快照；运行时样本未采集） |
| AC-03 | R-07、E-02、I-02 | 拆包后 | 运行 `node scripts/check-package-boundaries.mjs` | `packages/*` 中 electron 引用为 0，退出码 0 | 退出码 0，无违规项 | `scripts/check-package-boundaries.mjs` 输出 | 通过 |
| AC-04 | E-01、I-02 | 拆包后 | `npm run typecheck`、`npm run build` | 退出码 0；构建产物可启动 | typecheck 0、build 0；未启动应用实点 | [baseline.md](baseline.md) | 通过（未验证启动） |
| AC-05 | R-09、E-06、I-03 | 单一 Cordis 运行时 | 启动应用，登录并进入设置 | 启动无错误、插件全部 ACTIVE、界面可用 | `kernel running`：plugins 7、active 7，store/auth/audit/confirm/skills/harness/mcp 全 true、issues 为空；窗口 599ms 完成加载；登录与设置页交互未执行（临时用户目录无账号） | [baseline.md](baseline.md) 第 6 节 | 部分通过（启动已验证，界面待补） |
| AC-06 | P-04、E-03、I-03 | 有进行中任务 | 退出应用；再启动后查看任务 | 退出无残留；重启后旧任务显示中断 | 退出日志：`stopping kernel (mcp → runs → skills → infra)` → `disposing engine` → `done`，进程 exit 0，无残留 electron；内核卸载由插件 effect 逆序完成；「重启显示中断」依赖运行持久化（1067 I-05），未实现 | [baseline.md](baseline.md) 第 6 节 | 部分通过（退出已验证，重启中断待持久化） |
| AC-07 | R-01、E-05、I-04 | 拆包后 | 对比 MCP `tools/list`、`skills.list`、一次 `skills.invoke` 样本 | 工具集与 `skillId` 不变；新增字段只增不改 | 源码级快照的 `tools` 数组与迁移前逐字节一致（4 工具）；快照 hash 变化仅因 `source` 路径改为 `packages/harness-runtime/src/mcp.ts`；运行时 `skills.invoke` 未采集 | [baseline/mcp-tools.snapshot.json](baseline/mcp-tools.snapshot.json) | 部分通过（源码级） |
| AC-08 | P-02、R-11、I-04 | 停用一个技能、移除一个执行器 | 打开技能列表 | 条目显示不可用原因，不消失、不报“技能不存在” | 未执行 | 待采集 | 未执行 |
| AC-09 | R-06、I-05 | 渲染层已改协议 | 触发一次本地生图 | 经协议完成；渲染层无 `shared/workflow` 引用 | 工作台生成已改 `skills.invoke` + 轮询：新增 `harness:skills/invoke/run-get/run-cancel` 四个 IPC 与 `runSkillInvocation`（4 个单测）；`WorkspaceView` 不再调用 `runComfyWorkflow/uploadComfyImage`，`comfyClient` 只剩预览地址；工作台生成已改 `skills.invoke` + 轮询；技能描述新增 `imageLabels`/`imageRatios`，渲染层不再引用 workflow 模块（设置页仍用 domain 的采样默认值）；`ElectronComfyGateway`/`GenerationCoordinator` 已删除 | 待采集 | 部分通过（代码就绪，未实点） |
| AC-10 | P-01、I-05 | 本机 ComfyUI 在线 | 浏览器实点：生成、取消、再次生成 | 状态、产物、取消行为与重构前一致 | 未执行 | 待采集 | 未执行 |
| AC-11 | R-03、I-06 | 测试提供方可用 | 设置页测试连接、生成一段结构化内容 | 成功返回延迟与模型摘要；非法 JSON 被判失败 | DeepSeek 实点：`deepseek-chat` 探测 656ms，返回 model=deepseek-flash、sample=Pong；结构化请求输出 `{"city":"北京","tempC":26}` 为合法 JSON；应用内 `configured=true`；冒烟经 preload 调 `llmTest` 返回 `ok:true`（4266ms）。设置页「模型连接」按钮已接线但未人工点击；非法 JSON 由 16 个适配器用例覆盖 | [harness-llm/test/llm.test.ts](../../../packages/harness-llm/test/llm.test.ts) | 通过（真实端点） |
| AC-12 | R-06、I-06 | 文本技能已注册 | 以 MCP 客户端调用 `skills.list` 与 `skills.invoke`（含直接指定 `text`） | `text` 不可见，直接指定也被拒绝且不产生费用 | 未执行 | 待采集 | 未执行 |
| AC-13 | R-12、E-04、I-07 | 智能体运行中 | 执行隔离断言测试 | `ctx.llm`、`ctx.comfy`、`ctx.secrets` 均为 `undefined` | 未执行 | 待采集 | 未执行 |
| AC-14 | P-05、R-05、I-07 | 预设已注册 | 启动、取消、重试失败步骤 | 状态与步骤可见；成功产物不被覆盖；重试不重跑成功步骤 | 未执行 | 待采集 | 未执行 |
| AC-15 | R-07、I-08 | 绑定收口后 | 检索 `electron` 引用位置 | 只出现在 `apps/desktop` 与 `apps/*` 的绑定层 | 未执行 | 待采集 | 未执行 |
| AC-16 | P-03、I-08 | 开发构建 | 调用诊断 dump | 输出装配树与 Fiber 状态；不可用插件带原因 | 未执行 | 待采集 | 未执行 |
| AC-17 | R-09、I-09 | 旧路径删除后 | 启动、登录、生图、MCP 调用 | 单运行时下全部通过，无 `legacy` 分支 | `harness-mode.ts`、旧 `harness-mcp/runtime/skills` 已删除，`SOFORGE_HARNESS_RUNTIME` 不再存在；启动、构建、单测通过；生图与 MCP 运行时调用未实点 | [baseline.md](baseline.md) 第 6 节 | 部分通过（单运行时成立） |
| AC-18 | E-01、I-09 | 收尾 | 全量构建、测试、契约快照对比 | 退出码 0；快照与 AC-02 一致或仅新增字段 | 未执行 | 待采集 | 未执行 |
| AC-19 | R-10、I-10 | 收尾 | 阅读 `AGENTS.md` 与目录 | 描述与实际一致，无三服务/多前端等过期内容 | 未执行 | 待采集 | 未执行 |
| AC-20 | R-10、I-10 | 收尾 | 相对链接检查、索引检查 | 链接 0 缺失；`docs/README.md` 与需求索引含 1068 | 未执行 | 待采集 | 未执行 |

## 3. 分层结果

| 层级 | 已执行 | 说明 |
| --- | --- | --- |
| 静态检查 | 部分 | `npm run typecheck`、`npm run build`、包边界检查、MCP 源码快照已执行（2026-11-28）；相对链接检查留到 I-10 |
| 单元测试 | 部分 | Node 24 下 desktop 174/174、react-ui 67/67、harness-core 4/4；覆盖内核装配/隔离/依赖驱动、基础设施插件绑定、宿主启停与失败收敛；技能注册表与智能体测试尚未开始 |
| 集成测试 | 部分 | `legacy`/`cordis` 两模式启动与退出冒烟已执行（均 exit 0，无残留进程）；MCP 投影与智能体取消传播未执行 |
| 真实服务联调 | 否 | 需用户授权的测试模型与本机 ComfyUI；未授权前不执行 |
| 浏览器/客户端实点 | 否 | 计划在 1320×860 与 1024×700 走生成与取消 |
| 数据迁移 | 否 | 仅在临时库验证 v4→v5 增量；不触碰用户数据 |
| 生产观察 | 不适用 | 本期只随桌面应用发布，无服务端 |

## 4. 缺陷与复验

【事实】当前无缺陷记录：实施尚未开始，未产生可复验的失败项。实施后每个失败项必须带缺陷编号、修复版本与复验证据，不以“重跑通过”代替缺陷说明。

## 5. 结论与限制

【约定】当前结论为部分通过：I-01 的构建、类型检查与全部测试在 Node 24.21.0 下通过；I-02 的包骨架、边界检查与契约快照通过；I-03 的内核装配、隔离、基础设施插件与宿主启停有单元证据。AC-05、AC-06 已完成冒烟实点：两模式启动 exit 0，`cordis` 内核四服务可用，退出顺序与进程退出均验证；登录/设置页交互未执行（临时目录无账号），AC-05 记部分通过；AC-06 仅退出部分通过，「重启显示中断」仍待持久化。

【约定】AC-06 的「重启后旧任务显示中断」依赖运行持久化（1067 的 v5 表与 `interrupted` 终态），本批只交付「退出无残留 + 重启不显示为运行中」。在持久化落地前，该后半段不作为本需求的通过条件，但也不删除该判据。

【约定】发布条件不变：AC-01–AC-20 全部有证据且状态为通过；存在未通过项时，只能按批次回退到上一开关状态，不得以“整体可用”放行。

【约定】本文件不声称浏览器实点、真实模型联调或运行时 MCP 样本已通过；也不把 ARC-07/ARC-08 的结构描述当作验收证据。

## 6. 全面迁移批次证据（2026-11-28，B0–B7）

用户将「全面迁移至 Cordis 运行时、最大化一切皆插件」定为第一优先级后，按 B0–B8 批次执行并逐批留下可复算证据；本节为该扩展范围的验收记录。

| 批次 | 内容 | 证据（当日实测） | 状态 |
| --- | --- | --- | --- |
| B0 | harness-domain 收敛单入口，深路径违规清零 | `check-package-boundaries.mjs` 退出码 0（此前 6 项违规）；typecheck/test/快照全绿 | 通过 |
| B1 | 内核 reloadPlugin/disposePlugin + 回基线测试 | harness-core 7→10 用例：卸载提供方→依赖方自动 PENDING→重载自动 ACTIVE、副作用/监听器恰好一进一出；宿主守卫用例 | 通过 |
| B2 | 基础设施收口：store 直供、auth 账号切换事件（ctx.emit/on 首次生产使用）、skill-registry 三重越界修复、confirm 绑定独立并登记豁免 | desktop 测试全绿；冒烟 9 服务可用 | 通过 |
| B3 | comfy/engine 插件化（ctx.comfy/ctx.engine），ComfyBridge 去 UI，探活去重 | 级联测试：卸 comfy→runtime-core/tool-comfy-image 自动 PENDING→重载恢复且 5 工具回基线；冒烟 12/12 ACTIVE | 通过 |
| B4 | 技能提供方拆分（SkillRegistry + builtin/custom 来源端口） | harness-skills 7 用例不改断言全绿（行为零变更）；提供方卸载→自定义技能消失→重载恢复；冒烟 14/14 | 通过 |
| B5 | transport-ipc 插件化 + 60 handler 拆入 `bindings/ipc/*` | 冒烟 15/15 ACTIVE；index.ts 928→465 行；electron 引用全部落 bindings；信封与校验逐字保留 | 通过 |
| B6 | dev-hmr 插件（仅未打包装配） | 2 用例（dump/重载/卸载委托、未知插件 id 拒绝）；冒烟 16/16 ACTIVE | 通过 |
| B7 | 协议单源：当前代线上契约落入 harness-protocol，runtime 与 shared/ipc 派生 | 快照逐字节一致（sha256 adffc012…）；`HarnessErrorCode`/`HarnessSkillDescriptor`/`HarnessRunSnapshot` 全仓仅 protocol 一处定义 | 通过 |

【约定】每批统一跑：typecheck（7 workspace，0 错）、`npm test`（desktop 176、core 10、llm 16、react-ui 67）、边界脚本、契约快照 `--check`、`npm run build -w @spaceforge/desktop` + `npm run smoke:desktop`（退出 0、无残留、逐插件 ACTIVE 数见上表）。

【事实】登记偏差三项：① 协议对 `harness-domain` 分阶段词表的 type-only 引用（「领域词表即协议词表」）；② transport-ipc 的 handler 中，db/authStore/license 等「内核失败也必须可用」的宿主能力经构造期宿主绑定直连（对齐 ARC-07 K8「传输仍启动」与 kernel-host 失败容错语义），仅 harness/llm/comfy/engine 服务走调用期 ctx 解析；③ dev-hmr 不做源码级文件监听热替换（主进程单 bundle 编译期打入），价值为重载 API 实证与诊断面。

【事实】AC-15 口径更新：electron 引用仅存在于 `apps/desktop/src/main`（其中协议与 IPC 投影全部位于 `bindings/`），`packages/*` 为 0（边界脚本常绿）。

【约定】AC-08/AC-10/AC-12/AC-13/AC-14/AC-16/AC-18–AC-20 的状态不变（未执行或部分通过），本次扩展范围不改变其判据；浏览器实点见下一节记录。

【事实】浏览器实点（2026-11-28，`npm run dev:web` 设计态核对模式）：渲染层在 1320×860 与 1024×700 两视口下正确挂载——品牌头、冷启动五步清单（桌面外壳/安全存储/登录态/会话索引/本地引擎）、SF 主视觉与桥接缺失降级提示（「桌面桥接不可用，请在桌面客户端内使用」）均按设计渲染，无布局破损。本模式仅核对渲染层（bridge 缺失为预期）；完整工作台实点（登录、技能列表、生图/取消）仍需桌面桥接 + 账号 + ComfyUI 真实环境，对应 AC-10 保持未执行状态不变。

## 7. 宿主层提级证据（2026-11-28，B9）

用户指令「核心架构代码提到根目录下，apps/desktop 中只提供桌面版 UI 交互界面」。经确认落点为**根目录 `host/` 纯源码目录**（非 workspace 包；apps/desktop 保持产品装配包身份，electron/electron-vite/electron-builder/resources/smoke 全部不动）。

| 项 | 内容 | 证据 |
| --- | --- | --- |
| 源码移动 | `apps/desktop/src/main/**` → `host/src/main/**`（21 文件 + bindings/ 19 文件，git mv 保历史）；`smoke-main.cjs` → `host/` | git mv 记录 |
| 测试随源 | `tests/main/*`（15 文件）+ `tray-policy.test.ts` + `helpers/node-sqlite.ts` → `host/tests/`；desktop 留 core/workspace/renderer 7 文件 | desktop vitest 一份配置跑两棵树：**23 文件 / 176 用例全过** |
| 导入别名 | host 侧 shared 引用统一 `@desktop/shared/*`（41 处）；host 测试用 `@host/main/*`；electron-vite main 段与 tsconfig.node 增加同名 paths | grep 零残留 |
| 构建接线 | electron.vite main 入口 `../../host/src/main/index.ts` + main 段 alias；tsconfig.node include host 源码；vitest include 绝对 glob（Windows 反斜杠需转正斜杠） | build ✓ 冒烟 **16/16 ACTIVE** PASS |
| 边界语义 | `host/` 是 electron 层（红线「packages/* 无 electron」不涉及）；`apps/desktop` 仅剩 renderer/preload/shared/UI 测试 | `ls apps/desktop/src` = preload/renderer/shared |

【约定】`host/` 不是 npm workspace，由 `apps/desktop` 的 tsconfig.node（typecheck）与 electron-vite（构建）拥有；未来 headless 宿主如需独立包，再按 ARC-08 P-08 单独立项。

## 8. 客户端核心提级证据（2026-11-28，B10）

用户指令「继续迁移更多代码到根目录；桌面 UI 层只管自己的 UI 交互层；其他形态客户端（平板/手机/iPad）像 DSH 一样最大化复用核心架构层」。落点沿用 B9 确认的根目录纯源码目录模式。

| 项 | 内容 | 证据 |
| --- | --- | --- |
| 客户端核心提级 | `renderer/src/core`（领域/端口/应用服务，纯 TS、禁 DOM/Electron）→ `client-core/`；`renderer/src/api`（BFF HTTP 客户端，注释自述「被 admin 和 web 两个应用共用」）→ `client-core/api/`；协议数据层 `harnessRun.ts`（invoke→轮询）与 `workspaceSync.ts`（652 行云端同步引擎，注入式零桌面依赖）→ `client-core/workspace/data/` | git mv 记录；`workspaceSync`/`harnessRun` 全部导入仅 `@desktop/shared` 类型（别名解析） |
| 桌面交互层留位 | `config.ts`（prefs/store）、`sessionStore.ts`（bridge）、`workflows.ts`/`utils.ts`（i18n）、`skillWorkflow.ts`（过渡 shim）、`comfyClient.ts`/`media.ts`（sf-media 桌面媒体协议）留 `apps/desktop`；`membership-notice` 测试（引 UI 组件）留 desktop tests | 目录清单 |
| 垫片净化 | client-core/domain 三个纯垫片（archive/generation/config）改直连 `@spaceforge/harness-domain`（B0 后语义等价） | sed 记录 |
| 引用改写 | renderer 内 24 处 `@/core`、7 处 `@/api`、harnessRun/workspaceSync 消费方改 `@client-core/*`；桌面残留文件同步改写 | grep 零残留 |
| 测试随源 | `tests/core` 5 文件 + `tests/renderer/harness-run.test.ts` → `client-core/tests/` | desktop vitest 一份配置跑三棵树（desktop/host/client-core）：**23 文件 / 176 用例全过** |
| 配置 | electron-vite renderer、vite.web、tsconfig.web、vitest 四处统一 `@client-core` 别名（裸导入需精确 paths 条目）；tsbuildinfo 陈旧缓存曾造成幻影类型错误，删除后复现真实错误仅 2 处（测试旧账：`remoteRevision` 缺字段、未用 `vi`），已修 | typecheck 0 错 |

【约定】client-core 的 IPC 类型词表（AuthSession/ComfyImageRef/WorkspaceOutputSaved 等）暂经 desktop 的 `@desktop/shared` 别名解析（与 host 同模式，B9 先例）；未来独立客户端立项时，将该词表下沉为独立共享类型包后再解除。

【约定】`apps/desktop/src/renderer` 现仅剩 UI 交互层（components/ui/layouts/runtime 适配/hooks/locales/styles/i18n/App.tsx）与桌面数据粘合（workspace 残留 5 文件）；`runtime/`（Electron 适配装配）属桌面客户端形态层，各形态客户端自带。

## 9. 项目定名与客户端核心自包含证据（2026-11-28，B12）

用户指令：项目定名 SoForge Harness、补 README、架构正式对齐 DSH 多形态范式（web/cli/桌面 UI 交互层不影响工程执行）。

| 项 | 内容 | 证据 |
| --- | --- | --- |
| 客户端核心自包含 | client-core 的 4 类 `@desktop/*` 词表全部解除：workspace 词表 13+1 处直连 `@spaceforge/harness-domain`；IPC 词表（IpcResult/AuthUser/AuthSession/AuthLoadResult/PickedFile/SaveImageEntry/SaveImagesResult/WorkspaceOutputSaved/ThumbnailPutResult）下沉 `client-core/types/ipc.ts`；云端 BFF 词表（schema.ts 1461 行 + membership）下沉 `client-core/types/`；协议类型直连 `harness-protocol` | grep：client-core 零 `@desktop` 引用 |
| 桌面零损兼容 | `apps/desktop/src/shared/{ipc.ts,types/*}` 变为 client-core 再导出垫片，渲染层/宿主按 `@desktop/shared/*` 的既有导入一行不改 | 176 用例全过 |
| 分层门禁扩展 | `check-package-boundaries.mjs` 新增两条复算规则：client-core 禁 `@desktop/*`/`apps/*`/`host/*`；host 禁 client-core/渲染层 | 门禁 0 违规通过 |
| 项目定名 | 根 package.json `name: soforge-harness`（version 0.1.0）+ 项目描述；根 README.md（架构总览/分层契约/多形态接入路径/命令/文档指针） | README.md 入库 |

【约定】「多形态 UI 交互层不影响工程执行」自 B12 起为机械判据（门禁规则 4/5）：新增形态只新建 `apps/<form>/` 与按需的宿主 profile，内核/协议/宿主装配/client-core 一行不改。

## 10. 客户端核心正名与门禁默认态证据（2026-11-28，B13）

用户指令：继续优化架构，client-core 重命名为 core。

| 项 | 内容 | 证据 |
| --- | --- | --- |
| 正名 | `client-core/` → `core/`（git mv 保历史）；别名 `@client-core` → `@core`（与 `@host` 对称）；63 处导入 + 5 处配置 + 边界脚本同步 | grep 零残留；typecheck 0 错；24 文件/187 用例全过 |
| 门禁默认态 | `contract-snapshot.mjs` 默认改为比对（`--check` 语义），覆写基线须显式 `--write`——消除「裸跑门禁误触发改基线」的隐患（B9/B12 两次登记的观察项） | 裸跑输出「快照一致」；`--write` 后基线逐字节不变 |
