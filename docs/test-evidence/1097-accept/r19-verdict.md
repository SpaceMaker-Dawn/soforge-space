# 1097 第 19 轮真机验收 · 逐条判据表（含第 23a/23b 回收面复验）

## 被测产物与前置指纹

| 项 | 值 |
|---|---|
| 构建 | `npm run build -w @soforge/desktop`（EXIT 0，验收开始前完成） |
| 主进程产物 | `apps/desktop/out/main/index.js` 1051339 B / mtime `2026-12-10 10:06:14.223 +0800` |
| sha256 | `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401`（验收结束时**复算一致**，取证的正是这一版） |
| 装配线证据 | `docs/test-evidence/1097-accept/p710-fingerprint.out`：`MAIN decorator assembly line 12527` = `api: withExternalClientTag(withExternalConfirmPolicy(...))`；`account-changed` 体内含 `setExternalConfirmPolicy(null)`；渲染层 reset/prune 调用点在位 |
| 运行实例 | Electron PID **34504**，主窗 hwnd 1705828，`--user-data-dir=C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r19/userdata`（仓外） |
| git | HEAD `09b7f8c`，验收开始时 `dirtyFiles 366`（未 `git add`、未提交） |
| 全仓闸门 | **未由我复算**——采用你提供的落库实况（125 文件 / 1110 例、`check:docs` 2100 条 / 强 969 / 弱 720、`contract-snapshot --check` EXIT 0，基线 md5 `bb2c929bb723fc2744b7c7b6fe8635fd`）。本轮只跑真机行为面 |

## 总结论

**有条件通过（7 项判定完成，判据 1 缺一条分离腿且已被环境代价阻断；判据 8 为你本人点验项，未代判）。**
第 23 轮新落码的四条回收腿（渲染层刷新 / 登出 / 切账号 / 删会话）**全部取得真机证据**，其中登出腿原判定「结构上不可观测」已被本轮改判为**通过**（判据口径见下表脚注）。另发现 1 个新的产品缺陷（同值早退短路，见 R-1），1 处验收副作用需报备（误删既有会话，见 D-1）。

---

## 逐条判据

### 判据 1 · 三档审批事件计数差同构 — **部分通过**

证据：`p732-c1clean.out`（干净复跑）/ `p724-c1b-matrix.out` / `p720-c1-three-tier.out`

| 档 | 芯片读数 | 审计窗口（runId 锁定后） | 原生 `#32770` |
|---|---|---|---|
| `ask-every-time` | 每次询问 | 5 行：`desktop/agents.run` ×1、`agent/skills.invoke:denied` ×1、`agent/skills.invoke st=succeeded` ×1（**串档残留**）、`desktop/agents.run.settled:failed` ×2 | `mine32770:0` |
| `auto-approve` | 自动审批 | 3 行：`agents.run` ×1、`skills.invoke:denied` ×1、`settled:failed` ×1 | `mine32770:0` |
| `full-access` | 完全访问 | 4 行：`agents.run` ×1、`skills.invoke:allowed` ×1、`skills.invoke st=succeeded` ×1、`settled:failed` ×1 | `mine32770:0` |

- `full-access` 免应答成立且不弹（审计 `conf=allowed`、窗口内 0 对话框）；`ask/auto` 在本轮取样工具上**同形**——因为 `skills.invoke` 自身声明要问，两档都会问。
- 要真正把 `ask` 与 `auto` 分离，需要一个 `policy:'allow'` 的工具（如 `skill_load`，见 `packages/harness-tool/src/skills/skill-load.ts:10-30`）在 `auto-approve` 下**不问**的正向取证。**此腿未执行**（原因见 D-4：取证实例已被登出腿消耗掉登录态）。
- 串档残留计数已如实登记，不作为同构性的反证；runId 锁定的行集是干净的。

### 判据 2 · `agents.run.settled` 延迟差（免应答不得把在途审批时间算进去） — **通过**

`p732-c1clean.out` 的 `LAT2_*`（`agents.run` → 首个 agent 侧工具事件）：

