# 1097 第 26 轮验收 · 补测三条真机腿（判据 1 分离腿 / R-1 修复复验 / R-3 过期腿）

- 被测对象：HEAD `09b7f8c`（未 `git add`、未 commit）+ 第 25 轮落码的工作树；产物为本轮 `npm run build -w @soforge/desktop` 重建结果。
- 取证实例：仓外空临时实例 `C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r26/userdata`（显式 `--user-data-dir`），CDP 端口 9333，MCP 端点随实例变更（读数只记 host 与 `tokenLen`）。
- 本轮仓内写入：仅 `docs/test-evidence/1097-accept-r26/`（untracked）。源码/文档零改动 —— 在 `apps packages host ui core scripts gates` 七个目录下，今日 mtime 的文件共 49 个，最晚为 11:56:08（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`），早于我本轮第一次构建（主包 mtime 11:57:07）与第一次写盘（12:05），故属第 25 轮落码遗留；`docs/test-report.md` 的 mtime 为 09:17:38，本轮未动。
- 未动：`docs/test-report.md`、`docs/test-evidence/1097-accept/r19-verdict.md`、`gates/mcp-tools.snapshot.json`（未 `--write`）。未跑迁移。未调真登出 / `authClear` / 服务端撤销。

## 1. 结论（判定）

**本轮无法给出「三条真机腿通过」的结论。** 三条腿的真机面全部**未执行**，阻塞原因是同一个且已实测确认：**取证实例没有可用登录态，而芯片（`auth-tier-chip`）只在有活动会话时渲染**。

本轮唯一跑通的真机腿是**设置轴替代腿**（运行期默认层，与芯片共用同一个 `pushExternalConfirmPolicy` 出口），它把 R-1 缺陷类在设置轴上完整复现，并用「两跳对照」把病灶从「出口坏了」分流到「组件层同值短路」——**这同时是一枚新的缺陷候选，须走 Leader 裁决**。

| # | 腿 | 判定 | 一句话依据 |
|---|---|---|---|
| 1 | 判据 1 分离腿（R-5：`skill_load` 声明 `policy:'allow'` ⇒ 不问） | **未执行（真机）** | 无活动会话 ⇒ 无法发 prompt；替代取证=单元级 6 例绿 + 产物锁 + r19 `p790`/`p794` 引用 |
| 2 | R-1 修复复验（芯片原地重选同一档 ⇒ 重新静默） | **未执行（真机·芯片轴）**；设置轴替代腿**已测**，读数为 `repickSameRestores:false` + `twoHopRestores:true` | 同值早退的**撤除**已被三层证据确立（bundle 计数 0 / 函数体直读 / 单元效力例 + 用户回退探针）；但「芯片原地重选」这个动作本轮不可达 |
| 3 | R-3 过期腿（令牌过期后外部链回到逐次确认、芯片不再显示高危档） | **未执行（真机）** | 无可控过期触发：真 401/`code 1001` 链需要真账号，本轮无凭据且禁真登出；替身身份链在装载档位即被拒（实测，非推断）。替代取证=源码锁④ + 锁① 计数 + 效力例，全绿 |

## 2. 新产物指纹表（含与 Leader 前提不符的实测项）

| 面 | 路径 / 名称 | 字节 | 指纹 | 与基线 |
|---|---|---|---|---|
| 主进程包 | `apps/desktop/out/main/index.js` | 1051339 | sha256 `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401` | **与 `6d28e356…` 相同**（见下方更正） |
| 渲染层包 | `apps/desktop/out/renderer/assets/index-DLee52Xi.js` | 2274670 | sha256 `a432409fa5676b3f37b0fe261324add8a48bae7712cf9c836243cc105defecd5` | 名称已变（r19 为 `index-BM3L46WD.js`）⇒ **变了** |
| 源·档位 prefs | `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | — | md5 `ca93441b494f47edacfa3df1184fce63` | 与第 25 轮落库指纹一致 |
| 源·App | `apps/desktop/src/renderer/src/App.tsx` | — | md5 `2d037efdf501b97715d76909be3552f9` | 一致 |
| 新测 | `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` | — | md5 `8d658d4e69cbcfa4f461d3c189f29dac` | 一致 |
| 快照 | `gates/mcp-tools.snapshot.json` | 4651 | md5 `bb2c929bb723fc2744b7c7b6fe8635fd`；mtime 2026-12-09 18:03:27；`git status gates/` 干净 | 未动 |

