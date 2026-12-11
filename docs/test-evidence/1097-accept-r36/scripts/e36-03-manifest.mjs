// 1097 第 36 轮 · 变更清单生成器（before/after 一律从「盘上文件」与「git show HEAD」逐字取，不手抄，防转述失真）
// 用法：node docs/test-evidence/1097-accept-r36/scripts/e36-03-manifest.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const WV = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const ST = 'apps/desktop/tests/renderer/auth-tier-storage.test.ts'
const NEW = 'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts'

const disk = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n').split('\n')
const head = (rel) => {
  const r = spawnSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) throw new Error('git show failed: ' + rel)
  return r.stdout.replace(/\r\n/g, '\n').split('\n')
}
const fence = (s) => '```ts\n' + s + '\n```'
const w = WV.split('/')
const st = disk(ST), stH = head(ST), nwt = disk(NEW)

const OUT = []
OUT.push('# 1097 第 36 轮 · 变更清单（d36-01）')
OUT.push('')
OUT.push('工单：把档位镜像「重镜像」从两处作用域指针写点补全到七处（用户当次授权原话口径：「派编码实现补全 5 处」，并授权本批重跑一次 `npm run build`）。')
OUT.push('')
OUT.push('## 0. 盘面')
OUT.push('')
OUT.push('| 文件 | 状态 | 行数（`wc -l`） | md5（工作树） | 行尾 |')
OUT.push('| --- | --- | --- | --- | --- |')
const md5 = (rel) => spawnSync('node', ['-e', 'process.stdout.write(require("node:crypto").createHash("md5").update(require("node:fs").readFileSync(process.argv[1])).digest("hex"))', rel], { cwd: ROOT, encoding: 'utf8' }).stdout
const wc = (rel) => spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0]
OUT.push('| `' + WV + '` | M（5 行等行改写） | ' + wc(WV) + '（HEAD 同为 3991） | `' + md5(WV) + '` | CRLF 3991 / 裸 LF 0 |')
OUT.push('| `' + ST + '` | M（:377 与 :379–:381 等行改写） | ' + wc(ST) + '（HEAD 同为 494） | `' + md5(ST) + '` | 裸 LF（与同目录既有测试件一致，非本批转换） |')
OUT.push('| `' + NEW + '` | 新建 | ' + wc(NEW) + ' | `' + md5(NEW) + '` | 裸 LF |')
OUT.push('| `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | 未改 | 369 | `' + md5('apps/desktop/src/renderer/src/services/auth-tier-prefs.ts') + '`（= 开工值 `9fd65e03…` 全串） | 裸 LF |')
OUT.push('')
OUT.push('未 commit、未 push、未 `git add`（工单硬约束 5）。`git status --porcelain` 现值：2 枚 ` M` + 1 枚新增测试件 + 1 枚新增取证目录。')
OUT.push('')

OUT.push('## 1. 七枚工作区指针写点：逐枚 before / after（原文逐字）')
OUT.push('')
const SITES = [
  [824, 'r34 M-2 原有', '自动回落（工作区被删/不可见后落到下一枚）'],
  [1452, '本批新增', '换账号重载后按新归属重设指针'],
  [1565, '本批新增', '可见集重排后的回落（含落空成 `null`）'],
  [2443, 'r34 M-2 原有', '`selectWorkspace()`：点工作区列表换区'],
  [2475, '本批新增', '新建并切入工作区'],
  [2573, '本批新增', '`reloadWorkspaceRecords` 的指针写点（归档 / 恢复两条腿）'],
  [2639, '本批新增', '`selectSession` 跨工作区点会话（用户最常走）'],
]
const wvH = head(WV)
for (const [ln, tag, what] of SITES) {
  OUT.push('### `:' + ln + '` — ' + what + '（' + tag + '）')
  OUT.push('')
  const same = wvH[ln - 1] === disk(WV)[ln - 1]
  OUT.push(same ? '现值（本批未动，列此作对照；before 与 after 同字）：' : 'before：')
  OUT.push(fence(wvH[ln - 1]))
  if (same) { OUT.push(''); OUT.push('（同上，未改。）'); OUT.push(''); continue }
  OUT.push('')
  OUT.push('after：')
  OUT.push(fence(disk(WV)[ln - 1]))
  OUT.push('')
}
OUT.push('形制说明：5 枚新增一律「同一行内追加 `; syncAuthTierMirror()`」，与 `:824` / `:2443` 同形；唯一例外是 `:1452`——它原本是单行 `if (activeId) writeLastWorkspace(...)`，'
  + '为守住「不插新行」改成同花括号单行 `if (activeId) { writeLastWorkspace(…); syncAuthTierMirror() }`，没有换行、没有新增行。')
OUT.push('')

