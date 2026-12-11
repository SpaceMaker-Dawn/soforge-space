# 1097 第 36 轮 · 变更清单（d36-01）

工单：把档位镜像「重镜像」从两处作用域指针写点补全到七处（用户当次授权原话口径：「派编码实现补全 5 处」，并授权本批重跑一次 `npm run build`）。

## 0. 盘面

| 文件 | 状态 | 行数（`wc -l`） | md5（工作树） | 行尾 |
| --- | --- | --- | --- | --- |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` | M（5 行等行改写） | 3991（HEAD 同为 3991） | `124485688dea9fcbd7d7b93602b22990` | CRLF 3991 / 裸 LF 0 |
| `apps/desktop/tests/renderer/auth-tier-storage.test.ts` | M（:377 与 :379–:381 等行改写） | 494（HEAD 同为 494） | `aa1baa5c31c0919ec51574e6453164dc` | 裸 LF（与同目录既有测试件一致，非本批转换） |
| `apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts` | 新建 | 167 | `1864389fafe5a843f98cea0431d117c0` | 裸 LF |
| `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | 未改 | 369 | `9fd65e03f00e9568b42b5e004db40abd`（= 开工值 `9fd65e03…` 全串） | 裸 LF |

未 commit、未 push、未 `git add`（工单硬约束 5）。`git status --porcelain` 现值：2 枚 ` M` + 1 枚新增测试件 + 1 枚新增取证目录。

## 1. 七枚工作区指针写点：逐枚 before / after（原文逐字）

### `:824` — 自动回落（工作区被删/不可见后落到下一枚）（r34 M-2 原有）

现值（本批未动，列此作对照；before 与 after 同字）：
```ts
      writeLastWorkspace(userIdRef.current, next); syncAuthTierMirror() // 1097 第 34 轮 M-2：指针就是档位作用域——写它必须同批重镜像默认层，否则从配了 `full-access` 的工作区自动回落到未配的工作区时，界面说「逐次确认」而宿主位还停在 `allow`（外部链继续免应答）
```

（同上，未改。）

### `:1452` — 换账号重载后按新归属重设指针（本批新增）

before：
```ts
        if (activeId) writeLastWorkspace(targetUserId, activeId)
```

after：
```ts
        if (activeId) { writeLastWorkspace(targetUserId, activeId); syncAuthTierMirror() } // 1097 第 36 轮 R-1：换账号重载后指针被重设 ⇒ 同批重镜像。载盘不排在这条腿后面：`resetAuthTierMemory` 那条复位腿（调用点在 `:1100`，这里故意不带括器写——`tests/renderer/auth-tier-host-mirror-reset.test.ts:186` 是按整文件串计数 WV 调用点的，注释里出现同名带括号的串会把它算成第二处）同步跑完「清内存 → 按新归属载盘 → 推镜像」才轮到 `loadSessions`，且用户层读侧 `rawWorkspaceTier()` 每次实时读盘（`services/auth-tier-prefs.ts:290-294`）⇒ 这里挂重镜像不会推一个「尚未载盘」的默认值
```

### `:1565` — 可见集重排后的回落（含落空成 `null`）（本批新增）

before：
```ts
        writeLastWorkspace(targetUserId, next?.id ?? null)
```

after：
```ts
        writeLastWorkspace(targetUserId, next?.id ?? null); syncAuthTierMirror() // 1097 第 36 轮 R-1：可见集重排后的回落（含落空成 `null`）同样是换作用域——上面那条 prune 只在「删掉当下作用域那枚」时重镜像，指针自己挪走它管不着；落成 `null` 时生效链退回进程内标量，不重推就把上一个区的 `allow` 留在宿主位
```

### `:2443` — `selectWorkspace()`：点工作区列表换区（r34 M-2 原有）

