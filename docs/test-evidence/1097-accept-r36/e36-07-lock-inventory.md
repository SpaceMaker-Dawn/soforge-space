# 1097 第 36 轮 · N-4 同族锁全量补齐：逐枚账（e36-07-lock-inventory）

HEAD `45cfd4e`（上批加固批）。本批只改测试件读侧，**不动 `docs/**`（本目录为未跟踪取证，除外）、不动生产代码、不跑 build**。
口径与上批一字不差：**只剔「`trimStart()` 后以 `//` 开头的整行」，不剥「`//` 到行尾」**（真源里有含 `//` 的串，剥到行尾会误剔代码）。

判定口径（族内 = 整行注释化后旧口径仍全绿，须转代码面）：

- `toContain` 子串针、全文本 `match(/…/g)` 计数针 → **族内**，必须转。
- `not.toContain` / `toMatch` 取反 / `toBeNull` 的 **absence 反证** → 注释化只会让它更不容易命中，**方向上不会造假绿** → 族外（但同一读侧变量转了对它无害，见「残余」第 5 条）。
- **行锚定正则**（`^export …`、`^\s*(?:type\s+)?X,?$`）与**跨行同形串**（needle 含 `\n`）→ 整行前缀即破坏锚点/连续性 → **本就敏感**，族外。
- 读侧对象是 **JSON / CSS / HTML**：实测零枚整行 `//` 注释 → 过滤恒等 → 族外（转了不改变任何读数）。

枚举方法（工单要求的枚数来源，非人眼）：`grep -n "read(\|readFileSync" apps/desktop/tests/renderer/auth-tier-*.test.ts*`
⇒ 五件共 **28 枚读源语句**（composer-dom 9、host 6、registry 4、r36 2、storage 7；`auth-tier-run-payload.test.ts` 0 枚），其中承载 needle 的锁位 **18 枚**（逐枚形制普查读数见 `e36-07-comment-blind.out` ① 段）。

探针件：`scripts/e36-07-comment-blind.mjs` → `e36-07-comment-blind.out`（**E3607_EXIT=0**，42 legs 判定全部「符合 ✓」）；
补件：`scripts/e36-07-assert-msg.mjs` → `e36-07-assert-msg.out`（**E3607B_EXIT=0**，两腿真实 `AssertionError` 原文坐实）；
位移件：`scripts/e36-07-displacement.mjs` → `e36-07-zero-displacement.out`（**DISPLACEMENT_DRIFT=0**）；
闸门件：`e36-07-gates.out`（六道闸与基线逐字同值）。

---

## 一、本批改动（四枚等行改写，全部零行位位移）

| 文件 | 改的读侧行 | 一枚盖住哪些锁 | 名下探针 | 改后 md5 / wc |
| --- | --- | --- | --- | --- |
| `auth-tier-storage.test.ts` | `:84` `const read = …` | ⑤ 组全部源码比对：`:329` prefs（含 `:330-334` 五枚 `bodyOf` 函数体直读 → `:336-342`/`:344-350`/`:352-358`）、`:361` CHIP、`:362-364` SETTINGS、`:365-374` WV（工单点名那例）、`:378` 七枚枚数锁（转后成幂等冗余）、`:385-386` NAMESPACE、`:389`/`:485` 六语 JSON | P-N4a b c d e f g | `7924ad5a355f717917b0a21230152fd8` / 494 |
| `auth-tier-host-mirror-reset.test.ts` | `:43` `const read = …` | 锁① `:58`+`:61-70`（含工单点名 `:69` 计数 3、`:70` import 串）、锁② `:74-79`、锁③ `:83-89`（含工单点名 `:89`）、锁④ `:165-174`、锁⑤ `:180-188`（含工单点名 `:186` WV 计数=1 与 `:188` 跨文件计数=4） | P-N4h i j k l m | `141efa420204ac8da37f438c607b4f14` / 228 |
| `auth-tier-scope-mirror-r36.test.ts` | `:62` `const read = …` | 顺序源码锁 `:158-163` 四枚（WV 一枚 + prefs 三枚） | P-N4n o q（p 为族外证据） | `1fe3efc247f7dc63d4ade0515d1e7df5` / 167 |
| `auth-tier-composer-dom.test.tsx` | `:507` `workspaceView` / `:508` `composer` / `:509` `agentsService` / `:699` `source`（该件无共享读侧助句，插一行即漂自身锚 ⇒ 四枚各自等行内联） | V5-05 `:511-514` 与 `:517-527`、S-1 `:700-705` | P-N4r s t u | `a5021bbb49e2be71432eaf323c050596` / 707 |

