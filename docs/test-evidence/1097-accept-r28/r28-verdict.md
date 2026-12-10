# 1097 第 28 轮真机验收报告（登录已就位 / 实例待命 → 拆机）

- 被测对象：`apps/desktop` 现有产物，**零重建**。`apps/desktop/out/main/index.js` sha256 `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401`（1051339 B）、`apps/desktop/out/renderer/assets/index-DLee52Xi.js` sha256 `a432409fa5676b3f37b0fe261324add8a48bae7712cf9c836243cc105defecd5` / md5 `bb33d81a65b7bbe16ac03f59b7e55250`（2274670 B）；三者与第 27 轮基线逐位相同（`p920-artifacts28.out` `MATCH_R27_BASELINE` 三项全 true）。
- 仓状态：HEAD `09b7f8c`；本轮**零源码改动**——`git status --porcelain` 370 行 / 157 条 ` M`，比 369 行基线多的那 1 行就是本证据目录（`p961-filing-selfcheck28.out` `GIT`、`BUILDS_TOUCHED`）。未 `git add`、未提交、未 build、未跑迁移。
- 实例：`electron.exe` PID **12100** + 子进程 12580/31252/30460，命令行均带 `--user-data-dir` 且命中 `sf-accept-1097-r27`；CDP `127.0.0.1:9333` 与 MCP `127.0.0.1:51554` 的 owner 都是 12100（`p950-teardown28.out` `PRE_PID`/`PRE_PORT`）。**未重启、未换 user-data-dir、未新建实例**（14:23:52 与 14:27:23 两次清点 PID 仍是 12100，见 `p952-residue-recheck-pre.out`）。
- 结论：**有条件通过**。腿①（判据 1 / R-5 分离）真机通过；腿②（R-1 芯片轴回收后重授权）四跳完整通过，但 r19 `PROBE_REPICK_SAME` 的「同值重选」子面**仍未执行**；腿③（R-3 令牌过期）**未执行**，只有替代取证。
- 取证清单：读数 `p140/p141/p150/p151/p160/p161/p162/p130/p920/p921/p930/p950/p952-pre/p952-post/p960/p961` + Leader 原样副本 `precheck-shape2.out`、`envelope-probe.out`、`precheck-p101.out`；截图 5 枚在 `shots/`（md5 5/5 互异）；执行脚本与库在 `scripts/`（md5 见 `p960-script-fingerprint28.out`）。

## 1 §0 信封缺陷（本轮头号发现，独立成节）

桥面 `spaceforgeDesktop.authLoad()` 返回的是 `{ok, data}` 信封，会话在 `a.data.session`；r26/r27 的 `p100/p101/p102` 把 `hasSession` 取成 `a.session`，**正确的路径是 `a.data.session`**，那条轮询在设计上永远不可能报 `true`。本轮用修正探针重取一次数（`p140-shape-envelope.out`，06:11:15Z）：

- `topKeys: ["ok","data"]`、`dataKeys: ["session","persisted"]`
- `OLD_PATH_a_dot_session: false` vs `NEW_PATH_a_dot_data_dot_session: true`、`persisted: true`
- `sessionKeys: ["token","refreshToken","expiresAt","user"]`、`tokenLen: 519`、`refreshLen: 520`
- `uidHash: "sha224cb1040c55"`、`view: "workspace"`、`rows: 29`、`activeRow: 0`、`chip: null`、`signinBtn: false`、`railUser: 2`、`composer: true`

同一枚账号的两种哈希互证（`p141-uidhash-consistency.out`）：`idLen: 26`、`fnv: "fnvb865f2db"`、`sha: "sha224cb1040c55"`、`matchesLeader: true`、`matchesP140: true` ⇒ Leader `envelope-probe.out` 里的 `fnvb865f2db` 与我的 `sha224cb1040c55` 是同一个人，只是算法不同。

判据边界（必须照原话理解）：r26/r27 的「等待登录超时」在**时间线上仍成立**（轮询窗口 12:52–13:18 早于 14:01 的登录，且当时 `rows:0`/`signinVisible:true`），但轮询本身是盲的，不能当作「窗口内确实没有登录」的正面证据。修好探针再取一次数，别把旧探针的 false 继续引用。

同一缺陷也污染了 Leader 的只读探针，两份读数相隔一分钟自相矛盾：