现值（本批未动，列此作对照；before 与 after 同字）：
```ts
      writeLastWorkspace(userIdRef.current, workspace.id); syncAuthTierMirror() // 1097 第 34 轮 M-2：换工作区 = 换档位作用域，同指针写入处重镜像（与 `:824` 那条同源；模式轴的同一形制是 `clearThreadState` 里 `setComposerMode(defaultComposerMode(activeWorkspaceIdRef.current))`）
```

（同上，未改。）

### `:2475` — 新建并切入工作区（本批新增）

before：
```ts
        writeLastWorkspace(userIdRef.current, record.id)
```

after：
```ts
        writeLastWorkspace(userIdRef.current, record.id); syncAuthTierMirror() // 1097 第 36 轮 R-1：新建并切入的工作区必然没有 `ws.<id>` 行 ⇒ 默认层当场落回内置档，不重推就还是上一个区的值（回收方向的 fail-open）
```

### `:2573` — `reloadWorkspaceRecords` 的指针写点（归档 / 恢复两条腿）（本批新增）

before：
```ts
      writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)
```

after：
```ts
      writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current); syncAuthTierMirror() // 1097 第 36 轮 R-1：`reloadWorkspaceRecords` 的指针写点（归档 `:2587` 与恢复 `:2597` 两条腿都走这里）——`activeWorkspaceIdRef` 由 `:324` 的 `useLive` 同步更新，写进去的就是新作用域 ⇒ 与档位作用域同批落；恢复那条还能把区上配过的档抬回去，方向是双向的
```

### `:2639` — `selectSession` 跨工作区点会话（用户最常走）（本批新增）

before：
```ts
        writeLastWorkspace(userIdRef.current, session.workspaceId)
```

after：
```ts
        writeLastWorkspace(userIdRef.current, session.workspaceId); syncAuthTierMirror() // 1097 第 36 轮 R-1：`selectSession` 跨工作区点会话（`:2637` 的守卫保证真换区才走到）是用户最常走的指针写点，`:2443` 只挂了「点工作区列表」那条 ⇒ 从会话列表进配过档的区此前不抬、出去此前不收
```

形制说明：5 枚新增一律「同一行内追加 `; syncAuthTierMirror()`」，与 `:824` / `:2443` 同形；唯一例外是 `:1452`——它原本是单行 `if (activeId) writeLastWorkspace(...)`，为守住「不插新行」改成同花括号单行 `if (activeId) { writeLastWorkspace(…); syncAuthTierMirror() }`，没有换行、没有新增行。

## 2. 装配线源码锁改写（`apps/desktop/tests/renderer/auth-tier-storage.test.ts` 第 ⑤ 组）

before（`:377`、`:379`–`:381`，逐字）：
```ts
  test('M-2 装配线锁：两处工作区指针写点真的重镜像（只测档位模块自身不算挂上）', () => {
    const workspace = read(WORKSPACE)
    expect(workspace).toContain('writeLastWorkspace(userIdRef.current, next); syncAuthTierMirror()') // `:824` 自动回落那条腿
    expect(workspace).toContain('writeLastWorkspace(userIdRef.current, workspace.id); syncAuthTierMirror()') // `:2443` `selectWorkspace()`
    expect(workspace.match(/; syncAuthTierMirror\(\)/g)).toHaveLength(2) // 触发面按评审给的最小形制扩两处，多一处少一处都算漂
```

after（同区间、同 5 行）：
```ts
  test('M-2/R-36 装配线锁：七处工作区指针写点各自真的重镜像（第 34 轮只挂两枚，第 36 轮补到七枚）', () => {
    const workspace = read(WORKSPACE)
    const WRITES = ['writeLastWorkspace(userIdRef.current, next)', 'writeLastWorkspace(targetUserId, activeId)', 'writeLastWorkspace(targetUserId, next?.id ?? null)', 'writeLastWorkspace(userIdRef.current, workspace.id)', 'writeLastWorkspace(userIdRef.current, record.id)', 'writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)', 'writeLastWorkspace(userIdRef.current, session.workspaceId)'] // 逐枚点名 `:824` / `:1452` / `:1565` / `:2443` / `:2475` / `:2573` / `:2639`——少一枚即红，不接受「反正都挂过」
    for (const write of WRITES) expect(workspace, `${write} 之后没挂 syncAuthTierMirror()`).toContain(`${write}; syncAuthTierMirror()`)
    expect(workspace.match(/writeLastWorkspace\(/g), '生产写点仍恰好七枚（没少写指针，也没多挂镜像）').toHaveLength(7); expect(workspace.match(/; syncAuthTierMirror\(\)/g), '触发面必须正好七枚，多一处少一处都算漂').toHaveLength(7); expect(workspace, '顺序反了等于没挂（先按旧作用域推一次、再把指针挪走）').not.toContain('syncAuthTierMirror(); writeLastWorkspace(')
```

