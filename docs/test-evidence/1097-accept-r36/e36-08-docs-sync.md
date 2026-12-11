# e36-08 · 第 36 轮 ⑨ 文档同步批的落点与举证（2026-12-10）

- 仓库：`D:/code/github/soforge-space`；基线 HEAD `ffbad31`（第 36 轮同族锁加固批），本批基线未动、未提交、未推送。
- 工单范围：6 处当前态同步 + 2 个形制 nit + 三批代码入库后的指纹与提交口径同步。
- 硬约束执行式：受改既有行一律**同位等行改写**，新增内容一律**文末追加**，任何其他 hunk 形制即判失败。
- 复跑取证脚本：`node docs/test-evidence/1097-accept-r36/scripts/e36-08-docs-sync.mjs`（本件全部数字出自该脚本与两条门禁原始输出，非手工誊抄）。
- 同目录取证件：`e36-08-checkdocs-pre.out`（改前四闸原文）、`e36-08-checkdocs-post.out`（改后四闸原文）、`e36-08-fivepiece.out`（五件套闸单独原文）、`e36-08-displacement.out`（①～⑦ 全量举证输出）、`e36-08-weaknew.out`（本批新节的弱锚筛出结果，含复跑命令）。

## 1 改动面（9 份在册，8 份改 / 1 份未动）

| 文档 | 盘上 `wc -l` | HEAD `wc -l` | numstat 增/删 | hunk 形制 |
|---|---|---|---|---|
| `docs/test-report.md` | 1723 | 1625 | 102 / 4 | 同位等行 4 + 文末追加 1（`-1625,0 → +1626,98`） |
| `docs/CONTRACTS.md` | 337 | 337 | 1 / 1 | 同位等行 1（第 330 行） |
| `docs/README.md` | 162 | 162 | 1 / 1 | 同位等行 1（第 156 行） |
| `docs/REQUIREMENTS.md` | 144 | 144 | 2 / 2 | 同位等行 2（第 127、139 行） |
| 1097 需求清单 | 202 | 201 | 2 / 1 | 同位等行 1（第 71 行）+ 文末追加 1 |
| 1097 实施方案 | 95 | 94 | 3 / 2 | 同位等行 2（第 6、51 行）+ 文末追加 1 |
| 1097 前端对接文档 | 92 | 91 | 2 / 1 | 同位等行 1（第 44 行）+ 文末追加 1 |
| 1097 方案验收 | 119 | 118 | 2 / 1 | 同位等行 1（第 105 行）+ 文末追加 1 |
| 1097 方案评估 | 95 | 95 | 无改动 | 0 枚（盘上字节数与 HEAD blob 同为 19809，逐字节未动） |

- 行数一律 `wc -l`（换行符计数）口径。`docs/test-report.md` 的 +98 全部落在文末新节，其余文件的 +1 全部落在各自修订行表末尾。
- `git status --porcelain` 本批只出现上述 8 个 `M` 条目 + 未跟踪目录 `docs/test-evidence/1097-accept-r36/`；`apps/ host/ core/ ui/ packages/` 生产与测试面条目数 **0**（脚本 ⑤ 段末行）。

## 2 零行位位移举证（脚本 ②③ 段，DRIFT=0）

② numstat × `-U0` 分类：9 份文件每枚 hunk 都被判为 `EQUAL`（起行相同且删=插）或 `APPEND`（删除计数 0 且起行等于基线行数），无 `DISPLACE`；「盘上行数 = HEAD 行数 + 净增」逐份 ✓。

③ 分段前缀 md5（去 CR 后取 md5 前 16 位，段界即受改行之外的未改区）：

