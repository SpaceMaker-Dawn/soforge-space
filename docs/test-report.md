# 1090 测试验收报告 · I-07 → I-07d 会话锁定语义链（子集）

- 验收人：Test Engineer（Forge 阶段「测试验收」）
- 日期：2026-12-05（取证时段 08:49–09:32 +08:00）
- 环境：Windows 11 10.0.26300 / x64 / Git Bash / Node v24.21.0（Electron 45.4.1）
- 被测版本：取证起点为 `e210aba` + 38 条未提交改动；期间编码批把它们提交为
  `75c41d1 feat(domain): 1090 I-02b/I-07c/I-07d …` 与 `a9c5e7f docs(1090) …`，当前工作树 clean。
  **代码内容与我静态取证的working tree 逐指标一致**：`WorkspaceView.tsx` md5 `c9520398cf3f573e8aed9bd9f80b5a71`、
  `wc -l` 3461；`core/workspace/data/workspaceSync.ts` 806 行；`grep -c 'ports.store.put('` = 1；
  `grep -c 'putSyncDoc(ports,'` = 7；`product-mode.ts:196` = `create: 'create',`。
- 范围：**只验「会话一旦开始即锁定的语义与运行时行为」**。band 化界面（I-08a–I-08d）零行落地，
  本轮对界面形状/徽标位置/下拉与芯片样式**不作任何判定**。
- 红线遵守：未修改仓内任何**既有**文件（本报告与 `docs/test-evidence/` 为新增文件）；未 `git add`/commit/push/amend；
  未触碰 `config/config.local.yaml`、`dist/`、`out/`（只读运行）、`node_modules/`（只在仓外副本里重建 junction）；
  日志与本报告不含任何密钥/端点真值（DEF-05 只报现象与位置）。

---

## 1. 判据表（8 条行为面）

