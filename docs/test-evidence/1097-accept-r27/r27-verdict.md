# 1097 第 27 轮验收结论 —— 等待登录超时（三条腿均未执行）

- 轮次：1097 授权档位 · 第 27 轮（把 r26 三条未执行腿在「用户给的一次真实登录」上跑完）
- 被测产物：`apps/desktop/out/main/index.js` + `apps/desktop/out/renderer/assets/index-DLee52Xi.js`（HEAD `09b7f8c`，**本轮零重建**）
- 取证脚本目录：`C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27/`（脚本未入库，md5 见 §8）
- 读数目录：`docs/test-evidence/1097-accept-r27/`（21 份 `.out` + `shots/` 5 枚 PNG + 本结论文件）
- 结论：**本轮验收范围未完成**。三条腿全部 `未执行`，阻塞原因是约定窗口内没有出现登录；不是产品判据失败，也不是通过。

---

## 1. 本轮前提自证：零重建 + 产物指纹

| 项 | 实测 | 与工单口径 |
|---|---|---|
| 本轮是否跑 build | `BUILD_RAN_THIS_ROUND false`（只读盘上产物） | 符合「本轮不要重新 build」 |
| 主包 | `apps/desktop/out/main/index.js` 1051339 B，mtime `2026-12-10T04:30:13.203Z`，sha256 `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401` | `mainSameAsLeader: true` |
| 渲染层 | `index-DLee52Xi.js` 2274670 B，mtime `2026-12-10T04:30:16.720Z`，sha256 `a432409fa5676b3f37b0fe261324add8a48bae7712cf9c836243cc105defecd5`，md5 `bb33d81a65b7bbe16ac03f59b7e55250` | 文件名与字节数一致 |
| 源码 md5 | `services/auth-tier-prefs.ts` `ca93441b494f47edacfa3df1184fce63`（219 行）；`App.tsx` `2d037efdf501b97715d76909be3552f9`（700 行）；`tests/renderer/auth-tier-host-mirror-reset.test.ts` `8d658d4e69cbcfa4f461d3c189f29dac` | 与 r25 落码基线逐字一致 |

**更正工单口径**：工单写「渲染层 `index-DLee52Xi.js` 2274670 B / md5 `a432409f…`」。实测 `a432409f…` 是该文件 **sha256 的前缀**（`isSha256Prefix: true`），其 md5 是 `bb33d81a65b7bbe16ac03f59b7e55250`（`isMd5Prefix: false`）。指纹本身对得上，只是算法名记错。读数：`p920-artifacts.out` 第 `MATCH` 行。

## 2. 登录等待读数（工单要求：每次轮询时间戳）

实例（按红线保留，未杀进程、未删 userdata）：

```
launcher   launch27.ps1 → PID 12100（+ helper 12580/31252/30460）
flags      --user-data-dir=%TEMP%/sf-accept-1097-r27/userdata --remote-debugging-port=9333
userdata   开跑前确认不存在（未复用 r26）；现 90 个文件 / 12M
           userdata/harness.json endpoint http://127.0.0.1:51554/mcp tokenLen 43
           userdata/harness-audit.jsonl 不存在 ⇒ 本实例一条被审计事件都没产生（旁证：腿确实没跑）
```

停靠态（`p100-wait-login.out` 的 `SHAPE0`，以及 `p103-signin-probe.out`）：`view:"workspace"`、`rows:0`、`loginForm:false`、`chip:false`。

**前提修正**：这台实例停在「未登录的应用外壳」，不是独立登录路由 —— 登录入口是 `button.rail-signin[aria-label="登录账号"]`（rail 底部，`signinVisible:true`，区域 274x83），左侧栏显示 `NO WORKSPACE / 添加工作区`。我没有点它（红线「不要自己点登录、不要代填凭据」）。

60 次轮询，间隔 20 s，字段只落 `hasSession/persisted/uidHash/hasToken/view/rows/chip/loginForm`（`uidHash` 全程 `null`，因为从未有会话）：