**须更正 Leader 的一条前提**：本轮要求「核**新指纹**（应与 `6d28e356…` 不同）」——实测**主进程包 sha256 与 `6d28e356…` 逐字相同**。原因不是「没重建」（主包 mtime 已是本轮 11:57 / 复核时再次重建仍为同一哈希），而是第 25 轮只改渲染层源文件（`App.tsx` / `auth-tier-prefs.ts` / 新测），主进程源码未动 ⇒ 主包字节不变。**「变了」的那一枚是渲染层**（文件名与内容都变）。可复现性另测：本轮内共跑 3 次 build，`BUILD_EXIT=0`，主包/渲染包哈希三次逐字相同（`p950-build-recheck.out`）。

### 产物层装配锁（要求 ②）

| 锁 | 读数 | 取法 |
|---|---|---|
| 主包含 `setExternalConfirmPolicy(null)` | 1 处（另有 `externalDecoratorLine` 2、`autoapprove` 审计 1、`confirm:set-external-policy` 通道 1、`mcp:` 前缀 3） | `p900-fingerprint.mjs` → `LOCK_MAIN` |
| 渲染层含 `resetAuthTierMemory` | 4 处引用；三处调用点直读：`:41564` `closeStore(); ⏎ resetMembershipNotice(); ⏎ resetAuthTierMemory();`、`:41578` 同形 + `setWorkspaceLabel("")`、`:41626` 挂载 effect 内 `onAuthExpired(...); resetAuthTierMemory()` | `LOCK_RENDERER_WRITE` / `CALLSITE` |
| 渲染层**不再含**会话轴同值短路 | **代理证据（原串拿不到，方法如下）**：对 bundle 全文计数 `sessionTiers.get(sessionId) === tier` ⇒ **0 次**；再把 `writeSessionTier` 函数体整段抽出直读，末句无条件 `pushExternalConfirmPolicy(resolveEffectiveTier(sessionId).tier)` | `LOCK_RENDERER_ShortCircuit.sameValueReturnShape:[]` + `p950` 的 `SHORT_CIRCUIT_IN_BUNDLE_COUNT=0` |

⚠️ 更正一枚我自己的假信号：`p900` 里 `SRC_PREFS.earlyReturnTextPresent:1` 是**注释命中**——该串在源文件里只出现 1 次，位置是 `auth-tier-prefs.ts:101` 的说明文字「这里曾有 `if (sessionTiers.get(sessionId) === tier) return` 的同值早退，已撤」，不是代码。产物层计数为 0 才是有效读数。〔2026-12-10 第 33 轮 · 同步批复算〕本条**源码层仍成立**（`grep -rn 'sessionTiers\.get(sessionId) === tier' apps/desktop/src apps/desktop/tests host packages` → 1 处命中，就是 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:101` 那条注释）；两点限定：`:101` 行位未漂但同函数 `:102` 已被落码批追加 `storeSessionTier()`，且本条依赖的「产物层计数 0」那批读数的靶文件 `index-DLee52Xi.js` 已退场（现树入口 `index-CgSwn3La.js`），产物层等式**本批未复跑**——详见 `docs/test-evidence/1097-accept/r19-verdict.md:185` 的同批注。

## 3. 阻塞链（为什么三条真机腿不可达）——全部为实测读数

| 步骤 | 命令 / 脚本 | 读数 |
|---|---|---|
| 实例起来后是否登录 | `p904-signin-shape.mjs` → `AUTHLOAD` | `{"hasSession":false,"persisted":false,"userId":null}`；界面 rail 文案为「登录 登录后可同步会话并使用生成」 |
| 芯片是否存在 | `p912` / `p922` → `ENV` / `BACK` | `{"view":"workspace","rows":0,"chip":false}`（回退后仍 `chip:false`）⇒ 会话行数 0、无活动会话 ⇒ `WorkspaceComposer.tsx:1198` 的 `authTierSessionId ? <AuthTierChip/> : null` 不渲染 |
| 合成账号能否造出会话 | `p906-synthlogin.mjs` | `authSave(synth,true)` 返回 `{"ok":true,"persisted":true}`；重载后 `{"view":"boot","rows":0,"chip":null,"newSession":false,"textarea":false}`；MCP `initialize`/`tools/list` 均 **401 Unauthorized**；`NEW_SESSION {"ok":false,"why":"no-new-session"}` |
| 身份替身链本身是否可用 | `p902-intercept.mjs`（Chromium `--host-resolver-rules="MAP api.krado.cn 127.0.0.1:4430"` + 自签证书 + mock） | 第三轮 `{"profile":{"status":200,"code":0,"nickname":"r26-mock"},"refresh":{"status":200,"code":0}}` ⇒ 拦截与 CORS 已打通；但装载档位仍 401（`workbench-license.ts:309-320` 的握手用设备 key + 固定公钥，合成账号无法满足） |
| 结论 | — | 「无凭据 ⇒ 无会话 ⇒ 无芯片」这条链每一环都有读数；三条真机腿需要芯片或真过期触发，故**未执行**而非「推断不可达」 |

## 4. 设置轴替代腿（本轮唯一真机读数）+ 机理分流

脚本 `p912-samevalue.mjs`（首轮）与 `p922-shots.mjs`（补强：截图 + 两跳对照），实例 PID 31900，端点 `http://127.0.0.1:53178`，`tokenLen:43`（令牌值从未入日志）。控件路径：设置 → 智能体管理 → 「默认授权档位」`UiSelect`（`SettingsAuthTierSection.tsx:56-65` → `commit()` → `writeRuntimeDefaultTier()` → 同一个 `pushExternalConfirmPolicy`）。