| # | 判据 | 结论 | 取证方式与证据原文 |
|---|---|---|---|
| 1 | 三档均可达 + 未知形态回落不抛错 | **实测通过**（含边界） | 仓外探针 `tier-probe.mjs` 直接 import 真模块执行（非用例）：`analyze→analyze / create→create / extract→analyze / minimal→minimal`；未知入参 `"nope" / "" / undefined / null / 0 / {} / "ANALYZE"` 七例全部回落 `analyze` 且零抛错；`INPUT_FORM_TIERS` 值集合 `{analyze:'analyze',create:'create',extract:'analyze',minimal:'minimal'}`，`distinct tiers = ["analyze","create","minimal"]`。**边界**：创作档目前只是「可达的身份」——生产预设装配处自带口径注释 `packages/harness-agent/src/commerce-preset-kit.ts:237`「analyze/create 本批共用上面这份长任务计划常量（逐档文案差异属 I-15）」，且 `slot-probe.mjs` 实测 `resolveLlmSlot` 三档九组合恒为 `user.active` → 行为面尚无差异 |
| 2 | 守这条的用例很薄（变异探针） | **实测通过（薄度证实）** | 在忠实仓外副本 `D:/tmp/1090-mut2/soforge`（`node_modules/@soforge/*` 重建为指向副本自身的 junction，`harness-domain` exports 指 `src/index.ts`，故变异对 vitest/`node --test` 均可见）把 `product-mode.ts:196` 由 `create: 'create'` 改回 `create: 'analyze'`，跑控制/变异两轮：`npm run check:ai` **控制 0 → 变异 0**；`contract-snapshot --check` 两轮 0；`session-lock-view.test.ts` 两轮 **EXIT 0 / Tests 10 passed (10)**；变红者恰好两条——`tests/domain/session-lock.test.ts`（EXIT 0→1，`× …形态轴 → 档位轴只有 INPUT_FORM_TIERS 一张表，create 落创作档…`）与 `packages/harness-agent/test/run-tier.test.ts`（EXIT 0→1，`✖ resolveRunTier：三档都可达——create 形态取创作档…`）；桌面全量 vitest 变异后 `1 failed | 601 passed (602)`（602 = 仓内基线 598 + 我那份真链用例当时的 4 条；该文件后来补到 5 条，见 §1 判据 6 与 §3）。**结论：AC-03 追加行的「只有两条在守」与负探针数字被逐字证实** |
| 3 | 原地改写归零 + 唯一定格点 + 改写不采纳 | **实测通过** | `grep -rnE "session\.(mode\|productMode\|agentPresetId)\s*=[^=]" apps/desktop/src host/src core packages` → **0 处赋值**，唯一命中是注释 `WorkspaceView.tsx:2931`「原先这里就 `session.mode = request.mode` + 落盘…」；落点唯一 `ensureActiveSession` `:1550` `productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current), agentPresetId: lock.agentPresetId ?? activeAgentIdRef.current`，早退 `:1540 if (current) return current`；三条发送路径的消息推送一律沿用定格值（`:534`/`:2570`/`:2891` `productMode: session.productMode`）。运行时面见 §3 `10-host-chain`：已定格会话改档/改智能体均被真宿主拒 |
| 4 | 宿主单点拒绝仍是唯一强制点；新 ID 自不一致仍被拒 | **实测通过** | 生产调用面实数 **3**（见 §5 订正 4）：拒写点 1 处 `host/src/main/workspace-db.ts:1147`，另两处只作复算/路由（`WorkspaceView.tsx:1193`、`workspaceSync.ts:617`）→「唯一**强制**点」成立。真进程证据：`10-host-chain` 里 `dirtyNewId` 返回 `{ok:false, message:"会话已开始，模式与智能体已固定，本次改动未写入"}` 且 `sessionListAll` 读回**没有** `probe-dirty` 这条。副本真链用例：`zz-1090-livechain.test.ts` 第 1 条断言拒写后 `db.listAllSessions(USER).length` 不变 |
| 5 | S2 全收口：7 出口经 `putSyncDoc`；脏对端文档 + 本机无同 ID → 一轮不抛、采纳且归一、游标推进、二轮不刷副本 | **实测通过（引擎层真链）**；**未执行（真机双设备）** | 计数复验 1 裸 `ports.store.put(` / 7 `putSyncDoc(ports,`（`:429/:439/:448/:546/:568/:584/:624`）。真链用例 `apps/desktop/tests/workspace/zz-1090-livechain.test.ts`（**Test Engineer 自写，落在仓外副本**）**5 passed**，其 store 端口 = 真 `WorkspaceDb.putSession`（node:sqlite + 生产门禁），仅云端 API 脚本化：拉取侧用例断言 `summary.error` 为空、库内该文档被采纳、`tierSet(adopted) = {'analyze'}`、`sessionLockCarrier(...).inconsistent === false`、`cursor.value === 77`、第二轮 `conflicts === 0` 且「对端会话」标题只剩 1 篇。真机双设备/双账号推不起来 → 记未执行（§3） |
| 6 | 本地优先 + 副本给败方（N-02） | **实测通过（引擎层真链）** | 同用例第 2 条：原 ID 保本机内容（`retained.title='本机会话'`、`messages=['本机内容']`、`revision=7`、`deriveSessionTier='analyze'`）、`sync.remoteRevision` 推到对端修订号；副本取**对端那篇**（标题含「对端会话」、两条正文都在）、身份字段全部重挂本机（`userId='user-1'`、`workspaceId=WORKSPACE_DEFAULT_ID`、新 `id`、`revision=0`、`deletedAt=null`、`sync.state='pending'`）且归一后可再写（`db.putSession(copy·改)` 不抛）；`conflicts=1`、游标 42、第二轮 `conflicts=0` 且库内仍 2 篇。墓碑不另存由第 5 条用例实测：本机墓碑 × 对端墓碑 → `conflicts=1` 且 `db.listAllSessions().length === 1` |
| 7 | H2 拒绝可见 + `revision` 不凭空进位 | **数据面实测通过 / 文案面静态通过 / UI 实点未执行** | 可见性文案齐备：渲染层 `apps/desktop/src/renderer/src/locales/<六语>/workspace.json:369` 全有 `sessionLocked`（zh-CN「该会话的模式已固定，本次改动未保存；要换模式请新建会话」），宿主 `host/src/main/locale.ts` 命中 6 处；调用点 `WorkspaceView.tsx:1190-1201 reportSaveFailure` → `showToast(t('workspace.toasts.sessionLocked'))`，且因 IPC 把错误码压平成 `desktop_error` 而**重算** `assertSessionLock(stored, attempt)`。不进位：`queueSave` 先 `await targetStore.put(doc)` 成功后才 `sessionRevisionsRef.current.set(sessionId, revision)`（`:1628→:1638`）；运行时 `10-host-chain` 读回 `probe-locked` 仍 `rev:1`（两次改写尝试都没推进库内 revision）。**UI 实点未执行**：见 §3 登录门 |
| 8 | 权威载体：顶层 `mode` 已删 / 消息内嵌派生 / 历史 `extract` 不迁移 / 无 schemaVersion 递增、无新列 | **实测通过** | `packages/harness-domain/src/types/workspace.ts:332-349` 的 `WorkspaceSessionDoc` 字段表**无 `mode`**（`schemaVersion/workspaceId/skill/title/cover/imageCount/messages/createdAt/updatedAt/revision/deletedAt/sync`）；视图模型 `WorkspaceSession.mode` 仍是技能位（`packages/harness-domain/src/workspace.ts:392` 注释「`mode` 仍是技能位（`SkillId`）…档位另起字段（B-19）」）→ 评审 H4 判定「不成立」被复验；水合派生唯一读点 `WorkspaceView.tsx:902 mode: doc.skill, productMode: deriveSessionTier(doc) ?? undefined`（AC-29 ① 计数实测 = 1）；历史 `extract` 只在水合归一 `:960-961 // 1089：历史 extract 快照不改写、不迁移 … mode: hydrateAgentMode(doc.mode)`；`workspace-db.ts:100 SCHEMA_VERSION = 5` 未递增，`putSession` 列白名单（`:1148-1160`）不含 `mode`；`10-host-chain` 实测：无内嵌字段的历史文档照常写入成功、读回 `msgs=['历史首条#-','历史第二条#-']` |