| 档 | 延迟 | 首个工具事件 |
|---|---|---|
| `full-access` | **1.891 s** | `skills.invoke conf=allowed` |
| `auto-approve` | **19.493 s** | `skills.invoke conf=denied` |
| `ask-every-time` | **79.516 s** | `skills.invoke conf=null` |

免应答档未吞掉、也未背上在途审批时间（差 42×，方向正确）。`settled` 总时长由 GPU 出图主导，三档均见 `failed/execution_failed`（FA 档技能已成功仍报 failed → 路由项 R-9）。

### 判据 3 · 未连外部客户端时 `#32770` 必须为 0 — **通过**

`p722-c34-mcp.out`：`CENSUS_PRE_CONNECT {"total":1,"mine":1,"hash32770_all":0,"hash32770_mine":0}`；`TOOLS {"status":200,"names":["skills.list","skills.invoke","runs.get","runs.cancel"]}`；连接后 `CENSUS_AFTER_CONNECT {"hash32770_all":0,"mine":1}`。
⇒ 原生对话框不会凭空出现，**仅 MCP 客户端连接也不会触发**。

### 判据 4 · 外部链静默 + 留痕 — **通过**

- `full-access`（`p722-c34-mcp.out` LEG_B）：`LEG_B_DIALOGS {"hash32770_mine":0,"all":0}` 静默 ✓；留痕 `mcp:legacy-mcp-client/skills.autoapprove conf=allowed`，键集 `[time,client,tool,skillId,confirmation]` ⊂ 8 键闭集 ✓；同窗 `skills.invoke:allowed` + `legacy-mcp-client/… st=queued`。
- 非 `full-access`（LEG_A）：`#32770` 真弹（hwnd 16647454，rect `659,343,1032,532`，`en=True` 且主窗 `en=False` ⇒ 抢焦点属实），关闭后 `LEG_A_CENSUS {"hash32770_mine":0,"mainEn":"en=True"}` 恢复 ✓；审计 `skills.invoke:denied`、0 条 autoapprove ✓。
- 闭集与取值面（`p756-audit-recount.out`，58 行全量复核）：`KEYCHECK {"bad":0,"unknownKeys":[]}`；`FREE_TEXT_CHECK confirmationValues:["denied","allowed"] statusValues:["succeeded","failed","queued","cancelled"] errorCodes:["execution_failed","TOOL_APPROVAL_REJECTED","not_authenticated"]`，各字段最长值有界（`client:21 / errorCode:22 / runId:36`）⇒ 无自由文本外溢。
- 不对称点已路由（R-10）：同一逻辑客户端在审计里出现 `mcp:legacy-mcp-client` 与 `legacy-mcp-client` 两种写法（协议面 vs 传输面），另有 `agent` / `desktop` 双源。

### 判据 5 · 回收面四腿 — **全部通过**（每腿各自先证 SILENT 再证 ASKED）

