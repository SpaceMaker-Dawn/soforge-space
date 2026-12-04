# 架构合理性审查 · 1090 方案评审（2026-12-04）

> **范围**：只评 `docs/02-需求/1090-五层链路重构与会话锁定/` 的五件套与设计预览是否
> **照做不碎**——逻辑落点、契约兼容、门禁冲突三类。11 项口径已拍板，本轮不重开任何口径决策。
>
> **本轮不改任何代码与 1090 目录内文档**（只评不改，修正回锅上游阶段）。
> 基线：`HEAD 7b7e4f6` + 工作树 83 项未提交变更（`git status --porcelain | wc -l` = 83，
> `git diff --cached` 为空），本轮未执行 `git add/commit/push`，未回退任何既有改动。
>
> **编号**：本轮用 `阻断-n / 非阻断-n`，拍板项沿用成员文档的 `U-01…U-05`，云端派生需求用 `C-nn`，
> 以避免与 1090 文档内的 `R/D/I/AC/FE/E` 与障碍 `B-xx` 撞号。
> 每条给出：断言位置 → 实测证据（命令 + 输出）→ 影响 → 最小修法。不写「建议加强」。
>
> **口径追加（2026-12-05，用户指令）**：「**所有的设定变更都以客户端的需求先行，云端同步需求
> 根据客户端的需要改动。**」本记录的 §0.1 说明它如何改变分级——凡「云端是否配合」类风险
> 不再算客户端方案的阻断，改为 §4 的派生云端需求；凡「客户端把权威让给云端」类现状，
> 反过来升格为必须改的缺陷。

## 0. 结论

五层链（模式 → 智能体 → 技能 → 工具 → 工作流）的方向、包分层与「字段只增、结构版本不动」的
总体形状**站得住**：§5.2 六步论证里能在本 checkout 复算的五步（步 1/2/3/4/5）全部实测为真，
批次切分与回滚单元也基本自洽。真正会碎的地方集中在**同步侧**与**判据自身**：

- **7 条阻断**：其中 3 条（阻断-1/2/3）是同一条根因——**方案把「锁定」当成纯客户端属性来设计，
  但锁定的权威载体是会被云端整篇覆盖的会话文档**。按 §0.1 的新口径重新定性：
  **阻断-2/3 仍然阻断且更硬**（客户端把权威让给了云端，必须改）；
  **阻断-1 的性质变了**——不再是「云端可能不配合所以不能做」，而是「方案该向云端提需求，
  却把云端的配合写成了既成事实」，落点转为 §4 的 `C-01/C-02`，属**条件性阻断**：
  登记派生需求 + 改掉取证措辞即解除；客户端批次本身不因云端未取证而停摆。
  另 3 条（阻断-4/5/7）是验收判据按字面执行必然为假或基线自报不符；1 条（阻断-6）是
  最后一批扩面直接把 `npm run check:docs` 打红。
- **7 条非阻断**：多为「文档声称的清单与实测清单差几处」，逐条可一行改完。
- **5 条拍板**：U-01/U-04/U-05 可采纳；**U-02 已被 §0.1 口径定向，不再需要拍板**
  （只剩两处触发边界要确认）；U-03 需拍一个读法。
- **5 条派生云端需求（§4）**：客户端先行，云端按此改；它们**不进本需求的九门禁**
  （仓内无服务端代码，实测 `ls backend` 报 No such file），须另立前置依赖并登记 `docs/CONTRACTS.md`。

一句话（新口径下）：**客户端该定的已经定对了——问题是它还没有把自己的权威性贯彻到
`workspaceSync.ts:505` 的整篇采纳，并且把本应向云端提的透传要求写成了既有事实。**

### 0.1 总口径变更与分级影响

用户 2026-12-05 指令：**所有设定变更以客户端需求先行，云端同步需求根据客户端的需要改动。**
这条只改变**责任分配与分级方向**，不改变任何已拍板的 11 项口径内容。三点影响：

| 受影响项 | 旧定性 | 新定性 | 依据（实测） |
| --- | --- | --- | --- |
| 阻断-1（云端可能剥只增字段） | 不可复算 → 阻断 | **派生云端需求 `C-01`**：云端须透传会话文档的只增字段；客户端设计不因云端未取证而停摆。残留的只是**取证措辞缺陷**（§5.2 步 6 证据取错实体、把未取证写成实测），列入本条「修法①②」 | 仓内无服务端/openapi：`ls backend` No such file、`find -maxdepth 3 -name "openapi*.json"` 0 命中 ⇒ 只能作需求，不能作既有事实引用 |
| 阻断-2/3（冲突整篇采纳云端 + §9.3 无落点） | 需先拍 U-02 才知怎么改 | **仍是阻断，且方向已定死**：客户端优先 ⇒ `resolveConflict` 的整篇采纳（`:505`）必须让位给「锁定字段以客户端首值为准」，FE §9.3 的异常即停从「提案」升格为「必做」 | `workspaceSync.ts:476-521`；`:505` 为 `await ports.store.put(current)`；I-01…I-13 无一批次以该文件为落点 |
| U-02（冲突策略） | 需用户拍板 | **已由口径定向**，只剩触发边界细节（见 §3 表 U-02 行） | 同上 |
| §4 新增 | — | 云端改动全部**由客户端需要派生**、单独编号、不进本需求门禁 | `docs/CONTRACTS.md:5`「字段只增不删」是既有对外口径，`C-01` 是它在会话层的落实要求 |

## 1. 阻断项

### 阻断-1 · §5.2 把「应向云端提的透传要求」写成了既成事实，且步 6 的证据取错实体（新口径下转 §4 `C-01`）

**断言位置**：实施方案 §5.2 步 6（`:130`）「只增字段随推送原样上行/下行，旧客户端不剥字段
（因为它也不做映射）」；I-07（`:159`）；方案验收 AC-28（`:116`）。

**实测**：

| 探针 | 输出 |
| --- | --- |
| `ls backend` | `No such file or directory` |
| `find . -maxdepth 3 -name "openapi*.json"` | 0 命中 |
| `grep -n "服务端会覆盖" packages/harness-domain/src/types/workspace.ts` | `:5` |
| `sed -n '215,246p' core/workspace/data/workspaceSync.ts` | 步 6 引的 `cloneWorkspace`（`:216-218`）与 `pushWorkspaceLocal`（`:238-246`）**都是工作区元数据推送**，不是会话推送 |
| 会话侧真实路径 | `cloneDoc`（`:141`）、`prepareDocForPush`（`:355-400`）、`pushLocal`（`:402-474`，`ports.api.push(doc.id, { baseRevision, doc: prepared })` 在 `:422-425`） |

