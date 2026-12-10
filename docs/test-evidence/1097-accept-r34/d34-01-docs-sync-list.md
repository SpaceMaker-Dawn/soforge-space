# 1097 第 34 轮 · S-5 交付：本批改动行 ∩ 文档引用行（不含任何 docs 修改）

工单口径：S-5 的文档面矛盾已由第 33 轮同步批落地，本批**不改 `docs/**`**，只交「本批动过的行号 ∩ docs 里引用到的行号」清单，供用户判断要不要再补一次文案同步。
本文件是取证件（新建文件名、`.md` 非 `.log`），列出的「建议改法」都是**待授权的草案**，未落盘。

## 0. 算法与可信度分层

| 层 | 来源 | 可信度 |
| --- | --- | --- |
| 具名锚 | 文档里写成 `<文件>.tsx:NN` / `…:NN-MM` 的引用，脚本 `e34-03-lineage-anchors.mjs` ③ 段 | 硬账（脚本 167 份文档 / 344 枚命中这六个文件的具名锚） |
| 裸锚 | 同一行内 `:NN` 形式、无文件名前缀，按「最近的前置文件名」归属，脚本 ④ 段 | **启发式**，见 §3 的四处误挂点名；只有逐条回读原句后才升为账 |
| 行位 | `git diff -U0` hunk 头 + `wc -l`（`split` 计数会 +1，本轮一律按 `wc -l`） | 硬账 |

受改动行集合（本批 = 第 34 轮，`第 34 轮` 标记行机器可检，其余按编辑账补齐）：

- `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`：等行改写 `:140 :142 :143 :144 :231 :262`；整块重写 `:329-342`（14 行不变）；EOF 追加 `:343-369`。342 → **369 行**，vs HEAD 仍是**唯一一枚非等行 hunk** `@@ -219,0 +220,150 @@`，其余 23 枚等行。
- `apps/desktop/src/renderer/src/components/WorkspaceView.tsx`：等行改写 `:82 :824 :2443`。**3991 行不变**，numstat 5/5、非等行 hunk 0 枚（另两枚 `:1438 :1552` 是第 33 轮留下的等行 hunk）。
- `apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx`：等行改写 `:5 :29 :45 :51 :54 :61`。**97 行不变**，非等行 hunk 0 枚。
- `apps/desktop/tests/renderer/auth-tier-storage.test.ts`：**未跟踪新件**（git numstat 看不见），324 → 494 行、16 → 25 例、五个 describe → 六个。
- `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx`：等行 `:27 :62 :66` + EOF 追加 `:653-707`；652 → **707 行**、25 → 28 例。vs HEAD 的非等行 hunk 只有 `@@ -576,0 +577,131 @@`。
- `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts`：等行 `:24 :25 :89 :223`。**228 行不变**，非等行 0 枚。

## 1. 必须同步的「当前态」陈述（真锚，逐条）

### A1 · `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:334` 现在差一行（本批唯一一次符号行漂）

块 `:329-342` 的行数没变（14 行），但块内构成变了：**说明注释压掉一行、函数体加了一行** ⇒ `pruneWorkspaceTierDefaults` 的签名从 `:334` 上移到 **`:333`**，`docs` 里凡以 `:334` 指这枚函数的锚，现在落在函数体第二行（`const valid = new Set(validWorkspaceIds)`）。逐条点名（6 枚，已回读原句确认归属）：