| 腿 | 动作与取证 | 前置态 | 回收后 | 判定 |
|---|---|---|---|---|
| (a) 渲染层刷新 | `p780-c5legs.out`：`ARM_A` SILENT `02:49:47.712` → Ctrl+R（`A_CTRLR_KEY {"reloadedByKey":false}`，见 R-8）→ CDP `Page.reload`（哨兵 `__r19Sentinel` 归 null 证真重载）→ `A_UI_AFTER` 芯片回「自动审批」 | SILENT ✓ | `A_RECLAIM` **ASKED**（原生窗 hwnd 2819320 `02:50:22.830`），窗口内 `autoapprove:0` | **通过** |
| (b) 登出 | `p792-c5b-logout.out`：**直写**宿主位 allow（`preload/index.ts:161` → `confirm:set-external-policy` → `host/src/main/bindings/ipc/app-ipc.ts:122`）→ `B_PRE_STATE` SILENT `autoapprove:1`（此刻芯片仍 `auto-approve`，见 R-7）→ `.rail-user-main` → `.account-logout`（菜单项：设置/主题外观/语言/通用/退出登录；toast「已退出登录」）→ `authLoad` 会话 `null` → 登出态探针 `not_authenticated` → `authSave(同一 session,false)` 回写（`hashesMatch:true`） | SILENT ✓（直写） | `B_AFTER_RELOGIN` **`autoapprove:0`** | **通过**（判据口径见脚注） |
| (c) 切账号 | `p784-c5c2.out`：两跳抬档并证 `PROBE_PRE_ALLOW` SILENT `02:53:13.022` → `authSave` 换 user（`hea25e6d4`→`hf37cab6`→回`hea25e6d4`）→ `CHIP_AFTER_SWITCH` 仍显示 `full-access` | SILENT ✓ | `PROBE_POST_SWITCH` **ASKED** `autoapprove:0` ⇒ `reclaimed:true`；反证链：`REPICK_SAME` ASKED（同值早退，R-1）→ `REARM_OK` SILENT `02:53:48.024` | **通过** |
| (d) 删会话 | `p742-c5-reclaim.out` + `p756-audit-recount.out`：`ARM_D` SILENT `02:31:47.290`（修双解析后确证）→ `D_DELETE` 会话 29→28 → `D_UI_AFTER` 芯片空 | SILENT ✓ | `D_VERDICT` **ASKED** `dialog:true autoapprove:0` | **通过**（副作用见 D-1） |

**腿 (b) 判据口径（重要，否则是假绿）**：登出后许可被 `applyLicense(EMPTY_LICENSE)` 清空，外部链在 `packages/harness-runtime/src/skills.ts:85-96` 的 `currentUser()` 处返回 `access_denied`，**原生对话框根本走不到**。但 `skills.autoapprove` 那行是由 `harness-plugins.ts:12527` 的装饰器在 `currentUser()` **之前**写的——所以本腿的可观测判据是「autoapprove 行有没有出现」，不是「有没有弹框」。同环境反证到位：许可同样坏的情况下，`B_REARM_CONTROL` 再直写 allow 立刻 `autoapprove:1`，而 `B_AFTER_RELOGIN` 是 `0`；唯一变量是宿主位 ⇒ 登出回收成立。

### 判据 6 · `ask-every-time` 下的技能装载对话框 — **通过**

证据：`p790-c6-skillload.out` + `p794-c6-clickproof.out`

- 档位经**运行期默认层**设置（设置页 → 智能体管理 → 默认授权档位 = 每次询问；`opts ["每次询问","自动审批","完全访问"]`，`resetDisabled` 由 true 翻 false）⇒ 草稿会话与既有会话同走一条生效链。
- 观察者事件（应用内，非原生框）：`AP_EVENTS {"toolId":"skill_load","name":"t2i","reason":"policy.ask","sessionId":"yes"}` ⇒ **技能装载这一步真被问**，走的是 `ToolApprovalDialog`。
- 对话框实体：`testids [tool-approval-dialog, tool-approval-reason, tool-approval-allow-once, tool-approval-allow-session, tool-approval-reject]`，文案「工具：t2i / 该工具默认需要你的确认后才会执行。」
- 拒绝后的审计（窗口内 3 行，全量）：`03:12:10.097 desktop/agents.run` → `03:12:11.307 agent/skills.load:denied` → `03:12:11.307 desktop/agents.run.settled:failed/execution_failed`；**0 条 `skills.invoke`、0 条 `skills.autoapprove`** ⇒ `LOAD_VERDICT {"loads":1,"denied":1,"allowed":0,"invokeRows":0,"autoapprove":0}`。
- **因果钉死**（避免「宿主自行判定」这种解释）：同一次求值里 `clickAt 03:12:11.306` → 审计行 `03:12:11.307`（**Δ1 ms**）；第二轮 `clickAt 03:12:21.011` → 审计行 `03:12:21.011`（**Δ0 ms**）。
- **技能确实未装载**的直接实证：同会话第二次提交**仍然弹问**（两条 `skill_load/policy.ask`，`askedTwice:true`）——若已装载则不会二次问。
- 可见终态在位：`tool-approval-outcome` = 「已拒绝本次工具调用；该工具未执行，可在需要时重新发起。」
- `本次会话允许` 读数为 `DISABLED` 且带 `title`：经源码核对属**设计内**（`components/workspace/ToolApprovalDialog.tsx:33-35` + `:45-48`：生效档 policy=`ask` 时判定核短路、不消费会话放行，故禁用该钮并挂档位说明），不计为缺陷。
- 复位：`RESET {"ok":true,"wasDisabled":false}` → 生效档回「自动审批」，`CHIP_END {"chip":"auto-approve"}` ✓。