---

## 2. 门禁表（8 条命令 × 退出码）

日志目录 `C:/Users/jsong/AppData/Local/Temp/1090-gates/`（HEAD `e210aba` + 38 脏文件；取码一律 `cmd > /tmp/o 2>&1; echo $?`，不经管道）。

| # | 命令 | EXIT | 关键输出 |
|---|---|---|---|
| 1 | `npm run typecheck` | **0** | 08:49:55→08:50:09 |
| 2 | `node scripts/check-package-boundaries.mjs` | **0** | 6 条规则（根目录确无 `check:boundaries` script） |
| 3 | `node scripts/contract-snapshot.mjs --check` | **0** | 「MCP 契约快照一致（4 个工具，tools sha256 `4bff648958c6…`；skills.list 字段 11 个，sha256 `5e6eb34f8caa…`）」→ 零 diff |
| 4 | `npm run check:ai` | **0** | 「AI 约束检查通过：11 个包内检查入口（8 个智能体包 + 内置智能体清单 + 内置技能 + 分辨率词表）」 |
| 5 | `npm test` | **0** | **双口径**：vitest 桌面 `Test Files 73 passed / Tests 598 passed`；vitest `ui/react-ui` `9 passed / 73 passed`；`node --test` harness-agent **40** / harness-core **12** / harness-domain **16** 全绿 → vitest 671 + node 68 = **739**，与你给的基线逐字对齐 |
| 6 | `npm run build` | **0** | 08:50:31→08:50:41 |
| 7 | `npm run smoke:desktop` | **0** | `host/smoke-main.cjs` 注入面：`window did-finish-load` → `bridge present` → `llmTest {...}` → 定时 `app.quit()` |
| 8 | `npm run check:docs` | **0** | 扇出面确为 **6 份文档（1089 五件套 + 变更说明）**，「共 **1380** 条引用」，「强 **681** / 弱 **502**（占已判定引用 **42.4%**，上限 45%）」 |
| + | `git diff --check` | **0** | 无空白错误 |

---

## 3. 运行时走查（真应用）

**取证通道**：`D:/tmp/1090-live/launch2.mjs` + `driver2.cjs`（仓外）复刻 `scripts/smoke-desktop.mjs` 的隔离口径——全新临时
`APPDATA/LOCALAPPDATA`（`%TEMP%\sf-1090-live-*`）、清空 `ELECTRON_RUN_AS_NODE`、入口指向仓外 driver 再 `require`
仓内已构建主进程 `apps/desktop/out/main/index.js`，窗口 `setBounds(1320×860)`，走查脚本经 `webContents.executeJavaScript`
注入、`capturePage` 落图。截图 **1983×1293 设备像素（DPR 1.5，CSS 1320×860）**。