| 文档行 | 原话要点 | 现实况 |
| --- | --- | --- |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-实施方案.md:55` | 「回收 `:278`/`:284`/`:334`」 | 改 `:333`（`:278`/`:284` 未漂） |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-实施方案.md:28` | 「回收 `:278`/`:284`/`:334`」 | 同上 |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-需求清单.md:73` | 「回收侧另有 `:334` 的 `pruneWorkspaceTierDefaults`」 | 改 `:333`，且该函数已带归属闸（见 A3） |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-需求清单.md:102` | 同类 `:334` | 改 `:333` |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-需求清单.md:144` | 同类 `:334` | 改 `:333` |
| `docs/02-需求/1097-授权控制交互/1097-授权控制交互-方案评估.md:56` | 同类 `:334` | 改 `:333` |

同块内**未漂**且经复算成立的锚：`:234 NAMESPACE`、`:242 currentUid()`、`:247 tierScopeId()`、`:251/:257`、`:263 storedSessionTierIds()`、`:271 storeSessionTier`、`:278/:284/:306` 三枚 drop、`:290 rawWorkspaceTier`、`:296 storeWorkspaceTier`、`:315 hydrateAuthTierMemory`、`:141/:144/:145`、`:149-152`、`:39 pushedTier`。

### A2 · `WorkspaceView.tsx:82` 的 import 形制又被改了一次（S-3 合并导入）

`:82` 行号未漂，行内容从「两条同 specifier 语句」变成「一条花括号里四个 specifier」：

- 现值：`} from '@/services/agent-context-prefs'; import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs' // …`
- 具名锚 5 枚：`docs/test-report.md:1465`、`docs/test-report.md:1469`、`docs/02-需求/1097-授权控制交互/1097-授权控制交互-实施方案.md:55`、`docs/test-evidence/1097-accept-r33/d33s-04-change-manifest.md:27`、`:103`；裸锚另 1 枚 `…-实施方案.md:51`（「导入 `:82`」）。
- 其中**当前态**只有 `docs/test-report.md:1469` 需要动：它写着「新值改为含 `resetAuthTierMemory` 的同形串」，并附第 33 轮追加注「同一行本轮又加了一条 import……锁不必跟改也照绿」。**这句追加注在本批为假**——S-3 把两条语句并成一条后，第 33 轮那枚 `toContain` 子串（包到 `resetAuthTierMemory } from '@/services/auth-tier-prefs'` 为止）在 `WorkspaceView.tsx` 里已不存在，`auth-tier-host-mirror-reset.test.ts:89` 与 `auth-tier-storage.test.ts` ⑤ 组的锁都已改成合并串（反向注入 P-S3 能让它变红，见 `e34-01-probes.out`）。建议追加第 34 轮注，把「三个值」列全：原值 / 第 33 轮值 / 第 34 轮合并值。
- `docs/02-需求/1097-…/实施方案.md:51` 那句「导入 `:82`」仍成立（`:82` 确实还是档位模块的 import 行），无需改，但可加注「四条 specifier 合并在一条」。

### A3 · `docs/CONTRACTS.md:330` 的三处当前态被本批改判

该行是回收面的总账句，本批动到它三个子句（行锚本身未漂）：

1. 「盘上行的 `owner` 只是载盘过滤条件，**不作为保留理由**」——**M-1 已反**：`owner` 现在同时是删除闸，两条 prune 只收 `ownedRow()` 命中的行，别账号的行留在盘上等自己的账号回收。这一句不改就是与代码相反的现状陈述。
2. 标题「回收面已落码（**五条腿 + 一处重镜像**）」——现为**两条 prune 各自一处重镜像**（会话侧 `:145`、工作区侧 `:341`）**外加两处作用域指针写点重镜像**（`WorkspaceView.tsx:824`、`:2443` 各调 `syncAuthTierMirror()`）。镜像触发面从 4 处增至 6 处调用（`auth-tier-prefs.ts:104/:137/:145/:152/:341/:367`）。
3. 「落盘腿 `apps/desktop/tests/renderer/auth-tier-storage.test.ts`（**现树 324 行 / 16 例，五个 describe**…）」——现值 **494 行 / 25 例 / 六个 describe**（新增 ⑥ 组 M-2/S-2/S-1）。

另：该行内 `:144` 的 `droppedMirror` 与 `:145` 的前置条件、`:263` 的 `storedSessionTierIds()` 复算仍在位；`:142` 之后新插了一行 S-2 护栏（`:143`），令「`pruneSessionTiers` 用 `droppedMirror`（`:144`）」这句的行号成立但**函数体多了一道整轮跳过**——建议同一子句里补限定：「名单为空且盘上有行时整轮跳过（`:143`），故无桥 / 同步失败不再抹光盘上会话行」。

### A4 · `docs/test-report.md:1517` 的行位复算段数字过期