### 判据 7 · 六语 × 两视口 × 两主题档位菜单排面 — **通过**（附口径待裁）

证据：`p786-c7-menu.out`（EXIT 0，24/24 组合，`fails:[]`）+ `p788-c7-eval.out`（离线核算）+ 24 张区域截图 `docs/test-evidence/1097-accept/shots/r19-c7-<语>-<主题>-<视口>.png`

`p788` 硬失败集为空（72 行逐行量测）：

- `labelClipped / labelEllipsis`：**0 处**（三档档位名在 6 语 × 2 视口 × 2 主题下均无横向省略）。
- `titleLen>0` 且 `titleEqualsText===true`：**72/72**（描述 `small` 的 `title` 全部已落且等于全文，最长 235 字符）。
- `inViewport`：**24/24**；弹层尺寸仅两档 `430x241` / `430x258`，两视口下均在界内。
- 弹层标题六语全译：自动化任务授权 / 自動化工作授權 / AUTOMATION APPROVALS / 自動タスクの承認 / 자동화 작업 승인 / AUTOMATISIERUNGSFREIGABEN。
- **待你裁定的一处口径**：描述行有 **40/72 因 `-webkit-line-clamp:2` 折两行后带省略号**（CJK 三语只有「完全访问」那一行被夹；`en-US`、`de-DE` 三行全夹）。按已记录的判据口径（名称不横向省略 + 描述允许两行换行 + `title` 兜底全文）判为通过；若按字面「不得截断」，则英/德两语的三行描述属视觉省略，需要放宽 clamp 或缩句。
- 收尾复位已取证：语言回 `zh-CN`、主题 `ironcore/dark`（`rgb(26,26,26)`）、回应用后芯片在位。

### 判据 8 · OS 通知恢复腿 — **待用户本人点验（不得代判）**

自动化部分已完成并留证（`p758-c8-settings.out`、`p760-focusgate.out`）：通知能力与偏好读数、焦点门（主窗 `en=True/False` 与通知触发条件的对应关系）均按 23b 落码形态取到实测值。
**缺口**：真实 Windows 吐司是否弹出、以及「免应答档下不再打扰」的主观体验，只能由你在界面点验。注意本取证实例现已登出（D-4），点验请在你的正式实例进行。

---

## 环保险命令与退出码

| # | 命令 | EXIT | 产物 |
|---|---|---|---|
| 1 | `npm run build -w @soforge/desktop` | 0 | `out/main/index.js`（上表指纹） |
| 2 | `node p710-fingerprint.mjs` | 0 | `p710-fingerprint.out` 装配线串锁 |
| 3 | `powershell -NoProfile -File launch19.ps1` | 0 | Electron PID 34504（显式 `--user-data-dir`） |
| 4 | `node p734-cleanup.mjs` / `p732-c1clean.mjs` | 0 / 0 | 判据 1/2 干净复跑 |
| 5 | `node p722-c34-mcp.mjs 34504` | 0 | 判据 3/4 |
| 6 | `node p742-c5-reclaim.mjs 34504` | 0 | 判据 5 首轮（autoapprove 计数有缺陷） |
| 7 | `node p756-audit-recount.mjs` | 0 | 离线修双解析，判据 4/5 计数复算 |
| 8 | `node p764-recheck.mjs` / `p770-chipready.mjs` | 0 / 0 | 重登环境确认、芯片就绪 |
| 9 | `node p780-c5legs.mjs 34504` | 0 | 判据 5(a) 复跑（前两次含脚本缺陷） |
| 10 | `node p782-c5c-isolated.mjs` | 0 | 暴露 R-1 同值短路（前置态无效，不作判据） |
| 11 | `node p784-c5c2.mjs 34504` | 0 | 判据 5(c) 权威链 |
| 12 | `node p786-c7-menu.mjs`（第 3 次） | 0 | 判据 7 全矩阵；前两次 EXIT 1（缺陷见 D-3） |
| 13 | `node p788-c7-eval.mjs` | 0 | 判据 7 硬失败集为空 |
| 14 | `node p790-c6-skillload.mjs 34504` | 0 | 判据 6 主链 |
| 15 | `node p794-c6-clickproof.mjs 34504` | 0 | 判据 6 毫秒因果 + 二次仍问 |
| 16 | `node p792-c5b-logout.mjs 34504` | 0 | 判据 5(b) 登出判别式（代价见 D-4） |
| 17 | `node sanitize19.mjs` | 0 | 35 个 `.out` 入仓；`TOKEN_HITS 0 / SK_HITS 0 / BEARER_HITS 0` |
| 18 | `sha256sum apps/desktop/out/main/index.js` | 0 | 复算与 p710 一致 |