- `precheck-p101.out`（06:08:09Z）：`SHAPE {"hasSession":false,…,"rows":29,"chip":null}` ← 走旧路径的假阴性
- `precheck-shape2.out`（06:09 前后）：`SHAPE2 {"bridgeKeys":103,"hasAuthLoad":true,"authLoadTopKeys":["ok","data"],"hasSession":false,…,"rows":29,"railUser":2,"composer":true}` ← 仍然 `hasSession:false`
- `envelope-probe.out`（同一时刻）：`ENVELOPE {"ok":true,"dataKeys":["session","persisted"],"dataHasSession":true,…}` ← 正确路径报 true

未验证前提（点名）：工单给的 `userdata/auth.bin` 1399 B @ `14:01:29` / sha256 前缀 `7f8fe385…` **没有落进任何一份入库读数**（`grep -rn 7f8fe385` 在本目录与两个临时目录均无命中），所以那个前缀只存在于工单文本，我无法复核。实测到的是：同一文件在 `14:26:18` 被应用**自行重写**为 1399 B / sha256 `55605669f01f8eab64575a4e4cb7193f278d7ad1a8768468ce0aaf85916ffb44`（`p950-teardown28.out` `PRE_CREDS`）——本轮没有任何脚本调用 `authSave`（只调 `authLoad`），重写来自应用自身的持久化/刷新路径，恰好说明这份凭据是活的、收尾必须删干净。

## 2 腿①（判据 1 分离腿 / R-5）——通过

前提自证（只读，未写任何档位）：`p150-c1-autoapprove.out` `SETTINGS_EFF` 读到「默认授权档位 **本次运行内设置（未落盘）** … **自动审批** … 默认档生效 来源：本机内存（未配置时取内置默认，恢复键置灰） 自动审批 内置：自动审批（未配置时生效）」，`resetDisabled: true`、`selected: "自动审批"` ⇒ 默认档 = `auto-approve`（`policy:null`，零注入）成立，且界面层自证「未落盘」。

隔离：`.new-session` 已点（`usedNewSession: true`），点完 `rows` 仍 29（会话在提交时才落库），提交后 `rows: 30` / `active: 1`（`SESSION`、`ROWS_END`、`p151` `ROWS_END`）⇒ 本轮新增一枚隔离会话。边界：禁读会话正文，故「没有写进用户既有 29 条对话」是按 rows 计数 + 活动行推断，不是逐条比对。

正证链：

| 时刻（UTC） | 读数 | 证据 |
| --- | --- | --- |
| 06:12:32.715 | 审计 `agent/skills.load:allowed` | `p150` `LOAD_ROW_SEEN.rows` |
| 06:12:33.446 | 该行已被看见时 **应用内 `ToolApprovalDialog` 不在 DOM**：`dialogPresentInDom: false` | `p150` `LOAD_ROW_SEEN` |
| 06:12:34.849 | 观察者收到的是**另一个工具**的事件：`{toolId:"image.t2i", name:"文生图工作流", reason:"policy.ask"}` | `p150` `AP_EVENTS` |
| 06:12:35.451 | 在屏弹层标题「工具调用审批 工具：**文生图工作流** 该工具默认需要你的确认后才会执行。 仅本次允许 本次会话允许 拒绝」 | `p150` `DIALOG_PRESENT` + `shots/r28-c1-unexpected-dialog.png` |
| 收尾 | `denied: 0`、`allowed: 1`、`autoapprove: 0`、`loads: 1` | `p150` `VERDICT` |

三条子判据逐条成立：① `skill_load` 未抬起应用内审批弹层（06:12:33.446 的 `dialogPresentInDom:false` 是直接读数）；② 审计无 `skills.load:denied`（`denied: 0`）；③ 反证 `skills.autoapprove` **不落行**（`autoapprove: 0`；该痕迹只在腿②抬到 `full-access` 后出现，见 `p160`）。这就是 R-5 要的分离：默认档下装载免应答、出图工具仍按自声明 `policy:'ask'` 询问。

计费面如实登记：用户已知情接受「会真的出图并产生模型调用计费」。实测一次应用链 run 已经发生（`desktop/agents.run` 06:12:31.677），但图未出——判据到手后 `p151` 点「拒绝」并停跑，审计收在 `06:14:07.524 agent/skills.invoke:denied` + `06:14:07.525 desktop/agents.run.settled:failed/execution_failed`（`AUDIT_TAIL`），`REJECT {"ok":true,"still":0}` 说明弹层已清、无遗留遮挡层。