```
1:04:52:03  2:04:52:23  3:04:52:43  4:04:53:03  5:04:53:23  6:04:53:43
7:04:54:03  8:04:54:23  9:04:54:43 10:04:55:03 11:04:55:23 12:04:55:43
13:04:56:03 14:04:56:23 15:04:56:43 16:04:57:03 17:04:57:23 18:04:57:43
19:04:58:03 20:04:58:23 21:04:58:43 22:04:59:03 23:04:59:23 24:04:59:43
25:05:00:03 26:05:00:23 27:05:00:43 28:05:01:03 29:05:01:23 30:05:01:43
31:05:02:03 32:05:02:23 33:05:02:43 34:05:03:03 35:05:03:23 36:05:03:43
37:05:04:03 38:05:04:23 39:05:04:43 40:05:05:03 41:05:05:23 42:05:05:43
43:05:06:03 44:05:06:23 45:05:06:43 46:05:07:03 47:05:07:23 48:05:07:43
49:05:08:03 50:05:08:23 51:05:08:43 52:05:09:03 53:05:09:23 54:05:09:43
55:05:10:03 56:05:10:23 57:05:10:43 58:05:11:03 59:05:11:23 60:05:11:43
```

收尾读数（逐字）：

- `WAIT_TIMEOUT {"polls":60,"sec":1200,"at":"05:12:04.005", … "railLogin":true}` / `DONE p100 {"logged":false}`
- 窗口外补检（不延长等待义务，只是给「窗口后才登录」留一次机会）：
  - `p101-recheck.out` `05:14:17.391` `hasSession:false`
  - `p102-poll2.out` 12 次，`05:14:50.744` → `05:18:30.836`，全 `hasSession:false`，`DONE p102 {"logged":false,"polls":12,"windowSec":240}`，进程退出码 2（本次未接管道，退出码可信）
  - `p103-signin-probe.out` `05:17:00.245` `hasSession:false` + `signinButton:true, signinAria:"登录账号", signinVisible:true`
- 累计等待：主窗口 20 分钟 + 补检 4 分钟，`hasSession:true` 出现 0 次。

## 3. 三条腿判定表

| 腿 | 判据（工单口径） | 判定 | 阻塞点 | 本轮拿到的替代/前置证据 |
|---|---|---|---|---|
| ① 判据 1 分离腿（R-5） | 默认档 `auto-approve` 下 `skill_load` 不弹应用内 `ToolApprovalDialog`，审计无 `skills.load:denied` | **未执行**（等待登录超时） | 需要「活动会话 + 芯片渲染」才能做「默认档读数自证」；`chip:false`、未登录态下 `settings-default-tier` 也不可读（`p103` 读 `settingsTier:false`） | 正面证据按工单引用 r19 `p790-c6-skillload.out` / `p794-c6-clickproof.out`，不重跑。产物层预检（`p921-skillload-policy.out`）：main bundle 内 `const SKILL_LOAD_TOOL = { … policy: "allow" }`（体内唯一 `policy: "allow"`），即「默认档 `policy:null` 不注入 ⇒ 工具自声明 `allow` 生效」这条期望钉在被测产物上。**不等于真机读数** |
| ② R-1 修复复验（芯片轴，改判 r19 `REPICK_SAME ASKED`） | full-access 推上去 `autoapprove≥1` → 用生产可达手段回收宿主槽位（`authSave` 换 user 再换回，走 `auth/account-changed`）→ **在芯片上**原地重选同档 → 必须重新静默 | **未执行**（等待登录超时） | 芯片需要 `activeSessionId`；未登录/无会话时 `[data-testid="auth-tier-chip"]` 不渲染（`p100` 全程 `chip:false`），芯片轴一步都走不了 | 被改判的旧读数在 `docs/test-evidence/1097-accept/p784-c5c2.out`（`PROBE_REPICK_SAME {"verdict":"ASKED"…}`，`02:53:40.640`）。修复是否在被测产物里已核：`p920-artifacts.out` `LOCK_RENDERER.sameValueShortCircuitCount: 0`（`sessionTiers.get(sessionId) === tier` 这行同值早退在渲染层 bundle 里 0 命中），且 `WRITE_SESSION_TIER_BODY` 打出的函数体尾部是无条件的 `pushExternalConfirmPolicy(resolveEffectiveTier(sessionId).tier);` ⇒ R-1 的「同值不再吞写」确在 25 轮落码后的产物中。回收链也在产物中确认接上（`LOCK_MAIN_BUNDLE_QUOTED`）：`ctx.on("auth/account-changed"` 2 处、`ctx.emit("auth/account-changed"` 1 处、`runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null);` 1 处（空白归一后）；`skills.autoapprove` 落行条件同样确认：`if (policy.policyOverride !== "allow") return api.invoke(...)` 之后才 `trace({ tool: "skills.autoapprove", confirmation: "allowed" })`。**但这些是产物层证据，r19 的 `REPICK_SAME ASKED` 仍是未重取的旧读数，芯片轴真机改判本轮没做到** |
| ③ R-3 过期腿 | 在工作台态下触发 `handleAuthExpired`（`signin`/`boot` 提前返回是设计内护栏） | **未执行** + 无可控触发手段（实测，非推断） | 生产链唯一入口是 401→`onUnauthorized`→`forgetSession(true)`→`expiredHandler`。`p130-c9-trigger-probe.out` 实测：页面直连身份 API 得 `401 {"code":1001,"message":"未登录"}`（常量假令牌），但窗口/桥面上没有任何钩子能触发这条链（`WINDOW_HOOKS.sf:[]`、`MODULE_REACH` 里 `configureApi/request/authService` 全 `undefined`，`BRIDGE_KEYS` 只有 `authClear` 这类被禁的入口）；拦截会把同 host 的 license 握手一起吃掉，实例会卡在 `view:"boot"`，而 `App.tsx:513` 对 `boot` 是设计内提前返回 ⇒ 触发了也测不到判据。本轮禁止真登出/`authClear`/服务端撤销，也禁止再试合成账号 | 替代取证（按工单指定）：源码锁④ + 锁①计数 3 + 单测绿。`p922-locksites.out` 把渲染层产物里 `resetAuthTierMemory` 的 4 处文本命中钉到所属函数：`#1` line 27251 声明、`#2` line 41564 在 `handleLogout` 体内、`#3` line 41578 在 `handleAuthExpired` 体内（**就是源码锁④要证的那处**，邻近 `closeStore(); resetMembershipNotice();`）、`#4` line 41626 紧随 `onAuthExpired(() => handlersRef.current.handleAuthExpired())` 注册之后 ⇒ 调用点 3 处，与镜像测试 `:69` 的「计数 3」锁一致。`vitest-r27-mirror.out` 1 文件 7 例全绿（含源码锁④与计数锁）；`vitest-r27-tiergroup.out` 档位测试群 5 文件 62 例全绿 |