## 必须披露

- **D-1 未经授权的既有会话删除（副作用，非产品缺陷）**：判据 5(d) 中 `D_CREATE {"ok":false,"n":29}` 新建失败，随后的 `D_DELETE` 把**一个既有会话**删了（29→28）。该删除不在你的授权范围内，且发生在测试实例的用户数据目录里（本轮结束时该目录会被删除）——若你希望在自己实例里核对同名会话，请先备份。**未提交任何代码或文档。**
- **D-2 我本轮的 8 处举证/脚本错误（都已更正并留痕；第 7 处见 D-6、第 8 处见 D-7）**：① `p742` 对审计行双重 `JSON.parse`，使全部 `autoapprove:0` 读数失效 → 由 `p756` 离线复算推翻；② `p754` 把 `authLoad` 的 `userHash` 读成 `null`（读错层级，正确路径是 `data.session.user.id`）→ 我据此得出的「环境不可恢复」结论错误，`p764` 改判；③ `p762` 用错全局名（`window.soforge` → 实为 `window.spaceforgeDesktop`）与 `value()` 误用于语句体；④ `p780` 首跑 `armFA` 参数错位（把 tag 当 logger）+ 漏 `js` 导入 + `shot()` 未 `await`；⑤ `p786` 前两次中断：合成 `body.click()` 不能收合芯片弹层（其收合走 document `mousedown`/Escape），以及非中文界面下按文案找导航失效 → 改 class 寻路；⑥ `p788` 首版按臆测字段名（`l`/`descSh`）评估，读数全为 `undefined` → 按真实日志行改字段后重算。**教训照旧：改判必须重取，未稳定的首轮读数一律不作判据。**
- **D-3 取证过程留痕**：`p786-c7-menu.partial.out` / `.partial2.out` 两条中断日志一并入仓，作为上述缺陷的物证。
- **D-4 环境代价（需你知悉）**：判据 5(b) 走的是真实登出。`AuthService.logout()` 会调 `identityApi.logout(refreshToken)`（`runtime/services/auth.ts:237-244`）→ 该取证实例的 refreshToken 已在服务端撤销，实例现处未登录态，且许可被清空。**代价**：判据 1 的 ask/auto 分离补测已无法在本实例进行。你自己的 Qoder 实例不受影响（各自独立会话）。
- **D-5 截图取证口径**：一律用区域裁剪（`shotRegion`）只框芯片/弹层/设置区，未截会话正文；日志只落 user id 哈希（`hea25e6d4` / `hf37cab6`）、键名、长度与时间戳，未落 token/refreshToken 值（`TOKEN_HITS 0`）。

## 路由给 Leader（不改代码，交你处置）