锁形制变化：`toContain` 两枚完整串 → 逐枚点名 7 枚完整串（`WRITES` 表驱动，少一枚即红且报出是哪枚）；`toHaveLength(2)` → 两枚计数锁 `writeLastWorkspace\(` = 7、`; syncAuthTierMirror\(\)` = 7（前者防「少写指针 / 多挂镜像」，后者防触发面漂移）；新增顺序反证锁 `not.toContain('syncAuthTierMirror(); writeLastWorkspace(')`（先按旧作用域推一次再挪指针 = 等于没挂）。

该测试件 494 行不变、例数不变（25 例），改动落在原行位 ⇒ 硬约束 3 满足。

## 3. 新增效力层测试件（`apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts`，node 工程，5 例）

- :85 describe — 1097 第 36 轮 · R-1 效力层：五枚新增指针写点各自「写指针 ⇒ 推镜像」
- :86 test — 五枚腿逐枚过一遍：指针挪完那一刻生效链已变但宿主位不动，`syncAuthTierMirror()` 才跟上——漏挂即停在 `allow`
- :114 test — 收严：两枚都配了同一档的区之间挪指针，`syncAuthTierMirror()` 照推一次（不把「值没变」当成「不用推」）
- :130 describe — 1097 第 36 轮 · R-1 语义判定：`:1452`/`:1565` 排在载盘之前还是之后
- :131 test — 默认层镜像与会话载盘无关：盘上有区行而内存未载 ⇒ `syncAuthTierMirror()` 推的就是盘上那档
- :141 test — 换账号后同一枚 sync 只收不抬：盘上行 `owner` 不命中当下 uid ⇒ 落回内置层并推 ask
- :157 test — 顺序源码锁：`resetAuthTierMemory()` 同步跑在 `loadSessions()` 之前，且复位体内是「清标量 → 载盘 → 推镜像」

五枚腿的表驱动（`auth-tier-scope-mirror-r36.test.ts:93-99`，逐字）：
```ts
    const LEGS: Array<[string, string | null, 'allow' | 'ask']> = [
      [':1452 换账号重载后重设指针 → 新账号名下没配过的区', 'ws-fresh', 'ask'],
      [':1565 可见集重排后的回落 → 落空（无作用域，读进程内标量）', null, 'ask'],
      [':2475 新建并切入工作区 → 必然没有 `ws.<id>` 行', 'ws-new', 'ask'],
      [':2573 reloadWorkspaceRecords 回落 → 另一枚配过 full-access 的区', 'ws-raised', 'allow'],
      [':2639 selectSession 跨工作区点会话 → 未配过的区', 'ws-bare', 'ask'],
    ]
```

每枚腿内三件事：① 生效链当场随指针变（`resolveEffectiveTier(null).tier`）；② 「只挪指针不重镜像」时推送次数＝0（钉缺陷形状）；③ 调 `syncAuthTierMirror()` 后恰推 1 次，且载荷键集为 allow→`[policyOverride, policyReason]` / ask→`[policyOverride]`。

假件口径照抄 storage 件（`mocks.uid/scope/rows/writePluginValue/setExternalConfirmPolicy`），差别只在 `readLastWorkspace: () => mocks.scope` 让作用域可控地变，于是能测「指针挪走 ⇒ 生效链当场变、宿主位不跟着变」这一缺陷形状（`pushes()` 长度为 0）。