OUT.push('## 2. 装配线源码锁改写（`' + ST + '` 第 ⑤ 组）')
OUT.push('')
OUT.push('before（`:377`、`:379`–`:381`，逐字）：')
OUT.push(fence([stH[376], stH[377], stH[378], stH[379], stH[380]].join('\n')))
OUT.push('')
OUT.push('after（同区间、同 5 行）：')
OUT.push(fence([st[376], st[377], st[378], st[379], st[380]].join('\n')))
OUT.push('')
OUT.push('锁形制变化：`toContain` 两枚完整串 → 逐枚点名 7 枚完整串（`WRITES` 表驱动，少一枚即红且报出是哪枚）；'
  + '`toHaveLength(2)` → 两枚计数锁 `writeLastWorkspace\\(` = 7、`; syncAuthTierMirror\\(\\)` = 7（前者防「少写指针 / 多挂镜像」，后者防触发面漂移）；'
  + '新增顺序反证锁 `not.toContain(\'syncAuthTierMirror(); writeLastWorkspace(\')`（先按旧作用域推一次再挪指针 = 等于没挂）。')
OUT.push('')
OUT.push('该测试件 494 行不变、例数不变（25 例），改动落在原行位 ⇒ 硬约束 3 满足。')
OUT.push('')

OUT.push('## 3. 新增效力层测试件（`' + NEW + '`，node 工程，5 例）')
OUT.push('')
for (let i = 0; i < nwt.length; i++) {
  const m = nwt[i].match(/^\s*(test|describe)\('([^']+)/)
  if (m) OUT.push('- :' + (i + 1) + ' ' + m[1] + ' — ' + m[2])
}
OUT.push('')
OUT.push('五枚腿的表驱动（`' + NEW.split('/').pop() + ':93-99`，逐字）：')
OUT.push(fence(nwt.slice(92, 99).join('\n')))
OUT.push('')
OUT.push('每枚腿内三件事：① 生效链当场随指针变（`resolveEffectiveTier(null).tier`）；② 「只挪指针不重镜像」时推送次数＝0（钉缺陷形状）；'
  + '③ 调 `syncAuthTierMirror()` 后恰推 1 次，且载荷键集为 allow→`[policyOverride, policyReason]` / ask→`[policyOverride]`。')
OUT.push('')
OUT.push('假件口径照抄 storage 件（`mocks.uid/scope/rows/writePluginValue/setExternalConfirmPolicy`），差别只在 `readLastWorkspace: () => mocks.scope` 让作用域可控地变，'
  + '于是能测「指针挪走 ⇒ 生效链当场变、宿主位不跟着变」这一缺陷形状（`pushes()` 长度为 0）。')
OUT.push('')

OUT.push('## 4. 反向注入探针（工单硬约束 4：每条新断言都要能反向注入变红）')
OUT.push('')
OUT.push('脚本 `scripts/e36-00-probes.mjs`，读数件 `e36-01-probes.out`（终态 `PROBES_EXIT=0`：注入前绿 → 注入后红 → 按原始字节回写同 md5 → 回退后再绿；'
  + '注入串一律带 `probe:` 前缀，收尾做字面量残留普查 = 0）。')
OUT.push('')
const probeSrc = readFileSync(join(ROOT, 'docs/test-evidence/1097-accept-r36/scripts/e36-00-probes.mjs'), 'utf8')
const ids = [...probeSrc.matchAll(/id: '([^']*)'/g)].map((m) => m[1])
const expects = [...probeSrc.matchAll(/expect: '([^']*)'/g)].map((m) => m[1])
OUT.push('| # | 探针 | 期望变红的锁 |')
OUT.push('| --- | --- | --- |')
ids.forEach((id, i) => OUT.push('| ' + (i + 1) + ' | ' + id + ' | ' + (expects[i] || '—') + ' |'))
OUT.push('')
OUT.push('其中 P-R36g 是「写了函数、调用点没挂上」的整体摘除腿，P-R36f 是「调用点在、被调函数被掏空」腿——'
  + '两条合起来堵工单点名的假绿面：只有源码 needle 锁时，掏空函数体不会红，必须靠效力层断言兜住。')
OUT.push('')