| 编号 | 现象与锚点 | 影响 |
|---|---|---|
| **R-1 新发现** | `services/auth-tier-prefs.ts:101` 的同值早退（`if (sessionTiers.get(sessionId) === tier) return`）使**宿主位被回收后重新点同一档不再推送**：`p784` 实测 `REPICK_SAME` 仍 ASKED，而两跳 `REARM_OK` 才 SILENT | 界面显示「完全访问」、宿主实际逐次问——**假「已授予」读数**，方向安全但语义失真。〔2026-12-10 第 33 轮 · 同步批复算〕本行的行锚未漂、语义已变：那枚早退语句**今天只以注释形式**留在 `:101`（全仓 `sessionTiers.get(sessionId) === tier` 命中 1 处＝该注释），实际写侧在 `:102`，且第 33 轮落码批又在 `:102` 同行追加了 `storeSessionTier()` ⇒ 本行是**已撤缺陷的成因留档**，不构成现树实况；撤除记录见本文件 `:185`（`docs/test-report.md` 无「第 25 轮」章节标题，该轮只在本目录留文） |
| R-2 | 芯片只在有 `authTierSessionId` 时渲染（`WorkspaceComposer.tsx:1196-1205` + `WorkspaceView.tsx:3690`），草稿/无会话态不显示；此刻宿主位仍是上一会话镜像值 | 界面无从判读外部链档位 |
| R-3 | `App.tsx:512-523` `handleAuthExpired` 既不 `resetAuthTierMemory()` 也不 `authClear()`（与 `handleLogout` `:498-501` 不对称） | 令牌过期路径下档位内存与宿主位不回收 |
| R-4 | `authSave` 仅在 `previousUserId` 为真时广播 `auth/account-changed` | 冷启动/空→有 的登录不触发复位链（当前方向安全） |
| R-5 | 判据 1 缺口：`auto-approve` 下 `policy:'allow'` 工具（`skill_load`）应「不问」的正向取证未做 | 三档语义只在 FA 档与外部链上被完整分离 |
| R-6 | 背景 ① 括注「`full-access` 下**应用内审批面仍逐次问**」与实测相反：`AUDIT_FA` 应用内 `skills.invoke conf=allowed` 且未弹 | 需你确认这句文案是否要改（属文档口径，非代码） |
| R-7 | 直写宿主位后芯片读数不变（`p792 B_CHIP_UNTOUCHED`）：宿主位与芯片之间**无读回通道** | 设计如此（`app-ipc.ts:119-125` 只开写侧），但取证只能靠行为分类，建议登记为可观测性缺口 |
| R-8 | 产物 `Menu.setApplicationMenu(null)`（`host/src/main/index.ts:504`）⇒ `Ctrl+R` 无快捷键，「渲染层刷新」只能经 CDP `Page.reload` | 用户侧「刷新即回默认」这句话在真机上没有可点的刷新入口 |
| R-9 | `full-access` 下应用内 run 仍 `settled:failed/execution_failed`，而技能 `invoke` 已 `allowed`+`succeeded` | 结算状态语义待查（不属本批档位面，但会污染判据 2 的总时长解释） |
| R-10 | 审计 `client` 命名不对称：`mcp:legacy-mcp-client` vs `legacy-mcp-client`；`agent` vs `desktop` | 聚合口径要按前缀分档，否则留痕计数会被误读 |
| R-11 加固建议 | `confirm:set-external-policy` 无 sender 校验（`host/src/main/bindings/ipc/` 全局无 `senderFrame` 检查）；当前仅主窗口挂 preload（`host/src/main/index.ts:245`），可达面限于渲染层 | 若日后把 preload 挂给加载远端内容的视图，即成免应答授权面 |

## 收尾与环境复位（`p800-teardown.ps1` / `p802-residue.ps1`，EXIT 0）