| 步 | 动作 | 读数（`p922`） |
|---|---|---|
| P1 | 选「完全访问」后探针 | `verdict:"SILENT"`，`autoapprove:1`，行 `mcp:legacy-mcp-client/skills.autoapprove/conf=allowed`，`keys` 全在 8 键集内（`unknown:[]`） |
| — | 直写桥面回收宿主位（**非生产触发**，见限定 ③） | `ARM_NULL {"ok":true,"returns":"{\"ok\":true,\"data\":null}"}`；界面读数不动：`selectedText:"完全访问"`、`resetDisabled:false` |
| P2 | 回收后探针 | `verdict:"NEITHER"`，`autoapprove:0` ⇒ 免应答确实丢了 |
| P3 | **不改档位、原地重选「完全访问」** | `REPICK_SAME {"ok":true,"selected":"完全访问"}`；探针 `autoapprove:0` ⇒ **未恢复** |
| P4（对照） | 两跳：先「每次询问」再「完全访问」 | `HOP1 {"selected":"每次询问"}` → `HOP2 {"selected":"完全访问"}`；探针 `verdict:"SILENT"`，`autoapprove:1` ⇒ **恢复** |
| VERDICT | — | `{"faSilent":true,"reclaimLost":true,"repickSameRestores":false,"twoHopRestores":true,"split":"出口活、同值写被吞（组件层）"}` |
| 复位 | 「恢复内置默认」 | `RESET {"ok":true,"wasDisabled":false}` → `STATE_RESET selectedText:"自动审批" resetDisabled:true`；P4 后 `autoapprove:0` |
| 审计总量 | 该实例 `harness-audit.jsonl` | `{"n":13,"tally":{"legacy-mcp-client/skills.invoke/conf=null/st=null":10,"mcp:legacy-mcp-client/skills.autoapprove/conf=allowed/st=null":3}}` |

**分流结论（有读数、有源码）**：出口 `pushExternalConfirmPolicy`（`auth-tier-prefs.ts:83-91`）本身没坏——两跳能恢复；坏的是「同值那一写」根本不发：`ui/react-ui/src/utils.ts:35` `if (Object.is(previousValue, resolvedValue)) return;` 在受控态下吞掉同值写 ⇒ `UiSelect` 的 `onChange`（`UiSelect.tsx:142-153`）不触发 ⇒ `SettingsAuthTierSection.tsx:62-64` 的 `commit()` 不被调用 ⇒ `writeRuntimeDefaultTier`/`pushExternalConfirmPolicy` 一步都不走。