| 文档 | 未改区段（行） | 盘上 = HEAD | 文末追加段 |
|---|---|---|---|
| `docs/test-report.md` | 1–1435 / 1437–1455 / 1457–1598 / 1600–1620 / 1622–1625 | `d154fcc227922f5e` / `b5c1dcc4cb7bf734` / `60b7859eaabbb251` / `b2eb4695d41fc3d1` / `e32c6ee9b6286e5e` 五段全同 | 1626–1723 共 98 行，段前 `93a4b9d3014ea8ea` |
| `docs/CONTRACTS.md` | 1–329 / 331–337 | `f14766c69e5b9093` / `d5590d67497d09ce` | — |
| `docs/README.md` | 1–155 / 157–162 | `b4152e301b196d67` / `966ab849cc186bcd` | — |
| `docs/REQUIREMENTS.md` | 1–126 / 128–138 / 140–144 | `d96d34115e849e0e` / `ef19b5293a6a8f32` / `68ccae21183f1033` | — |
| 1097 需求清单 | 1–70 / 72–201 | `00bdc82beee9b7b2` / `e2d136648a0c37ea` | 202–202 共 1 行，段前 `4b7c491b7eded3ee` |
| 1097 实施方案 | 1–5 / 7–50 / 52–94 | `5002837e001166c2` / `1aa9bb551d1ef0e5` / `c5595c4ac3c6bed2` | 95–95 共 1 行，段前 `994f9a8de87793c2` |
| 1097 前端对接文档 | 1–43 / 45–91 | `9300d4d755d43630` / `e101ae03a009de36` | 92–92 共 1 行，段前 `dbd84bbb83361dc9` |
| 1097 方案验收 | 1–104 / 106–118 | `14a380129d099fdf` / `33033718b94cdbae` | 119–119 共 1 行，段前 `8ff32d6b0b92423a` |

**结论**：受改行之外的所有区间与 `ffbad31` 逐字节同值 ⇒ 零行位位移成立。脚本 `DRIFT=0`。

④ 行尾普查（本批不引入混合行尾，也不得翻转既有制式）：九份在册文档**盘上与 HEAD blob 都是裸 LF、CRLF 计数 0**，逐份「制式同侧 ✓」。〔更正上一批的既有说法：本批实测面内「`docs/test-report.md` 是 LF、其余文档多为 CRLF」不成立，九份皆 LF；脚本仍保留去 CR 步骤只作防呆，不参与判定。〕

## 3 逐枚改动：原句 → 新句（等行改写 12 枚）

字数为该行字符数；全句以 `git diff ffbad31 -- <文件>` 为准。