hunk 实况（`git diff -U0`）：`-84,1 -> +84,1`、`-43,1 -> +43,1`、`-62,1 -> +62,1`、`-507,3 -> +507,3` + `-699,1 -> +699,1`；numstat 逐件 del==ins。
`:507,3` 是 git 把相邻三枚改动并进一枚 `,3` 块（起行相同、删=插）⇒ 仍是零位移；该判据此前误写为「只认 `,1↔,1`」，已在 ⑤ 号位移件里修正并加注。

**未插行声明**（工单硬要求）：本批零插行。四件行数 494 / 228 / 167 / 707 与开工同值，`③` 段分段前缀 md5 除受改行外全部与 HEAD 同字节。
既有注释自陈锚号也未漂：`auth-tier-storage.test.ts:377`（用例名里的「第 34 轮只挂两枚，第 36 轮补到七枚」）、`:380-381`（断言消息串）、`:86-112`/`:93-99`（`bodyOf` 注释块）逐字未动。

---

## 二、未转的读侧（族外，逐枚给理由与实测依据）

| 位置 | 读的是什么 | 判定 | 依据 |
| --- | --- | --- | --- |
| `auth-tier-storage.test.ts:389`、`:485` | 六语 `locales/*/workspace.json` | 族外（过滤恒等） | JSON 无整行 `//` 注释；`:390` 那枚是 `not.toMatch` 反证，注释化不会造假绿。工单口径针对「读源文比串」的 TS/TSX 面 |
| `auth-tier-storage.test.ts:378` | WV（本批已在上游 `:84` 收口） | 保留原样 | 转后成为**幂等冗余**：`read()` 已给代码面，再过滤一次读数不变。留它是「上批口径可就地复算」的活证，删它反而漂 `:377` 的自陈锚 |
| `auth-tier-host-mirror-reset.test.ts:92` 起的效力层例 | 不读源 | 不涉及 | 该组跑的是 `resetAuthTierMemory()` 的实际推送载荷，与文本口径无关 |
| `auth-tier-registry.test.ts:160` | `authTiers.ts` 注册表 | 族外（本就敏感） | `^export (?:const\|function\|interface\|type) (\w+)` 是行锚定正则，整行加前缀即掉匹配 |
| `auth-tier-registry.test.ts:165` | `authTier.ts` 门面转发清单 | 族外（本就敏感）+ 已实测 | ③ 段：把门面第 23 与 58 行（同名两枚）一并注释化 ⇒ 子串口径 `toContain("AuthTierTone")=true`，而行锚定口径 `forwarded=false` 两口径同判 ⇒ 该例旧口径即 RED（`Tests 1 failed \| 16 skipped (17)`）；两口径 `forwarded()` 在 22 枚导出名上读数差异 **0 枚** |
| `auth-tier-registry.test.ts:181-182` | 四处界面 faces | 族外 | `not.toContain` absence 锁，方向上只会更严 |
| `auth-tier-registry.test.ts:189` | `index.html` sprite | 族外（过滤恒等） | HTML 用 `<!-- -->`，零枚整行 `//`；`match(/id="i-[\w-]+"/g)` 计数不受影响 |
| `auth-tier-composer-dom.test.tsx:78` | zh-CN `workspace.json` | 族外（过滤恒等） | 同 storage JSON 判定 |
| `auth-tier-composer-dom.test.tsx:284-286` | 四处界面 faces 的档位名字面量 | 族外 | `expect(...).not.toMatch(needle)` absence 锁 |
| `auth-tier-composer-dom.test.tsx:289-290` | `AuthTierMenu.tsx` 的 `selectableAuthTiers()` | **转了也不敏感**（不转） | ① 段实测：该 needle 在 MENU 命中 4 行 = 2 枚代码行 + 2 枚 `/**` \| ` * ` 块注释行 ⇒ 工单口径只剔整行 `//`，剔完仍剩块注释里的同名串 ⇒ 登记为块注释残余（与 e36-05 L5 同族） |
| `auth-tier-composer-dom.test.tsx:294-299`、`:565-574` | `styles/desktop.css` | 族外（过滤恒等） | CSS 用 `/* */`，实测零枚整行 `//` 行 ⇒ 过滤恒等；转了不改变任何读数 |
| `auth-tier-composer-dom.test.tsx:518` | WV `const session = ensureActiveSession(` | 已随 `:507` 转，但**敏感性不由本批取得** | ① 段实测：该串在 WV 有 4 枚代码行（`:678`/`:2808`/`:3181`/`:3230`），注释化其中一枚 needle 仍在 ⇒ 这条锁天然不唯一，登记为实测局限（要收紧得改成计数锁，属另一枚改动） |
| `auth-tier-run-payload.test.ts`（整件） | — | 无读源锁 | 枚举结果 0 枚读源语句 ⇒ 无动作 |