三条腿合计：**通过 0 / 不通过 0 / 未执行 3**。本轮不构成对 R-5、R-1、R-3 的任何改判；r26 的「三条真机腿未执行」状态延续。

## 4. 零源码改动自证

- `git status --porcelain`：开跑前 368 行（`gitstatus-before.out`，md5 `50669e4abe02e6923f46e975f71fc0f0`）→ 收尾 369 行。
- 逐行差集：`added = ["?? docs/test-evidence/1097-accept-r27/"]`，`removed = []`。
- 其中 157 条 ` M` 是 25 轮落码遗留的未提交改动，**本轮前后计数一致**，本轮未触碰任何源码。
- 未 `git add`、未提交、未 `contract-snapshot --write`、未跑迁移；`docs/test-report.md`、`r19-verdict.md`、`r26-verdict.md` 均未改（本文件是新增证据目录内的唯一结论文件）。

## 5. 环境读数（before / after 两次逐字相同 + 收尾第三次）+ teardown 主动延后

`p902-verify27-before.out`（12:55:28）与 `p902-verify27-after.out`（13:18:52）逐字相同：

```
R27_ELECTRON=12100,12580,31252,30460
ELECTRON_TOTAL=4
PORTS_LISTENING=9333
UD_EXISTS=True
REALPROFILE=auth.bin bytes=1399 mtime=2026-12-09 17:13:34 sha256=8c613f8ddc4f87ed73bd7dd9f98af96aecbbddaba756dfcbe7ebb781157f816d
REALPROFILE=harness-audit.jsonl bytes=1881 mtime=2026-12-02 04:50:35 sha256=f4f1faf608c736edbb98ca31375f23240c6779aec027b49f0b1837ae9f318f3a
TEMPDIR=sf-accept-1097-r16 userdata=False / r19 False / r26 False / r27 True / r6 False / r8 False
```

- **本轮不执行 teardown**（红线：等不到登录要「保留实例、不要杀进程、不要删 userdata，下一条腿接着跑」）。`p900-teardown27.ps1` 已就位但未调用。
- 收尾第三次读数（`p902-verify27-final.out`）逐字确认实例仍在待命：`R27_ELECTRON=12100,12580,31252,30460`、`ELECTRON_TOTAL=4`、`PORTS_LISTENING=9333`、`UD_EXISTS=True`，真实 profile 两枚 sha256 与前两次一致。
- 真实账号 profile 未被触碰：`auth.bin` sha256 `8c613f8d…`、mtime `2026-12-09 17:13:34` 与 r26 基线一致；真实库审计 `harness-audit.jsonl` 停在 12-02。
- 凭据零命中自检：`p910-sanitize27.mjs` 五类探针（Bearer / JWT / `sk-` / access·refresh·id token 字段 / `token` 字段）入库前后均为 0，`RESIDUE=[]`、`ZERO_BYTE=[]`、`GIT_IGNORED=[]`。