## 4. 反向注入探针（工单硬约束 4：每条新断言都要能反向注入变红）

脚本 `scripts/e36-00-probes.mjs`，读数件 `e36-01-probes.out`（终态 `PROBES_EXIT=0`：注入前绿 → 注入后红 → 按原始字节回写同 md5 → 回退后再绿；注入串一律带 `probe:` 前缀，收尾做字面量残留普查 = 0）。

| # | 探针 | 期望变红的锁 |
| --- | --- | --- |
| 1 | P-R36a `:1452` 换账号重载后重设指针不重镜像 | ⑤逐枚装配锁（该 needle）+ 计数锁 7 红 |
| 2 | P-R36b `:1565` 可见集重排回落不重镜像 | ⑤逐枚装配锁（该 needle）+ 计数锁 7 红 |
| 3 | P-R36c `:2475` 新建并切入工作区不重镜像 | ⑤逐枚装配锁（该 needle）+ 计数锁 7 红 |
| 4 | P-R36d `:2573` 名单重载回落不重镜像 | ⑤逐枚装配锁（该 needle）+ 计数锁 7 红 |
| 5 | P-R36e `:2639` selectSession 跨区不重镜像（用户最常走的那枚） | ⑤逐枚装配锁（该 needle）+ 计数锁 7 红 |
| 6 | P-R36g 五枚新腿一次全摘（写了函数、调用点没挂上） | 计数锁 `toHaveLength(7)` 与五枚 needle 齐红——这条专门证「装配锁不是只读一个函数名就过关」 |
| 7 | P-R36h `:2639` 顺序反钉（先推镜像、再挪指针） | ⑤顺序反证锁 `not.toContain("syncAuthTierMirror(); writeLastWorkspace(")` 与该枚 needle 齐红（反着挂等于没挂：推的是旧作用域的档） |
| 8 | P-R36f `syncAuthTierMirror()` 掏空成空函数（调用点全在、什么都不推） | 源码串锁**不会**红（串还在）；r36 效力层五枚腿断言 + storage ⑥「M-2 效力层」必须红 ⇒ 效力锁托住了装配锁的盲区 |
| 9 | P-R36i 回归对照：摘掉 prune 收尾那枚重镜像（第 34 轮 M-2 的收盘腿） | storage ⑥「盘上坏值被 prune 收掉当下作用域那枚时也要重镜像」红 ⇒ 本批没把上一批的腿改坏，新锁也没掩盖它 |

其中 P-R36g 是「写了函数、调用点没挂上」的整体摘除腿，P-R36f 是「调用点在、被调函数被掏空」腿——两条合起来堵工单点名的假绿面：只有源码 needle 锁时，掏空函数体不会红，必须靠效力层断言兜住。

## 5. 本批动过的行号 ∩ 文档引用行号

扫描面：`docs/**` 全量文件系统递归 169 份文档（不用 `git ls-files docs`——`core.quotePath` 会吞掉 140 份非 ASCII 文件名），命中引用四个文件的行锚 375 枚。详见 `e36-04-doc-anchors.out`。

| 本批动过的行 | 相交锚 | 判定 |
| --- | --- | --- |
| `WorkspaceView.tsx` `:1452`/`:1565`/`:2475`/`:2573`/`:2639` | `docs/02-需求/1089-极简模式与分析模式/1089-极简模式与分析模式-需求清单.md:67` → `WorkspaceView.tsx:2621-2665` | 唯一相交。该锚是 B-20（整理失败/无模型时不自动降级出图）的区间锚，`organizePrompt` 符号在 `:393`/`:3298`/`:3328`/`:3717`，本次只在 `:2639` 追加了一个与整理链路无关的镜像调用 ⇒ 区间内符号集合与断言真值都不变，**不失真**。`check:docs` 计数与开工基线一字未动（见 `e36-00-gates.out`）互相印证。 |