OUT.push('## 5. 本批动过的行号 ∩ 文档引用行号')
OUT.push('')
OUT.push('扫描面：`docs/**` 全量文件系统递归 169 份文档（不用 `git ls-files docs`——`core.quotePath` 会吞掉 140 份非 ASCII 文件名），命中引用四个文件的行锚 375 枚。详见 `e36-04-doc-anchors.out`。')
OUT.push('')
OUT.push('| 本批动过的行 | 相交锚 | 判定 |')
OUT.push('| --- | --- | --- |')
OUT.push('| `' + w.pop() + '` `:1452`/`:1565`/`:2475`/`:2573`/`:2639` | `docs/02-需求/1089-极简模式与分析模式/1089-极简模式与分析模式-需求清单.md:67` → `WorkspaceView.tsx:2621-2665` | 唯一相交。该锚是 B-20（整理失败/无模型时不自动降级出图）的区间锚，`organizePrompt` 符号在 `:393`/`:3298`/`:3328`/`:3717`，本次只在 `:2639` 追加了一个与整理链路无关的镜像调用 ⇒ 区间内符号集合与断言真值都不变，**不失真**。`check:docs` 计数与开工基线一字未动（见 `e36-00-gates.out`）互相印证。 |')
OUT.push('')
OUT.push('其余 374 枚锚：行号全部仍指同一行（等行改写），无需复算。`auth-tier-storage.test.ts` 的 6 枚锚相交 0（改动在 `:377`/`:379`–`:381`，锚在别处）；`auth-tier-prefs.ts` 的 92 枚锚相交 0（该文件本批未改）。')
OUT.push('')

OUT.push('## 6. 语义判断题：`:1452` / `:1565` 直接挂，还是排在载盘之后挂？')
OUT.push('')
OUT.push('**结论：直接挂（本批即按此落码），不必排在 `hydrateAuthTierMemory()` 之后。** 判据三条，每条都有断言承接：')
OUT.push('')
OUT.push('1. **默认层与会话载盘无关**。`resolveEffectiveTier()` 的用户层读侧是 `rawWorkspaceTier()`（`auth-tier-prefs.ts:290-294`），每次 `ownedRow(WS_PREFIX + scope)?.[DEFAULT_TIER_FIELD]` 实时读盘并过归属闸；'
  + '`hydrateAuthTierMemory()` 灌的是会话层行（`session.` 前缀），不是 `ws.` 行。⇒ 新件例 3「默认层镜像与会话载盘无关」：`authTierMemorySize()` 为 0 时 `syncAuthTierMirror()` 仍推出 `[{ policyOverride: \'allow\', policyReason: \'auth.tier.full-access\' }]` 且 `resolveEffectiveTier(null).source === \'workspace\'`。')
OUT.push('2. **唯一「尚未载盘」风险源已被复位腿消掉**。进程内标量 `runtimeDefaultTier` 才是「无作用域时」的回退位；WV `:1100` 的 `resetAuthTierMemory()` 同步跑在 `void handlersRef.current?.loadSessions()` 之前，'
  + '而 prefs `:149-153` 的复位体是 `clear → runtimeDefaultTier = null; hydrateAuthTierMemory() → pushExternalConfirmPolicy(...)`——即 `:1452` 天然排在载盘之后。⇒ 新件例 5 的两枚顺序源码锁。')
OUT.push('3. **换账号后同一枚 `sync` 只会「收」不会「误抬」**。新归属账号读不到别人的 `ws.` 行（`ownedRow` 归属闸），生效链落回内置档 ⇒ 镜像把宿主位收到 `ask`，方向是安全的。'
  + '⇒ 新件例 4：`mocks.uid` 换成 `user-2` 后同一枚 `syncAuthTierMirror()` 推 `ask`，且原账号的 `ws.ws-alpha` 行仍在盘上（不越界删）。')
OUT.push('')
OUT.push('反过来说，若刻意把 `:1452` 排在载盘之后，需要把镜像调用挪进异步链（`loadSessions()` 之后），那会让「指针已换、作用域已换，宿主位还停在旧区」的窗口变长——与本批要修的 fail-open 相反。故不采。')
OUT.push('')

OUT.push('## 7. 两组计数（工单硬约束 2 要求分开报）')
OUT.push('')
OUT.push('| 口径 | 开工值 | 本批后 |')
OUT.push('| --- | --- | --- |')
OUT.push('| `syncAuthTierMirror()` 的**调用面**（WV 内生产写点） | 2 枚（`:824`、`:2443`） | **7 枚**（`:824`/`:1452`/`:1565`/`:2443`/`:2475`/`:2573`/`:2639`）；WV 内 `writeLastWorkspace(` 同为 7 枚 |')
OUT.push('| `pushExternalConfirmPolicy` 在 `auth-tier-prefs.ts` 内的行号 | `:104` / `:137` / `:145` / `:152` / `:341` / `:367` | **不变**（该文件本批未改，md5 回到开工值） |')
OUT.push('| `CONTRACTS.md:330` 现文案「六处镜像推送点」 | 指上一行的 prefs 内六处 | **仍成立**，本批不动它；`syncAuthTierMirror` 的导出定义仍在 `:366`（调用面 2→7 不改变导出面） |')
OUT.push('| `test-report.md:1599` 现口径「两处作用域指针写点各调一次」 | 2 | **本批后失真**（见第 8 节） |')
OUT.push('')