**芯片轴不受这条影响（源码直读，非推断）**：`AuthTierMenu.tsx:81-90` 的行是普通 `<button>`，无 `disabled`、无同值守卫；`pick()` 只在 `needsConfirm` 时早退，`confirm-ok`（`:125-128`）无条件 `state.select(row.id)` ⇒ `AuthTierChip.tsx:58-63` 每次都调 `writeSessionTier`。所以第 25 轮撤掉的同值早退在芯片轴上仍是有效修复面，只是**芯片轴真机复验本轮不可达**。

### 三条限定（不得当成已通过的理由）

1. **判据只覆盖确认/策略判定层**：所有探针的 `settled.payload` 都是 `{"error":{"code":"not_authenticated",…}}` —— 外部链在鉴权门就被拒，`skills.invoke` 从未真正跑起来。区分 SILENT/非 SILENT 靠的是 `skills.autoapprove` 审计行是否落（策略层的直接产物），不是端到端出图。
2. **P0 基线不是 ASKED**：未登录态下不会弹原生 `#32770`（`dialog:false`），故 P0/P2/P3 的 `NEITHER` 含义是「既无 autoapprove 行也无原生弹窗」，本轮不能用「弹了原生框」作为逐次确认的正证据。
3. **宿主位回收是直写桥面制造的**：生产路径的回收腿（登出 / 令牌过期 / 会话收敛）都会连带清或重推渲染层内存（`resetAuthTierMemory()` / `pruneSessionTiers()`），因此「界面仍显示完全访问而宿主位已丢」这个窗口在纯生产路径下是否可达，本轮**未验证**。P3 读数 indict 的是组件层同值短路这一事实，不直接等于线上可复现的用户困境——是否算缺陷、算哪一级，请 Leader 裁。

## 5. 替代取证清单（未执行腿的次优证据）

| 腿 | 替代证据 | 读数 |
|---|---|---|
| 判据 1 分离腿 | `host/tests/main/agent-load-skill-tier.test.ts`（6 例，含 `:159`「allow 档与缺省档都不问自走（SKILL_LOAD_TOOL 声明值仍是 allow）」、`:133`「ask 档经网关装载弹一次确认…审计记 allowed」、`:123`「缺省 ⇒ 档位两枚键都不存在（零注入）」） | `✓ node ../../host/tests/main/agent-load-skill-tier.test.ts (6 tests) 27ms`（绿，见 `vitest-desktop.out`；该件原名 `vitest-desktop.log`，2026-12-10 第 24 轮文档批因 `.gitignore` 的 `*.log` 让证据对 git 隐身而统一改名 `.out`，字节与 md5 未变） |
| 判据 1 分离腿 | r19 真机读数引用（Leader 口径：引用不重跑） | `docs/test-evidence/1097-accept/p790-c6-skillload.out`、`p794-c6-clickproof.mjs` |
| 判据 1 声明面 | `packages/harness-tool/src/skills/skill-load.ts:28` `policy: 'allow'` | 直读确认在位 |
| R-1 修复复验 | 同值早退撤除的三层证据 | bundle 计数 0（§2）+ `writeSessionTier` 函数体直读 + `auth-tier-host-mirror-reset.test.ts:138-146` R-1 效力例绿 |
| R-1 修复复验 | 用户亲自重跑的回退探针 | 1 failed \| 6 passed（Leader 转述，本轮未重跑；本文件 `:38` 已登记该探针口径） |
| R-3 过期腿 | 源码锁④ `:164-175`：`handleAuthExpired()` 体内含 `closeStore()`、`resetMembershipNotice(); resetAuthTierMemory()`、视图守卫 `if (viewRef.current === 'signin' || viewRef.current === 'boot') return`；锁① `:69` 全文件 `resetAuthTierMemory()` 计数 = 3 | 7 例全绿：`✓ node tests/renderer/auth-tier-host-mirror-reset.test.ts (7 tests) 8ms` |
| R-3 过期腿 | 生产触发面唯一路径的源码定位（说明为何「拿不到可控触发」） | `core/api/request.ts:200-210` 401+`code 1001` → `config.onUnauthorized` → `runtime/services/auth.ts:102-106` → `App.tsx:512 handleAuthExpired()`；`forgetSession` 单独不触发 handler。本轮无凭据 ⇒ 无法造出真 401/1001；替身身份链在装载档位被 401 挡住（§3 实测） |