现句：`auth-tier-prefs.ts` 当时 219 行、现 **342 行**、hunk `@@ -219,0 +220,123 @@`、其余四枚同值。本批后实况：**369 行**、`@@ -219,0 +220,150 @@`；`auth-tier-composer-dom.test.tsx` 707 行（该句未列它，但 §0 已列）；`WorkspaceView.tsx` 3991 行同值 ✓、`auth-tier-host-mirror-reset.test.ts` 228 行同值 ✓、`AGENTS.md` 116 行 ✓、`docs/CONTRACTS.md` 337 行 ✓（本批未改文档，四项仍同值）。建议按「原值 / 新值」并列追加，不改写 1517 行的原读数。

### A5 · `docs/02-需求/1097-授权控制交互/1097-授权控制交互-实施方案.md:55` 的「219→**342 行**」

同上，现值 369 行。该行还引 `:144` 的扫描集改判注——扫描面（内存键 ∪ 盘上键）未变，但**删除面收窄**（只删 `ownedRow()` 命中的行），注要补这一层。

## 2. 不必改的历史台账（版本自足，只作登记）

- `docs/test-evidence/1097-accept-r26/r26-verdict.md:55`、`:100` 引 `SettingsAuthTierSection.tsx:56-65`：区间内 `:61` 本批加了 `disabled={!scoped}`。r26 是当时点的取证快照，按「各版本自足 + 当前态另表」的既定口径**不改**；当前态由 §1 A3 / 本批回报承担。
- `docs/test-evidence/1097-accept-r28/r28-verdict.md:67` 引 `auth-tier-prefs.ts:141-145`（区间内 `:142-144` 内容已变）、`:33` 引 `auth-tier-storage.test.ts:33`：同上，快照自足。
- `docs/test-evidence/1097-accept-r33/d33s-04-change-manifest.md:20/:27/:103`：第 33 轮自己的改动清单，其时点读数（如 `owner` 不作保留理由、324 行 / 16 例）在 r34 被改判，**保留原文 + 由 r34 台账指向本文件**即可。

## 3. 裸锚启发式的误挂点名（不作账，防下一批照抄）

④ 段把下列裸 `:NN` 挂到了这六个文件，回读原句后判为**别的文件**：

- `docs/test-report.md:1503` 的 `:231` → 属 `host/src/main/index.ts:231`（全仓唯一 `new BrowserWindow`）。
- `docs/02-需求/1097-…/实施方案.md:36` 的 `:333`、`:350` → 属 `host/src/main/harness-plugins.ts`（`withExternalConfirmPolicy` / `withAllowOverride`）。
- `docs/02-需求/1090-…/实施方案.md:9`、`1090-…/前端对接文档.md:65`、`1090-…/需求清单.md:96`、`1089-…/方案评估.md:200`、`1089-…/方案验收.md:42`、`docs/README.md:27` 的 `:82` → 分别属 `packages/harness-protocol/src/index.ts` / `packages/harness-agent/src/preset.ts` / `apps/desktop/tests/renderer/minimal-mode-gate.test.ts` / `packages/harness-agent/src/presets/index.ts`。
- `docs/design-preview/1094-…html:106` 的 `:74-87` → 属 `packages/harness-agent/src/presets/index.ts`。
- `docs/02-需求/1097-…/实施方案.md:55` 的 `:263` → 是 `auth-tier-prefs.ts:263`（`storedSessionTierIds()`），非 `auth-tier-storage.test.ts:263`；该锚未漂未改。

结论：**闸门 `check-doc-refs` 本批仍 EXIT 0、读数一字未动（2215 条 / 强 1047 / 弱 757 = 42.0% / 判定集外 31 / 五件套 26×5 / C-09b 158）**，因为受影响的具名锚行号都没漂、符号名也仍能在被引区间命中；失真的是**语义**（A3 的第 1 子句、A2 的追加注、A4/A5 的行数与例数），闸门抓不到，须靠本清单人工判。

## 4. 授权项 ④ 的处置

`docs/test-report.md` 文末追加一节的硬锁已放宽，但工单同时禁止本批改 `docs/**`，故**该授权本批未使用**，也未追加任何行（`docs/test-report.md` 仍 1590 行、前 1517 行未动）。若要落，建议只追加一节「第 34 轮 · M-1/M-2 与 S-1…S-5 落码」，内容取本文件 §1 的 A1…A5 五条 + 探针/闸门读数（`e34-01-probes.out`、`e34-02-artifact-lock.out`、`e34-00-gates.out`）。