## 6. 截图（5 枚，逐枚不同 md5）

区域裁图，无凭据、无会话正文（未登录态本就无正文；`msgs:0`）。

| 文件 | 区域 | 字节 | md5 |
|---|---|---|---|
| `shots/r27-wait-rail-loggedout.png` | `.rail`（292x732 → 320x760） | 40107 | `9b0c4966206e18f5fa9d28b80c031e9a` |
| `shots/r27-wait-composer-off.png` | `.composer-wrap`+`.composer`（1102x219） | 39827 | `87c079e777b57e22eb5ec1e7f55da9b2` |
| `shots/r27-wait-new-session-off.png` | `.new-session`（118x54） | 7965 | `90df3a432c9048448604edc00eec3826` |
| `shots/r27-wait-signin-entry.png` | `button.rail-signin`（274x83） | 9682 | `8b48c99bba34e25eca5f2cbdb8d17ea3` |
| `shots/r27-wait-rail-user-actions.png` | `.rail-user-action`（38x46） | 1255 | `129f7b1ebf43d91c01f8f8a2d47b9069` |

`MD5_DISTINCT {"files":5,"distinctMd5":5,"dupGroups":[]}` —— r26 的「3 枚同 md5」问题本轮未复现。
另：`r27-wait-sessions-empty.png` 未产出，原因是未登录态 DOM 里没有 `.ws-sessions/.session-list/.sidebar` 任何一个（`p930-shots.out` `INVENTORY` 全 0 命中），这本身就是「无会话面板」的读数。

## 7. 本轮举证失误自曝

1. **产物锁字面量假阴性**：`p920` 首版用源码里的单引号写法搜 bundle（`ctx.on('auth/account-changed'`、`runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null)`），得 0/0，看起来像「链没接上」。实际 esbuild 产物是双引号且 handler 体换行。已按 bundle 真实引号 + 空白归一重取为 2/1/1，两个版本都留在 `p920-artifacts.out`（`LOCK_MAIN` 与 `LOCK_MAIN_BUNDLE_QUOTED`）可对照。教训：产物层锁必须按产物写法搜。
2. **`railLogin` 探针选择器错**：`p102` 只在 `button.rail-user-action` 里找登录文案，而入口实际是 `button.rail-signin`（`.rail-user-action` 只有 `ComfyUI 设置`/`设置` 两枚）。12 行 `railLogin:false` 是假阴性；决定性字段 `hasSession` 不受影响，判定不变。已在 `p103` 用正确选择器重取（`signinButton:true`）。
3. **中途读 append-only 证据造成误判**：05:17:00 读 `p102-poll2.out` 只见 7 行且无 `DONE`，一度判为「异常终止」；实际是写盘竞态，终态 12 行 + `DONE`。读数要等进程退出后再取终值。
4. **工单指纹算法名照抄未复算**：`a432409f…` 被当作 md5 引用，复算后是 sha256 前缀（§1 已更正）。
5. **脱敏规则会毁掉指纹**：`p910` 的 `LONGHEX`（40+ 位 hex）规则会把 sha256/md5 打成 `<LONGHEX-REDACTED>`。已给 `p902/p920/p930/p931` 加豁免并入库后复核（`grep -c LONGHEX` = 0，指纹逐字保留）。凭据类文件（`out27/err27`）不豁免。
6. **`MD5_DISTINCT` 分母算错**：`p930` 把「未落盘文件」也计入 `files`，导致 `duplicates:true` 的假报警；`p931` 改为只统计已落盘文件。
7. **`waitIdle` 对新实例的假设**：r19 库直接 `statSync(AUD)`，而新 userdata 首次被审计事件前没有 `harness-audit.jsonl` ⇒ 会 ENOENT。跑腿前已加 `audSize()` 守卫（本轮未跑到那步，属修在前提里）。
8. **管道吞退出码（r26 遗留，本轮已改）**：`p102` 直接跑不接管道，退出码 2 可信；`p100` 当初接了 `tail`，其「exit 0」不可作证据。
9. **第一版把 3 处调用笼统写成「两处登出/切换路径 + 一处注册后」**，其中 `#3` 其实就在 `handleAuthExpired` 体内——正是源码锁④要证的那处，含糊不得。已用 `p922-locksites.mjs` 逐处取行号与邻近符号重取，§3 用的是重取结果。
10. **自检脚本自己的正则写法有缺陷**：`p946` 的扩展名交替把 `json` 放在 `jsonl` 之前，导致 `harness-audit.jsonl` 被截成 `harness-audit.json` 并混进 `MISSING` 假清单（长交替必须放前面）。§10 按实际语义逐条解释了 `MISSING`，但清单本身是这条缺陷的产物，不作证据用。