## 6. 环保险命令与退出码

| 命令 | 退出码 | 读数 | 与基线 |
|---|---|---|---|
| `npm run build -w @soforge/desktop` | 0 | 主包/渲染包哈希三次可复现（§2、`p950-build-recheck.out`） | 渲染包名变更符合预期 |
| `npm run test -w @soforge/desktop`（vitest，含 `host/tests`） | 0 | `Test Files 116 passed (116)` / `Tests 1039 passed (1039)` | 与 116/1039 一致 |
| `npm run test`（仓根，两段相加） | 0 | `116 + 9 = 125` 文件、`1039 + 73 = 1112` 例，`FAIL/failed` 计数 0 | 与 125/1112 一致 |
| `npm run check:docs` | 0 | 「共 2100 条 路径:行 / 符号:行 引用」；「强断言 969 条 / 弱断言 720」；词表门禁 C-09a 键集 8 == manifest 8、词条槽 158；包边界检查通过 | 与 2100 / 强 969 / 弱 720 一致 |
| `node scripts/contract-snapshot.mjs --check` | 0 | 「MCP 契约快照一致（4 个工具，tools sha256 `4bff648958c6…`；skills.list 字段 11 个，sha256 `5e6eb34f8caa…`）」；未用 `--write`；快照 md5 仍 `bb2c929b…` | 未动 |

**闸门覆盖面的说明**：本判定文件落盘后又复跑一次 `npm run check:docs` ⇒ 仍 `EXIT 0`、仍「共 2100 条」。但闸门扫描集是固定的 14 份文档，**不含 `docs/test-evidence/1097-accept-r26/*`**，所以本文里的 `path:line` 引用不受闸门保护，全部手工复核过（`ui/react-ui/src/utils.ts:35`、`UiSelect.tsx:142-153`、`SettingsAuthTierSection.tsx:56-65`、`AuthTierMenu.tsx:81-90`/`:125-128`、`AuthTierChip.tsx:57-63`（`select()` 体内 `:58` 无条件 `writeSessionTier`）、`WorkspaceComposer.tsx:1198`、`skill-load.ts:28`、`core/api/request.ts:200-210`、`runtime/services/auth.ts:102`、`App.tsx:512`、`workbench-license.ts:309`、`apps/desktop/vitest.config.ts:8`、`auth-tier-host-mirror-reset.test.ts:138-146`/`:164-175`、`agent-load-skill-tier.test.ts:123`/`:133`/`:159`）。

## 7. 证据文件清单与零字节 / 脱敏检查

`docs/test-evidence/1097-accept-r26/`（全部 untracked，本轮仓内唯一新增）：

| 文件 | 字节 | 内容 |
|---|---|---|
| `p900-fingerprint.out` | 2239 | 产物/源指纹 + 装配锁 + 调用点直读 |
| `p902-intercept.out` | 614 | 身份替身拦截三轮读数（401 → Failed to fetch → 200/code=0） |
| `p904-signin-shape.out` | 868 | 未登录态形状与 `authLoad` 读数 |
| `p906-synthlogin.out` | 772 | 合成账号链：`authSave` 成功但重载卡 `boot`、MCP 401 |
| `p912-samevalue.out` | 8010 | 设置轴替代腿首轮（P0–P4 + VERDICT + 审计总量） |
| `p922-shots.out` | 6211 | 替代腿补强：同值重选 + 两跳对照分流 + 截图路径 |
| `p950-build-recheck.out` | 1032 | 自跑 build 的 `BUILD_EXIT=0`、哈希可复现、bundle 短路形制计数 0、快照 md5、HEAD |
| `p942-verify.out` | 533 | 环境复位独立复核原文（本轮跑两次，读数逐字相同） |
| `vitest-desktop.out` / `vitest-root.out` | 26528 / 32696 | 两套测试全绿原文（原名 `.log`，第 24 轮文档批改名 `.out`，md5 分别 `139bb53c02bd6d6b0788f16fffbc0a8a` / `80fe154b53756a95975c2cefe688c160`，改名前后逐字节相同） |
| `checkdocs-r26.out` / `snapshot-r26.out` / `mock.out` | 33985 / 127 / 1209 | 文档闸门、契约快照 check、mock 服务访问行（同上改名，md5 `12911c836972d91891fedb646468910e` / `5ba28b8ab0d99d76f0aca4a658f4d79f` / `5650a54daeace07a34b367d140fc141d`；改名前这五枚命中 `.gitignore:49` 的 `*.log`，对 `git status` 隐身） |
| `shots/r26-settings-fa.png` | 34850 | 设置区裁片：下拉=完全访问、生效徽章=完全访问（md5 `a11dff22…`） |
| `shots/r26-settings-after-reclaim.png` | 35273 | 宿主位回收后同区裁片（md5 `775507bf…`） |
| `shots/r26-settings-repick-same.png` | 35273 | 原地同值重选后（md5 `775507bf…`） |
| `shots/r26-settings-twohop.png` | 35273 | 两跳后（md5 `775507bf…`） |

