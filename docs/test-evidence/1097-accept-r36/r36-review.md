# 1097 第 36 轮 · 限定范代码评审（只评不改）

- 评审人：Code Reviewer（独立评审，未参与实现）
- 评审日期：2026-12-10
- 评审对象：commit `4692bf0`（`fix(1097): 工作区指针的另五处写点补镜像重推，落盘件改为枚数锁`），基线 `f1e4103`
- 三径：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx`（WV）、`apps/desktop/tests/renderer/auth-tier-storage.test.ts`（storage）、`apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts`（r36，新建）
- 纪律：只读。未改任何仓内文件、未 `git add`/commit/push、未跑 `vitest`/`tsc`/`build`/Electron；所有变异模拟都在 `/tmp/r36rev/` 的副本上做，事后复核 WV 盘上 md5 仍为 `124485688dea9fcbd7d7b93602b22990`（与本批取证 `FINAL` 行同值）
- 口径变更说明（不是缺陷，是事实更正）：工单写「改动全在工作树」，实际在我复核期间该批已由 `4692bf0` 入库，工作树现只剩未跟踪的 `docs/test-evidence/1097-accept-r36/`。因此下文所有 diff 类读数一律按 `git show 4692bf0` 复算，结论不受影响（盘面字节与我评审的内容一致）

## 0. 结论先说

**必须阻断：0 条。** 五条裁定全部成立（触发面确已收口、`:2573` 不是 stale-ref、无双推误计、新测试件确有红力、零位移与锁形制无漂）。本批可以留档为「已评审通过」。

非阻断发现 4 条（N-1…N-4，均可留给实现方择机加固，其中 N-1 建议下一批落），待拍登记 5 条（T-1…T-5，越出本批授权面，我不改码）。

## 1. 阻断项

无。

判据：本批的三条径都只做了「等行扩写 + 锁加严 + 新件补挂」，未改任何行为函数、未动 schema/协议/IPC 面；我在 WV、storage、r36 与它依赖的 `auth-tier-prefs.ts` / `runtime/services/prefs.ts` / 宿主侧 `host/src/main/{external-confirm-policy,bindings/ipc/app-ipc,harness-plugins}.ts` 上没找到「本批新引入且会导致错误外部行为」的路径。

## 2. 五条裁定（逐条：判语 / 证据 / 复算命令 / 是否阻断）

### Q1 触发面是否真收口 —— **成立（本批授权面内已收口；两处越界面另登 T-1/T-2）**

证据（全部我本机复算，非采信自述）：

| 指针写点 | 行号 | 所属函数 | 镜像挂载形状 |
| --- | --- | --- | --- |
| 自动回落 | `WV:824` | `useEffect`（`WV:815` 起，活动区被隐藏规则挤掉时回落首个可见区） | `writeLastWorkspace(userIdRef.current, next); syncAuthTierMirror()` |
| 换账号重载后重设指针 | `WV:1452` | `loadSessions()`（`WV:1415`） | `if (activeId) { writeLastWorkspace(targetUserId, activeId); syncAuthTierMirror() }` |
| 同步刷新后可见集重排回落 | `WV:1565` | `refreshAfterSync()`（`WV:1529`） | `writeLastWorkspace(targetUserId, next?.id ?? null); syncAuthTierMirror()` |
| 点工作区列表 | `WV:2443` | `selectWorkspace()`（`WV:2437`） | `…workspace.id); syncAuthTierMirror()` |
| 新建并切入 | `WV:2475` | `handleAddWorkspace()`（`WV:2453`） | `…record.id); syncAuthTierMirror()` |
| 归档/恢复后重载 | `WV:2573` | `reloadWorkspaceRecords()`（`WV:2553`，调用点 `WV:2587`/`WV:2597`） | `…activeWorkspaceIdRef.current); syncAuthTierMirror()` |
| 从会话列表跨区进会话 | `WV:2639` | `selectSession()`（`WV:2636`，守卫在 `WV:2637`） | `…session.workspaceId); syncAuthTierMirror()` |

- 全仓写这枚指针的只有一条入口：`runtime/services/prefs.ts:105`（`writeLastWorkspace`），渲染层调用点恰好就是上面 7 枚 ⇒ **桌面装配内无旁路**，也没有绕过 `writeLastWorkspace` 直写 `lastWorkspaceKey` 或直写 prefs blob 的路径。
- 插件面是只读的：`runtime/services/plugins.ts:479` 的 `api.workspace` 只开 `getCurrent` / `subscribe`，第三方插件动不了指针。
- 「WV 内 `setActiveWorkspaceId(` 共 10 枚都不写盘 ⇒ 按 `tierScopeId()` 取法不影响档位作用域」这个推定 **成立且可加强**：`tierScopeId()`（`auth-tier-prefs.ts:247-249`）读的是盘上 `readLastWorkspace(currentUid())`，React 状态 `activeWorkspaceId` 不进生效链。实测 `grep -n 'setActiveWorkspaceId' WV` = 12 行命中 = 1 枚声明（`:324`）+ 1 枚依赖数组（`:835`）+ **10 枚调用**；其中 9 枚（`:823 :1451 :1564 :2442 :2469 :2472 :2566 :2571 :2638`）都与同处理器内的指针写配对，唯一不配对的是 `:1375`（`resetWorkspaceState()` 里置 `null`），它不写盘 ⇒ 不影响作用域，只影响界面 ⇒ 登记 T-2。
- 是否阻断：**否**。

```bash
F=apps/desktop/src/renderer/src/components/WorkspaceView.tsx
grep -n 'writeLastWorkspace' "$F"                       # 期望 8：1 枚 import(:57) + 7 枚调用
grep -o  'writeLastWorkspace(' "$F" | wc -l             # 7
grep -o  '; syncAuthTierMirror()' "$F" | wc -l          # 7
grep -n 'setActiveWorkspaceId' "$F"                     # 12 行（含声明与依赖数组）
grep -rn 'lastWorkspaceKey' --include=*.ts --include=*.tsx . | grep -v node_modules
```

### Q2 `:2573` 是不是 stale-ref —— **不成立（注释自述为真）**

- `WV:324` 用 `useLive<string | null>(null)` 拿到 `[value, setter, ref]`；`useLive` 定义在 `WV:280-288`，其 `update` 里 **`:284` 先 `ref.current = next`、`:285` 才 `setValue(next)`**，且 `useCallback` 依赖为空 ⇒ 同一个事件处理器内 ref 即时可读。
- 于是 `reloadWorkspaceRecords` 的顺序 `setActiveWorkspaceId(preferred.id)`（`:2566`）或 `setActiveWorkspaceId(next?.id ?? null)`（`:2571`）→ `writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)`（`:2573`）写进去的就是新作用域，不存在「写回上一个区」的 stale 读。同一条 `useLive` 形制也被其余 6 枚写点同样依赖（`:2442→:2443`、`:2469/:2472→:2475`、`:2638→:2639`），口径一致。
- 放大面检查：`activeWorkspaceIdRef` 的其余读点（`:847 :874 :879 :1558 :1573 :2392 :2398 :2404 :2413 :2564 :2577 :2637 :2649`）本来就依赖「setter 后 ref 即时可读」，本批没有引入新的读取时机，也没有改变 ref 的更新时机；`:2573` 在「当前区仍可见」分支下是同值重写 + 一次冗余推送（无害，见 Q3）。
- 是否阻断：**否**。既有缺陷也不成立，故本条不产生待拍项。

```bash
F=apps/desktop/src/renderer/src/components/WorkspaceView.tsx
sed -n '280,288p;324p;2553,2580p' "$F"
```

### Q3 双推 / 顺推 / `pushedTier` 误计 —— **不成立；失败方向口径未变（暴露面变宽，登记 T-3）**

- 推送源清点：`auth-tier-prefs.ts` 内 `pushExternalConfirmPolicy(` 调用点 6 枚（`:104` 会话写、`:137` 工作区写、`:145` 会话 prune 重镜像、`:152` 复位、`:341` 工作区 prune 重镜像、`:367` 即 `syncAuthTierMirror()` 体内）。WV 侧新增的是第 `:367` 的 7 枚调用 ⇒ 「谁能改宿主位」= 6 + 7 = 13 处，与 `docs/CONTRACTS.md` 那句「六处镜像推送点」（prefs 内）不同口径，两组数不可混（文档面建议见取证清单 §8）。
- 同一次动作的连环推送实测：**换账号重载最多 4 次**，依次为 `WV:1100` `resetAuthTierMemory()`（体内 `:152` 推）→ `WV:1438` `pruneWorkspaceTierDefaults`（`droppedScope` 才推，`:341`）→ `WV:1452` `syncAuthTierMirror()` → `applySessionDocs` 里的 `WV:1369` `pruneSessionTiers`（`droppedMirror` 才推，`:145`）。
- 顺推/乱序风险不存在：IPC 处理器 `host/src/main/bindings/ipc/app-ipc.ts:122-125` 是**同步体**（`setExternalConfirmPolicy(value); return null`），宿主位赋值（`host/src/main/external-confirm-policy.ts:21` 的模块级单值）在处理器内即时完成 ⇒ 同通道调用按发出顺序落位，**末次为准**，而末次的入参是 `resolveEffectiveTier(null)` 现算（默认层每次实时读盘 + 过 `ownedRow` 归属闸，`auth-tier-prefs.ts:290-294`）⇒ 不存在「旧值覆盖新值」的窗口。渲染层 `void bridge.setExternalConfirmPolicy(...)` 丢弃 Promise 只影响错误处理，不影响落位顺序。
- `pushedTier` 会不会把同值推送误计：不会。`pushedTier` 只在**成功分支**记（`auth-tier-prefs.ts:89`，第 29 轮 A2 口径），且只记**档名**不记作用域；它的唯一消费点是 `:145` 的会话 prune 判据（「幸存会话档里还有没有等于最后一次成功推送那枚的」）。我双向推演：同值多推只会重复赋同一个档名，不产生漏回收；作用域变了而档名没变时，`:145` 的判据偏保守（会多推一次），不会少推。r36 的「同档两区之间挪指针照推一次」例（`r36:114-127`）正是钉这一点，且它反向钉住了「别把第 34 轮撤掉的同值早退从另一头写回来」。
- 失败方向：未变，仍是**双向不对称里的宽松那一头** —— 回收（推 `ask`）落空＝少问一次，且无读回、无重试；抬档（推 `allow`）落空＝多问一次。宿主位冷启动缺省 `ask`、切账号在宿主侧 `harness-plugins.ts:228` 复位，这两道兜底本批未削弱。登记 T-3（口径待拍，不是本批引入）。
- 是否阻断：**否**。

```bash
P=apps/desktop/src/renderer/src/services/auth-tier-prefs.ts
grep -n 'pushExternalConfirmPolicy(' "$P"
grep -n 'resetAuthTierMemory()\|pruneWorkspaceTierDefaults(\|pruneSessionTiers(\|syncAuthTierMirror()' apps/desktop/src/renderer/src/components/WorkspaceView.tsx   # 换账号链上的四枚推送触发点：1100 / 1438 / 1452 / 1369
grep -n 'externalConfirmPolicySet' -A 4 host/src/main/bindings/ipc/app-ipc.ts
```

### Q4 新测试件是不是真能红 —— **红力成立（假件忠实、探针 a–i 与 f 属实），但装配锁存在「整行注释化」盲区 → N-1**

- 假件忠实度逐面对过：
  - `readLastWorkspace: () => mocks.scope` ↔ 真实 `runtime/services/prefs.ts:97-103`：真实实现 **不受 `restoreLastSession` 门控**（只有 `readLastSession` 受，`:80`），try/catch 落 `null` ⇒ 假件返回可控字符串/`null` 的形状正确；`writeLastWorkspace` 的 `null ⇒ storage.remove` 语义由「赋值即换作用域」等价覆盖。
  - 桥面替身 `desktopBridge: () => mocks`、`authStore.get()` 按 `mocks.uid` 造 session、`prefsService` 三件套（`readPluginValue`/`writePluginValue`/`pluginValues`）与 `auth-tier-storage.test.ts:31-96` 同形，并保留「`undefined` 即删键」⇒ 与 `dropStoredKey`（`:278-281`）一致。
  - 模块边界一致：WV 与 `auth-tier-prefs.ts` 都经 `@/services/prefs`（`services/prefs.ts:1` 是 `export * from '@/runtime/services/prefs'` 的桶），`vi.mock('@/services/prefs')` 对被测双方同时生效，不存在「mock 了一半」。
- 五腿能否各自变红：能。每腿都独立断三件事（生效链当场随指针变 `r36:102` / 只挪指针时宿主位不动 `:104` / `syncAuthTierMirror()` 后恰好推一次且载荷键集只增策略两枚键 `:107-109`），任腿的期望值被破坏都会让该次迭代红。但**五腿共用一个 `test()`**，红的时候只报一条 ⇒ 见 N-2。
- 探针是否真存在：与我读到的 `e36-01-probes.out` 逐条相符；其中 f 类（把 `syncAuthTierMirror()` 函数体清空 ⇒ storage ⑤ 源码锁不红、r36 效力锁红）在形制上必然成立，因为 ⑤ 只 `toContain` 调用点串（`storage:380-381`），而 r36 从不读 WV 的这 7 枚行。
- 「只测装饰器自身、没测装配」的残留：**没有回到档位模块一侧**（⑤ 组仍在），但装配层仍有一处可绕：把整枚写点行前加 `// `（真实调用消失、字面串仍在）后，storage ⑤ 的 needle 与两枚计数锁**全部保持绿色**，而 r36 效力件不读这些行 ⇒ 双层齐绿。我在 `/tmp/r36rev/` 上逐枚实测：

  | 变异（仅在 /tmp 副本） | needle(`:2639` 完整串) | `writeLastWorkspace(` 计数 | `; syncAuthTierMirror()` 计数 | 结果 |
  | --- | --- | --- | --- | --- |
  | 原样 | 1 | 7 | 7 | 绿 |
  | `:1565` 整行加 `// ` | 1 | 7 | 7 | **绿（漏）** |
  | `:2475` 整行加 `// ` | 1 | 7 | 7 | **绿（漏）** |
  | `:2573` 整行加 `// ` | 1 | 7 | 7 | **绿（漏）** |
  | `:2639` 整行加 `// ` | 1 | 7 | 7 | **绿（漏）** |
  | 七枚全加 `// ` | 1 | 7 | 7 | **绿（漏）** |
  | `:2639` 删掉 `; syncAuthTierMirror()` | 0 | 7 | 6 | 红 ✓ |

  七枚逐枚都试了（`824/1452/1565/2443/2475/2573/2639`），单枚注释化的三项读数与上表同形。即：**删除能抓，注释化抓不住**；且单枚注释化不会触发类型错误（其余 6 枚仍引用该导入）。这是 N-1，非阻断（本批代码是对的，缺的只是把这类变异挡在外面的锁）。
- 另有一处**表述夸大**（不影响结论）：`r36:141-155` 自称「`:1452` 那枚形制」，但假件 `readLastWorkspace` 忽略 uid 参数，生产里换账号必然换指针键，该腿其实是「新账号的指针恰好指向上一账号的工作区」这一合成形状；`r36:162` 的顺序源码锁逐字钉住了 `function tierScopeId(): string | null {\n  return readLastWorkspace(currentUid())\n}`，所以「误用别的 uid 解析作用域」这类回归仍被源码锁兜住，故不升级为发现，只在 N-3 记一条加固建议。
- 是否阻断：**否**。

```bash
cd /tmp/r36rev && cp <repo>/apps/desktop/src/renderer/src/components/WorkspaceView.tsx m.tsx \
  && sed -i '2639s|^|// |' m.tsx \
  && grep -c 'writeLastWorkspace(userIdRef.current, session.workspaceId); syncAuthTierMirror()' m.tsx   # 1（needle 仍命中）
grep -c '^[[:space:]]*[^/].*; syncAuthTierMirror()' apps/desktop/src/renderer/src/components/WorkspaceView.tsx   # 7（建议的行级过滤口径）
sed -n '1,45p' apps/desktop/vitest.config.ts     # node include tests/**/*.test.ts ⇒ r36 确被收集；dom 只收 *.tsx
```

### Q5 零位移与锁形制 —— **成立**

- 位移：`git show --numstat 4692bf0` = WV `5 5`、storage `4 4`、r36 `167 0`；WV 五枚 hunk 头全为 `@@ -N +N @@`（`1452/1565/2475/2573/2639`，等行改写），storage 为 `@@ -377 +377 @@` 与 `@@ -379,3 +379,3 @@`（两侧行数相等）⇒ 未插行、未删行。WV 仍 3991 行 / CRLF 3991（与工单基线同值），storage 仍 494 行 / 25 例，r36 为新建 167 行 / 5 例。
- 既有断言只改写不删：`git show -U0` 显示旧三行是「两枚 needle + `toHaveLength(2)`」，新三行是「`WRITES` 七枚 + 循环 + 两枚计数锁 + 顺序反钉」；旧两枚 needle（`writeLastWorkspace(userIdRef.current, next)` 即 `:824`、`writeLastWorkspace(userIdRef.current, workspace.id)` 即 `:2443`）**逐字保留**在 `WRITES` 里（第 1、4 枚），`toHaveLength(2)`→`toHaveLength(7)` 是随实现同步加严，不是放宽 ⇒ 第 34 轮那两枚旧锁仍被覆盖。
- 计数锁严格性：`writeLastWorkspace\(` 与 `; syncAuthTierMirror\(\)` 都锁**恰好 7**，多出第 8 枚（无论带不带镜像）都红；顺序反钉 `syncAuthTierMirror(); writeLastWorkspace(` 命中 0（实测）。
- 注释污染复核（本批自己踩过的坑，我独立重算）：`auth-tier-host-mirror-reset.test.ts:186` 用 `/resetAuthTierMemory\(\)/g` 对整个 WV 计数 ⇒ 实测 WV 内带括号形态仍**恰好 1 枚**（`:1100`），新增注释里的同名串都是不带括号的写法，未污染该锁。
- 是否阻断：**否**。

```bash
git show --numstat 4692bf0 | cat
git show -U0 4692bf0 -- apps/desktop/tests/renderer/auth-tier-storage.test.ts | grep -E '^[-+]'
F=apps/desktop/src/renderer/src/components/WorkspaceView.tsx
grep -o 'resetAuthTierMemory()' "$F" | wc -l        # 1
grep -o 'syncAuthTierMirror(); writeLastWorkspace(' "$F" | wc -l   # 0
```

## 3. 非阻断发现（建议下一批处理）

| 编号 | 发现 | 位置 | 触发条件 | 影响 | 最小修法 |
| --- | --- | --- | --- | --- | --- |
| **N-1** | 装配线源码锁对「整行注释化」不敏感，双层锁（storage ⑤ 字面串/计数 + r36 效力）可齐绿 | `auth-tier-storage.test.ts:380-381` | 后续把某枚 `; syncAuthTierMirror()` 连同原行一起注释掉（真实回归形：调试时临时注掉忘恢复） | 触发面回到第 33 轮的 fail-open 而闸不响；正是本批想根除的那类缺陷 | 在 `:381` 后追加行级过滤锁：`expect(workspace.split(/\r?\n/).filter((l) => /;\s*syncAuthTierMirror\(\)/.test(l) && !/^\s*(\/\/|\*)/.test(l))).toHaveLength(7)`（我实测：真文件 7、任一枚整行注释化 6、七枚全注释 0，三种形都能区分）。注意锚必须打在行首，本批 7 枚行尾都带说明注释 |
| **N-2** | 五枚新腿挤在同一个 `test()` 里，能各自致红但不能各自报备 | `auth-tier-scope-mirror-r36.test.ts:86-112`（`LEGS` 表在 `:93-99`） | 任一腿漂 | 红报一条、其余四条状态未知，回归定位成本高 | 改 `test.each(LEGS)`（或用 `describe.each`），断言体不动 |
| **N-3** | 假件 `readLastWorkspace` 吞掉 uid 参数，换账号腿的作用域解析未过 uid 面 | `r36:55`（`mocks.scope` 单变量） | 若生产把 `tierScopeId()` 改成读缓存 uid / 错 uid | 效力层不会红（现由 `r36:162` 的逐字源码锁兜底） | 假件改为 `readLastWorkspace: (uid: string) => mocks.uidScope.get(uid) ?? null` 并让 `mocks.uid` 变更即换键，使「uid 用错」这一类在效力层当场红 |
| **N-4** | 计数锁是全文本口径，注释里出现 `writeLastWorkspace(` 或 `resetAuthTierMemory()` 会把锁推向假红（与本批已记载的 `:186` 污染同族，方向相反） | `storage:381`、`auth-tier-host-mirror-reset.test.ts:186` | 后续在 WV 写含同名带括号串的解释性注释 | 假红（不是假绿），但会让人去改锁而不是改码 | 两条锁都改成行级过滤（同 N-1 口径），或在 WV 注释规范里写明「不得写同名带括号串」——本批 `:1452` 的注释已自觉用了不带括号写法 |

## 4. 待拍登记（越出本批授权面，我未动码）

| 编号 | 事项 | 证据 | 为什么要拍 | 建议 |
| --- | --- | --- | --- | --- |
| **T-1** | `core/application/workspace-service.ts:90/106/118/130/147` 经 `persist(lastWorkspaceKey(...))` **写同一枚作用域指针**，且**不挂重镜像** | 该服务的 `selectWorkspace/selectSession/createWorkspace/archiveWorkspace` 在桌面装配里**零生产调用点**：`runtime/account.ts:94-95` 只用 `reset/dispose`，`runtime/services/plugins.ts:621/645/652` 只用 `getState/subscribe`，插件 API `plugins.ts:479` 只开读面 | 今天不构成旁路，任何明天复用这个服务的客户端都会绕过七枚触发面 ⇒ 又一个「界面说逐次确认、宿主位停在 allow」 | 要么在该服务上加「指针写必须走回调」的装配约束（或删掉未用的写面），要么在 `auth-tier-prefs.ts` 顶部注释里点名这个同名键的第二写手 |
| **T-2** | `WV:1375`（`resetWorkspaceState`）与 `WV:1452` 的 `if (activeId)` 守卫造成「UI 无活动工作区」与「档位作用域仍指盘上残留指针」可并存 | 十枚 `setActiveWorkspaceId` 调用里唯一不写盘的 `:1375`；`:1452` 在 `activeId===null` 时既不写指针也不重镜像 | 我逐条推演过镜像安全性：此形态下 `tierScopeId()` 命中的旧 id 若无归属相符的 `ws.*` 行则落内置层 `ask`，且 `:1100` 复位与 `:1438` prune 已各推一次 ⇒ **不是 fail-open，也不是本批引入**；但设置页 `hasTierScope()` 仍为真，用户会对着一个界面不存在的区配档 | 属交互口径（是否让「无活动区」时禁用用户层配档），与 S-1 同一族；建议并入 1097 待确认列表，不与本批捆绑 |
| **T-3** | 宿主位推送仍是「同步一次性、无读回、无重试」，而能改它的触发点由 prefs 6 处 + WV 2 处 增至 prefs 6 处 + WV 7 处 | `auth-tier-prefs.ts:83-91`（`void bridge.set…().then(记账, 吞错)`）、`app-ipc.ts:122-125`（无返回校验）、`host/tests/main/external-policy-account-reset.test.ts` 只覆盖切账号复位 | 回收方向落空＝少问一次（外部链继续免应答），这是既登记过的「待确认-5」；本批把它的发生频次抬了一档 | 拍一条最小护栏：`ask` 推送失败时重试一次或在下次任何 IPC 前重放（读回面需要新增协议，属越界，故列为待拍） |
| **T-4** | 五枚新腿只有「假件效力 + 源码装配锁」两级证据，缺真机腿 | 取证清单 §9 自陈（第 26–28 轮三条真机腿因无凭据链未跑通，本批未派） | 我这次也没跑真机（红线：不得启动带真实用户档案的 Electron） | 待有凭据链时补一条「真机换区 ⇒ 宿主位收」的一级证据；补跑前本报告不覆盖真机面 |
| **T-5**（已签，不必再拍） | 镜像一律按默认层解析（`resolveEffectiveTier(null)`），「当前会话单独选了更严档」不会约束外部链 | 调用点清点见 Q3；宿主侧确证槽位只在 MCP 服务边界被读（`harness-plugins.ts:285`、`withExternalConfirmPolicy` 体 `:340-342`），该路径**没有会话上下文** | 形制自洽（外部客户端发起的调用不归某会话），所以**本批没有把它变成缺陷**；但 `:2639` 这类「进会话」路径也推默认层，会让芯片显示与会话文案对**外部链**不再成立 | 拍一条口径：外部链只看工作区/内置层（现状，写进 CONTRACTS），还是要被当前会话的更严选档压住（需把会话 id 传进镜像，属行为改动） |

## 5. 我的自证读数（与工单基线对账）

| 项 | 工单/取证给的 | 我的独立读数 | 结论 |
| --- | --- | --- | --- |
| WV numstat | 5/5 | `git show --numstat 4692bf0`：5/5 | 同值 |
| WV 行位 | 全等行 hunk | 5 枚 `@@ -N +N @@`，N=1452/1565/2475/2573/2639 | 同值 |
| WV 规模 | 3991 行 / CRLF 3991 / md5 `124485688d…` | 3991 / 3991 / `124485688dea9fcbd7d7b93602b22990`（我做完 /tmp 变异后重取，未变） | 同值 |
| 枚数 | `writeLastWorkspace(`=7、`; syncAuthTierMirror()`=7、反序 0 | 7 / 7 / 0 | 同值 |
| 旧锁覆盖 | 第 34 轮两枚 needle 仍在 | `WRITES` 第 1、4 枚逐字为 `:824`、`:2443` 原串 | 成立 |
| 装配锁组号 | r36 头注写「storage ⑤ 组」 | `storage:328` describe 即「落盘 ⑤」，七枚锁在 `:377` 组内 | 成立（另注：`auth-tier-prefs.ts:364` 的注释写「⑥ 组」，⑥ 组实为效力例 ⇒ 该处指向偏松，属上一批留下的文案漂移，本批未动该文件，登记在文档面即可） |
| 用例数 | storage 25 例 / r36 5 例 | `grep -c '^  test('` → 25 / 5 | 同值 |
| 行级过滤锁（N-1 修法） | — | node 实跑：真文件 7；`824/1452/1565/2443/2475/2573/2639` 逐枚注释化各为 6；七枚全注释 0 | 修法可用，已在 /tmp 副本验证 |
| 我只新建了本文件 | — | `git status --porcelain` 仅 `?? docs/test-evidence/1097-accept-r36/`；该目录内 `e36-0*.out` 与 `d36-01-*.md` mtime 停在 21:38–21:48，本文件 22:04 | 未改任何既有取证件 |
| 收集面 | 新件确被跑到 | `vitest.config.ts:30` node 工程 include `tests/**/*.test.ts`（dom 只 `*.tsx`，`:41`） | 成立 |
| 载盘无关 | 默认层读侧实时读盘 | `auth-tier-prefs.ts:247-249`、`:290-294`、`:257-260`；`hydrateAuthTierMemory`（`:315-327`）只灌 `session.*` | 成立 ⇒ `:1452`/`:1565` 直接挂是安全的，r36 的判定与源码锁一致 |
| `resetAuthTierMemory()` 计数锁 | 未被注释污染 | 带括号串仍 1 枚（`:1100`） | 成立 |
| vitest/tsc/check:* 全套 | 工单给定（node 103/955、dom 15/123、仓根 127/1151、typecheck 0、contract-snapshot 0、check:docs 0 且 2215/1047/757=42.0%、26×5、C-09b 158、9 条探针逐条 exit=1 且 `PROBES_EXIT=0`、四文件 `probe:` 残留 0、产物 `index-qBWAqXtQ.js` 2,279,386 B / md5 `34a4cc4b…`） | **未复跑**（会写 `node_modules/.vite*` 缓存，违反本任务「不跑会写盘的命令」） | 按工单采信，列入下方范围限制 |

## 6. 范围限制（明确不背书的部分）

1. **未执行任何写盘命令**：vitest / tsc / `check:docs` / `contract-snapshot` / build 的全部读数都取自工单与 `e36-00`~`e36-04`，我只做了静态复算（`git show`、`grep -o | wc -l`、`sed -n`、`md5sum`）。这些读数若与盘面不符，以复跑为准。
2. **未跑真机腿**：宿主位随换区实际收放（尤其 `:2639` 这条最常用的路径）只有假件层证据，见 T-4。
3. **评审面严格限于三径 + 其直接契约依赖**（`auth-tier-prefs.ts`、`runtime/services/prefs.ts`、`services/prefs.ts` 桶、`core/domain/prefs.ts` 的键形状、宿主两枚文件、`vitest.config.ts`）。文档面（`docs/test-report.md:1436/:1599`、`CONTRACTS.md:330`、五件套）我只核了取证清单 §8 的口径是否自洽，未做全量文档评审。
4. 本文件是新建；同目录的 `.out` / `.md` 取证件一字未动，仓内其余文件一字未动（未 `git add`、未 commit、未 push）。