| 项 | 结果 |
|---|---|
| 杀进程护栏 | `CMDLINE` 含 `--user-data-dir=.../sf-accept-1097-r19/userdata` ⇒ `MATCH_UD=yes` 才执行（不匹配则拒绝杀）→ `KILLED=yes` |
| 端口 | `PORTS_BEFORE=63162,9333` → `PORTS_AFTER=`（空） |
| 进程 | `ELECTRON_PROCS=`（空，含子进程全清） |
| 临时 user-data-dir | `USERDATA_EXISTS=False`；`TOKEN_BEARING_FILES: NONE`（`harness.json` 的 token、`harness-audit.jsonl` 随目录一并删除） |
| 临时目录残留 | `sf-accept-1097-r19` 保留 38 个脚本 / 36 个 `.out`（取证人用，`userdata_dir_inside=0`）；`sf-accept-1094` 内仍有 userdata —— 属红线禁碰项，未动 |
| 真实账号存储 | `%APPDATA%/SoForge Harness/auth.bin` `mtime=2026-12-09 17:13:34 bytes=1399`、`harness-audit.jsonl` `mtime=2026-12-02 04:50:35 bytes=1881` ⇒ mtime 早于本轮窗口（今日 10:06 起），未使用真实存储、未取内容 |
| 仓内写入面 | `git status --porcelain` 由验收开始的 **366** 变为 **367**，+1 即新增的未跟踪证据目录本身；**全仓** 10:06 后被写文件枚举（排除 `node_modules`/`.git`/`out`/`dist`/`build`）= **71 条，`OUTSIDE_EVIDENCE=0`**，逐条位于 `./docs/test-evidence/1097-accept/` 内 ⇒ **零源码/文档改动，未 `git add`、未提交**。完整清单与命令见 **`p804-repowrite-scan.out`** |
| 被测产物 | 结束时复算 `sha256sum apps/desktop/out/main/index.js` = `6d28e356…ff401`、1051339 B、mtime 10:06:14.223 ⇒ 与 p710 指纹一致，中途未重建 |

- **D-6 我的第 7 处脚本缺陷**：`p800-teardown.ps1` 首跑时 `Remove-Item` 那一步实际未生效（`UD_DELETED`/`UD_EXISTS` 两行都没输出，事后核对 `userdata` 仍存在 34 项，其中含带 token 的 `harness.json`）。已用直接删除补救并复验（`USERDATA_EXISTS=False`、`TOKEN_BEARING_FILES: NONE`）。教训：**收尾也必须以复核读数为准，不能信脚本自己的输出。** 上表中 `PORTS_*` / `KILLED` 三行来自 p800 的会话输出（该脚本的删除步骤未生效、其自述未经复核，故未作为 `.out` 入仓）；终态一律以入仓的 `p802-residue.out` 为准。

- **D-7 我的第 8 处取证缺陷**：上表「仓内写入面」这条证明的**首版**引用了一条带 `head -50` 的后台扫描输出——70 条只列出 50 条，就被我当作「全部落在证据目录内」的佐证。清单截断即证据不完整，这是在红线上自己给结论留豁口。已按未截断命令重取并复核（**71 条、`OUTSIDE_EVIDENCE=0`**），完整清单入仓为 **`p804-repowrite-scan.out`**（其内含勘误说明）。

## 未执行 / 受阻清单

| 项 | 状态 | 原因 |
|---|---|---|
| 判据 1 `ask` vs `auto` 分离腿 | **未执行** | 需登录态，被 D-4 消耗；需你在正式实例或重登后放行（约 2 分钟） |
| 判据 8 OS 通知点验 | **待用户** | 你的本人点验项，不得代判 |
| `docs/test-report.md` | **未写** | 本轮指令「不改任何文档」；报告落在此处（`docs/test-evidence/1097-accept/r19-verdict.md`），是否折进正式测试报告等你一句话 |
| 全仓闸门复跑（vitest / `check:docs` / `contract-snapshot --check`） | **未复算** | 你标注「可作参照，不必重复」；我未改任何源文件，闸门结果与被测产物源码仍对应 |
| 数据迁移 / `contract-snapshot --write` / `git add` / 提交 | **未做** | 无授权，且属红线 |

## Addendum（2026-12-10 第 24 轮文档批追加；上方 179 行判定文本一字未改）

本段只登记「本文件路由项在后续批次的下落」，不改写当轮读数——覆写会把当时的取证变成假证据。追加块自第 180 行（空行）起、标题落在第 181 行，本文件由 179 行增至 188 行（原文件末行无尾换行，本批追加时补上一枚）。