`types/workspace.ts:4-5` 的注释是仓内唯一关于服务端行为的陈述：「服务端 payload 与本地存档使用
同一形状，**差异只体现在服务端会覆盖 `id/userId/workspaceId/updatedAt/revision` 与 `sync`**」。
这句话本身就说服务端在做**按字段重建**，不是 blob 透传——它只担保已知字段集，对**新出现的顶层
`mode?`** 没有任何承诺。仓内没有服务端代码也没有线上 schema，所以「下行不剥字段」这一腿
**在本 checkout 不可复算**，而 §5.2 把它写成了实测结论。

**影响（按 §0.1 新口径重述）**：这一腿**不再阻断客户端批次**——客户端该存什么、以谁为准由客户端定，
云端不配合就是云端的需求缺口（转 §4 `C-01`/`C-02`）。但方案文档本身有两处必须纠偏：
① 把一个**应向云端提出的要求**写成「已实测的原样下行」，会让后续批次以为无需向云端提需求，
真上线后表现为「每个已同步会话的档位徽标显示『该档位已停用』」（走 §5.3 回退），
且 AC-28（只查 `git diff` 无迁移、无 `ALTER TABLE`）测不到它；
② 证据取自工作区元数据推送而非会话推送，实体错位。

**最小修法**（三条都做，都不超过一行改动）：

1. §5.2 步 6 的证据行换成会话侧函数：`cloneDoc`（`core/workspace/data/workspaceSync.ts:141`）、
   `prepareDocForPush`（`:355`）、`pushLocal`（`:422`）——「上行」结论不变，仍然成立。
2. 把「下行」从实测结论改写为**对云端的要求**，并指向 §4 `C-01`；同时把口径来源补上
   「设定变更以客户端需求先行，云端同步按客户端需要改动（2026-12-05）」。
3. I-07 判据加一条**云端往返实点**（不是仓内静态判据）：push 一份带锁定字段的会话文档 →
   `GET /api/v1/workspace/sessions/{id}` 或 `pullSessionChanges` 回读 → 断言 `doc.mode`
   与首条消息锁定字段仍在。落点建议放方案验收 §5 新增 `O-xx` 并挂到 `C-01`，
   **不进 §4.1 的九门禁**（服务端不在本 checkout）。

### 阻断-2 · 冲突路径整篇采纳云端文档，而 I-01…I-13 无一批次触碰它

**断言位置**：需求清单 R-12（`:107`）「冲突收敛与 reconcile 只改内容字段，锁定属性以本地首值为准」；
AC-18（`:144`）；FE-08（`:183`）；方案验收 O-G（`:157`）、FE-08 判据（`:142`）。

**实测**：

- `resolveConflict`（`core/workspace/data/workspaceSync.ts:476-521`）：`context.conflicts += 1`（`:482`）
  → 本地整篇另存副本（`:488-501`，`revision: 0`、`deletedAt: null`）→
  **`await ports.store.put(current)`（`:505`）= 原 ID 整体采纳云端文档**。
- `grep -n "resolveConflict\|冲突" 1090-...-实施方案.md` 只命中 §5.2 步 1、§6 障碍行与 P-06，
  **I-01…I-13 的行里没有一条以 `core/workspace/data/workspaceSync.ts` 为落点**。
- 方案验收 FE-08 引的证据行号 `workspaceSync.ts:423-444` 实测是 `pushLocal` 的
  `baseRevision=0` 重试（`:444`），**不是** `resolveConflict` 的采纳分支（`:488-505`）。
- FE-08 的判据命令 `npm test --workspaces --if-present 2>&1 | grep -c "conflict"` ≥ 1
  测的是**用例标题字面**，不构成对 `:505` 行为的断言。

**影响（新口径下加重）**：R-12 的「以本地首值为准」在现状算法下**不成立**（前端对接文档 §9.3
自己也写了这句，见阻断-3）。按 §0.1「客户端需求先行」，`:505` 的整篇采纳不是「可商量的既有行为」，
而是**必须改的让位缺陷**——云端结果不得覆盖客户端已定格的设定。按批次做完，O-G/FE-08 必挂；
或实现者临时在 `core/` 里补一套状态机，绕过 §9 的不可拆分登记与 I-07 的回滚单元。

**最小修法**：I-07 行（或新开 I-07b）显式登记 `core/workspace/data/workspaceSync.ts` 的改动面、
依赖与回滚单元，写明「冲突收敛只改内容字段，锁定字段保留客户端首值，云端结果不得覆盖」；
FE-08 的证据行号改 `:476-521`，判据改为针对 `resolveConflict` 的具名单测
（断言 `:505` 之后锁定字段仍等于首值）。

### 阻断-3 · 前端对接文档 §9.3 的「异常即停 + 副本」是新行为，方案里没有落点

**断言位置**：前端对接文档 §9.3（`:198-202`）：「前端契约采『**前置拒绝静默覆盖**』：推送前比对
本地与远端的锁定字段，若不同则该会话进入 `同步异常（锁定不一致）` 只读态——停止自动推送、
保留副本、显示提示、写审计」。

**实测**：同阻断-2——实施方案 I-01…I-13 与方案验收 §4 都没有这条状态机的实现落点或判据；
`grep -n "同步异常" *.md` 只在前端对接文档出现。同时 `core/api/*.ts` 的注释口径是
「线上字段依据 openapi.json」，但仓内**没有 openapi 文件**（见阻断-1 实测），
所以「推送前比对本地与远端」所需的**远端锁定字段**从哪来也无从复算
（现状只有 409/400 信封 `WorkspaceSyncErrorData.current` 会带回云端文档，
`packages/harness-domain/src/types/workspace.ts:390-398`）。

**影响（新口径下）**：这是本轮唯一「文档已写成契约、代码一行都不动」的行为新增。
方向已由 §0.1 定死（客户端设定优先，异常即停是客户端单方面可实施的保护动作），
因此**不再等 U-02 拍板**；但它依赖云端把冲突信封带回锁定字段（转 §4 `C-03`），
否则「比对本地与远端」在客户端拿不到比较对象。

**最小修法**：在 I-07 行把 §9.3 的三条（异常态、停止自动推送、副本提示）登记为交付项与判据，
并把触发条件写死为「**两端都存到锁定字段且取值不同**」；任一端缺字段（升级前创建的会话）走
§5.3 回退、不进异常态。同时向 §4 `C-03` 提要求：409/400 信封的 `current` 必须透传锁定字段。