- **零字节检查（目录定稿后复跑）**：`find docs/test-evidence/1097-accept-r26 -type f -size 0` ⇒ **0 条**；目录共 18 个文件（13 份读数/日志 + 4 张截图 + 本判定文件），截图 4 张。
- **凭据残留复扫**：对全目录做 `Bearer <t>` / JWT 三段式 / `sk-…` 的独立 grep ⇒ **0 命中**。
- **脱敏**：`p930-sanitize.mjs` 对 `Bearer <t>` / `"(access|refresh|id)[-_]?token":"…"` / JWT 三段式 / `sk-…` / 40 位以上 hex 做替换并自检；结果 `RESIDUE=[]`，且**每个文件替换前后字节数相同**（`outBytes == srcBytes`）⇒ 本轮日志本来就未含凭据，脱敏是空操作。
- **豁免登记（不静默）**：长 hex 规则对 `p900-fingerprint.out`、`p950-build-recheck.out` 两枚豁免——它们的 64/32 位哈希就是本轮交付项本身；这两份文件只含构建产物/源文件/快照哈希，无凭据面。
- **截图局限（须说明）**：`after-reclaim`、`repick-same`、`twohop` 三张 PNG **字节完全相同**（md5 同为 `775507bf…`）——截图只能钉「界面态一直是完全访问」，宿主位差异全靠审计行。不要把这三张当成三种状态的视觉证据。截图为区域裁片（`box x292 y520 w1020 h170`），不含会话正文与账号信息。

## 8. 环境复位复核读数（独立脚本，不用 teardown 脚本的自述）

`p940-teardown.ps1` 只杀命令行含 `sf-accept-1097-r26` 的 `electron.exe`：`MATCHED=4`（主 31900 + gpu 26996 + network utility 35216 + renderer 23744，命令行均带本实例 `--user-data-dir`），逐条打印后 `Stop-Process`。随后 `rm -rf userdata` ⇒ `RM_EXIT=0`。

`p942-verify.ps1` 独立复核：

| 项 | 读数 |
|---|---|
| Electron 残留 | `ELECTRON_TOTAL=0` |
| 端口 | `PORTS_LISTENING=none`（9333 / 4430 / 53178 全关） |
| 取证实例目录 | `UD_EXISTS=False` |
| 命令行仍匹配该目录的进程 | `R26_PROCS=` 只有 4 个 `bash.exe`（是我自己执行 `cd …/sf-accept-1097-r26 && rm -rf …` 的 shell 命令行命中，属 needle 匹配的自指假阳性，非应用进程） |
| 用户真实档案凭据 | `%APPDATA%/SoForge Harness/auth.bin` bytes=1399 mtime=2026-12-09 17:13:34 sha256=`8c613f8ddc4f87ed73bd7dd9f98af96aecbbddaba756dfcbe7ebb781157f816d` —— **与 teardown 前读数逐字相同**（本轮没碰过用户凭据） |
| 真实档案审计 | `harness-audit.jsonl` bytes=1881 mtime=2026-12-02 04:50:35 sha256=`f4f1faf6…` —— 相同 |
| 历轮残留凭据面 | `%TEMP%` 下 `sf-accept-1097-{r6,r8,r16,r19,r26}` 均 `userdata=no`（目录内文件数 114–312 不等，但都不含 userdata 子树）；对这些目录 `userdata` 路径做的 `*auth*`/`*token*` 文件名匹配为空 ⇒ 目录不存在，故命中必为空。真实档案面已由上两行的哈希证明未被本轮触碰；**更广的「全盘凭据为零」我没有测，不作声明** |