1. `docs/test-report.md:1436`（2379 → 2708 字）：原句标题「回收面五腿 + 一处重镜像 = 已落码（第 29 轮起）」保留不覆写，行尾追加〔第 36 轮 · 文档同步批〕注，写现态：镜像推送面为 prefs 六枚 + WV **七枚**，并指明当前态事实源改挂 `docs/CONTRACTS.md:330` 与本文件末尾新节。工单第 3 项要求的「一处重镜像按实况写」落在此枚。
2. `docs/test-report.md:1456`（1940 → 2720 字）：第 35 轮那格「零源码改动 / 四枚代码件」的指纹注再度过期 ⇒ 追加〔第 36 轮 · 文档同步批〕注，逐枚写换代结果（prefs / host-mirror-reset 两枚换值、WorkspaceView 现值也已过期），并指向本件对照表。工单第 6 项「指纹同步」在此枚与 §5 表落地。
3. `docs/test-report.md:1599`（465 → 872 字）：第 35 轮 M-2 格「两处都紧贴同线的 `writeLastWorkspace`」→ 注内改记七枚 WV 指针写点，逐枚给行号与实际场景名（自动回落 effect、`loadSessions()`、`refreshAfterSync()`、`selectWorkspace()`、`handleAddWorkspace()`、**`reloadWorkspaceRecords()`**、`selectSession()`）；并复算 prefs 六枚推送点行号一字未漂、`:366` 仍是导出行。**「4 → 6 处」这一格标签是第 34 轮时点标题，未回写**，现态由注与本节承担。工单第 1 项 + nit 第 2 条落此枚。
4. `docs/test-report.md:1621`（490 → 926 字）：R1 行那三枚「现值」到本批又成时点值 ⇒ 追加限定注：prefs `9fd65e03…` → `7f337355e1ca5abb55796cc9afc061e9`（仍 369 行）、host-mirror-reset `6eddfd00…` → `141efa420204ac8da37f438c607b4f14`（仍 228 行）、WorkspaceView 的 `3508e401…` 也已过期（盘上 `124485688dea9fcbd7d7b93602b22990`／仍 3991 行）。
5. `docs/CONTRACTS.md:330`（4952 → 6420 字）：标题格「两处作用域指针写点重镜像」→「**七枚**作用域指针写点重镜像，第 36 轮 R-1 补全」；行尾追加〔第 36 轮 · R-1/N-4〕长注：七枚 WV 锚逐枚全路径、`WRITES` 名单与计数锁位置、r36 效力件（167 行 / 5 例）、装配锁改走代码面的口径与三形制残余、T-1/T-2 登记。**该格「现树 494 行 / 25 例 / 六个 describe」本批未变，按工单要求未顺手改数**（复算见 §5）。
6. `docs/README.md:156`（247 → 327 字）：入库口径补「第 36 轮三批另随 `4692bf0`／`45cfd4e`／`ffbad31` 入库，`main` 现领先 `origin/main` 10 个提交未推送」，产物句补「第 36 轮加固批实测该入口件逐字节同值、换代为 0」。〔工单给的锚是 `docs/README.md:139`，直读实测该句不含领先数口径，真身在第 156 行；按盘面下笔并在此点名更正。〕
7. `docs/REQUIREMENTS.md:127`（124 → 474 字）：补本轮三枚提交；原句「以上均未 push」经逐枚祖先判定**已不成立** ⇒ 就地写更正注：`640c9b4` 已在 `origin/main`，其余十枚未推，逐枚列哈希（判定输出见 §6）。
8. `docs/REQUIREMENTS.md:139`（170 → 242 字）：「已随 `d3605a4` 入库、未推 origin」→ 追加第 36 轮三枚与「`main` 领先 10 个提交」。
9. 1097 需求清单 `:71`（398 → 858 字）：B-09 行内追加〔第 36 轮 · 同步批〕现态注——镜像触发面由「prefs 六处 + WV 两处」改为「prefs 六处 + WV **七处**」，给七枚锚与 `WRITES` 锁位置，并写总账 13 枚能改宿主位。
10. 1097 实施方案 `:6`（1200 → 1382 字）：文档头状态行追加〔第 36 轮 · 同步批再刷新〕——三枚提交哈希与「10 个提交未推送」。
11. 1097 实施方案 `:51`（1884 → 2484 字）：I-08 行内追加七枚调用点现态注（含 `:2573` 的实际函数名 `reloadWorkspaceRecords()`、N-2 登记、prefs 侧行号未漂）。
12. 1097 前端对接文档 `:44`（804 → 1186 字）：FE-13 行追加七枚现态注，并明确**界面侧无新增可见态**（同一条镜像被多调点触发，不新增控件、文案或状态）；§9 文末另加台账行。

## 4 文末追加台账行与新节

- 1097 四份的修订行表各追加 1 行「第 36 轮 · 同步批」（`需求清单.md:202`、`实施方案.md:95`、`前端对接文档.md:92`、`方案验收.md:119`），实测逐行竖线单元格数 **3**（轮次 / 日期 / 改了什么），与各表既有行形制一致；内容只登记同步动作与「判定轴一字未动」。
- `方案验收.md` nit 第 1 条：第 105 行判定格里的第 35 轮收尾批长注已删（492 → 485 字），改为短指向句「…那条腿不升格（第 33 轮那句『工作树未提交』的现值与逐枚入库哈希属台账，见 §7 第 35 轮 · 收尾批行与第 36 轮 · 同步批行）」；长注内容吸收进文末追加的「第 36 轮 · 同步批」行。
- `docs/test-report.md:1628` 起新增一节「第 36 轮 · 镜像触发面补全与装配锁加固」，连同 1626–1627 两枚空行共 98 行（1626–1723），含十个小节：入库口径 / 镜像触发面现态总账 / 「七枚」是判据 / 装配锁改走代码面 / 评审结论与「登记不动码」清单 / 判定轴未动 / 门禁读数 / 产物面 / 六枚指纹 / ⑨ 文档同步落点（末节再以条目列出本批落点，含最后一行给出的改后闸门读数）。**只追加到文末，未在 1625 行之前插任何行**（②③ 段已证）。

## 5 六枚代码件指纹（本批只改文档 ⇒ 必须与台账新值同值）