| 走查项 | 结果 | 证据 |
|---|---|---|
| 启动 | 真进程起得来，Electron 45.4.1，内核 `plugins:25 / active:25`，渲染层 `app://spaceforge/index.html`，`window.spaceforgeDesktop` 桥 80 个方法 | `live2.log`、`results-b.json` `info.version` |
| **选档 → 发第一条消息** | **未执行（被登录门挡住）**：未登录态下把提示词写入输入框并点「生成」，界面**直接切到登录二维码面板**（`dialogOpen:true`，按钮集变为「返回工作台 / 账号密码登录 / 刷新二维码」，面包屑变「鉴权 · 未登录」），会话未建、消息未追加 | `docs/test-evidence/1090-I07d-03-send-hits-login-gate.png`（二维码绘制面已按红线遮蔽，见 §6）；代码同源的三道门禁：`WorkspaceView.tsx:2447 if (!authStore.get().session) return 'login'`、`:2448 if (!memberActiveRef.current) return 'membership'`、`startAgentFromComposer:481-487` 同样先查登录与会员 |
| 发条后改档/改智能体的 UI 提示（H2 toast） | **未执行**：需要「已登录 + 会员激活」的会话才能产生一次失败的存档写，从而走到 `reportSaveFailure` | 同上 |
| 重进会话后档位是否仍为定格值 | **未执行**（需先有真实会话） | — |
| **历史会话（I-07 前无锁定字段）的锁：空转还是一次性补齐** | **实测结论：既不是永久空转、也不是一次补齐即定格——是「可补齐、可被抹掉、补齐后即锁死」** | `10-host-chain`（真 Electron 进程 + 真 IPC + 真 SQLite）：`legacyCreate ok` → `legacyBackfill ok`（补齐成功）→ `legacyAfterBackfill {ok:false,"会话已开始，模式与智能体已固定，本次改动未写入"}`（补齐后改档被拒）→ **`legacyDropLock ok`** 且读回 `probe-legacy rev:4 msgs=['历史首条#-','再改#-']`——一条**不带内嵌值**的整篇新版本把已补齐的锁定值**抹回未定格态**（`assertSessionLock` 规则 3「新版本不带该字段也放行」的直接后果） |
| 新 ID 写自不一致文档 / 已定格会话改写（宿主单点） | **实测通过** | `dirtyNewId`/`lockedRewrite`/`lockedPresetRewrite` 三条全部 `ok:false` 且带宿主原生文案；读回只剩 `probe-locked(rev:1, ['首条#create'])` 与 `probe-legacy`，`probe-dirty` 未落库 |
| 多设备冲突（真机双设备/双账号） | **未执行**——无可用账号与第二台设备，按你的要求不用单元测试冒充运行时证据。替代取证已明确标注为「引擎层真链」（§1 判据 5/6），不是运行时证据 | — |
| band 界面两视口实点 | **不属本轮**（I-08a） | — |

补充实测（非判据、但影响验收口径）：

1. **`MemorySessionStore` 无锁定门禁**：`apps/desktop/src/renderer/src/workspace/data/sessionStore.ts:135 if (!owner || !bridge()) return new MemorySessionStore(owner)`——未登录/无桥时走内存态 store，其 `put()` 只做归属校验，**不调 `assertSessionLock`**。故「宿主单点」在桌面**已登录**路径上成立；Web C 端/未登录路径上锁定只剩渲染层约定（无原地赋值）。同一函数 `remove()` 仍是 `revision: doc.revision + 1`（已知缺口复现）。
2. **DEF-05 复现**（只报现象与位置）：`npm run smoke:desktop` 日志第 7 行由 `host/src/main/config-loader.ts:99` 打印启动摘要，内含 `llm.baseUrl=<真实端点>` 与两个配置文件绝对路径；本次真应用走查同样触发。值一律未抄录。

---

## 4. 总体结论

**有条件通过**：I-07 → I-07d 这条会话锁定语义链，**语义与数据面已经算完成**（判据 1/3/4/5/6/8 实测通过，判据 2 的薄度被证实），但**不得按「全部通过」收**，因为两处仍只有静态或引擎层证据：