---

## 三、探针效力（每枚锁两档对照：旧口径 GREEN 复现假绿 ⇒ 新口径 RED 堵住）

- **20 枚**给出 `OLD:GREEN → NEW:RED` ⇒ 假绿确由本批堵住（P-N4a…u 中除 P-N4p 外全部）。
- **1 枚**（P-N4p，`authTier-scope-mirror-r36.test.ts:162` 的跨行 needle）实测 `OLD:RED → NEW:RED` ⇒ **两档同红**：跨行同形串对整行前缀本就敏感，敏感性非由本批取得 ⇒ 按实测把期望从「NEW 才红」更正为「两档同红（族外证据）」，不粉饰成收益。
- 每腿都坐实「真跑了 1 例并失败」：脚本要求汇总含 `Tests 1 failed`，否则记不符（`-t` 未命中时 vitest 全 skip 也可能 exit 0 —— 只看 exit 码会假绿）。
- 补件纠正：主件 ② 段的「断言消息」是按 `→` 抽取的，会把用例名里带箭头的行（如「焦点落当前行 → 方向键 / Home / End 漫游 …」）当成断言消息 ⇒ **判定不受影响**（RED 由 exit + `1 failed` 坐实），但证件有误导。`e36-07-assert-msg.out` 已按 `AssertionError` 口径重抽并复核 P-N4r/P-N4t 两腿，实录：
  `expected 'import {\n forwardRef,\n useCallbac…' to contain 'authTierSessionId={activeSessionId}'`、
  `expected 'import { createStore, useStore } from…' to contain '...authTierRunPolicy(typeof input.ses…'`。
- 回退：注入一律等行、串带 `probe:N-4` / `probe:N-4b`，跑完按先前读入的原始字节整文件回写；四件与十枚生产源 FINAL md5/`wc -l` 全部与开工同值。
- 残留普查（分开报，工单提醒的自指面）：`probe:N-4` 在 `apps/desktop/{src,tests}` 命中 **0**；取证面命中 2 个文件（本件 `.mjs`/`.out` 自身的 MARK 常量与统计句）；宽口径 `probe:` 命中 1 = `auth-tier-composer-dom.test.tsx:237` 的 `const probe: AuthTierDescriptor`（`d3605a4` 已提交代码的同名巧合，非注入残留）。

---

## 四、残余登记（本口径不覆盖，需另拍判据）