其余 374 枚锚：行号全部仍指同一行（等行改写），无需复算。`auth-tier-storage.test.ts` 的 6 枚锚相交 0（改动在 `:377`/`:379`–`:381`，锚在别处）；`auth-tier-prefs.ts` 的 92 枚锚相交 0（该文件本批未改）。

## 6. 语义判断题：`:1452` / `:1565` 直接挂，还是排在载盘之后挂？

**结论：直接挂（本批即按此落码），不必排在 `hydrateAuthTierMemory()` 之后。** 判据三条，每条都有断言承接：

1. **默认层与会话载盘无关**。`resolveEffectiveTier()` 的用户层读侧是 `rawWorkspaceTier()`（`auth-tier-prefs.ts:290-294`），每次 `ownedRow(WS_PREFIX + scope)?.[DEFAULT_TIER_FIELD]` 实时读盘并过归属闸；`hydrateAuthTierMemory()` 灌的是会话层行（`session.` 前缀），不是 `ws.` 行。⇒ 新件例 3「默认层镜像与会话载盘无关」：`authTierMemorySize()` 为 0 时 `syncAuthTierMirror()` 仍推出 `[{ policyOverride: 'allow', policyReason: 'auth.tier.full-access' }]` 且 `resolveEffectiveTier(null).source === 'workspace'`。
2. **唯一「尚未载盘」风险源已被复位腿消掉**。进程内标量 `runtimeDefaultTier` 才是「无作用域时」的回退位；WV `:1100` 的 `resetAuthTierMemory()` 同步跑在 `void handlersRef.current?.loadSessions()` 之前，而 prefs `:149-153` 的复位体是 `clear → runtimeDefaultTier = null; hydrateAuthTierMemory() → pushExternalConfirmPolicy(...)`——即 `:1452` 天然排在载盘之后。⇒ 新件例 5 的两枚顺序源码锁。
3. **换账号后同一枚 `sync` 只会「收」不会「误抬」**。新归属账号读不到别人的 `ws.` 行（`ownedRow` 归属闸），生效链落回内置档 ⇒ 镜像把宿主位收到 `ask`，方向是安全的。⇒ 新件例 4：`mocks.uid` 换成 `user-2` 后同一枚 `syncAuthTierMirror()` 推 `ask`，且原账号的 `ws.ws-alpha` 行仍在盘上（不越界删）。

反过来说，若刻意把 `:1452` 排在载盘之后，需要把镜像调用挪进异步链（`loadSessions()` 之后），那会让「指针已换、作用域已换，宿主位还停在旧区」的窗口变长——与本批要修的 fail-open 相反。故不采。

## 7. 两组计数（工单硬约束 2 要求分开报）

| 口径 | 开工值 | 本批后 |
| --- | --- | --- |
| `syncAuthTierMirror()` 的**调用面**（WV 内生产写点） | 2 枚（`:824`、`:2443`） | **7 枚**（`:824`/`:1452`/`:1565`/`:2443`/`:2475`/`:2573`/`:2639`）；WV 内 `writeLastWorkspace(` 同为 7 枚 |
| `pushExternalConfirmPolicy` 在 `auth-tier-prefs.ts` 内的行号 | `:104` / `:137` / `:145` / `:152` / `:341` / `:367` | **不变**（该文件本批未改，md5 回到开工值） |
| `CONTRACTS.md:330` 现文案「六处镜像推送点」 | 指上一行的 prefs 内六处 | **仍成立**，本批不动它；`syncAuthTierMirror` 的导出定义仍在 `:366`（调用面 2→7 不改变导出面） |
| `test-report.md:1599` 现口径「两处作用域指针写点各调一次」 | 2 | **本批后失真**（见第 8 节） |

## 8. 文档面建议跟改的行（本批按硬约束 2 未改 `docs/**`）