- 判据 7 的 **H2「用户看得见」从未在真界面被点出来**（登录门挡住），目前证据 = 六语文案 + 调用点 + 数据不进位。
- **多设备真机冲突未执行**，S2/N-02 的证据止于「真宿主存档 + 真同步引擎 + 脚本化云端」。

并且本轮新增一条**必须在 I-08a 前定夺的发现**（存量会话锁定可被整篇无锁定值的版本抹掉，见 §3 历史会话行）。

### I-08a 之前必须补/必须定夺

1. **H1 新发现的处置**：`assertSessionLock` 规则 3 允许「新版本不带该字段」放行——实测后果比文档记载更宽：不止读不到，而是**已补齐的锁定值可被撤销、并可再补齐成任意档**。要么给存量会话加一次性定格（首条新消息写入时强制带当前派生值），要么在方案验收 AC-12/AC-29 把这个失效面写实并登记 DEF。判定权在评审，不在本验收。
2. **判据 7 的 UI 实点**：需要一个可用账号 + 会员态（或 dev-only fixture）才能走到 `reportSaveFailure` 的 toast；否则 H2 永远只有静态证据。
3. **三档可达的守护强度**：变异探针证实全仓只有 2 条用例守着 `INPUT_FORM_TIERS.create`，且 `check:ai` 完全拦不住。建议把「三档映射 + 未知回落」补成 `check:ai` 的一条硬检查或 `session-lock-view.test.ts` 的一条断言（成本极低）。
4. **1090 文档行锚从未被机器验过**（独立发现，见 §5 订正 5）：实测 **1020 条引用 / 166 项不符 / 弱占比 73.4%**。它**不阻塞**本链验收（不符处绝大多数是 I-07c/I-07d 自身改动的行位漂移，非语义错误），但 I-08a 一旦再动 `WorkspaceView.tsx`/`workspaceSync.ts` 行位，验收文档的可追溯性会进一步失真——建议随 I-08a 一起把 1090 纳入 `check:docs` 扇出面。
5. 已知缺口照旧（不在本轮通过项内）：`WorkspaceView` 回放「先写后记账」（现行号 `:1057` set 早于 `:1070` put）、`MemorySessionStore.remove()` 的 `revision+1`、工作区元数据出口未收口（无锁定语义，不属 S2）、typecheck 盲区（`apps/desktop/tests/**`、`host/tests/**` 不在任何 tsconfig include）。

---

## 5. 对你消息里数字/前提的逐条订正