| 代码件 | 盘上 md5 | `wc -l` | 台账期望 | 判定 |
|---|---|---|---|---|
| `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | `7f337355e1ca5abb55796cc9afc061e9` | 369 | 同 | ✓ |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` | `124485688dea9fcbd7d7b93602b22990` | 3991 | 同 | ✓ |
| `apps/desktop/tests/renderer/auth-tier-storage.test.ts` | `7924ad5a355f717917b0a21230152fd8` | 494 | 同 | ✓ |
| `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` | `141efa420204ac8da37f438c607b4f14` | 228 | 同 | ✓ |
| `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx` | `a5021bbb49e2be71432eaf323c050596` | 707 | 同 | ✓ |
| `apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts` | `1fe3efc247f7dc63d4ade0515d1e7df5` | 167 | 同 | ✓ |

`auth-tier-storage.test.ts` 仍 494 行 / 25 例 / 六个 describe 的 CONTRACTS 口径未变，故 §3 第 5 枚只改触发面计数、不动那三个数。

## 6 「领先 10 未推」的逐枚祖先判定

`git merge-base --is-ancestor <c> origin/main`：`640c9b4` ⇒ 已在 origin；`5529523`、`1813f47`、`39fdc9a`、`47f488c`、`12018f4`、`f1e4103`、`d3605a4`、`4692bf0`、`45cfd4e`、`ffbad31` ⇒ 未推。`git rev-list --count origin/main..main` = **10**；`git status -sb` 首行 `## main...origin/main [ahead 10]`。三判据同值，脚本 ⑦ 段据此判定通过。

## 7 门禁读数（改前 / 改后）

`npm run check:docs` 四串闸（`check-five-piece` → `check-doc-refs` → `check-package-boundaries` → `check-agent-keywords`）：

| 读数项 | 改前 `e36-08-checkdocs-pre.out` | 改后 `e36-08-checkdocs-post.out` | 差 |
|---|---|---|---|
| EXIT | 0 | 0 | — |
| 引用总条数 | 2215 | 2243 | +28 |
| 强断言 | 1047 | **1071** | **+24** |
| 弱断言 | 757 | 761 | +4 |
| 弱占比 | 42.0% | **41.5%**（上限 45%） | −0.5pt |
| 含豁免口径 | (弱+豁免) 1103/2150 = 51.3% | 1107/2178 = 50.8% | −0.5pt |
| 死路径 | 65（逐条点名豁免 65、判失败 0） | 65（同） | 0 |
| 简写锚 | 0 条 | 0 条 | 0 |
| 判定集外行锚 | 31（basename 写法 3 处） | 31（同） | 0 |
| 符号只在注释里 / 尾缀歧义 / 符号不在候选文件内 | 8 / 3 / 128 | 8 / 3 / 128 | 0（本批新写锚未落入任何降级桶） |
| 包边界 / 词表闸 | 通过（含「刀」待观察 1 条） | 逐字同值 | 0 |
| 五件套闸 | 通过：26 个需求目录 × 5 份 | 通过：同值（单独跑 `e36-08-fivepiece.out`，EXIT=0） | 0 |

新写锚一律走「全路径 FILE_REF + ≤12 字符邻近行内代码符号」形制，故弱占比在本批 +28 条引用下**不升反降**。本批新节内另有 4 条弱锚是**刻意**的次级行号（`docs/test-report.md:1672` 一枚、`:1719` 三枚，形如 `` `:2573` ``／`` `:139` ``／`` `:156` ``，靠同行路径上下文定位、无符号名，筛出结果与复跑命令在 `e36-08-weaknew.out`）——它们不进死路径与简写锚桶，也不判失败。历史台账行仍按既定口径写无反引号散文注，不新增可解析引用。

〔卫生注〕改前/改后两份闸门原文**字节数恰好都是 33986**（数字位数增减相互抵消），但 md5 不同（`aa4a4e5e…` / `8f8206cd…`）且「统计：强断言」行 `diff` 有实差 ⇒ 不是同件复制；复核时请按内容比，别按字节数判同。

**闸门首跑曾 EXIT=1（3 项不符，全由本批新写锚造成），逐枚纠正后复跑 EXIT=0**：