不改变结论的边界：`p150` 的 `expect` 表达式写成 `dialogAppeared=false && denied=0 && autoapprove=0`，把「任何弹层」当成 skill_load 的弹层，导致 `dialogAppeared: true` 看似违约。按工具 id 分流后判据成立；这条是**探针设计缺陷**（见 §6 缺陷 1），不是产品缺陷。

## 3 腿②（R-1 芯片轴 / 回收后重新授权）——四跳完整，通过；同值子面未执行

回收手段按本轮口径改**刷新窗口**：`location.reload()` 走 `App.tsx:575` 挂载 effect 里的 `resetAuthTierMemory()`，把宿主槽位打回缺省 `ask`。本轮**未**调用 `authSave`、未真登出、未撤销令牌、未轮转（`p160`/`p162` 只读 `authLoad` 的布尔与长度）。

| 跳 | 期望 | 实测 | 证据 |
| --- | --- | --- | --- |
| 1 抬档前控制 | ASKED | `CTRL_DEFAULT {"verdict":"ASKED","autoapprove":0,"dialog":true}`；原生 `#32770` 弹层 hwnd 5310438、rect 663,343,1029,532，程序化关闭 | `p160` `PROBE_CTRL_DEFAULT_NATIVE`/`_CLOSE` |
| 2 芯片抬 `full-access` | 菜单三档 + 行内确认 | `SET_FA_1` 菜单行「每次询问…／自动审批…／完全访问…」、`okText:"确认授予"`、`clickedOk:true` ⇒ `CHIP_FA1 {"tier":"full-access"}` | `p160` |
| 3 抬档后外部链 | SILENT | `P1_AFTER_PUSH {"verdict":"SILENT","autoapprove":1}`，审计 `mcp:legacy-mcp-client/skills.autoapprove/conf=allowed` skillId `t2i`；run `ceb224b8-b…` 立即 `runs.cancel` | `p160` |
| 3b 原地重选同档（回收前） | 非区分 | `P1B_SAME_REPICK SILENT autoapprove:1`（宿主位本就是 allow） | `p160` |
| — 回收 | 清内存 | `RELOAD_AT 06:15:40.468`，`READY_AFTER_RELOAD {"rs":"complete","rows":30,"chip":true}`，`CHIP_AFTER_RELOAD {"tier":"auto-approve"}`；`AUDIT_STILL_THERE {"linesBefore":16,"linesNow":16}` ⇒ reload 不写审计 | `p160` |
| 4 **控制步**：reload 后必须重新 ASKED | ASKED | `CTRL_AFTER_RELOAD {"verdict":"ASKED","autoapprove":0,"dialog":true}`，原生弹层 hwnd 10290530 | `p160` |
| 5 重新授权后 | SILENT | `SET_FA_2` 同形状（确认授予）⇒ `P2_AFTER_REREGRANT {"verdict":"SILENT","autoapprove":1}`，run `b8892a7a-1…` 已 `runs.cancel` | `p160` |
| 判定 | — | `fourHopComplete: true`（ASKED→SILENT→ASKED→SILENT） | `p160` `VERDICT` |