### 阻断-4 · AC-02 的「剩余命中必须全部落在 §3.4 允许清单」按字面不可满足（差 4 行）

**断言位置**：方案验收 `:93`（AC-02 值面：「剩余命中必须全部落在实施方案 §3.4 的允许清单里」）；
实施方案 §3.3（`:68`）、§3.4（`:70-78`）。

**实测**（zh-CN，flatten 后值含「模式」的全部键，命令见 §6）：

| 载体 | 命中键 | §3.4 是否有行 |
| --- | --- | --- |
| `workspace.json` | `welcome.desc` | ✓ |
| `desktop.json` | `settings.plugins.safeMode`、`safeModeBanner` | ✓（同一行） |
| `desktop.json` | `settings.connection.installPathHint` | ✓ |
| `desktop.json` | `agents.minimal.organizeTitle` | ✓ |
| `desktop.json` | `agents.mode.{analyze,create,minimal}` | 属三态名，I-01/I-06 改名对象 |
| `desktop.json` | **`settings.connection.{mode,modeAttach,modeManaged,modeApi}`** | **✗ 无行** |

合计 1 + 11 = **12**，与 §3.3「12 条」一致；但 §3.4 表只登记 4 行、覆盖 5 条键，
正文提到的「附着/托管/API 模式」4 条**在表里没有对应行**，而 AC-02 的判据是查表不是查正文。
另 §3.3 的「4 条三态名 + 8 条其他」分组与 §3.4 行集不自洽（`organizeTitle` 同时属于「4 条」
又出现在允许清单）。

**影响**：I-01/I-06 收尾时 AC-02 永远复算不过 → 只能临时放宽或改判据，等于把闸门改成事后解释。

**最小修法**：§3.4 补一行 `settings.connection.{mode,modeAttach,modeManaged,modeApi}` →
「ComfyUI 连接方式语义，与五层链无关；I-01 ③ 只改键名、值保留」，并把 §3.3 的分组口径改为
「3 条三态名 + `organizeTitle` + 8 条非档位」。

### 阻断-5 · 设计预览的验收断言 8 与 AC-11 判据不一致，按预览写法永远不为 0

**断言位置**：设计预览 `:620`（帧 9 DOM/状态表第 8 项）
`grep -n "session\.mode = " WorkspaceView.tsx = 0 命中`；对照方案验收 `:109`（AC-11）
`grep -nE "^[[:space:]]*session\.mode = " ... = 0`。