## 9. 本轮我自己的举证失误（照旧自曝）

1. **忘 `await connect()`**：`p912` 首轮 `TypeError: Cannot read properties of undefined (reading 'send')`。
2. **sed 打补丁把模板内插拆坏**：`${JSON.stringify(rx)}` 被写成裸 `rx` ⇒ `ReferenceError: rx is not defined`。教训：改 `js(\`…\`)` 里的正则参数必须用 Edit 而不是 sed。
3. **`createHash` 从 `node:fs` 导入**（应 `node:crypto`）⇒ `p950` 首轮 SyntaxError。
4. **`execFileSync('npm.cmd', …)` 不带 `shell:true`** ⇒ `BUILD_EXIT=null`。若我照原样入库，就是把「没跑成」当成「跑过」；已改 `shell:true` 重跑取到 0。
5. **`earlyReturnTextPresent:1` 是注释命中的假信号**（§2）：朴素 grep 把 `auth-tier-prefs.ts:101` 的说明文字当成代码。已用产物层计数 0 + 函数体直读更正，并把这条留在证据里而不是抹掉。〔2026-12-10 第 33 轮 · 同步批〕本条的**教训照旧有效**（源码层命中不等于代码命中），但更正手段的一半已失效：产物层那枚计数打的是 `index-DLee52Xi.js`，该产物不在现树（入口已是 `index-CgSwn3La.js`），本批只在源码层复算到同值；函数体直读也需更新——`:101` 之下那行（`:102`）现已含落盘写侧调用。
6. **行数口径不统一**：我用 `split('\n').length` 得 220 / 701，Leader 口径 219 / 700（尾换行差 1）。引用行数时须统一到同一口径。
7. **p912 里定义了 `SHOT` 常量却一次没用**：首轮若自述「有截图」即为不实；本轮补跑 `p922` 才真有 4 张，且其中 3 张字节相同、证明力低于读数（§7）。
8. **探针判据覆盖面一开始没讲清**：`settled.payload` 全是 `not_authenticated`，我这轮的 SILENT/非 SILENT 只覆盖策略判定层，不覆盖端到端出图（§4 限定 ①）。若不登记，就是把策略层绿灯当业务链绿灯。
9. **未登录态下 `NEITHER` 的语义**：不能拿「没弹原生框」当「没问」的反证，也不能拿它当 ASKED 的正证（§4 限定 ②）。
10. **替身身份链（mock + 自签证书 + `--host-resolver-rules`）搭在仓外 `%TEMP%`**，仓内无脚本留痕：好处是不污染仓库，代价是这条链不可复现入库。是否要把取证脚本入库，交 Leader 拍。
11. **宿主位回收用了非生产手段**（直写桥面 `null`）：它精确复现了 R-1 的**前提态**，但由此得到的 P3 读数不能直接声称「线上用户点同一档就会踩到」，生产可达性本轮未验证（§4 限定 ③）。

## 10. 交给 Leader 的待裁事项

1. **三条真机腿的收口方式**：要么给取证实例一次可用登录（或允许在受控实例内预置一份可用凭据，并明确本轮可以造会话），要么正式把这三轮真机腿改判为「以源码锁 + 单元效力例 + 设置轴替代」收口，并把「芯片轴真机复验」「R-3 真机过期」登记为残余未验证项。
2. **新缺陷候选（建议编号 API-Q-/D-）**：设置轴「原地重选同一档」不能重新授权宿主位，根因在共享件 `ui/react-ui/src/utils.ts:35` 的受控同值早退，不在 `auth-tier-prefs.ts`。修法选项（含「不修」）请 Leader 连 1090/1093 口径一起裁：① 在 `SettingsAuthTierSection.tsx` 的 `onChange` 之外补一条显式「重新授权」入口；② 让档位下拉绕开 `useControllableState` 的同值早退；③ 判定为纯生产路径下不可达、只登记残余。
3. **判据 1 分离腿的引用面**：r19 `p790`/`p794` 是否仍算有效引用（本轮未重跑，且新实例无凭据可跑）。