| 你的写法 | 实测 | 判定 |
|---|---|---|
| `git status --short` = 38 条（全部未提交） | 取证过程中被提交：`75c41d1`（24 个代码文件）+ `a9c5e7f`（14 个文档/HTML 文件）= 38；当前工作树 **clean** | 前提成立、状态已推进；代码内容逐指标复验一致 |
| `WorkspaceView.tsx` 3461 行 | `wc -l` = **3461**；`grep -c ""` = 3462（文件末字节是 `}`、无结尾换行） | 一致；差异只是计数口径，建议文档统一写 `wc -l` |
| `check:docs` 1380 条 / 强 681 / 弱 502 = 42.4% | 逐字复现 | 正确 |
| vitest 671（598 + 73）+ node 68（40/12/16）= 739 | 逐字复现（桌面 73 files / react-ui 9 files） | 正确 |
| 契约快照两个 sha256 | `4bff648958c6…`、`5e6eb34f8caa…`，零 diff | 正确 |
| AC-29「`assertSessionLock` 生产调用面 **2**（另一处 `workspaceSync.ts:590`）」 | 现为 **3** 处：`host/src/main/workspace-db.ts:1147`（唯一拒写点）、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1193`（H2 复算，I-07c 新加）、`core/workspace/data/workspaceSync.ts:617`（原 :590，已位移） | **需改**：计数 2→3、行号 590→617；「唯一强制点」的表述仍成立（只有宿主拒写） |
| AC-19「workspace.json 六语 330 键」 | 叶子键现为 **331** ×6（`sessionLocked` 是第 331 条）；`desktop.json` 850 ×6；六语差集 **0** | **需改**：330→331 |
| 「1090 克隆闸门实测 1020 条 / **156** 项不符 / 弱占比 73.4%」 | 我在副本里把 `check-doc-refs.mjs` 的 `targetDocs()` 改成只扇 `docs/02-需求/1090-*` 后实测：**1020 条 / 166 项不符 / 强 227 弱 627 = 73.4%**；不符分布按文档：实施方案 72、前端对接 36、方案验收 33、需求清单 18、方案评估 7 | 引用数与弱占比逐字吻合；**不符项 156→166**（差 10，应为 `a9c5e7f` 改锚后新增位移） |
| 已知缺口锚 `WorkspaceView.tsx:1044-1058` | 现为 **`:1051-1070`**（`sessionRevisionsRef.current.set(doc.id, …)` 在 :1057，`void currentStore.put(nextDoc)` 在 :1070） | 行位漂移，语义未变 |
| I-07d 作为独立批次 | 实施方案 §7 **没有 I-07d 行**，正文写它「只动 `workspaceSync.ts` 一个文件……是本行 ② 的收口半段，不是第二十条批次；若编码批坚持独立编号，须与本文『二十一个批次』计数和 §9 同批改」 | **前提缺失**：本批实际按独立编号落库（提交信息含 I-07d），文档侧计数与批次表未同改 → 属文档待办，不影响语义验收 |
| H4 不成立 | 复验同意：`WorkspaceSessionDoc` 无顶层 `mode`，水合取 `deriveSessionTier(doc)`（`:902`），你点名的两处 `mode: doc.mode`（`:978`）/`mode: hydrateAgentMode(doc.mode)`（`:961`）都在**消息面**（生成/智能体卡），不是会话档位居 | 判定正确 |
| `npm run dev:desktop` 起真应用 | 我改用**等价且更可控**的路径：仓外 driver 启动已构建的 `out/main/index.js` + 隔离临时 profile + `executeJavaScript` 注入（同一份主进程与渲染层产物，`did-finish-load` 与桥均可用）。`dev:desktop` 走 vite dev server，但**同样过登录门**，不会解开 §3 的阻塞 | 方法与你的指定有偏差，已如实登记 |

---

## 6. 证据与清理

**新增文件（本报告唯一写入）**

- `docs/test-report.md`
- `docs/test-evidence/1090-I07d-01-loggedout-workspace.png`（未登录工作区，1983×1293 设备像素 / CSS 1320×860）
- `docs/test-evidence/1090-I07d-02-after-host-chain.png`（真链取证后同一窗口）
- `docs/test-evidence/1090-I07d-03-send-hits-login-gate.png`（点「生成」落到登录二维码面板；**二维码 SVG 已在截图前置为 hidden**，因为扫码登录码含一次性登录挑战，属「令牌不进报告」红线——面板标题、按钮集、倒计时与协议文案仍完整可见）

**仓外临时产物（验收结束即可删，未进仓）**

- `C:/Users/jsong/AppData/Local/Temp/1090-gates/`（8 条门禁日志 + `codes.txt` + `tier-probe.mjs` / `slot-probe.mjs`）
- `D:/tmp/1090-live/`（`launch2.mjs`、`driver2.cjs`、`steps/*.js`、`steps-a.json`、`results-a.json`、`results-b.json`、`live2.log`、`shots/`、`mkcopy.sh`、`mutate-probe2.sh`、`node-probe.sh`）
- `D:/tmp/1090-mut2/soforge/`（忠实副本：变异探针 + 真链用例 `apps/desktop/tests/workspace/zz-1090-livechain.test.ts`、被改过 `targetDocs()` 的 `scripts/check-doc-refs.mjs`）
- `D:/tmp/1090-mut/soforge`（第一份副本，因 robocopy 排除 `dist` 且把 workspace 符号链接解引用成实体目录而**失真**，仅历史留档，其早期变异结论不可信，已被 `1090-mut2` 重做取代）
- `C:/Users/jsong/AppData/Local/Temp/1090-mut-probe/`（控制/变异两轮日志与 `result.txt`）
- 真应用隔离 profile：`C:/Users/jsong/AppData/Local/Temp/sf-1090-live-*`（含 `sf-1090-live-al7wGL` 等）

**建议清理顺序**：确认证据无需再取后 `rm -rf D:/tmp/1090-mut* D:/tmp/1090-live "$LOCALAPPDATA/1090-mut-probe"` 与 `%TEMP%/sf-1090-live-*`；仓库侧本报告与三张截图是否入库，由 Leader/文档负责人决定（我未 `git add`）。