**实测**（同一文件 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx`）：

```
未锚定 grep -n "session\.mode = "  → 3   # :2546, :2835, :2869
锚定   grep -nE "^[[:space:]]*session\.mode = " → 2   # :2546, :2835
```

`:2869` 是 1089 留下的历史注释「原先这里就 `session.mode = request.mode` + 落盘…」，
按本仓「取证注释不删」的纪律不应为变绿而删除。

**影响**：预览是实施期的对照物，按它写脚本会得出「必须删取证注释」的错误结论；
两条判据不一致还会让 DEF-03 的复验口径含糊。

**最小修法**：预览 `:620` 改用 AC-11 的锚定形式，并注明 `:2869` 为注释行、不计入。

### 阻断-6 · I-13 把 `check-doc-refs` 扫描面扩到 1090，实测会让 `npm run check:docs` 变红

**断言位置**：实施方案 `:165`（I-13：「`scripts/check-doc-refs.mjs:48-54` 的扫描面（现硬编码 1089）
扩到本需求目录」）；方案验收 `:82`（G-8 现写「第二段不覆盖本目录」）；每条 I 行的完成判据
「九门禁全绿」。

**实测**（仓外只读探针，`targetDocs()` 改指 1090；原脚本 `node scripts/check-doc-refs.mjs` → **EXIT 0**）：

| 扫描面 | 强 / 弱 | 弱占比（上限 45%） | EXIT | 硬失败 |
| --- | --- | --- | --- | --- |
| 现网（1089 五件套 + 变更说明） | 690 / 481（1368 条引用，197 条豁免） | 41.1% | 0 | 0 |
| 只扫 1090 五件套 | 71 / 136 | **65.7%** | 1 | 5 条「无法定位文件」+ 18 条「区间不符/超行」 |
| 合并扫（1089 + 1090 + 变更说明） | 761 / 617 | **44.8%** | 1 | 同上（硬失败未消） |

5 条「无法定位文件」集中在 方案验收 `:109`、`:169` 的裸 `:2546`/`:2835`/`:2869`
（本行与本段都没有路径）。18 条错位里含真实错位：实施方案 `:121` 以 `workspace-db.ts:331` 承载
`SCHEMA_VERSION`（实测 `:100`）、`:201` 以 `docs/ARCHITECTURE.md:2835` 承载锚点（该文件实测 155 行）。
合并扫的 44.8% 距上限只剩 **0.2 个百分点**——任何一条新引用都会把比例也顶破。

**影响**：I-13 是最后批次且标称「单提交退（纯文档）」，扩面即打红整条 `check:docs`，
而方案没有登记任何收强工作量。

**最小修法**（二选一，写进 I-13 行即可）：

1. **撤掉该子项**：G-8 保持「第二段不覆盖本目录」，其余判据不受影响（用户 brief 已允许整体撤掉）；
   代价最低，建议默认采此。
2. 保留扩面，但把 I-13 拆成「I-13a 收强」+「I-13b 扩面」，前置子任务的清单就是探针输出
   （136 弱 / 5 无路径 / 18 错位），并按脚本头 §判级的要求把
   `DOC_REFS_MAX_WEAK` 的临时值与理由写进方案验收 §4.1。

### 阻断-7 · AC-10 的第二条判据自报基线不成立（实测 35 ≠ 0），且 `llm.baseUrl` 真值确实进日志

**断言位置**：方案验收 `:124`（AC-10）：第一条 `grep -rniE "apiKey|bearer|sk-[A-Za-z0-9]{8}|http://|https://" packages/harness-mode/src | wc -l` 期望 `0`；
第二条 `grep -rniE "apiKey|bearer" gates/ docs/ host/src/main/config-loader.ts | grep -v "set/unset" | wc -l`
期望 `0`，并注明「基线：`config-loader.ts:96-101` 只打 `apiKey=set/unset`，属允许形态」。

**实测**（命令原样复算，按作用域拆分）：

| 作用域 | 命中 |
| --- | --- |
| 整条（`gates/ docs/ host/src/main/config-loader.ts` 经 `grep -v "set/unset"`） | **35** |
| `gates/` | 0 ✓ |
| `host/src/main/config-loader.ts` | **1** |
| `docs/` | **34** |

两个独立缺陷：

1. **过滤器不匹配**：实际代码是 `` `llm.apiKey=${llm.apiKey ? 'set' : 'unset'}` ``
   （`config-loader.ts:99`），行内不含字面串 `set/unset` ⇒ `grep -v "set/unset"` 放过它。
2. **作用域含全部历史需求文档**：1073/1074 等的五件套里 `Bearer`/`apiKey` 是正文用词
   （实测 34 条），不可能为 0。这条判据从写下那天起就不可能通过。

顺带一条与 AC-10 措辞直接冲突的实测：`config-loader.ts:99` 打的是
**`llm.baseUrl` 的真值**（不是 `set/unset` 状态位），而 AC-10 正文要求
「检索不到 API Key、**baseUrl 凭据串**与令牌」。现状 baseUrl 通常是本地端点，风险低；
但一旦指向带令牌的云端网关（query token），启动日志就把它写进 stdout —— 属 AGENTS §3 密钥红线。

**影响**：AC-10 是 I-02（新增 `harness-mode` 包）的门禁级判据；按字面执行时基线即失败，
唯一"通过"方式是放宽判据——正是本需求反复批评的「事后解释」。

**最小修法**：① 第二条去掉 `docs/` 作用域，过滤器改 `grep -vE "'set' : 'unset'"`
（实测该式使 `config-loader.ts` 归 0）；② 若要保密钥红线，把 AC-10 的正文口径明确成
「日志不得出现**含凭据的** baseUrl（如 query token 或 userinfo 段）」，
或另加一条 `grep -cE "http://|https://" host/src/main/config-loader.ts` 的实点判据；
③ 第一条命令的期望值 0 需注明作用域是**新包**（现状 `packages/harness-mode` 不存在，
`ls` 报 No such file，判据在 I-02 前不可复算）。

## 2. 非阻断项

### 非阻断-1 · I-05 的「三处取键点」漏了第四、第五处（`skillSamplingDefaults` / `applySingleStageConfig`）

**实测**（`packages/harness-domain/src/workflow/workflows.ts`）：

```
grep -n "templates\["        → :86（cloneWorkflow 内）, :241（skillSamplingDefaults 内）
grep -n "singleStageNodes\[" → :240, :275
表声明                        → :79 templates、:186 singleStageNodes、:107/:113/:120 archive* 三表
硬编码字面量                  → cloneWorkflow('t2i') :557、('edit') :571、('archive') :589
```

`skillSamplingDefaults`（`:239`）是 **export** 函数，消费点为
`apps/desktop/src/renderer/src/components/settings/SettingsSkillsPanel.tsx:78` 与
`apps/desktop/tests/workspace/prepare-workflow.test.ts:167/:176`。

**影响**：I-05 之后 `templates` 仍被 skillId 直接索引，「工具→模板」不是唯一解析路径。AC-07/AC-08
（按 resolver 判）仍会绿，第五环单源却未闭合；I-09 搬包后这条残留会成为 workflow 层反向按
skillId 取样的既有证据。**修法**：I-05 行（`:157`）把清单补成 5 处（`:86`、`:240`、`:241`、
`:275`、`:462-463`），并给 AC-07 加一条 `grep -c "templates\[" workflows.ts` 的期望值判据；
若本批确有不接的点，显式登记为偏差而不是留在清单里少写两处。

### 非阻断-2 · I-05 的测试文件名只给 basename，路径会误导到 host 树

`prepare-workflow.test.ts` 实测在 `apps/desktop/tests/workspace/`（12 处调用 ✓），
不在 `host/tests/main/`；I-05 行（`:157`）只写 basename，而同行紧邻
`host/tests/main/harness-agent-tool-binding.test.ts:63-64`（该文件与行号 ✓ 实测为
1087 I-05 不变量：`expect('prepare' in tool).toBe(false)` 在 `:64`）。
方案验收 AC-07（`:101`）反而写全了路径 ✓。**修法**：I-05 行补全目录前缀。
附带一条与结论相关的实测：`apps/desktop/tests/workspace/prepare-workflow.test.ts:5/:167/:176`
直接消费 `skillSamplingDefaults`，所以非阻断-1 的改动会牵动这 3 行，「12 处调用零改动」的
设计收益须加限定。

### 非阻断-3 · 循环依赖面：I-09 的转发导出与 I-12 规则 7 需要新建能力，且缺一个扫描根

**实测**：

- `packages/harness-domain/src/index.ts` 现为 `export * from './workspace.ts'`、
  `'./workflow/index.ts'`、`'./prompt-presets.ts'`、`'./tool-ids.ts'`、`'./skill-specs.ts'`
  ⇒ I-09 的「domain 加转发导出」构成 `domain → {mode,skill,tool,workflow} → domain` 的过渡环
  （I-12 删转发导出后消失，逻辑自洽 ✓）。
- 但 §4 把 `TOOL_WORKFLOW_TEMPLATES: Record<ImageToolId, …>` 放在 **workflow 层**，键类型来自
  tool 层 ⇒ **workflow → tool 的反向秩**，与 I-12 规则 7「五层依赖方向单向」直接对撞。
  方案没有写明层秩如何裁定这条边（要么 tool 层不再被 workflow 引用、要么规则 7 允许该边）。
- `scripts/check-package-boundaries.mjs`（175 行）现有 6 条规则**全是文本正则**，
  **没有任何跨包 import 图检查**（规则 7 要从零写遍历 + 层秩比对）；扫描面为
  `packages/*`、`ui/*`、`packages/harness-protocol/src`、`core/`、`host/src`（`:147-166`），
  **从不 walk `apps/`** ⇒ I-12 规则 8「渲染层不得直接引用工作流模板包/JSON」的渲染层半边
  需要先新增扫描根才能生效。
- G-1（方案验收 `:75`）要求输出「须额外含新判据名」且「不得出现『未扫描到任何规则』」，
  但脚本成功路径只打印 `:174` 的一句定长文案（其中硬编码「判据 1–6」语义），
  既没有规则名也没有该哨兵 ⇒ 两处都要改脚本，不是改文档。

**影响**：I-09/I-12 的可退性依赖这两个新闸能真起来；否则「不得成环」只是一句话。
**修法**：I-12 行补两句——扫描根新增 `apps/desktop/src/renderer`；层秩裁定明确
`workflow → tool` 这条边允许/不允许（若允许，规则 7 的判据要写出例外）。
I-05/I-09 若要避免反向边，最小改法是把 `ImageToolId` 的**字面量**内联进 workflow 层的表键，
不 import tool 层的类型。

### 非阻断-4 · I-10 的覆盖检查改造与根门禁禁令有接口冲突，需选定取数方式

`scripts/check-ai-constraints.mjs`：`CHECKS` 实测在 `:20-31`（10 条 = `:21-30`，8 vertical +
`harness-runtime` + `harness-domain` ✓ 与需求清单 B-16 一致），`agentDirs` 目录名过滤在 `:36-38` ✓，
而 `:51-54` 有一条禁令：根门禁脚本**不得 `import` 产品包**（`:53` 的报错文案）。
I-10 要把覆盖检查改为由 `AGENT_PRESET_MANIFEST`（TS 常量，位于
`packages/harness-agent/src/presets/index.ts`）驱动 ⇒ 实现者若顺手写 `import` 就会自己踩红线。
**修法**：I-10 行写明取数方式（正则读 `presets/index.ts` 文本，或 `node -e` 动态求值后比对），
二选一并加进 AC-25 的 selftest 说明。另实测 `grep -cF "['agent-" host/src/main/harness-agent-host.ts`
= **8** ✓，I-03 的基线与 `AGENT_PRESET_PLUGINS`（`:226-238`，8 条在 `:227-237`）都对得上。

### 非阻断-5 · 台账与计数：`docs/README.md:24` 的 1090 索引行陈旧，责任批次应定为 I-13

实测：`docs/README.md:24` 仍写「实施方案/方案验收/前端对接文档按拍板 C-04 **待口径确认后产出**」，
并写「R-01–R-13 与 **AC-01–AC-18**」「登记 **Q-01–Q-11 待确认**口径」。实况：五件套 + 设计预览
已全部产出、11 口径已拍板、AC 已到 **AC-28**。I-13（`:165`）只写「`docs/README.md` 与
`docs/REQUIREMENTS.md` 台账登记」——语义是**新增登记**，不含**改写既有索引行**。
同类：`grep -c "1090" docs/README.md docs/REQUIREMENTS.md` 实测 `README.md:1` / `REQUIREMENTS.md:0`，
而需求清单 B-13（`:69`）与 §3.1 命令（`:80`）都断言该命令「当前为 0」→ 取证时点结论已被并行批次
推翻（不影响立项合法性，因为目录名 1090 未被占用这件事仍成立，但复算者按命令跑出的数与文档不符）。
**修法**：I-13 行把上述两处显式列出：`docs/README.md:24` 改写为「已产出，AC 到 28，11 口径已拍」；
需求清单 B-13 与 `:80` 标注「取证时点 HEAD 7b7e4f6 为 0，现 docs/README.md 已登记 1 处」。

### 非阻断-6 · 设计预览在 5 条终态链路行里用了不存在的工具 id `image.comfy`

实测 `grep -c "image.comfy" 设计预览.html` = 6，逐行定性：

| 行 | 所在帧 | 该行的链路 | 判定 |
| --- | --- | --- | --- |
| `:272` | 帧 2 已锁定态 | 技能 archive → 工具 image.comfy | ✗ 应为 `image.archive` |
| `:294` | 帧 2 | 技能 edit → 工具 image.comfy | ✗ 应为 `image.edit` |
| `:341` | 帧 3 极简档 | 技能 t2i → 工具 image.comfy | ✗ 应为 `image.t2i` |
| `:438` | 帧 5 断环示意 | `class="n bad"` + 「（未登记）」 | ✓ 故意示错 |
| `:453` | 帧 5 | 技能 custom → 工具 image.custom | ✓ 正确 |
| `:535` | 帧 7 历史回读 | archive → image.comfy | ✗ 应为 `image.archive` |
| `:546` | 帧 7 停用态 | t2i → image.comfy | ✗ 应为 `image.t2i` |

真值实测于 `packages/harness-domain/src/tool-ids.ts:12-21`：
`IMAGE_TOOL_IDS = { t2i:'image.t2i', edit:'image.edit', archive:'image.archive', custom:'image.custom' }`，
仓内不存在 `image.comfy`。**影响**：预览是 FE-17（链路行）的对照物，照抄会把「第五环」渲染成
一个假 id，恰好复刻 1090 要修的断链问题。**修法**：5 行改成对应 skillId 的真实工具 id，
`:438` 保留（它就是示意断环用的）。

### 非阻断-7 · 引用行号的 ±1～±2 行偏差与两处正文错引（I-13 收口时一并改）

| 文档位置 | 写的是 | 实测 | 定性 |
| --- | --- | --- | --- |
| 设计预览 `:412` | `UiPopconfirm.tsx:111` 初始焦点在次操作 | 在 `:110`（`:111` 是 `return () => {`） | 偏差 1 行，结论成立 |
| 前端对接文档 §9.4 | 「实施方案 §5.2 第 4 步」 | reconcile 展开是**第 5 步**（`:129`）；第 4 步是「无运行时校验器」 | 错引 |
| 方案验收 `:142`（FE-08） | `workspaceSync.ts:423-444` 为冲突重试 | 该区间是 `pushLocal` 的 `baseRevision=0` 重试；冲突采纳在 `:476-521` | 证据实体错位 |
| 实施方案 `:127`（步 3） | 「全仓 `schemaVersion` 共 **8** 处命中」 | 按其命令实测 **7** 处，且其自身列举也是 7 条 | 计数错，结论不受影响 |
| 实施方案 `:145` | `harness-bundles.ts:27-37` / `:44-56` | `agents` 对象 `:26-39`（9 个 id 在 `:29-37`）；`mcp-core` 对象 `:43-56`（9 成员在 `:46-54`） | 区间内可定位，可保留 |
| 实施方案 `:142` | `:1482-1507` / `:1715-1742` | `ensureActiveSession` `:1482-1509`；`buildSessionDoc` 起于 `:1716` | ±2 行内 |
| 实施方案 `:10` | `AGENTS.md:56` 列出已清理路径 | `AGENTS.md:16` 为插件计数行（文档另处引 `:16` ✓） | 未逐字复算该行，存疑但不影响结论 |

## 3. 需用户拍板项（逐条给结论，不重开选项）

| 编号 | 成员提案 | 评审判定 | 依据（实测）与要拍的那一句 |
| --- | --- | --- | --- |
| **U-01** | 承载方式用「渲染层自建锚定浮层」，不用 `UiPopconfirm` | **可采纳** | `ui/react-ui/src/components/UiPopconfirm.tsx:205-206` = `role="dialog"` + `aria-modal={false}`；`:110` 初始焦点 `cancelRef.current?.focus()`（次操作）；`grep -niE "tab|trap"` 该文件 **0 命中**。设计要「焦点收敛在浮层内 + 主操作=新建会话」，与组件契约相反 ⇒ 提案的理由成立。**要补一句**：自建浮层须复用 `WorkspaceComposer.tsx` 既有锚定/回焦写法（触发器回焦见 `UiPopconfirm.tsx:112-113` 同型逻辑），别再引入第三套浮层基元 |
| **U-02** | 同步冲突改「异常即停 + 副本」 | **已由 §0.1 口径定向，不再需要拍板**（只剩两处边界要确认） | 「客户端需求先行」= 云端结果不得覆盖客户端已定格的设定 ⇒ `workspaceSync.ts:505` 的整篇采纳必须改（阻断-2），FE §9.3 的异常即停升格为必做（阻断-3）。对用户数据定性不变：**不丢数据**（本地整篇先另存副本 `:488-501`），只是**以谁为准**从云端翻转为客户端。**剩余两处边界**：① 触发面须写死为「两端都取到锁定字段且不等」（升级前会话两端缺字段应视为一致，走 §5.3 回退，否则整库同步停摆）；② 比对所需的远端字段依赖 §4 `C-03` |
| **U-03** | AC-14 的模型显示名从哪读 | **需拍一个读法** | 方案要求档位表只存引用：AC-10 判据 `grep -rniE "apiKey\|bearer\|sk-[A-Za-z0-9]{8}" packages/harness-mode \| wc -l` 必须 `0`（`config-loader.ts:96-101` 现状只打 `apiKey=set/unset` ✓ 属允许形态）。⇒ 徽标展开处的显示名**只能**取自运行时模型目录（`harness-llm`/`models` 侧，实测 `contracts.ts:60` 有 `model?: string` 覆盖形参），缺失时回退 id。若在 `PRODUCT_MODES` 写死显示名，与 AC-10 互斥 |
| **U-04** | 新建面板的智能体默认 | **可采纳「≥2 候选不预选」** | `MODE_AGENT_IDS` 是新增表（I-02），8 条 preset 收敛后多数档位命中 >1；与 FE-11（未选时主操作 `aria-disabled="true"`）自洽 ✓。**只剩一句要拍**：恰 1 个候选时是否自动选中——建议「是」（省一次点击，不构成预选掩盖选择） |
| **U-05** | 极简档下的 `form` 取值 | **可采纳 `null`** | 实测 `apps/desktop/src/renderer/src/workspace/composerMode.ts:132` `MINIMAL_SKILL_IDS = ['t2i','edit']`、`:216` `resolveComposerDispatch` 现以 `mode === 'minimal'` 为分派键；隐藏形态枚后 `form=null` 与 FE §3.2 规则 3、§5「走 `harness:invoke` 直调、不进 `agents:run`」一致 ✓ |

补充一条界面一致性判定（用户 brief 第 5 项）：**没有任何预览帧把「档位」做成下拉**——
帧 2/3 的会话头写「只有徽标与芯片变为只读；会话头不出现下拉」（`:305`），控件净变化表把
档位选择写成「不存在 → 新建面板 + 只读徽标（**不进输入框**）」（`:174`）。
形态下拉在极简档下「**不渲染**（非置灰）」在帧 3（`:316`、`:363`、`:618-619`）与 FE §5（`:102-108`）
一致 ✓；唯一措辞缺口是净变化表 `:175` 只写「形态下拉 保留」而没写极简档下不渲染，
而 DOM 断言 #1 的「`.composer-skill-row` 内 combobox = 2（三档皆然）」**只有按 FE §5 的隐藏
（不渲染）才成立**（置灰或保留都算一枚 `[role=combobox]`）。⇒ 建议 I-08 行（`:160`）与
预览 `:175` 各补半句「极简档位不渲染形态枚（FE §5）」。

## 4. 云端同步需求清单（由客户端需要派生，2026-12-05 口径）

按「**所有设定变更以客户端需求先行，云端同步需求根据客户端的需要改动**」：I-01…I-13 的客户端批次
**不再等待云端确认**即可推进；下列五条是本需求向云端提出的要求，**另立前置依赖、不进 §4.1 九门禁**
（实测服务端不在本 checkout：`ls backend` → No such file；`find . -maxdepth 3 -name "openapi*.json"` → 0 命中），
并须登记 `docs/CONTRACTS.md`（该文件 `:5` 现有对外口径为「字段只增不删，枚举只增不改义」）。

| 编号 | 云端需要改什么 | 客户端为什么需要（实测落点） | 判据（云端侧实点，非仓内静态判据） | 云端做不到时客户端的兜底 |
| --- | --- | --- | --- | --- |
| **C-01** | 会话文档的**只增字段上下行均原样保留**：顶层 `WorkspaceSessionDoc.mode?: ProductModeId` 与首条运行消息的锁定字段 | I-07（实施方案 `:159`）把锁定权威放在这两处；`prepareDocForPush`（`core/workspace/data/workspaceSync.ts:355-400`）与 `pushLocal`（`:422-425`）确认上行不剥字段，下行无仓内证据 | push 带锁定字段的会话 → `GET /api/v1/workspace/sessions/{id}` 或 `pullSessionChanges` 回读 → 两处字段逐字节仍在 | 派生权威本就在消息（§5.2 步 2），读侧每次重算 `deriveSessionTier` ⇒ 顶层字段被剥只影响列表显示，不影响锁定 |
| **C-02** | 把「服务端**必须**保留未识别的会话文档字段」写成显式契约，而不是现状注释里的隐含假设 | `packages/harness-domain/src/types/workspace.ts:4-5` 只承诺「服务端会覆盖 `id/userId/workspaceId/updatedAt/revision` 与 `sync`」——这句话本身说明服务端**按字段重建**，对新增字段无承诺 | 契约文档出现该条 + `core/api/*.ts` 的「依据 openapi.json」注释与实际线上 schema 对得上（当前仓内无该文件） | 客户端不依赖顶层字段作权威，仅作为派生缓存；文档 §5.2 步 6 的措辞按阻断-1 修法②改写 |
| **C-03** | 冲突信封（409/400 的 `data.current`）必须带回云端文档里的锁定字段 | FE §9.3 的「推送前比对本地与远端锁定字段」（前端对接文档 `:198-202`）需要比较对象；载体是 `WorkspaceSyncErrorData.current`（`types/workspace.ts:390-398`） | 构造一次 `baseRevision` 不符 → 断言 `data.current` 内锁定字段可读 | 触发条件收窄为「两端都取到锁定字段且不等」，缺字段视为一致、走 §5.3 回退，**绝不进异常态**（否则整库同步停摆） |
| **C-04** | `revision` 递增规则与 `sync` 覆盖语义**不因新增字段而变** | 客户端乐观并发完全依赖 `baseRevision`（`workspaceSync.ts:422-425` 用 `doc.sync.remoteRevision ?? 0`、`:444` 以 0 重试）与「响应时统一把 `sync` 覆盖为 synced」（`types/workspace.ts:291` 注释） | 同一文档仅新增只增字段时，云端 `revision` 仍按内容变更递增；`conflicts` 计数行为不变（AC-18 原口径） | 客户端不改算法，只把「异常即停」的判定局限在锁定字段，内容修订照常采纳 |
| **C-05** | 文档体积与配额判定与客户端同口径，不因锁定字段收紧 | `WORKSPACE_DOC_MAX_BYTES = 2 * 1024 * 1024`（`types/workspace.ts:17`）、`WORKSPACE_ACTIVE_SESSION_LIMIT = 500`（`:19`）；客户端就地校验在 `host/src/main/workspace-db.ts:1125-1137` | 带锁定字段的文档 push 不新增 `documentTooLarge`/`sessionQuota` 拒绝路径（`WorkspaceSyncErrorReason`，`types/workspace.ts:378-398`） | 锁定字段是几个短字符串，客户端不加冗余副本；若仍被拒，退回把锁定值只写进首条消息（§5.2 步 2 的同一载体） |

**「客户端先行」在本需求里的三条具体含义**（避免被读成「云端不重要」）：

1. **权威在客户端**：档位/智能体的定格值以客户端首条消息为唯一事实源，云端是副本与传输通道；
   任何云端结果都不得覆盖已定格设定（⇒ 阻断-2 的 `:505` 必改）。
2. **批次不等云端**：I-07/I-08 可先合入并对外发布，`C-01/C-03` 未就绪期间的表现是「同步回来的
   会话显示回退名」，不是「锁失效」——因为派生走消息侧只增字段。
3. **不允许反向妥协**：若云端拒绝 `C-01`，**不得**把冲突策略改回「以云端为准」来迁就服务端，
   只能按上表的兜底列降级；这条要写进 I-07 的行文，防止实施期顺手翻转优先级。

## 5. 站得住、不要顺手改掉的部分

| 结论 | 实测 |
| --- | --- |
| §5.2 步 1「会话文档是列映射，不是整对象 blob」 | `sessions` DDL `workspace-db.ts:172-188` 15 列，含 `skill TEXT NOT NULL` 与 `messages_json TEXT NOT NULL`（`:180`）；写侧固定列清单 `:1144-1157` + values `:1158-1174` |
| 步 2「消息数组整体序列化，只增字段天然持久」 | 写侧 `JSON.stringify(doc.messages)` `:1137`；读侧 `parseJson(row.messages_json, [])` `:470`；两侧零字段映射 ✓ |
| 步 3「无一处按会话 `schemaVersion` 分支」 | `grep -rn "schemaVersion" --include=*.ts core host packages apps \| grep -v tests` = **7**；`grep -rn "schemaVersion ===\|!==\|>"`（同范围，排除 tests）= **0** |
| 步 4「会话文档无运行时校验器」 | `grep -rn "function validate.*Session"` = **0**；唯一 `validateWorkspaceDoc`（`:437`）只管 name/icon/color；`putSession` 的就地校验只查 `Array.isArray(doc.messages)` 与 2 MiB 上限（`:1125-1137`）⇒ 未知字段不会拒写 ✓ |
| 步 5「reconcile 自动保留只增字段」 | `core/domain/session.ts:55-75` 用 `{ ...message, status }`，`revision: doc.revision + 1` 只在确有未收敛时执行（`:72`）✓ |
| 三个版本号不动的前提 | `SCHEMA_VERSION = 5`（`workspace-db.ts:100`）、`MIGRATIONS` 5 条（`:241`，from 0..4）、`schemaVersion: 1` 读侧硬写（`:462`）✓ |
| I-01 族 A 改名安全 | `workspace.json` 顶层 `modes` = 3 键 × {title,desc,placeholder} = **9** ✓ 全按 skillId 建键；i18n 键**不落库**（持久化 label 只存 `kind:'mode'` + skillId 取值，见下条）；桌面端无路由/deep link（`grep -rn "mode=\|window.location.hash"` 只命中组件 props 与主题）⇒ 不存在「旧链接引用旧键」 |
| `{kind:'mode'}` 标签读侧链路已覆盖 | 写侧 `WorkspaceView.tsx:2479/:2590/:2623`，读侧 `imageLabelText`（`workspace/utils.ts:56-59`）→ `skillTitle`（`services/skills.ts:135-140`，键拼写在 `:138`）⇒ I-01 ① 已点名 `services/skills.ts:138` ✓，方案评估 `:115` 也写明「字段名与取值一律不动」✓ |
| AC-19 的六语复算可重跑且基线成立 | 实测输出 `workspace.json 330/330/330/330/330/330 差集 0`、`desktop.json 847/847/847/847/847/847 差集 0` ✓ |
| I-01 族 B/族 C 的键数 | `agents.mode.{analyze,create,minimal}` + `agents.modeHint.{analyze,create,minimal}` = **6** ✓；`settings.connection` 下 `mode*` = **7** ✓（mode/modeMono/modeAttach/modeAttachDesc/modeManaged/modeManagedDesc/modeApi；另有 3 条 `modelDirs*` 不属该族，计数不含它） |
| I-10 的源数与冒烟断言 | `HARNESS_PLUGIN_IDS` 30（含 9 个 `agent-*`）；`agents` bundle 9 成员；`smoke-desktop.mjs:97` 硬编码 `'"active":25'` ⇒ 30→22、desktop 24→16、dev 25→17、mcp-only 13 不变、agents 9→1 的推导链成立 ✓ |
| I-12 不动 MCP 面 | `GenerationRequest` 在 `packages/harness-protocol/src` 与 `harness-runtime/src/contracts.ts` **零引用** ⇒ 增可选 `toolId` 不触协议快照（Q-05=A 可行）✓ |
| `image.custom` 无静态模板不打断自定义技能 | `prepareWorkflow`（`workflows.ts:605`）在 `:611` 用 `isBuiltinSkillId(request.mode)` 分流，`:618` 走 `buildCustomGraph` ⇒ `TOOL_WORKFLOW_TEMPLATES[custom] = null` + resolver 对 `null` 走动态分支，与既有分支同构 ✓（前提是 resolver 只在取模板处生效，不改 `:611` 的判定） |

## 6. 复算命令（本轮取证用，均为只读）

```bash
# 门禁现状
node scripts/check-five-piece.mjs            # EXIT 0
npm run check:docs                           # EXIT 0；强 690 / 弱 481（41.1%），1368 条引用，197 条豁免
git rev-parse --short HEAD; git status --porcelain | wc -l; git diff --cached | wc -l

# 阻断-1：服务端可复算性
ls backend; find . -maxdepth 3 -name "openapi*.json"
grep -n "服务端会覆盖" packages/harness-domain/src/types/workspace.ts
sed -n '139,143p;355,360p;402,425p;440,448p' core/workspace/data/workspaceSync.ts

# 阻断-2：冲突路径
grep -n "conflicts\|store.put(current)\|deletedAt: null" core/workspace/data/workspaceSync.ts

# 阻断-4 / 非阻断-7：词条「模式」值面（本轮实测 1 + 11 = 12）
node --input-type=module -e "
import{readFileSync}from'node:fs';const R='apps/desktop/src/renderer/src/locales/zh-CN/';
const f=(o,p='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'?f(v,p+k+'.')
 :(String(v).includes('模式')?[p+k]:[]));
for(const n of['workspace.json','desktop.json']){const d=JSON.parse(readFileSync(R+n,'utf8'));
 console.log(n,f(d).length,f(d).join(' '))}"

# 阻断-5：AC-11 的两种写法
W=apps/desktop/src/renderer/src/components/WorkspaceView.tsx
grep -c "session\.mode = " $W            # 3（含 :2869 注释）
grep -cE "^[[:space:]]*session\.mode = " $W  # 2

# 非阻断-1：workflows.ts 取键点
grep -n "templates\[\|singleStageNodes\[\|cloneWorkflow(" packages/harness-domain/src/workflow/workflows.ts

# 阻断-7：AC-10 判据基线（整条 35；按作用域拆 0 / 1 / 34）
grep -rniE "apiKey|bearer" gates/ docs/ host/src/main/config-loader.ts | grep -v "set/unset" | wc -l
grep -rniE "apiKey|bearer" gates/ host/src/main/config-loader.ts | grep -vE "'set' : 'unset'" | wc -l   # 0
ls packages/harness-mode    # No such file（I-02 前第一条判据不可复算）

# 非阻断-6：预览工具 id
grep -n "image\.comfy\|image\.custom" docs/02-需求/1090-*/1090-*设计预览.html