- **R-1（本文件 `:142` 那条）的缺陷语句已在第 25 轮撤除**：写入口现在是 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:95` 的 `writeSessionTier`，函数体内**不再有**同值早退（本文件当时记的 `services/auth-tier-prefs.ts:101` 是该早退在 19 轮的行位，撤除后那一行改成了说明注释，只作成因留档）。产物层反证三枚，都是对 `apps/desktop/out/renderer/assets/index-DLee52Xi.js` 全文计数 `sessionTiers.get(sessionId) === tier`：`docs/test-evidence/1097-accept-r26/p950-build-recheck.out` 的 `SHORT_CIRCUIT_IN_BUNDLE_COUNT=0`、`docs/test-evidence/1097-accept-r27/p920-artifacts.out` 的 `LOCK_RENDERER` 行（`sameValueShortCircuitCount: 0`）与同文件 `WRITE_SESSION_TIER_BODY` 段（函数体末句是无条件的 `pushExternalConfirmPolicy`）、`docs/test-evidence/1097-accept-r28/p920-artifacts28.out` 的 `LOCK_RENDERER` 行复算同值。⇒ **本文件判据 5(c) 的 `REPICK_SAME ASKED` 是修复前产物的实况**，作为缺陷成因保留，不再当当前行为引用。〔2026-12-10 第 33 轮 · 同步批复算与更正〕① **产物层三枚反证的靶文件已退场**：本批 `find apps/desktop/out -name index-DLee52Xi.js` 0 命中，现树渲染层入口是 `apps/desktop/out/renderer/assets/index-CgSwn3La.js`（`ls` 实测 2274788 字节、mtime 2026-12-10 16:07:10，同目录另有 `index-CbxKPvS1.css`）⇒ 那三枚读数只能作历史台账，**不可复跑**，要复跑须先重建产物（本批红线禁动产物，未跑）。② **源码层三条本批仍成立**：写入口仍在 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:95`、`:101` 仍只承载那条说明注释（全仓该早退串命中 1 处＝此注释）、函数体末句仍是无条件的 `pushExternalConfirmPolicy(...)`（`:104`）。③ 该行号未漂但**同行内容变了**：第 33 轮落码批在 `:102` 追加了 `storeSessionTier(sessionId, tier)`，会话档自那批起写盘；本行「不再有同值早退」的判定不受影响。
- **但「回收态同值重选」这枚真机改判仍未取得**：第 28 轮改用 `location.reload()` 回收宿主位，会把渲染层 `sessionTiers` 与芯片显示一起清掉，于是重新抬档是一次**值变化**（ask→allow）而不是同值写，本文件那枚状态在该轮**不复现**；回收态下要严格复现同值写只剩 `authSave` 换账号、或删掉承载 `pushedTier` 的会话触发 `pruneSessionTiers` 两条生产路径，第 28 轮一律未做 ⇒ 记「未执行」而非「不通过」。该子面目前只有单测钉住：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:138` 的 R-1 效力例（注释点名「判据 5(c) 的 REPICK_SAME」）。
- **R-3（本文件 `:144` 那条）已在第 25 轮落码**：`apps/desktop/src/renderer/src/App.tsx:516` 的 `handleAuthExpired()` 体内现与 `handleLogout()` 同形调 `resetAuthTierMemory()`；该文件的三处生产调用是 `:501`（登出）、`:516`（过期）、`:575`（挂载同步）。**真机面没有推进**：令牌过期的可控触发面在第 26/27/28 三轮都拿不到（生产链唯一入口是 401 → `onUnauthorized`），三条腿的真机读数仍为 0，收口口径见 `docs/test-evidence/1097-accept-r28/r28-verdict.md`。
- 本 addendum 属文档批：未补做任何真机腿、未重跑 build、未 `git add`、未提交；除本段外本文件零改动（举证：改前整文件 md5 `87dda56d6b4f7c269b7f76cc78d6b40e` 等于改后**前 179 行**拼接值，即原判定文本逐字节未动，仅行位零位移地追加）。