对 r19 `docs/test-evidence/1097-accept/p784-c5c2.out:20` 的 `PROBE_REPICK_SAME {"verdict":"ASKED"}` 的再裁决：**这条替代腿不复现那个状态**。r19 那枚读数的形状是「账号切换（`authSave` 合成账号一进一出，同文件 `SWITCH` 行）把宿主位打回 ask，而芯片仍显示 `full-access`（同文件 `CHIP_AFTER_SWITCH`），于是再点同一档就成了一次真正的同值写」——结果是 ASKED，即当时 `writeSessionTier` 的同值早退把重推吞了。本轮用 reload 回收，`sessionTiers` 与芯片显示一起被清，所以第 5 跳是一次**值变化再授权**（ask→allow），不是同值写；`auth-tier-prefs.ts:95` 的同值短路早在第 25 轮已被移除（`p920` `sameValueShortCircuitCount: 0`，`WRITE_SESSION_TIER_BODY` 全文可见无早退）。回收态下要严格复现同值写只剩两条生产路径：`authSave` 换账号、或删掉承载 `pushedTier` 的那枚会话触发 `pruneSessionTiers`（`auth-tier-prefs.ts:141-145` 的 `droppedMirror` 重推缺省层）——前者本轮一律禁止，后者会改用户真实账号的会话集，本轮同样未做 ⇒ **真机层的「回收态同值重选」子判据记「未执行」**（不是不通过），需要 Leader 另批授权才能落。该子面在单测层已钉：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:138` 的「效力层（R-1）：同值重选照旧镜像宿主」与 :146 的断言（注释直接点名「判据 5(c) 的 REPICK_SAME」）随本轮 84 例全绿（§4 替代取证 3）。〔2026-12-10 第 33 轮 · 同步批复算〕本行的锚**行位全部未漂**（`:95`、`:141-145`、测试 `:138`/`:146` 逐枚 `sed -n` 复算命中同内容），两处口径需更新：① `:141-145` 那条 prune 的扫描集已由「内存键」扩为「内存键 ∪ 盘上键」（`:144` 现取 `storedSessionTierIds()`，见 `:263`）⇒ 本行「删掉承载 `pushedTier` 的那枚会话触发 `pruneSessionTiers`」这条路今天**连盘上孤儿行一起收**，比当时更宽，但不改变「本轮未做」的判定；② 该测试文件现 228 行 / 10 例，本批复跑 `auth-tier-host-mirror-reset.test.ts` + `auth-tier-storage.test.ts` 共 **26 例全绿**（node 项目，2026-12-10 18:33），本行所记「84 例」是第 28 轮那次的读数；③ 「同值短路已撤」在源码层仍成立，但其产物层反证 `p920` 打的 `index-DLee52Xi.js` 已不在现树（入口 `index-CgSwn3La.js`），产物层等式本批未复跑。真机「回收态同值重选」子判据**仍记未执行**。

不落盘自证（`p162-c5-endstate2.out`）：芯片停在 `full-access` 时，设置页默认档读数仍是「本次运行内设置（未落盘）… 自动审批 … 恢复键置灰」；再 reload 一次后 `CHIP_AFTER_RECYCLE {"tier":"auto-approve"}`、`LOGIN_AFTER_RECYCLE {"ok":true,"tokenLen":519}`、`rows: 30` ⇒ 芯片推档只活在内存，登录跨 reload 存活，本轮没给用户账号留下档位残留。

## 4 腿③（R-3 令牌过期腿）——未执行 + 替代取证

真机触发面复测（`p130-c9-trigger-probe.out`，06:21:27Z，只落键名/布尔/长度）：`BRIDGE_KEYS.total: 103`，auth 面只有 `authLoad/authSave/authClear/workbenchLicense*/session*`，confirm 面只有 `agentsRunConfirm/toolApprovalDecide/onToolApprovalEvent/skillConfirmTrust/confirmPrefs/setConfirmPrefs/setExternalConfirmPolicy`——没有「让当前会话立刻过期」的入口；`WINDOW_HOOKS.sf: []`；`MODULE_REACH` 里 `configureApi/request/authService` 全 `undefined`；`API_BASE_PROBE {"status":401,"body":"{\"code\":1001,\"message\":\"未登录\"}"}` 用的是脚本内常量假 token `Bearer r27-probe-invalid`，且该 fetch 不经过 `request.ts`，故不会触发链（脚本 `NOTE` 已自证这一点）。

唯一的真实触发点在渲染层：`apps/desktop/src/renderer/src/runtime/services/auth.ts:102-106` 的 `onUnauthorized: (token) => { if (token !== (this.state.session?.token ?? null)) return; void this.forgetSession(true); this.expiredHandler?.() }`，订阅方是 `App.tsx:575` 的 `onAuthExpired(...)`。要命中它必须让真实账号的在途请求吃到 401（真登出 / 服务端撤销 / 中间人拦截）——本轮一律禁止，且工单明确「不要为这条腿再试真登出或拦截」⇒ **未执行**，维持第 27 轮同判。

替代取证（三条都绿）：

1. 锁①挂载复位：`p921-locksites28.out` `LOCK1_scan_src_resetAuthTierMemory` 给出定义 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149` + **恰好三处**生产调用 `App.tsx:501`（登出）、`App.tsx:516`（过期，注释点名 1097 第 25 轮 R-3 与 `handleLogout()` 同形）、`App.tsx:575`（挂载 effect）；`LOCK1_BUNDLE_CONTEXTS` 在产物里逐一对上，第四段就是挂载链 `reactExports.useEffect(() => { onAuthExpired(() => handlersRef.current.handleAuthExpired()); resetAuthTierMemory();` ⇒ 腿②第 4 跳的 ASKED 正是这条 effect 的实效。
2. 锁④账号切换/过期链装配：`LOCK4_MAIN_bundleOccurrences: 3`（`ctx.on("auth/account-changed"` 两处 + `ctx.emit("auth/account-changed"` 一处），上下文含 `notifyAccountChanged: (previousUserId) => { ctx.emit("auth/account-changed", previousUserId); }`；写侧 `host/src/main/bindings/ipc/app-ipc.ts:123` 的 `setExternalConfirmPolicy(value …)`、`host/src/main/external-confirm-policy.ts:51`「写侧唯一」；产物层 `p920` `LOCK_MAIN.setExternalConfirmPolicyNull: 1`、`cancelOwnerThenNull_normalized: 1`、`autoapproveTrace: 1`。
3. 单测绿：`p930-vitest-r28.out`（EXIT 0）`Test Files 7 passed (7)` / `Tests 84 passed (84)`，含 `auth-tier-host-mirror-reset.test.ts (7)`、`auth-tier-composer-dom.test.tsx (22)`、`auth-persistence.test.ts (15)`、`auth-tier-registry.test.ts (17)`、`locale-auth-tier-terms.test.ts (15)`、`protocol-auth-tier-terms.test.ts (3)`、`auth-tier-run-payload.test.ts (5)`；原始 ANSI 输出留 `p930-vitest-r28-raw.out`。该测试文件自身把「三处复位三缺一即红」写成断言（`auth-tier-host-mirror-reset.test.ts:57/63/66/69`）。