# 非阻断-3/4：门禁脚本能力面
grep -n "PROTOCOL_SRC_DIR\|CORE_DIR\|HOST_SRC_DIR\|包边界检查通过" scripts/check-package-boundaries.mjs
sed -n '20,38p;51,54p' scripts/check-ai-constraints.mjs

# §4 云端派生需求的客户端侧锚点（本轮实测）
grep -n "WORKSPACE_DOC_MAX_BYTES\|WORKSPACE_ACTIVE_SESSION_LIMIT\|服务端不保存\|WorkspaceSyncErrorReason\|WorkspaceSyncErrorData" packages/harness-domain/src/types/workspace.ts
#   → :17 / :19 / :291 / :378 / :390
grep -n "服务端会覆盖" packages/harness-domain/src/types/workspace.ts       # :5（C-02 的依据）
sed -n '422,425p;440,448p' core/workspace/data/workspaceSync.ts            # baseRevision 与 :444 的 0 重试（C-04）
grep -n "WORKSPACE_DOC_MAX_BYTES" host/src/main/workspace-db.ts            # 导入 :9、就地校验 :1134（C-05）
grep -n "字段只增不删" docs/CONTRACTS.md                                    # :5（C-02 登记处）

# 阻断-6：1090 扩面探针（仓外副本，targetDocs 改指 1090 / 1089+1090）
# 只扫 1090：强 71 / 弱 136 = 65.7%，EXIT 1，5 条无路径 + 18 条错位
# 合并扫  ：强 761 / 弱 617 = 44.8%，EXIT 1
```

## 7. 未执行 / 未覆盖（本评审的取证边界）

- `npm run typecheck` / `npm run build` / `npm run smoke:desktop` / `npm test` 本轮**未执行**：
  方案验收 G-3 里的「用例总数 ≥ 646」沿用成员 §3 的记录，本评审未复算，
  其口径须由实施批次首跑时确认（AGENTS 对用例数有下限要求）。
- **云端往返未取证**：仓内无服务端与 openapi（阻断-1），`prepareDocForPush` 只证明**上行**不剥字段。
  §4 的 `C-01…C-05` 全部是**面向云端的需求条目**，其成立与否本评审无法在仓内复算，
  须由云端负责人逐条回执；本评审只保证「客户端侧锚点与判据可复算」（命令见 §6 末段）。
- 界面两视口（1320×860 / 1024×700）与 ARIA 断言全部未实点，本轮只核了「预览与 FE 文档、
  AC 判据之间是否互相自洽」，未核「实现后是否真的对」。
- 阻断-6 的探针是**仓外副本**（`targetDocs()` 指向 1090），其中「路径不存在」类失败在副本环境下
  会因 `scripts/` 未完全镜像而虚高；本评审已把全部 `scripts/*` 补进副本后重跑，
  最终数字以第二次运行为准（65.7% / 44.8%）。原仓文件与 1090 目录**未被探针触碰**。
  副本位于 `%TEMP%\probe1090\`（`scripts/probe.mjs` 只扫 1090、`scripts/probe2.mjs` 合并扫），
  不在仓库内，随时可删。
- **本轮工作树变化只有一处**：新增未跟踪文件 `docs/ARCHITECTURE-REVIEW-2026-12-04.md`
  （`git status --porcelain` 由 83 → 84，`git diff --cached` 仍为空，HEAD 仍 `7b7e4f6`）。
  工作树内既有的 ` D AgentRunModal.tsx` 与 1088/1089 批次的未提交改动均为**本轮之前**的状态，
  未回退、未覆盖、未提交。
- `AGENTS.md:56`（非阻断-7 末行）只确认了 `AGENTS.md:16` 的计数口径，`:56` 原文未逐字比对。