1. `docs/test-report.md:1646` 裸 `` `:2573` `` 无同行路径上下文 ⇒ 判「无法定位文件」；改法：去反引号，写作散文「WV 的 :2573」。
2. `docs/test-report.md:1670` 同一枚裸 `:2573` 被同行 `docs/test-evidence/1097-accept-r36/r36-review.md`（171 行）抢作上下文 ⇒ 超界；同法改散文。
3. `docs/test-report.md:1674` 与 `docs/CONTRACTS.md:330` 的 T-2 锚写作 `WorkspaceView.tsx:1375` + `resetWorkspaceState`——直读实测该函数声明在 **:1373**，`:1375` 行实为 `setActiveWorkspaceId(null)`；改法：锚改 :1373，setter 位置写作散文「:1375 那枚」。两处同批更正。

另有一枚**判过但降级**的新锚，用 `DOC_REFS_DEBUG=1 node scripts/check-doc-refs.mjs` 逐条筛出后已改强：`docs/test-report.md` 第 1637 行原写 `…auth-tier-prefs.ts:364`，闸门的「紧邻符号」按 ≤12 字符窗口取到前一句 storage 锚的 `read`（间隔 6 字）⇒ 判「符号不在候选文件内」降为弱。改法：写作区间锚 `…auth-tier-prefs.ts:363-366` 并在 3 字内配 `syncAuthTierMirror`（该符号在 :366 是可执行代码），复跑后强断言 1070 → **1071**、「符号不在候选文件内」回到 128（与基线同值）。筛后本批新节内剩余弱锚即上文那 4 条刻意的次级行号。

## 8 新写行锚的行内符号复算（脚本 ⑥ 段，20 枚全 ✓）

`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 的 :824 / :1452 / :1565 / :2443 / :2475 / :2573 / :2639 逐枚含 `syncAuthTierMirror`；:1373 含 `resetWorkspaceState`；:280 含 `useLive`。`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` 的 :104 / :137 / :145 / :152 / :341 / :367 逐枚含 `pushExternalConfirmPolicy`，:366 含 `syncAuthTierMirror`。`core/application/workspace-service.ts:90` 含 `this.persist`。`apps/desktop/src/renderer/src/runtime/account.ts:104` 含 `WorkspaceService`。`apps/desktop/tests/renderer/auth-tier-storage.test.ts:379` 含 `WRITES`、:381 含 `writeLastWorkspace`。

## 9 对工单的偏离与更正（三条，均已就地写入文档）

1. `docs/README.md:139` → 实测真身在 `:156`（工单锚指向的是另一句零位移说明）。
2. `docs/REQUIREMENTS.md:127` 原句「以上均未 push」经祖先判定不成立（`640c9b4` 已在 `origin/main`），本批按实测改写并保留可追溯的更正注，未沿用「10 个未推 ⇒ 全部未推」的口径。
3. T-2 场景锚 `:1375` → `:1373`（`:1375` 是 `setActiveWorkspaceId(null)` 那行），`docs/test-report.md` 与 `docs/CONTRACTS.md` 两处一并更正。

## 10 未验证与残余（交给复评）

- **未提交、未推送**：本批 8 份文档改动仍在工作树，`docs/test-evidence/1097-accept-r36/` 整目录未跟踪；按红线未执行任何 `git add/commit/push`，数据迁移与真实工作库未碰，未启动 Electron，未读凭据与会话正文。
- **AC 判定轴未动**：`方案验收.md` 仍是通过 15 / 部分通过 4 / 未执行 2 / 不可执行 1 / 未闭 2；r36 新增五枚腿只有「假件效力 + 源码锁」两级证据，真机腿本轮仍无凭据链可跑，未升格。
- 装配锁三形制残余（`/* */`、JSDoc ` * `、`<!-- -->`）按用户裁定登记不动码，L5 实测 GREEN，写在本节而非判定轴。
- `docs/test-report.md:1599` 那枚表格标签「镜像触发面 4 → 6 处」是第 34 轮时点标题，本批只在同格行尾追加现态注、未回写标签（历史台账不覆写口径）；复评若要标签也反映现态，需单开一轮并连带核对该表其余时点标签。
- 脚本 ②③ 段首版有两处缺陷（`numstat` 列序读反、末段比对上界取数组长度而非 `wc -l`）造成 DRIFT=9 的假红，已在脚本内修好并就地注释；`e36-08-displacement.out` 是修后版本。