OUT.push('## 8. 文档面建议跟改的行（本批按硬约束 2 未改 `docs/**`）')
OUT.push('')
OUT.push('| 文件:行 | 现文案要点 | 建议改成 |')
OUT.push('| --- | --- | --- |')
OUT.push('| `docs/test-report.md:1599` | 「`:366` 的 `syncAuthTierMirror` 导出由 `WorkspaceView.tsx` 的 `:824` 自动回落与 `:2443` 的 `selectWorkspace()` 各调一次，两处都紧贴同线的 `writeLastWorkspace` 指针写入……装配线源码锁在 `auth-tier-storage.test.ts` 第 ⑤ 组」 | 触发面 2→7（补 `:1452`/`:1565`/`:2475`/`:2573`/`:2639`）；装配锁形状改述为「7 枚完整串 + 两枚计数锁 + 顺序反证锁」；效力例位置补一句「另有 `auth-tier-scope-mirror-r36.test.ts`（5 例：五枚新腿 + 载盘顺序判定）」。**这是本批最主要的失真句。** |')
OUT.push('| `docs/CONTRACTS.md:330` | 「两处作用域指针写点重镜像」（同句另有「六处镜像推送点」） | 「两处」→「七处」；「六处镜像推送点」保持不动，建议同句加一句限定以免两组数被读者混为一谈（六处 = prefs 内 `pushExternalConfirmPolicy` 调用；七处 = WV 内指针写点重镜像）。 |')
OUT.push('| `docs/test-report.md:1436` | 「回收面五腿 + 一处重镜像 = 已落码（第 29 轮起）」 | 该口径自第 34 轮 M-2 起就已偏低（r34 是两条 prune 各自重镜像 + 两枚指针腿），本批又 +5 ⇒ 建议一并改成「回收面五腿 + 指针写点七处重镜像」，并在同段加第 36 轮台账行。**这是上一批欠同步、非本批新增的失真。** |')
OUT.push('| `docs/02-需求/1097-…/1097-…-需求清单.md:71`（B-09）、`:200`（第 35 轮行） | B-09 现描述只覆盖回收面复位 | 追加第 36 轮括注：指针写点重镜像补全到七处；同步在尾部加一行「第 36 轮 · R-1」台账。 |')
OUT.push('| `docs/02-需求/1097-…/1097-…-实施方案.md:51`（I-08）、`:93`（第 35 轮 · 同步批行） | 同上 | 加一行「第 36 轮 · R-1：五枚指针写点补挂重镜像，装配锁由 2→7」。 |')
OUT.push('| `docs/02-需求/1097-…/1097-…-前端对接文档.md:44`（FE-13） | 设置页作用域承诺口径 | 无需改文案，但 FE-13 若点名「哪几种换区路径会立刻反映档位」，可补 `:2639` 这条（从会话列表进区）。 |')
OUT.push('| `docs/test-report.md:1599` 附近的尾锚 | — | 改文档时注意：`test-report.md` 的行锚被 `check:docs` 逐条扫，新增台账行请一律**追加到文件尾**并复算，别在中间插行（会漂下一批的闸）。 |')
OUT.push('')

OUT.push('## 9. 残余与未执行项')
OUT.push('')
OUT.push('- **真实运行腿仍未执行**（第 26–28 轮的三条真机腿因无凭据链未跑通，本批工单也未派）：五枚新腿目前只有「假件层效力 + 源码装配锁」两级证据，缺「Electron 真机换区 ⇒ 宿主位跟着收」的一级证据。')
OUT.push('- `:2573` 的语义更正：工单写「删除当前工作区后的回落」，实读为 `reloadWorkspaceRecords` 的指针写点（归档 `:2587`、恢复 `:2597` 两条腿都经过它）。行号与「必须挂」的结论不变，描述按盘面更正（代码注释里也是按实写）。')
OUT.push('- 注释污染计数锁的坑（本批踩过并已在 `:1452` 注释里写明）：`auth-tier-host-mirror-reset.test.ts:186` 用 `/resetAuthTierMemory\\(\\)/g` 对整个 WV 计数，注释里出现同名带括号串会被算成第二处调用点。')
OUT.push('- `e36-00-gates.out` 的 node 首轮曾 `EXIT=1`（1 例红即上面那条计数锁），修注释后终态 EXIT 0；该件记录的是终态读数，中间态只在本清单留痕。')
OUT.push('- 本批未动 `auth-tier-prefs.ts` 行为、未抬 DB schema、未新增表/IPC 频道/协议枚举、未读任何凭据文件、未启动 Electron（故无 `--user-data-dir` 临时目录需要清理）。')
OUT.push('')

const target = join(ROOT, 'docs/test-evidence/1097-accept-r36/d36-01-change-manifest.md')
writeFileSync(target, OUT.join('\n') + '\n', 'utf8')
console.log('WROTE ' + target)
console.log('lines=' + readFileSync(target, 'utf8').split('\n').length)