## 8. 下一条腿怎么接（实例已就位）

实例保留：PID 12100 / 端口 9333 / userdata 90 文件。登录后按序执行即可，脚本 md5 钉在此处：

| 腿 | 命令 | md5 |
|---|---|---|
| ① | `node p110-c1-autoapprove.mjs <PID>` | `4d3247125b1e326257f0bbf981e07fd1` |
| ② | `node p120-c5-repick-same.mjs <PID>` | `2a10ea3bf92487d1ecad244c76f5ae1f` |
| ③ | 无可控触发 ⇒ 维持「未执行 + 替代取证」，除非给出可控 401 手段 | `3dfc6da06dece00b7343d5e96c054d16` |
| 库 | `cdp.mjs` `5a11fcaf53f4dd6e4eb74aa7c3366e39`；`r19c5lib.mjs` `e5dac2cdee8b5f909a717d58e1a8771b`（含 `audSize()` 守卫）；`p910-sanitize27.mjs` `49cb85fac2cace2ae034f3b6dd4ab775`（含 hex 豁免）；`p902-verify27.ps1` `05889fecedaf5d572e4cdd7009e92156`；`p900-teardown27.ps1` `7f961805be3234db658af5404996731f`；`launch27.ps1` `37989c768e86bd38292a3c8daf8b5d1a` | 见 `p945-script-pins.out` |

两点前置提醒（需要 Leader/用户拍板，不自行扩大范围）：

- 这台新 userdata 是 `NO WORKSPACE` 空态，登录后腿①/腿② 需要先有工作区/会话；`p110`/`p120` 已含 `.new-session` 回落，但如果登录后仍需手工建工作区，请一并做完再叫我。
- 腿① 在默认档（`auto-approve`）下这条 run 会**真的出图并计费**，脚本在判据到手后会主动点停止收尾（`RUN_STOP … why:'判据已取到，主动收尾以免真实账号继续出图计费'`）；若不接受这笔真实账号成本，请在开跑前说明。

## 9. 残余未覆盖

- 判据 1 分离腿真机正证、R-1 芯片轴改判、R-3 过期腿：三条真机覆盖仍为 0，r26 的判定未被本轮推进。
- 芯片轴（`AuthTierMenu.tsx:89/:127`）与设置页轴（`UiSelect` → `utils.ts:35` 同值吞写）的**分离结论**目前只有 r26 的替代腿 + 源码/单测支撑，缺真机芯片读数。
- 本轮没有产生任何 `skills.load` / `skills.autoapprove` / `agents.run.settled` 审计读数（实例里 `harness-audit.jsonl` 不存在），因此「两档审计窗口计数」这一交付项为空，需下一轮补。

## 10. 报告与证据自检（逐字读数见 `p946-checklinks.out` / `p947-final-check.out`）

```
REFS 41
MISSING ["harness-audit.json","p790-c6-skillload.out","p794-c6-clickproof.out","p784-c5c2.out","test-report.md","r19-verdict.md","r26-verdict.md","r27-wait-sessions-empty.png"]
VERDICT_CRED_HITS []
OUT_CRED_HITS []
OUT_COUNT 21 SHOT_COUNT 5
GIT_NOW 369 ADDED ["?? docs/test-evidence/1097-accept-r27/"] REMOVED []
MODIFIED_COUNT 157
GIT_IGNORED [] ZERO_BYTE [] RESIDUE []
```

`MISSING` 逐条解释（都不是断链）：

- `p790-c6-skillload.out` / `p794-c6-clickproof.out` / `p784-c5c2.out`：按工单引用的 r19 证据，实体在 `docs/test-evidence/1097-accept/`，已核实存在（3456 B / 3482 B；`p784-c5c2.out` 即 `PROBE_REPICK_SAME {"verdict":"ASKED"}` 的出处）。
- `test-report.md` / `r19-verdict.md` / `r26-verdict.md`：红线点名「不得改」的文件，本结论只是引用它们，未写入。
- `r27-wait-sessions-empty.png`：明确记录为「未产出」（未登录态没有会话面板 DOM），不是丢失。
- `harness-audit.json`：是 `harness-audit.jsonl` 被正则截断的显示名，实体属于实例目录而非证据目录。