顺带登记：本轮没有自然出现可信的过期触发面（腿①②全程 `authLoad` 均 `ok:true`），但 auth.bin 在 14:26:18 被应用重写（§1 末段），说明刷新路径确实在跑——它不经过 `onUnauthorized`，故仍不构成腿③的可控触发。

## 5 拆机与凭据残留独立复核

- `p950-teardown28.ps1`（md5 `620a44bd71e451640a4cf154d835b44b`，复核脚本 `p952-residue-recheck.ps1` md5 `3bcec37a327d89758708f481e8ed025f`，均见 `p960-script-fingerprint28.out`）：`PRE_PROCS 4`（12100 + 3 子，逐条 `hasUserDataMember=True`）→ `ALIVE_AFTER_KILL 0`、`ELECTRON_TOTAL_AFTER 0`、`POST_PORT 9333 listening=0 / 51554 listening=0`、`UDROOT_EXISTS False`、`UDROOT_GLOB 0`。
- 独立复核 `p952-residue-recheck-post.out`（与拆机脚本互不派生，另跑一次全量扫）：`PROCS_MATCHING_NEEDLE 0`、两端口 listening 均 0、`R27_UDROOT_EXISTS False`、`CREDS_HITS_TOTAL 4`（全部落在**不得触碰**的 `sf-accept-1094`，r27 目录已从枚举中消失）。
- 真实档案未被本轮影响：`REALPROFILE auth.bin bytes=1399 mtime=2026-12-09 17:13:34 sha256=8c613f8ddc4f87ed73bd7dd9f98af96aecbbddaba756dfcbe7ebb781157f816d`——pre/post 两条逐字相同，且与工单给的日常账号前缀 `8c613f8d…` 一致；`harness-audit.jsonl` 同样是 `f4f1faf6…` 前后一致。
- `sf-accept-1094` 遵守禁令未动：pre/post 两次 `files=182 newestMtime=2026-12-09 21:26:56` 完全一致。
- 残余（交回 Leader 决策，本轮无授权处置）：`sf-accept-1094/userdata/auth.bin`（1399 B，mtime 2026-12-09 20:59:28，sha256 `473f611383e562d5…`）、`harness-audit.jsonl`、`harness.json`、`Network/Cookies` 仍在；`sf-accept-1097-r28`（本轮脚本目录，31 文件，`credHits=0`）也无删除授权。

## 6 本轮我自己的证据缺陷（原样登记，不沿用被污染的读数）