1. **块注释形制**：`/* … */` 包住整行、JSDoc 的 `/** ` 与 ` * ` 行 —— 工单口径明确只剔整行 `//`，故 e36-05 L5 与本批 MENU `:290` 仍不敏感（实测读数在上表）。真要覆盖需加「剔块注释」一趟，而 WV 现内有 104 行以 `*` 开头、44 行含 `/*` ⇒ 会连带剥掉文档串与含 `/*` 的串，须另拍口径。
2. **HTML 注释** `<!-- -->`：`index.html` 的 sprite 计数锁不受本口径保护。
3. **JSX 起始行**：`composer` 的 `{authTierSessionId ? (` 一旦整行注释化即语法崩（编译期就红），故以同读侧的另一枚 needle（P-N4s）代证，不宣称该枚独立敏感。
4. **多枚同形串**：WV 的 `ensureActiveSession(` 4 枚代码行 ⇒ `:518` 需要的是计数唯一性，不是文本存在性；本批不收紧（属行为面改动）。
5. **absence 锁走代码面后的方向性**：`:367`（`toBeNull`）、`:385-386`、`:705` 之类反证在代码面下**只会更容易通过**（被注释掉的旧串本就不该算存在），不存在误报；工单原文对此已预判，本批实测 `:367` 在 P-N4f 同腿内不误报。
6. **`:378` 与 `:84` 的幂等冗余**：两处同一判据，读数恒等；上批锚已入文档，删除要同步漂 `:377` 自陈串 ⇒ 留双，登记不隐藏。

---

## 五、与工单字面指示的偏离（两处，均已实测）

1. 工单第 1 条写「把 `:365` 的 `const workspace = read(WORKSPACE)` 改成上批 `:378` 同口径」⇒ 本批改的是 `:84` 的 `read()` 本体（同一判据上收到读侧）。理由与收益：同一件里 `:337`/`:345-347`/`:353`/`:361`/`:363`/`:369-374` 与 `:329`→`bodyOf` 函数体直读属**同族**，逐点改写要动 6+ 行、且下次新增例又会漏；收口 `:84` 一行同样零行位位移，且 `:365` 名下 `:366-374` 全部随之变敏感（探针 P-N4d…g 实证）。
2. 工单第 3 条要求「枚举后再动手」⇒ 枚举清单见本文第一节标题下的 28 枚读源语句；其中 4 枚（composer-dom 的 `:507/:508/:509/:699`）所在件**无共享读侧**，只能内联，且为守零插行而未新增助句函数。

## 六、⑨ 文档批需同步的指纹

- `auth-tier-host-mirror-reset.test.ts`：`6eddfd006957cc026270a559bcafe91c` → **`141efa420204ac8da37f438c607b4f14`**（wc 仍 228）。
- `auth-tier-storage.test.ts`：`b4841e43e5388e71a2c1c1330aeb2014` → **`7924ad5a355f717917b0a21230152fd8`**（wc 仍 494）。
- `auth-tier-scope-mirror-r36.test.ts`：`a0b362347171620305f6efc80b839fa6` → **`1fe3efc247f7dc63d4ade0515d1e7df5`**（wc 仍 167）。
- `auth-tier-composer-dom.test.tsx`：`047ae319b9a5b049c964018066c9b8e6` → **`a5021bbb49e2be71432eaf323c050596`**（wc 仍 707）。
- 新增取证件（未跟踪）：`e36-07-comment-blind.{mjs,out}`、`e36-07-displacement.mjs`/`e36-07-zero-displacement.out`、`e36-07-assert-msg.{mjs,out}`、`e36-07-gates.out`、本件。
- 未改指纹（本批判定族外或无读源锁）：`auth-tier-registry.test.ts` `afb9362d670c02aef800afdfaf4aef6d` / 198、`auth-tier-run-payload.test.ts` `4671d6c97fa788fef3a646283e2a9e3a` / 127、十枚生产源见 `e36-07-zero-displacement.out` ⑤ 段。

## 七、交付状态

未 `git add`、未 commit、未 push、未碰真实工作库、未读凭据与会话正文、未启动 Electron。
`git status --porcelain`：四枚 ` M` 测试件 + `?? docs/test-evidence/1097-accept-r36/`。