| 文件:行 | 现文案要点 | 建议改成 |
| --- | --- | --- |
| `docs/test-report.md:1599` | 「`:366` 的 `syncAuthTierMirror` 导出由 `WorkspaceView.tsx` 的 `:824` 自动回落与 `:2443` 的 `selectWorkspace()` 各调一次，两处都紧贴同线的 `writeLastWorkspace` 指针写入……装配线源码锁在 `auth-tier-storage.test.ts` 第 ⑤ 组」 | 触发面 2→7（补 `:1452`/`:1565`/`:2475`/`:2573`/`:2639`）；装配锁形状改述为「7 枚完整串 + 两枚计数锁 + 顺序反证锁」；效力例位置补一句「另有 `auth-tier-scope-mirror-r36.test.ts`（5 例：五枚新腿 + 载盘顺序判定）」。**这是本批最主要的失真句。** |
| `docs/CONTRACTS.md:330` | 「两处作用域指针写点重镜像」（同句另有「六处镜像推送点」） | 「两处」→「七处」；「六处镜像推送点」保持不动，建议同句加一句限定以免两组数被读者混为一谈（六处 = prefs 内 `pushExternalConfirmPolicy` 调用；七处 = WV 内指针写点重镜像）。 |
| `docs/test-report.md:1436` | 「回收面五腿 + 一处重镜像 = 已落码（第 29 轮起）」 | 该口径自第 34 轮 M-2 起就已偏低（r34 是两条 prune 各自重镜像 + 两枚指针腿），本批又 +5 ⇒ 建议一并改成「回收面五腿 + 指针写点七处重镜像」，并在同段加第 36 轮台账行。**这是上一批欠同步、非本批新增的失真。** |
| `docs/02-需求/1097-…/1097-…-需求清单.md:71`（B-09）、`:200`（第 35 轮行） | B-09 现描述只覆盖回收面复位 | 追加第 36 轮括注：指针写点重镜像补全到七处；同步在尾部加一行「第 36 轮 · R-1」台账。 |
| `docs/02-需求/1097-…/1097-…-实施方案.md:51`（I-08）、`:93`（第 35 轮 · 同步批行） | 同上 | 加一行「第 36 轮 · R-1：五枚指针写点补挂重镜像，装配锁由 2→7」。 |
| `docs/02-需求/1097-…/1097-…-前端对接文档.md:44`（FE-13） | 设置页作用域承诺口径 | 无需改文案，但 FE-13 若点名「哪几种换区路径会立刻反映档位」，可补 `:2639` 这条（从会话列表进区）。 |
| `docs/test-report.md:1599` 附近的尾锚 | — | 改文档时注意：`test-report.md` 的行锚被 `check:docs` 逐条扫，新增台账行请一律**追加到文件尾**并复算，别在中间插行（会漂下一批的闸）。 |

## 9. 残余与未执行项

- **真实运行腿仍未执行**（第 26–28 轮的三条真机腿因无凭据链未跑通，本批工单也未派）：五枚新腿目前只有「假件层效力 + 源码装配锁」两级证据，缺「Electron 真机换区 ⇒ 宿主位跟着收」的一级证据。
- `:2573` 的语义更正：工单写「删除当前工作区后的回落」，实读为 `reloadWorkspaceRecords` 的指针写点（归档 `:2587`、恢复 `:2597` 两条腿都经过它）。行号与「必须挂」的结论不变，描述按盘面更正（代码注释里也是按实写）。
- 注释污染计数锁的坑（本批踩过并已在 `:1452` 注释里写明）：`auth-tier-host-mirror-reset.test.ts:186` 用 `/resetAuthTierMemory\(\)/g` 对整个 WV 计数，注释里出现同名带括号串会被算成第二处调用点。
- `e36-00-gates.out` 的 node 首轮曾 `EXIT=1`（1 例红即上面那条计数锁），修注释后终态 EXIT 0；该件记录的是终态读数，中间态只在本清单留痕。
- 本批未动 `auth-tier-prefs.ts` 行为、未抬 DB schema、未新增表/IPC 频道/协议枚举、未读任何凭据文件、未启动 Electron（故无 `--user-data-dir` 临时目录需要清理）。