1. `p150` 的 `expect` 把「任何弹层」当成 skill_load 的弹层（`dialogAppeared=false`），与实测 `true` 冲突；按工具 id 分流后判据成立——弹层属 `image.t2i/policy.ask`。
2. `p150` 收尾留下一枚在屏审批弹层（未点停止前不改状态），由 `p151` 点「拒绝」清理：`REJECT {"ok":true,"still":0}`；`AUDIT_TOTAL {"lines":4}` 是当时全量。
3. `p160` **首跑**在 reload 步崩（EXIT 2，无 `RELOAD_AT`）：`await js('location.reload(); return 1')` 触发导航把 `Runtime.evaluate` 的上下文打掉，返回的 promise 没被 catch。修成 try/catch + 就绪轮询后重跑，本轮入库的是重跑读数；崩掉那次的读数废弃。
4. `p161` 用错设置入口选择器（`[data-testid="settings-open"]` / `button[aria-label="设置"]`）⇒ `SETTINGS_READ` 全 null，且截图 box 落到 `{0,0,24,24}` 的 937 B 污染图。`p162` 改用 `button.rail-user-action`（腿①已验证的入口）重取，并覆写同名 `shots/r28-c5-endstate.png`（现 215910 B）；污染图未入库。
5. `p920` `LOCK_RENDERER.resetAuthTierMemoryCalls: 4` 把 `function resetAuthTierMemory() {` 定义行也算进「调用」，真生产调用是 3（`p921` 逐次出现点已拆清）。引用时必须用 3。
6. `p920` `MOUNT_RESET_CONTEXT: null` 是我的正则没匹配上，不是代码缺失；正解在 `p921` `LOCK1_BUNDLE_CONTEXTS` 第四段。
7. `p952` 前两版连续踩坑：(a) 只在各临时目录根找 `auth.bin`、漏了 `userdata/` 子目录，`CREDS_HITS_TOTAL` 恒为 0 的假绿；(b) 脚本里的中文注释以 `。」`（UTF-8 `E3 80 82`）结尾，PowerShell 5.1 按 CP936 解码时把尾字节与换行配成双字节字符，**静默吞掉下一行语句**（`$names`、`$EV` 赋值消失），于是扫描恒 0 且 `.out` 根本没写出。改 ASCII-only + 递归扫 + `DIAG_NAMES` 自证后重取；v1/v2 的 console 读数判废弃（v1 文件不存在，故无残留）。
8. 审计原文（`harness-audit.jsonl`，末态 23 行）随 userdata 一并删除，本轮关于审计的所有结论只能依赖 `.out` 里落下的键名/计数副本（`AUDIT_TALLY_END`、`tally` 串），不可再复算。
9. 指纹类读数本轮**未跑脱敏**（第 27 轮 `LONGHEX` 规则会毁掉 sha256/md5），全部按原文入库；`p960-script-fingerprint28.out` 与 `p950/p952` 输出里的哈希为完整 64/32 位。
10. 本报告 §5 初稿把 `p950-teardown28.ps1` 的 md5 写成了一个未经测量的字面值（凭印象填），已按 `p960-script-fingerprint28.out` 的实测 `620a44bd…` 就地改正。同类风险自陈：`p960-script-fingerprint28.out` 只覆盖脚本与当时在库的 19 份读数，`p961-filing-selfcheck28.out`、`r28-verdict.md` 不参与自指哈希。

## 7 入库自证与残余待拍

- `p961-filing-selfcheck28.out`：`ZERO_BYTE []`、`GIT_IGNORED []`（无 `.log` 后缀，`USES_LOG_SUFFIX []`）、`SHOT_MD5_DISTINCT {total:5, distinct:5, duplicates:false}`、禁词扫描 `refreshToken:<值>` / `-----BEGIN` 均 `files: []`，唯一 `Bearer` 命中是脚本常量假 token（§4）。
- 截图常量自证（`SHOT_CONSTANT_USAGE`）：`p150` 两次 `shotRegion` 实参为 `` `${SHOT}/r28-c1-default-tier.png` ``、`` `${SHOT}/r28-c1-unexpected-dialog.png` ``；`p160` 为 `` `${SHOT}/r28-c5-chip-default.png` ``、`` `${SHOT}/r28-c5-chip-fullaccess.png` ``；`p162` 为 `` `${SHOT}/r28-c5-endstate.png` ``；`SHOT_FILES_ON_DISK` 与之同名同数（5/5）。
- 待 Leader 拍板：① 回收态同值写复现要不要授权 `pruneSessionTiers` 路径（删承载 `pushedTier` 的那枚会话，可逆性差、直接影响用户会话集）；② 腿③要不要留「有凭据链可控环境」的批次；③ `sf-accept-1094` 残余凭据与 `sf-accept-1097-r28` 脚本目录的处置；④ 腿①若要「真出图」正证需另批计费授权。
- 纪律回述：本轮零源码改动、未 `git add`、未提交、未 build、未迁移；未改任何既有 `1097-accept*/` 目录、`docs/test-report.md`、`docs/CONTRACTS.md`；未读 `.credentials.yaml`、未读 `auth.bin`/`harness.json` 内容、未读会话正文（探针只落键名/布尔/长度/哈希，见各 `.out` 的 `NOTE` 行）。
