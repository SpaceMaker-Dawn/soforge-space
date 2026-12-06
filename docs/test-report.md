# 1091 测试验收报告 · 地基批 I-01 / I-02 / I-03（设置五层对齐空壳）

- 验收人：测试验收（Forge 阶段）
- 日期：2026-12-06（实测时段 05:43–05:56 +08:00，取自脚本与证据文件 mtime；23 张截图落在 05:46:08–05:55:22）
- 被测版本：`HEAD = ca8f146` + 工作树未提交改动（`SettingsScreen.tsx` +52/−13、六语 `desktop.json` 各 +57/−7、三个未跟踪面板文件）。**本轮未修改任何被验收的源码或需求文档、未 `git add`/commit/push**；本轮写入的既有文件只有本报告（在本节头部插入，原 1090 段 134 行 / 14,154 字符逐字未动），新增文件为 `docs/test-evidence/1091-*.png` 共 23 张截图。
- 环境：Windows 11 10.0.26300 / x64 / Git Bash / **Node v24.21.0**（任务书写的是 v24.22.1，实测默认 PATH 为 24.21.0，仍满足 AGENTS.md 的 `>=24.16.0`）/ Electron 45.4.1。

## 0. 实点载体（先说清是什么，不是什么）

| 项 | 实况 |
| --- | --- |
| 载体 | **真实 Electron 桌面应用**：`npm run build -w @soforge/desktop`（EXIT 0，含 `typecheck`）产物 `apps/desktop/out/main/index.js`；用 root `node_modules/electron` 的二进制起进程 `spawn(electron, ['.', '--remote-debugging-port=9321'], {cwd: apps/desktop, env: APPDATA/LOCALAPPDATA → 仓外临时目录})`，主进程日志确认走 `app://spaceforge/index.html` 自定义协议加载渲染层且 `bridge present` |
| 交互方式 | CDP `Input.dispatchMouseEvent`（mouseMoved/Pressed/Released）真实鼠标事件 + `Input.dispatchKeyEvent` 键盘 Enter，**不是** `el.click()` 脚本点击 |
| 视口控制 | CDP `Emulation.setDeviceMetricsOverride` 精确锁定 1320×860 与 1024×700，`deviceScaleFactor=1`。**限制已实测**：Electron 45 的调试端口只暴露页面级靶点，`Browser.getVersion` 可用，但 `Browser.getWindowForTarget` 返回 `'Browser.getWindowForTarget' wasn't found`、`browserTarget` 为空，所以无法按 OS 窗口 bounds 驱动真实窗口（`Browser.setWindowBounds` 未单独验证）。**每步回读 `walk[].vw` 断言 = 目标值**：复算为每视口 24 次读数（基线 + 14 次点击 + 9 次搜索），两视口共 48 次，`uniq(vw)` 分别只有 `"1320x860"` 与 `"1024x700"` 一个值，**零漂移**；23 张截图的 PNG IHDR 也实测为 1320×860 / 1024×700。同时 `walk[].visCount` 恒 1、`errCount` 恒 0、`crumbRawKey` 恒 false、`docOverflowX` 恒 0 |
| 用户数据 | 仓外临时 `APPDATA`/`LOCALAPPDATA`（与 `scripts/smoke-desktop.mjs` 同法），未读写真实用户 profile；OS 真实窗口 1366×768（应用 minWidth 1024 / minHeight 700）仅作承载 |
| 不是 | 不是 `apps/desktop/package.json` 的 `dev:desktop:web`（纯 renderer 浏览器预览）、不是 Qoder in-app browser、不是设计稿静态页；是装载真实主进程与 preload 桥的桌面应用 |

## 1. 门禁复算（实际退出码）

| 命令 | 退出码 | 实际输出 |
| --- | --- | --- |
| `npx vitest run tests/renderer/locale-mode-terms.test.ts`（在 `apps/desktop`） | **0** | `Test Files 1 passed (1)`，`Tests 10 passed (10)`，Duration 365ms；收尾时（06:04:36）二次复跑仍 EXIT 0 |
| `npm run check:docs` | **0** | 第一段：`五件套检查通过：24 个需求目录 × 5 份文档——命名、H1、文档头、章节序、五路互链、编号闭环、相对链接与历史规划引用溯源均无问题。`；第二段：`文档引用检查通过：6 份文档（1089 五件套 + 变更说明），共 1380 条 路径:行 / 符号:行 引用`，统计强断言 670 / 弱断言 484（占 41.9%，上限 45%）/ 豁免 38 行（226 条引用） |
| `node scripts/smoke-desktop.mjs` | **0** | `PASS：启动、插件装配、界面加载与退出顺序均符合预期。`；日志含 `[harness] kernel running {"plugins":25,"active":25,…}`、`window did-finish-load`、`bridge present`、`quit: done` |
| `npm run build -w @soforge/desktop`（实点前置） | **0** | `typecheck` 两段 + `electron-vite build`，renderer 1794 modules transformed |

未跑：`npm test`（全仓 suite）、`npm run typecheck`（全 workspace）、`contract-snapshot`、`check-ai-constraints`——按本轮指派「只跑必要项」。

## 2. 判据逐条

| 判据 | 操作 | 实际结果 | 判定 | 证据 |
| --- | --- | --- | --- | --- |
| AC-04（R-02）五层组可见且顺序正确 | 两视口各打开设置，读 `.settings-group` 结构 | 第 1 组 `五层链路 · HARNESS`，条目顺序实测 = 模式管理 → 智能体管理 → 技能管理 → 工具管理 → 工作流模板；共 6 组 14 条，无二级折叠。1320 与 1024 完全一致；六语切换后复测 rail 仍为 14 条 / 6 组（`langs.json` 各语 `railLabels.length=14`、`groupLabels.length=6`） | **通过** | [1091-v1320-00-rail.png](test-evidence/1091-v1320-00-rail.png)、[1091-v1024-00-rail.png](test-evidence/1091-v1024-00-rail.png)；`w2-v1320.json`/`w2-v1024.json` 的 `rail.groups` |
| AC-04 五个条目可点且渲染不报错 | 真实鼠标逐条点击（共 14 条 × 2 视口 = 28 次），每步读可见面板数、`is-active`、aria/h1/crumb 与页面异常 | 每次点击后可见 `.settings-page` 恰为 **1**（两视口 `visCount` 恒 1）、`.settings-nav-item.is-active` 恒等于所点条目。五个新条目四处文本完全同名（nav = `aria-label` = `h1` = crumb[1]）：模式管理 / 智能体管理 / 技能管理 / 工具管理 / 工作流模板。其余 9 条有 4 处既有的文本分工（非本批引入，仅记录）：个人资料 `h1=SpaceMaker`、预设提示词 `aria=预设提示词管理` 而 `h1=预设提示词`、ComfyUI 设置 crumb 显示为 CSS 大写「COMFYUI 设置」、关于 `h1=SoForge Harness`。`window.onerror` + `console.error` 捕获数组两视口全程 **0 条** | **通过** | `w2-*.json` 的 `walk[].nav/visAria/visH1/crumb/active/visCount/errCount`、`errs: []` |
| AC-06（R-04）三处同批 | `git diff` + 实点宽版式 | `navGroups` 新组、挂载区 `SettingsModesPanel/SettingsToolsPanel/SettingsWorkflowsPanel`、宽版式白名单 `skills={… \|\| modes \|\| tools \|\| workflows}` 三处同批在盘；实测 `.settings-inner.is-skills`（`walk[].isSkills`）在 modes/agents/skills/prompts/tools/workflows 六条为 `true`，在 profile/general/appearance/connection/model/shortcuts/about/plugins 八条为 `false` | **通过** | `w2-*.json` 的 `walk[].nav` + `walk[].isSkills`（14 条全量布尔值，两视口一致） |
| 必验 1 宽版式生效 + 1024×700 不破版 | 两视口量 `walk[].railW/contentW/innerW/docOverflowX` | 1320×860：rail 248 / content 1072 / inner 1062（`innerR=1310`）；1024×700：rail 224 / content 800 / inner 790（`innerR=1014`）。两视口 14 条全部 `docOverflowX=0`、`railOf=0`、`contentOf=0`，面板右缘均在视口内（`overflowX` 1320 时 −50px、1024 时 −38px） | **通过** | `w2-*.json` 的 `base`/`walk[]` 几何字段；[1091-v1024-99-restored.png](test-evidence/1091-v1024-99-restored.png) |
| 必验 1 rail 不折行不溢出 | 对每个 `.settings-nav-item` 用 Range 行数 + `scrollWidth-clientWidth` 判定 | 两视口 14 条全部 `navWrap=[]`（文本行数恒 1、条目高恒 27px）、`navClip=[]`（无裁切）、`groupLabelWrap=[]`（6 个分组标题也不折行）；1024×700 下 `navScroll=11`（末条需纵向滚 11px，见 OBS-6），1320×860 下 `navScroll=0` | **通过** | `w2-*.json` 的 `walk[].navWrap/navClip/navH/groupLabelWrap/navScroll` |
| AC-05（R-03/R-18）既有条目零回归 | 14 条逐个点 + 账号菜单深链 | 其余 9 条（profile/general/appearance/prompts/connection/model/shortcuts/about/plugins）面板切换正常，`is-active` 与 crumb 同步（crumb 拉丁段按既有 CSS 大写渲染，4 处 aria/h1 的既有文本分工见 AC-04 行）；`agents`/`skills` 从原分组移入 HARNESS 组后 id 与词条键未变（diff 仅移动位置，未改 `id`/`t('settings.nav.*')`）。深链实测：工作台账号菜单 →「主题外观」→ `view=settings`、可见面板 `aria=主题外观`、rail 高亮同步（`initialSection` 路由机制可用） | **通过（`ext:*` 与 `skills` 深链见下两行）** | `w2-*.json` 的 `walk[]`、`redline.json` 的 `deepLink` |
| AC-05「旧 `skills` 深链仍命中技能页」 | 查 `openSettings` 调用点集合与 hash / 协议路由解析 | **未执行**——本 checkout 无该子判据的载体（实测，非引用文档）：`App.tsx:525` `openSettings(section: SettingsSection = 'profile')`，全仓 renderer 里 `openSettings('…')` 字面量调用点只有 `'profile'`×3、`'appearance'`×2、`'connection'`×2、`'general'`×2，**无 `'skills'`、也无 `'model'`**；`RailAccountCard.tsx:9` `type RailSettingsSection = 'profile' \| 'general' \| 'appearance' \| 'connection' \| 'model'` 只有 5 值（不含 skills）；renderer 内 `location.hash` / `location.search` / `deepLink` grep 命中 **0**（无外部深链载体）。与方案验收 §8.3 DEF-09 判定一致。上行「主题外观」深链是 `initialSection` 路由机制的等价替代证据，**不等同于**该子判据成立 | **未执行**（判据在本 checkout 不可执行，非环境问题） | `redline.json` 的 `deepLink`；上述 grep |
| AC-05 动态 `ext:*` 条目 | 走查扩展分组 | 该隔离 profile 下 `slotsService.sectionsStore` 贡献 **0 条**，rail 扩展组只有「扩展与插件」1 项，`ext:*` 无实例可点 | **未执行**（环境限制：无扩展 section 贡献；本批 diff 未触碰 `extensionSections` 相关代码） | `w2-v1320.json` 的 `rail.groups[5]` |
| 必验 2 技能页保存链仍可用 | 技能管理页点「启用或停用 文生图」（`ui-switch skills-item-switch`，坐标 527,281）两次，走既有 `saveSkillSettings` 链 | 三枚开关 `aria-checked` 序列实测：`[true,true,true] → [false,true,false] → [true,true,true]`（第 1 枚是被点项；第 3 枚随所选技能联动翻转，属既有联动，非额外改动）。`保存` 按钮全程 `disabled=true`（无草稿脏值），点选后出现既有 toast「已选择「参考图编辑」工作流」（两次相同）。技能页 21 控件 / 3 开关 / 2 条技能行在位，`errs=[]`。**写入只落在本轮临时 APPDATA profile，且已回基线** | **通过** | [1091-redline-skills-state.png](test-evidence/1091-redline-skills-state.png)；`state.json` 的 `skills0/skills1/skills2.switches`、`skillsToast1/2`、`errs` |
| 必验 2 智能体启停仍可用 | 智能体管理页点第 1 张卡的 `ui-switch`（坐标 1233,216）两次 | 8 枚 `[role=switch]` 全在位；第 1 枚实测 `aria-checked` 与 `aria-label` 同步变化：`已启用 → 已停用 → 已启用`（`before/after1/after2` 原文为「角色智能体 已启用 / 已停用 / 已启用」），其余 7 枚未变。`errs=[]`，页面无异常。写入同样只落临时 profile 且已回基线 | **通过** | [1091-redline-agents-state.png](test-evidence/1091-redline-agents-state.png)；`agents.json` 的 `before/after1/after2` |
| 必验 3 搜索过滤 | 搜索框依次输入 模式/档位/工具/宿主原语/工作流/模板/分析/极简/`zzzqqq-nope`（React 原生 setter + `input` 事件），两视口各跑一遍（9 词 × 2 = 18 次） | 命中（`search[].groups` 原值）：模式→`五层链路 · HARNESS > 模式管理`；档位→模式管理；工具→工具管理；宿主原语→工具管理；工作流→工作流模板；模板→工具管理 + 工作流模板；分析→模式管理；极简→模式管理。无关词 `zzzqqq-nope` → `groups=[]`、`empty=true`（空态节点出现，**无误命中**）。清空后 rail 恢复 14 条（两视口 `allRestored=14`）；每次搜索态下 `navClip=0` | **通过** | `w2-v1320.json`/`w2-v1024.json` 的 `search[]`（各 9 条） |
| AC-18 / FE-03 / K-06 窗口标题六语不漏键 | 主题外观页语言下拉逐语切换（zh-CN/zh-TW/en-US/de-DE/ja-JP/ko-KR），每语进 3 个新页，读 crumb / `h1` / `aria-label` 与全屏幕文本 | 六语 × 3 页 = 18 次，`h1` 全为译文：zh-CN 模式管理/工具管理/工作流模板；zh-TW 模式管理/工具管理/工作流模板（繁体形）；en-US Mode management / Tool management / Workflow templates；de-DE Modiverwaltung / Werkzeugverwaltung / Workflow-Vorlagen；ja-JP モード管理 / ツール管理 / ワークフローテンプレート；ko-KR 모드 관리 / 도구 관리 / 워크플로 템플릿。rail 条目名同步（en Modes/Tools/Workflows、de Modi/Werkzeuge/Workflows、ja モード管理…、ko 모드 관리…）。crumb 在拉丁语系按既有 CSS 规则显示为大写形（en `MODES/TOOLS/WORKFLOWS`、de `MODI/WERKZEUGE/WORKFLOWS`），与既有页 `APPEARANCE`/`DESIGN` 同型，非漏键。对 `settings.*.*` / `account.*.*` / `window.*.*` / `productModes.*.*` 原始键形态的正则扫描：**18 次全部 `rawKeys=null`**；`document.documentElement.lang` 随切换为 zh-CN/zh-Hant/en/de/ja/ko；`document.title` 恒为 `SoForge Harness`（不含键名）；六语跑完后语言已复原为 zh-CN（`_restored="zh-CN"`），全程 `_errs=[]` | **通过** | [1091-lang-zh-CN-modes.png](test-evidence/1091-lang-zh-CN-modes.png) 等 6 张（`1091-lang-<locale>-modes.png`）；`langs.json` 的 `<locale>.pages` 18 条 |
| AC-18 / 计数复算 | 只读 node 脚本展平六语 `desktop.json`，并与 `git show HEAD:` 对比 | 六语展平键数**均为 894**，逐语 `miss=0/extra=0`（键集合与 zh-CN 完全一致）；`settings.nav` = 14 键，`settings.groups` = 6 键（新增 `settings.groups.harness`）；相对 HEAD 每语 **+44 / −0**；原始 JSON 无同层重复键（`dup=0` ×6）。44 键分布实测：`groups.harness`1 + `nav.*`3 + `skills.paramsMoved*`3 + `agents.*`2 + `modes.*`12 + `tools.*`13 + `workflows.*`7 + `productModes.*.desc`3 = 44。zh-TW 字形复核：44 新键用「繁简必异形」严格字表扫描 **0 命中**；其中 14 键与 zh-CN 同文，均为繁简同形词（模式管理 / 工具管理 / 工作流模板 / 如何使用 / 能力工具 / 引用方）或纯 ASCII（eyebrow、`ID`），属正常。另记一次自纠：先用含共用字（回 / 新）的宽松字表扫得 3 命中，复核为假阳性，已改按严格字表复算 | **通过** | `C:/Users/jsong/AppData/Local/Temp/sf1091/count.mjs`、`twcheck2.mjs`（只读，不入库）；复算口径见 §3 |
| 必验 5 无障碍与焦点 | 读新面板 `aria-label`/`h1`，比对既有面板；键盘 Enter 激活条目后读焦点与环 | 三个新页 `aria-label` 分别为 模式管理/工具管理/工作流模板（六语均非空、非键名），`h1 tabIndex=-1` 与既有面板同形；容器级无障碍名实测在位：`screen aria-label=设置中心`、`rail aria-label=设置分类`、`nav aria-label=设置导航`（`rail.railAria/navAria/screenAria`）。**焦点实况**：点击条目后 `document.activeElement` 仍是 `.settings-nav-item`（键盘 Enter 后 `:focus-visible` 命中，环为 `solid … rgba(240,160,48,.55)`）；全仓 `SettingsScreen.tsx` 与 `settings/*.tsx` **无任何 `.focus()` 调用**，且 `desktop.css` 的 `.settings-page h1 { outline: none }` 对全部面板生效、无 `h1:focus-visible` 规则 → 新页与既有页在「h1 焦点环」上行为**一致**（一致 = 都没有），不构成回归 | **通过（一致性）**，存量缺口见 OBS-5 | `panels-*.json` 的 `panels[*].aria/h1tab`、`kbEnter`、`tabRing`；`w2-*.json` 的 `walk[].h1Focused=false` |
| 红线 · 三页零写行为 | 对三个新面板枚举 `button,input,select,textarea,a[href],[role=switch],[role=tab],[contenteditable]` 与 `input[type=file]` | 模式管理 **0** 个交互元素 / 工具管理 **0** / 工作流模板 **0**；`fileInputs=0`、`switches=0`、`tables=0`、`rows=0`、`lists=0`、`forms=0`（两视口同值）。对照组同法实测：智能体管理 8 控件 / 8 开关 / 9 行，技能管理 21 控件 / 3 开关，说明枚举法本身能数出控件。三页源码 `grep` 写接口（save/invoke/store/ipc/fetch/upload/onClick/onChange）命中 **0** | **通过** | `panels-*.json`、`redline.json` 的 `newPanels`；[1091-v1320-panel-0.png](test-evidence/1091-v1320-panel-0.png)、[1091-v1320-panel-3.png](test-evidence/1091-v1320-panel-3.png)、[1091-v1320-panel-4.png](test-evidence/1091-v1320-panel-4.png) |
| 红线 · 档位页无卡片、改动面未越界 | `git status --porcelain` + `git diff --numstat HEAD` 全量列举 | 14 个已跟踪改动文件 = **7 个源码/词条**（`SettingsScreen.tsx` + 六语 `desktop.json`）+ **7 个文档**（1089 三份、`docs/README.md`、`docs/REQUIREMENTS.md`、`docs/变更说明-2026-12-04-…md`、`docs/test-report.md`）；新增未跟踪 = 三个面板 tsx + `docs/02-需求/1091-…/` 目录 + 本轮 23 张证据 PNG。`SettingsSkillsPanel.tsx`/`SettingsAgentsPanel.tsx`/`SettingsPromptPresetsPanel.tsx`/`SettingsLayout.tsx`/`App.tsx`/`desktop.css` **不在改动列表内** → 保存链、启停链、版式与标题链均无改动面 | **通过** | `git diff --numstat`（52/13 + 57/7×6）、`git status --porcelain` 直方图 |
| AC-03 / AC-07…AC-17 / AC-19 | — | 属 I-04 及以后批次，本批不判；本轮只验证「未提前实现」：三页零控件、零列表、零上传 | **不适用（未越界）** | 同上 |

## 3. 复算命令

```bash
git status --porcelain                                   # 收尾复算：42 条 = 14 M + 28 ??；其中 23 条 ?? 是本轮新增截图，开工前为 19 条（14 M + 5 ??），非文档改动面 = 7 改 + 3 新
git diff --numstat HEAD -- apps/desktop/src             # SettingsScreen +52/-13，六语各 +57/-7
node scripts/smoke-desktop.mjs                           # EXIT 0，PASS，plugins=25
npm run check:docs                                       # EXIT 0
(cd apps/desktop && npx vitest run tests/renderer/locale-mode-terms.test.ts)   # EXIT 0，10 passed
node C:/Users/jsong/AppData/Local/Temp/sf1091/count.mjs     # 六语各 894 键、miss/extra=0、+44/-0、dup=0、nav 14、groups 6、44 键清单
node C:/Users/jsong/AppData/Local/Temp/sf1091/twcheck2.mjs   # zh-TW 44 新键严格简体字形扫描 = 0 命中
node C:/Users/jsong/AppData/Local/Temp/sf1091/deadkeys.mjs   # 44 新键静态字面量读者扫描（24 个零读者）
```

## 4. 发现登记（只记录，未修复）

| 编号 | 现象 | 影响面 | 建议 |
| --- | --- | --- | --- |
| **OBS-1** | **工具管理页缺「待接入」占位**：`SettingsToolsPanel` 两个分组标题（能力工具 / 宿主原语）下**没有任何文案**（`empties=[]`），而模式页有 2 条占位、模板页有 1 条。实测温出的工具页面板高 **175px**（两视口同值，模式页 240 / 模板页 128），视觉是两块空标题下无内容 | 与本轮指派对三页的预期（页头 + 分组标题 + 待接入占位）不一致；不影响门禁 | I-03 收尾补一行占位（可复用 `settings.tools.outOfScopeNote` 或新键），或明确该页只留标题 |
| **OBS-2** | **`settings.modes.storagePending` 文案与实况不符**：zh-CN 为「形状先行：**本页控件**与落库面归后续需求…」，但本页实测 **0 控件**（三张档位卡归 I-04） | 文案级误导，读者会以为已有形状 | I-04 落卡前改成「本页控件与落库面归 I-04」或改措辞 |
| **OBS-3** | **术语两轴混用**：同页 `modes.builtinGroup=内置档位` 与 `modes.customGroup=自定义预设` 并列，正文 `customNotice` 又写「自定义**档位**暂未开放」。「预设」是智能体轴的用词，与 R-01/AC-03 的档位轴/输入形态轴分列口径冲突；六语同型（en `Custom presets`、de `Eigene Presets`、ja `カスタムプリセット`、ko `사용자 지정 프리셋`） | AC-03 的术语判据在 I-04 前就有锚点漂移风险 | 统一为「自定义档位 / Custom modes」，六语同批改 |
| **OBS-4** | **44 个新键中 24 个当前零读者**（静态字面量扫描 130 个源文件 / 778,984 字符）：`settings.skills.paramsMovedTitle/Body/Cta`×3（属 I-08）、`settings.agents.explainLink/howToLink`×2（属 I-11）、`settings.modes.customCta/explainLink/howToLink/howToPending/ariaCard`×5（属 I-04）、`settings.tools.colId/colName/colStatus/colDefaults/colTemplate/colReferrers/outOfScopeNote/noTemplateLabel`×8（属 I-06/I-07）、`settings.workflows.colSource/colBoundTool/keyError`×3（属 I-10）、`productModes.analyze/create/minimal.desc`×3（DEF-04 同族，`.name` 三键早在 1090 已判 0 读者）。另 `settings.nav.modes/tools/workflows` 三键有静态读者，crumb 侧的 `t(\`settings.nav.${section}\`)` 动态读者存在 | AC-18 的「894」含未渲染词表；后续批次若删改键，判据数值须同步修订，否则 894 变成假锚 | 在方案验收 §7.1 注明「894 中有 24 键为先行词表（当前不渲染）」，或按批次拆键数断言 |
| **OBS-5** | **新面板 `aria-label` 复用 `.title` 键**，既有面板用独立 `settings.X.aria`（`settings.agents.aria`/`settings.skills.aria`/预设提示词用 `settings.prompts.aria`）。无漏键、无原始键外泄，但形状不一致；另 `.settings-page h1 { outline: none }` + 无 `.focus()` 调用 → 切分区时 h1 从不获焦、无焦点环（新旧一致） | 无障碍名冗余（region 名 = h1 文本）；键盘用户切页后焦点留在 rail 按钮 | 属存量缺口，不判本批失败；若要收口，需求应显式立条 |
| **OBS-6** | 1024×700 下 `.settings-nav` 需滚动 11px 才露出末条「扩展与插件」（`scrollHeight-clientHeight=11`），rail 无折行无裁切、条目可点 | 轻微贴边，不阻断 | 可接受；如收口则压缩分组间距 |
| **OBS-7** | 任务书口径差异：默认 PATH `node -v` = **v24.21.0**（任务书写 24.22.1）；根 `npm run dev` 实为 `@soforge/react-ui` playground，桌面入口是 `npm run dev:desktop`。本轮用构建产物 + CDP 起真实 Electron，未走 `dev` 脚本 | 仅口径，不影响结论 | 后续任务书按 AGENTS.md 写 24.21.0 与 `dev:desktop` |
| **OBS-8** | **新组标签在 en-US 丢了「五层」语义**：`settings.groups.harness` 六语实测为 zh-CN「五层链路 · HARNESS」/ zh-TW「五層鏈路 · HARNESS」/ de-DE「FÜNF EBENEN · HARNESS」/ ja-JP「5層リンク · HARNESS」/ ko-KR「5계층 링크 · HARNESS」，而 en-US 只有「HARNESS」。这与 en-US 其余五组既有写法（`ACCOUNT`/`PREFERENCE`/…）一致，属沿惯例而非笔误 | R-02 的「五层链路」主张在英文界面不可读；键数与键集合仍满足 AC-18 | 由需求侧拍板：要么维持惯例，要么 en 补「Five layers · HARNESS」并同步 `locale-mode-terms` 期望 |

## 5. 结论

**地基批（I-01 词条 / I-02 导航 / I-03 三页空壳）通过验收，可作为 I-04/I-06/I-10 页面批的基座。**

支撑：真实 Electron 桌面应用在两视口 28 次实点零异常、零原始键泄漏；五层组顺序与宽版式白名单实况正确；六语 894 键同集 + nav 14 + groups 6 复算一致；三条门禁（locale 测试 / check:docs / 桌面冒烟）与构建全部 EXIT 0；红线侧三页零控件、零上传、零写接口，且技能保存链与智能体启停经往返实测回基线、其源码与基线逐字节相同。

放行条件（不阻断基座成立，建议 I-04 前一并清）：OBS-1 工具页补占位、OBS-2 模式页文案去「本页控件」误导、OBS-3 档位轴术语统一。

已知未判项（两项）：① 动态 `ext:*` 条目——本隔离 profile 下 `sectionsStore` 无扩展贡献，**未执行**；② AC-05 的「旧 `skills` 深链」子判据——本 checkout 无深链载体（`openSettings` 字面量调用点无 `'skills'`、`RailSettingsSection` 不含 skills、renderer 无 hash/query 解析），属**判据不可执行**。另 AC-03/AC-07…AC-17/AC-19 属后续批次，本批只判「未越界」。

## 6. 证据清单与可复现性

本轮落盘 23 张截图（均在 `docs/test-evidence/`，未跟踪）：

| 前缀 | 张数 | 内容 |
| --- | --- | --- |
| `1091-v1320-*` | 7 | `00-rail` 首屏导航、`panel-0..4` = HARNESS 组五页（模式管理 / 智能体管理 / 技能管理 / 工具管理 / 工作流模板）、`99-restored` 搜索复原态；均为 1320×860 |
| `1091-v1024-*` | 7 | 同上 7 个命名，视口 1024×700 |
| `1091-lang-<locale>-modes.png` | 6 | 六语（zh-CN/zh-TW/en-US/de-DE/ja-JP/ko-KR）下模式管理页，可见 crumb 与页头译文 |
| `1091-redline-*` | 3 | `final` 零控件终态（工作流模板页）、`skills-state` / `agents-state` 启停往返回基线态 |

截图与 `panels-v1320.json`/`panels-v1024.json` 的 `panels[*].shot` 字段一一对应（`panel-0..4` = 模式管理 / 智能体管理 / 技能管理 / 工具管理 / 工作流模板；其余 9 页探针未出图，只有量测值）。所有 PNG 实测尺寸：`1320x860` 或 `1024x700`（脚本已回读 IHDR 校验）。

结构化量测 JSON 与驱动脚本留在仓外临时目录 `C:/Users/jsong/AppData/Local/Temp/sf1091/`（不入库，避免污染工作树）：`w2-v1320.json`、`w2-v1024.json`（两视口 14 条走查 + 9 词搜索 + rail 结构）、`panels-v1320.json`、`panels-v1024.json`（14 页控件/几何/占位探针 + `kbEnter`/`tabRing`）、`out-v1320.json`、`out-v1024.json`（首版走查，因视口漂移缺陷已弃用，仅存档）、`langs.json`（六语 × 3 页）、`redline.json`（深链 + 启停往返 + 三页零控件）、`state.json`、`agents.json`（启停往返回读）、`launch.mjs`/`sfcdp.mjs`/`walk2.mjs`/`panels.mjs`/`langs.mjs`/`redline.mjs`/`state.mjs`/`agents.mjs`/`count.mjs`/`twcheck2.mjs`/`deadkeys.mjs`。

注意：`docs/test-evidence/1091-取证与归属映射.md`（取证基线 `8f7d7f7`）**非本轮产出**，属 1091 规划前置取证，本轮未改动。

## 7. 工作树完整性核对（收尾）

- `git diff --numstat HEAD -- apps/desktop/src` 收尾复跑仍为 `SettingsScreen.tsx 52 13`、六语 `desktop.json` 各 `57 7`——与开工前逐项一致，**验收过程未改动任何被验收代码**（`git diff` 附带 6 条 `LF will be replaced by CRLF` 提示，属仓库既有换行策略，非本轮引入）。
- `git status --porcelain` 状态位直方图 = `14 × " M"` + `28 × "??"`，无 `A`/`D`/`R`；`git diff --cached --name-only` = 0 行（**无暂存**）；`git log -1` 仍为 `ca8f146 refactor(harness): 1092 五层架构与包结构显式命名`（未新增提交）。
- 本轮唯一的写入 = 本报告（`docs/test-report.md`，46,951B）+ 23 张 `docs/test-evidence/1091-*.png`。
- 我启动的 Electron 已 `taskkill /T /F` 关净（`tasklist /FI "IMAGENAME eq electron.exe"` 计数 0），临时 APPDATA/LOCALAPPDATA 目录留在系统 temp 下，未写真实用户数据。

---

# 1091 测试验收报告（第二批）· I-04 模式管理页 / I-10 工作流模板页

- 验收人：Test Engineer（Forge 阶段「测试验收」）
- 验收日期：2026-12-06（续上轮地基批 I-01/I-02/I-03 那一节，编号沿用 OBS-*）
- 基线：`HEAD = ca8f146`，改动全在工作树（未提交、未暂存）
- 范围：1091 §2 的 AC-07 / AC-08 / AC-09 / AC-10 / AC-16（+ AC-11 的「本批不达成」判定），以及指派九条重点
- 红线遵守：**未改任何源码 / 文档 / 测试**；盘面写入只有本报告与 `docs/test-evidence/1091-*.png`；未 stage、未 commit

## 8.0 载体与自证（真实 Electron + 真实事件）

| 项 | 实测值 |
| --- | --- |
| 产物 | `npm run build -w @soforge/desktop` 产物（非 dev server），`node_modules/electron` 起进程 |
| 进程 / 调试口 | pid 34456，`--remote-debugging-port=9321`，页面目标 `app://spaceforge/index.html` |
| 数据隔离 | **未达成（见 OBS-22）**：按指派用仓外临时 `APPDATA`/`LOCALAPPDATA`（profile `sf-live-RGUjbI`）拉起，但 Windows 下 Electron 走 known folder 解析，临时目录实测**为空**，子进程命令行仍报 `--user-data-dir="…\Roaming\SoForge Harness"`，即跑在真实本地档案上；`iso-test.mjs` 已验证正确做法是显式 `--user-data-dir=<临时目录>`（真实档案 mtime 逐一未变）。界面结论不受影响，数据副作用见 §8.4 披露段 |
| 事件 | `Input.dispatchMouseEvent`（mouseMoved/Pressed/Released）与 `Input.dispatchKeyEvent`（keyDown/keyUp、Esc、Tab），无 `el.click()` 充当实点（DOM 法只用于导航切页，页内断言均走真实事件） |
| 视口 | 单条 CDP 长连接内 `Emulation.setDeviceMetricsOverride` 锁 1320×860 与 1024×700（另做 1024×420 / 1024×360 受控压缩实验）；每步回读 `innerWidth/Height`，全部脚本的 `checks[]` 里 `readback` 与 `want` 逐条相等，无漂移 |
| 入口 | 设置 → 首组「五层链路」→ 模式管理 / 工具管理 / 工作流模板 |
| 无障碍 | `Accessibility.getFullAXTree`（S-10 取证与形状行不入读屏树验证） |

**方法学坑（本轮自纠，后续批次请沿用）**：设置 14 个面板全部常驻 DOM，只靠 `display:none` 切换（`apps/desktop/src/renderer/src/components/SettingsScreen.tsx:204-206` `visibility()`），因此**文档级 `querySelectorAll` 会把隐藏页的控件算进当前页**。本轮第一批探针（q11）即因此得出被污染的「按钮清单」，随后 q12/q13 全部改为「取 `display!=='none'` 的可见 `section.settings-page` + `offsetParent`/`getClientRects` 复核」，并断言 `aria-label` 命中目标页；下表所有只读性/计数结论均以 q12/q13 为准。

## 8.1 门禁复跑（只读，退出码）

| # | 命令 | 退出码 | 实测读数 |
| --- | --- | --- | --- |
| G1 | `npx vitest run --root apps/desktop tests/renderer/locale-mode-terms.test.ts` | **0** | 1 file / 10 tests passed |
| G2 | `npm run check:docs` | **0** | 通过；输出仍列 `docs/变更说明-2026-12-04-极简模式与分析模式.md:167/238-242` 的「盖住 N 条」提示行（信息级，非失败） |
| G3 | `node scripts/smoke-desktop.mjs` | **0** | `PASS：启动、插件装配、界面加载与退出顺序均符合预期。` |
| G4 | `npm run typecheck` | **0** | 全 workspace `tsc --noEmit` 无输出（日志尾 `@soforge/react-ui`） |
| G5 | `npm test --workspaces --if-present` | **0** | desktop `73 files / 598 tests`、react-ui `9 files / 73 tests`、harness-agent `40`、harness-core `12`、harness-llm `16`，**合计 82 files / 739 tests，fail 0**（上轮编码侧报的 598 与本轮一致） |
| R1 | 六语展平复算（`node q10c-count.mjs`，仓外） | 0 | `desktop.json` 六语各 **894 leaf keys / 1042 换行**，`workspace.json` 各 331 / 401，六语双向 drift `0/0` —— 与 1091 §9.2/§11 口径完全一致 |

G5 范围说明：仓内只有 5 个 workspace 定义了 `test` 脚本（`apps/desktop`、`packages/harness-agent`、`packages/harness-core`、`packages/harness-llm`、`ui/react-ui`），其余包（含 `harness-tool` / `harness-workflow` / `host` / `core`）`--if-present` 直接跳过，故 739 是「有脚本的 5 个 workspace」的总数，不是全仓总数。

## 8.2 判据表（操作 → 实际看到什么 → 结论 → 证据）

| 判据 | 操作 | 实际看到什么 | 结论 | 证据 |
| --- | --- | --- | --- | --- |
| AC-07 ①三卡响应式 | 两视口打开模式管理页，量 `.settings-modes-grid` 轨道与三卡几何 | 1320×860：轨道 `320.667px ×3 + 0px`（auto-fit 折出第 4 条 0px 轨）、gridW 982、gridRight 1270 = pageRight 1270、`docOverflowX 0`、三卡 321×232 同 `top=205` 单行；1024×700：轨道 `238px ×3`、gridW 734、gridRight 986、三卡 238×248 单行 | **通过** | `1091-i04-v1320-grid.png`、`1091-i04-v1024-grid.png`、`1091-i04-lang-de-DE-page-1024.png`（q1-grid.json） |
| AC-07 ②展开等高 | 真实点击某卡「如何使用」，再点第二次 | 三卡等高同步长高：1320 232→258、1024 248→290；二次点击回落 232 / 248，`aria-expanded` 回 `[false,false,false]` | **通过** | `1091-i04-howto-card1-fresh.png`、`1091-i04-howto-card2.png`（q13 howFresh / q1 howTo） |
| AC-07 ③三枚形状 + 标注 | 读 `.settings-modes-shapes` 与说明框结构 | 三枚形状齐：`data-shape="editable"` 虚线说明框（带 `#i-pencil`，`aria-hidden`）+ `BUTTON.ui-switch.ui-switch--disabled`（42×28）+ `SPAN.settings-modes-radio`（12×12）；每卡底部一条 10px `var(--muted-2)` 注记「形状先行：开关与单选只是占位控件……当前版本不接写入通道。」 | **通过（附偏差 OBS-13）** | q8-i04detail.json、q13 shapeAudit |
| R-06 / K-08 ③形状不可误操作 | 真实点击开关 ×3、单选点 ×3、说明框；Tab 走查 30 步；取 AX 树 | 开关 `disabled=true`、`cursor: not-allowed`、点击后 `aria-checked` 仍 `true`（changed:false）；单选点点击后 `document.activeElement` = BODY、无选中态变化；说明框点击后 active=BODY、`modals 0`、`editors 0`；全库 `contenteditable` 命中 **0**；Tab 环 30 项中开关 **0** 项（disabled 不入环）；`Accessibility.getFullAXTree` 410 节点里 `switchNodes []`（形状行 `aria-hidden` 生效，不进读屏树） | **通过** | q3-shape.json、`../test-evidence` 无（纯量测，JSON 在仓外 `q3-shape.json`） |
| AC-08 ①浮层三块标题 | 真实点击第 3 张卡「模式说明」，读浮层 | `role=dialog`、`aria-modal=true`、`aria-labelledby=…-title`、标题「模式说明 · 分析模式」；三块标记实测 = `PRODUCT_MODES` / **`mode.agentIds`** / `INPUT_FORM_TIERS`（第二块写字段路径而非表名，符合 G-01 接缝） | **通过** | `1091-i04-modal-1320.png`、`1091-i04-modal-1024.png`（q2-modal.json） |
| AC-08 ②长值不破两列 | 读第一块 8 行 dt/dd 几何 | 8 行全部 `ddLines=1`、`ddW 594`、`rowOverflow 0`、`ddOverflow 0`、`ddFont 10.5px`、`word-break: break-word`；最长值 `user.active · config.fallback` 单行不溢出，`ddRight 1018 < panelRight 1040` | **通过** | `1091-i04-modal-1320.png`（目视：8 行单行、右侧留白） |
| AC-08 ③`null` 不被误读 | 读 `skills` / `defaults` 单元格 | 文本就是 `null`（1 行、无溢出），既非空白也非 `undefined`；与同表其他值同色同字号（`.settings-mono` 10.5px） | **通过** | 同上截图（目视确认 skills/defaults = null） |
| AC-08 ④Esc 关闭回焦 | 浮层打开后按真实 Esc | `modalGone true`；焦点回到触发链接 `BUTTON.settings-modes-link`（`focused true`、`aria-expanded false`）；`body` overflow 复原 `(none)`（锁已解） | **通过** | q2-modal.json `afterEsc`（两视口各一次） |
| AC-08 ⑤Tab 焦点陷阱 | 浮层内连按 Tab 6 次 | 面板内可聚焦元素实测只有 1 个（`BUTTON.ui-icon-button.ui-modal__close`），6 次全部落在它且 `:focus-visible` 命中（fv=true），`tabAllInModal true` | **通过** | `1091-i04-modal-1320-tabfocus.png`、`1091-i04-modal-1024-tabfocus.png` |
| AC-08 ⑥body 滚动 vs 裁切 | 正常两视口 + 受控压缩 1024×420 / 1024×360，滚轮下滚 | 1320/1024：`bodyScrollH 482 = bodyClientH 482`、`canScroll 0` → 三块 + 尾注**一屏全见**，无需滚动；420：panelH 361、bodyClientH 295、scrollH 482、**canScroll 187**；360：**canScroll 239**，滚轮后 `scrollTop 187.33`（420 档已到最大值、360 档尚未到底）→ `.ui-modal__body{overflow:auto}` 真能滚，不被面板 `overflow:hidden` 永久裁切 | **通过（附限制 OBS-19）** | `1091-i04-modal-1320-scrolled.png`、`1091-i04-modal-stress-1024x420{,-scrolled}.png`、`1091-i04-modal-stress-1024x360{,-scrolled,-bottom}.png` |
| ④`extract` 可见性 | 目视浮层第三块 + 截图 | `extract` **只在浮层出现两处**：`AgentInputFormId = analyze \| create \| extract \| minimal` 联合行 + `extract → analyze` 换算行；三张卡内 **0 次**出现。属 1090/1092 跨需求口径冲突（退役词仍在界面上），**未自行删** | **取证完成，不判红** | `1091-i04-modal-1320.png`（目视可见两行 extract）、q2-modal.json `axis[]` |
| AC-09 「如何使用」未接入 | 刷新后逐卡真实点击 | 初始 0 条 `is-live`；点第 1 卡 → 仅卡 0 出现 `p.settings-modes-pending.is-live[role="note"]`「「如何使用」内容尚未接入，接入后在此处展开。」，`aria-expanded` = `[true,false,false]`；再点回落；全程 `inputs 0`、`modals 0` | **通过** | `1091-i04-howto-card1-fresh.png`（q13 howFresh） |
| AC-10 自定义入口零写入 | 刷新后读初态 → 真实点「新建自定义模式」→ 再点一次 | 初态：4 条 pending 全无 `is-live`、`[role=note]` 计数 0；首点后：仅自定义区那条升为 `is-live` + `role=note`（`var(--muted)` rgb(163,155,139) / 10px）；可见 `input/textarea/select/contenteditable` = **0**、`modals 0`、焦点仍在按钮、`location.hash` 空；**localStorage 前后 6 键逐字节相同**（`lsDelta []`、新增键 []），二次点击仍不变 | **通过** | `1091-i04-custom-before.png`、`1091-i04-custom-firstclick.png`（q13 beforeCta/afterCta/afterSecond） |
| AC-16 ①模板页只读 | 可见面板断言后，逐行真实单击 ×4、双击、逐表头点击、Tab 走查 | 表体 4 行 = `image.t2i→t2i`、`image.edit→edit`、`image.archive→archive`、`image.custom→null`；表头 2 枚 `aria-sort null`、`cursor auto`、无按钮无 svg；行 `cursor auto`、`tabindex -1`、`role null`、`aria-selected null`；4 次单行点击后 `rowCls` 不变、`rowSelected 0`、`modals 0`、`drawers 0`、`view` 仍 settings、详情文本长度 217 不变；双击同；表头点击后首列顺序仍是原序、`sort [null,null]`；面板内 `buttons 0 / inputs 0 / links 0 / checkboxes 0 / file input 0` | **通过** | `1091-i10-workflows-v1320.png`、`1091-i10-workflows-rowclicked-v1320.png`、`1091-i10-workflows-after-clicks.png`（q5b-rows.json / q12 wfScoped） |
| AC-16 ②「三行」字面 | 数行 | 实测 **4 行**（3 条绑定 + `image.custom` 显式 `null`）+ 解释行「自定义技能（custom-*）统一绑定自定义工具，没有静态模板可列。」（`.settings-agents-empty` 11px）。源码注释按线框帧 9「3 + 1」实现（`SettingsWorkflowsPanel.tsx:25-26`），与 §2 AC-16 写的「三行」差 1 行 | **通过（口径待文档侧对齐）** | `1091-i10-workflows-v1320.png`（目视 4 行 + 注） |
| ⑥双解释冗余目视判定 | 看 `null` 单元格 + 下方注 | `null` 与真实值**同色同字号**（rgb(222,217,205)、`.settings-mono` 10.5px，无弱化、无「—」或译文）；下方注给原因。判定：单元格给值、注给解释，**轻度冗余可接受**；但 `null` 字面量对非开发用户偏开发者向 | **判定完成（记 OBS-15）** | `1091-i10-workflows-v1320.png`、`1091-i10-workflows-v1024.png` |
| AC-11 工具页两组 | 走查工具管理页（可见面板断言） | 两组标题 + 来源标记实测「能力工具 / `IMAGE_TOOL_IDS`」「宿主原语 / `comfy.*`」；**条目实测 0**：`tables 0`、`rows 0`、`listItems 0`、可见按钮 0、可见交互控件 0、占位句 0；页文本仅 eyebrow+h1+lead+两行标记 | **AC-11「4 条 + 5 条」本批不达成（归 I-06，不判 I-04/I-10 红）** | `1091-i10-tools-v1320.png`、`1091-i10-tools-v1024.png`（q12 toolsScoped） |
| ⑤工具页 `comfy.*` 只出词表名 | 正则扫可见面板 innerText | `comfy[A-Za-z0-9._-]*` 命中只有 **`comfy.`**（词表名本身），无任何具体原语 id；`text2image/imageEdit/generate/inpaint/upscale/controlnet` 等具体 id 扫描 **false** | **通过（Q-06=A 口径未被界面破）** | q12 toolsScoped `comfyUnique`/`hasConcreteIds` |
| ⑦三主题走查 | 主题外观页真实点三张主题卡，逐主题回读 `data-ui-theme` + localStorage，再回模式页/浮层/模板页量对比度 | `ids` 顺序 = ironcore / nexus / daylight，点击后 `theme-mode` + `theme-style` 落库、页面即时换肤；muted-2 小字对卡底对比度：**ironcore 3.35 / nexus 3.4 / daylight 4.98**（badge 8px、pending 10px、mono id 10px）；来源标记 7px：3.66 / 3.61 / 4.63；说明文字：5.77 / 7.01 / 6.07；浮层 dt/dd：9.33 / — / 16.43；虚线框对卡底 1.56 / 1.30 / 1.33。本批新 CSS（`desktop.css:5320-5520`）**零硬编码色值**，全部走 `var(--muted-2)/var(--cyan)/var(--line)/var(--fg)`；daylight 截图实测白卡墨字青开关，**未发现只适配暗色的残留** | **通过（对比度记 OBS-10 / OBS-11）** | `1091-i04-theme-{ironcore,nexus,daylight}-{page,modal}.png`、`1091-i10-theme-{ironcore,nexus,daylight}-workflows.png`（q6h-colors.json） |
| ⑧六语抽验 | 六语 × 两视口 ×（模式页 / 模式浮层 / 模板页），每语回读 `documentElement.lang` | lang 依次 `zh-CN / en / zh-Hant / de / ja / ko`；截断探针 `ellipsisOrOverflowNodes` 六语全 **[]**（页 leafScanned 23、浮层 58、模板页 16）；`docOverflowX 0` 全语全视口；nav/lead/sectionHeads/pending 全为译文，**无原始键泄漏**；浮层在两视口均无需滚动（canScroll 0）；收尾已切回 zh-CN + ironcore | **通过** | `1091-i04-lang-<loc>-{page,modal}-{1320,1024}.png`、`1091-i10-lang-<loc>-wf-{1320,1024}.png`（共 36 张，q9-lang.json） |
| ⑨S-10 库侧无障碍取证 | 六语下 `Accessibility.getFullAXTree` 取 `.ui-modal__close` 节点 name + DOM `aria-label` | **六种语言下 name 恒为「关闭弹窗」**（`ignored:false`），而同一棵树里 `dialog` 的 name 已随语言变：`Mode details · Analysis mode` / `Modusdetails · Analysemodus` / `モードの説明 · 分析モード` / `모드 설명 · 분석 모드` / `模式說明 · 分析模式`；DOM 侧 `aria-label` 同样恒中文。定位 `ui/react-ui/src/components/UiModal.tsx:128-137`。**只取证，未修复** | **缺陷已取证（记 OBS-18）** | 各 `1091-i04-lang-<loc>-modal-1320.png` + q9-lang.json `ax1320/ax1024`（JSON 片段见下表下方） |

S-10 取证 JSON（逐语，`closeNode.name` / `dialogNode.name`）：

```
zh-CN  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"模式说明 · 分析模式"}}
en-US  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"Mode details · Analysis mode"}}
zh-TW  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"模式說明 · 分析模式"}}
de-DE  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"Modusdetails · Analysemodus"}}
ja-JP  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"モードの説明 · 分析モード"}}
ko-KR  {"closeNode":{"role":"button","name":"关闭弹窗","ignored":false},"dialogNode":{"name":"모드 설명 · 분석 모드"}}
```

## 8.3 复算命令（判据可自证）

```bash
# 门禁五条 + 六语展平
npx vitest run --root apps/desktop tests/renderer/locale-mode-terms.test.ts   # 0
npm run check:docs                                                            # 0
node scripts/smoke-desktop.mjs                                                # 0
npm run typecheck                                                             # 0
npm test --workspaces --if-present                                            # 0（82 files / 739 tests）
# 六语 894 键 / 1042 行（仓外 node 脚本，递归 flatten desktop.json + workspace.json + 换行计数）

# 级联压制：源码侧两条对手规则
grep -n "sf-site button" apps/desktop/src/renderer/src/styles/website.css      # 230-236（0,1,1）
sed -n 5410,5419p apps/desktop/src/renderer/src/styles/desktop.css             # .settings-modes-link 声明 var(--cyan)/11px
sed -n 5431,5447p apps/desktop/src/renderer/src/styles/desktop.css             # .settings-modes-custom 声明 var(--muted)/11.5px
# 本批新 CSS 零硬编码色值（应为空输出）
awk 'NR>=5290 && NR<=5540' apps/desktop/src/renderer/src/styles/desktop.css | grep -nE "#[0-9a-fA-F]{3,8}\b|rgba?\([0-9]"
# 面板常驻 DOM（探针必须按可见面板作用域）
sed -n 204,206p apps/desktop/src/renderer/src/components/SettingsScreen.tsx

# OBS-22 载体复现（只读，均在仓外 Temp 执行）
#   1) 环境变量法（无效）：APPDATA/LOCALAPPDATA 指向 Temp 后拉起，临时目录仍为空，
#      而真实档案出现 DevToolsActivePort(内容=9321)，子进程 cmdline 报 --user-data-dir="…\Roaming\SoForge Harness"
wmic process where "name='electron.exe'" get ProcessId,CommandLine   # 看 --user-data-dir 实际值
#   2) 正确法（实测有效）：electron . --user-data-dir=<仓外临时目录> --remote-debugging-port=9322
#      → 临时目录出现 harness.json / window-state.json / Local Storage；真实档案四个标记 mtime 逐一未变
```

## 8.4 观察项（本轮新增，编号续上轮 OBS-8）

| 编号 | 观察 | 证据与量级 | 建议路由 |
| --- | --- | --- | --- |
| **OBS-9** | **站点级重置压掉本批强调色与小字号**：`website.css:230-236` `.sf-site button, .sf-site input, .sf-site select, .sf-site textarea { font: inherit; color: inherit }`（特异度 0,1,1）压过 `desktop.css:5410` `.settings-modes-link`（0,1,0，声明 `var(--cyan)` / 11px）与 `desktop.css:5431` `.settings-modes-custom`（声明 `var(--muted)` / 11.5px）。实测两者计算值 = **14px / `var(--fg)`**（ironcore rgb(222,217,205)、nexus rgb(230,233,255)、daylight rgb(23,32,43)），并因此成为**卡内最大字号**（说明文字只有 11px），层级倒挂在 de-DE 1024 截图上肉眼可见 | CSSOM 逐规则命中表（q6c-rules.json：`.sf-site button` order 0 → `.settings-modes-link` order 2 → `:where(...)` order 3/4，胜出者特异度更高）；同型**失效声明全库 13 条**：`.ui-control`×2、`.window-control`、`.settings-back`、`.settings-nav-item`、`.settings-copy`、`.settings-theme-card`、`.settings-inline`、`.skills-item-main`、`.composer-skill-chip`、`.settings-modes-link`、`.settings-modes-custom`、`.ui-tab`（q6g-deadcolor.json 去重计数） | 走 Leader → 样式负责人。属跨批共性问题（非本批引入），建议单开修批并加一条「声明色/字号 == 计算色/字号」的守卫脚本 |
| **OBS-10** | muted-2 小字对比度低于 AA：badge 8px / pending 10px / 卡头 id 10px 在 ironcore **3.35**、nexus **3.4**（AA 需 4.5），daylight 4.98 达标 | q6h-colors.json 逐主题计算值 | 设计口径拍板：要么把这三处升到 `--muted`，要么显式接受「装饰性次要文本」 |
| **OBS-11** | 取数来源标记（`PRODUCT_MODES` / `IMAGE_TOOL_IDS` / `comfy.*` / `TOOL_WORKFLOW_TEMPLATES`）用 **7px** 等宽承载，对比度 3.61–4.63；它是 AC-08「字段全部来自 `PRODUCT_MODES`」在界面上唯一的可核对凭据，却最不可读 | q8-i04detail.json `spanFs 7px`、q12 toolsScoped `markerFs 7px` | 同上，建议升到 ≥9px 或换 `--muted` |
| **OBS-12** | 内置档位与自定义档位**两组都标 `PRODUCT_MODES`**，而自定义组当前无数据源，标记易被读成「已有自定义档位数据」 | q8-i04detail.json `sectionHeads[2]` | 文档侧决定是否给自定义组换标记或加「（空）」 |
| **OBS-13** | 线框 `.mctl` 的形状控件**缺文字标签**（「启用 / 停用」「设为默认档」与 `.qtag`），卡身也缺「编辑说明」文字与「可编辑入口（形状）」tag；AC-07 要求的「带『形状先行』标注」目前由**卡底一条 10px 注记**满足，而非逐控件标注 | 实测形状行 `textContent` 为空（q13 `shapeText: ""`、`leafTexts` 只有 thumb 与 radio 两个空 span）；线框 `1091-…-设计预览.html:107-116` | 设计预览负责人 |
| **OBS-14** | `extract` 在界面出现（浮层两行），卡内不出现；属跨需求口径冲突（1090 已把 `extract` 记为退役词，`INPUT_FORM_TIERS` 仍含它），**本轮未自行删** | q2-modal.json `axis[]` + `1091-i04-modal-1320.png` | Leader 汇给需求侧，与本批验收解耦 |
| **OBS-15** | 模板页 `null` 字面量与真实值同色同字号、无弱化，与下方解释行构成轻度双解释 | q12 wfScoped `nullCell`（rgb(222,217,205)/10.5px） | 界面负责人（可考虑 `—` + 译文，但需新词条，与「六语零新增键」冲突） |
| **OBS-16** | 模板页只落 2 列（982px 宽表体第二列右侧大片空白），源码已登记为对线框帧 9 六列的**刻意收窄**（列名复用 `settings.tools.colTemplate`） | `1091-i10-workflows-v1320.png`、`SettingsWorkflowsPanel.tsx:28-34` | 无需动作，留档即可 |
| **OBS-17** | 工具页零条目零占位句；`settings.tools.*` 13 键中 **7 键当前零读者**（`colId`/`colName`/`colStatus`/`colDefaults`/`colReferrers`/`outOfScopeNote`/`noTemplateLabel`），6 键有读者（`eyebrow`/`title`/`lead`/`imageGroup`/`primitiveGroup`/`colTemplate`） | q10c 键清单 + 全库 grep 读者计数 | I-06 落地时回填 |
| **OBS-18** | **S-10 库侧缺陷**：`UiModal.tsx:128-137` 关闭按钮 `aria-label="关闭弹窗"` 硬编码中文，六语 AX name 恒中文；同树内 dialog 标题已本地化，反差直接可见。**只取证未修复** | q9-lang.json 六语 `ax1320/ax1024`（片段见 §8.2 下方） | 走 Leader → react-ui 库负责人（需新词条或 i18n 注入，属库侧改动，不在本批范围） |
| **OBS-19** | 浮层正文可滚，但**焦点在唯一可聚焦的关闭按钮时，方向键 / PageUp 不滚动正文**；滚轮与拖动滚动条可 | q4-stress.json + 键盘实验（scrollTop 只在滚轮后变化） | 与 OBS-13 同族（形状先行期无内容可滚，影响小），留档 |
| **OBS-20** | 自定义入口的说明首点后**常驻**（`role="note"` 不回收），二次点击无任何变化；与 AC-10「未开放提示 + 零写入」一致，但没有「一次性可关」语义（AC-19 的提示条是另一物件，不混判） | q13 afterCta / afterSecond | 留档 |
| **OBS-21** | 探针方法学：面板常驻 DOM + `display:none` 切换导致文档级查询串页（本轮 q11 曾被污染，q12/q13 已按可见面板重做）。后续批次的「零控件 / 零写入」类判据**必须**带可见面板断言 | `SettingsScreen.tsx:204-206`；q11 vs q12 差值即污染量 | 写进验收方法学备忘 |
| **OBS-22** | **载体缺陷（我方方法，非实现缺陷）：Windows 下 `APPDATA`/`LOCALAPPDATA` 环境变量改不了 Electron 的 userData，指派要求的「仓外数据隔离」实际未生效**。子进程命令行实报 `--user-data-dir="C:\Users\jsong\AppData\Roaming\SoForge Harness"`，且真实目录里落了 `DevToolsActivePort`（内容 `9321`）、`harness.json`、`window-state.json`、`auth.bin`、`workbench-license.bin`、`Local Storage/leveldb`；而我建的 `sf-live-RGUjbI/appdata`、`sf-live-LnsZDI/appdata` **两个目录都是空的**。**修正做法已实测有效**：`spawn(electron, ['.', '--user-data-dir=<仓外临时目录>'])` → 临时目录内出现 `harness.json` / `window-state.json` / `Local Storage` / `workspace.db.enc`，同时真实目录四个标记文件的 mtime **逐一未变**（`realDirUntouched: true`） | 上一段 §8.0 的「数据隔离」行已按实测更正；iso-test.mjs（pid 42068，端口 9322）读数 | 验收方法学备忘：**后续批次一律用 `--user-data-dir=`**，并把「真实目录未被写」列为载体自证项 |

**副作用披露（归因于 OBS-22，非被测改动）**：本批两次实点（上轮 §0 与本轮 §8.0 的实例）跑在**真实本地档案**上，因此我点出来的语言/主题切换、`localStorage` 变更与应用的 `auth.bin` / `workbench-license.bin` / `workspace.db.enc` 自动写入都发生在真实档案里；界面可见设置已复原为 `zh-CN` + `ironcore`，q13 实测 `localStorage` 前后 6 键逐字节相同，仓库文件零改动（`git status` 见 §8.8）。真实目录里最后一次写入时间 16:32，iso-test 之后（>16:35）**无任何新增修改**。

## 8.5 未执行 / 受限

| 项 | 状态 | 原因 |
| --- | --- | --- |
| 真实读屏软件（NVDA / JAWS / VoiceOver）听觉验证 | **未执行** | 本机未安装读屏器；已用 CDP `Accessibility.getFullAXTree` 的 `name` 字段替代（读屏取名即来自该字段），S-10 结论不受影响，但「实际朗读串」未做端到端确认 |
| 窄视口（<1024 宽）走查 | **未执行** | 指派口径只锁 1320×860 与 1024×700；本轮额外做的 1024×420 / 1024×360 只是浮层滚动的受控实验，不作判据 |
| 工具详情默认参数回显（AC-12 / AC-13） | **不在本批** | 归 I-07；且按 1091 §8.2 DEF-08 关闭口径，界面只到编译期常量，**不得写「已回显真实宿主运行数据」** |
| 模板页与宿主运行时模板 JSON 的一致性 | **不适用** | 同上（D-13 取数通道 = 渲染层直读包常量） |
| 六语 × 三主题的**全组合**走查 | **未执行** | 按指派做「六语抽验」与「三主题走查」两条正交覆盖（6 语 × 2 视口 × 3 页 + 3 主题 × 3 页），未做 18 组合全笛卡尔 |

## 8.6 结论

1. **I-04 模式管理页：可定为验收通过**。AC-07 / AC-08 / AC-09 / AC-10 四条判据在两视口、三主题、六语下全部实测达成，形状先行不可误操作（含不入读屏树）与零写入（localStorage 逐键不变）都有可复算证据。随批成立的偏差与缺陷：**OBS-9 级联压制（强调色与小字号全部失效，跨批问题）**、OBS-10/11 小字对比度、OBS-13 线框文字标签未落、OBS-14 `extract` 上界面、OBS-18 库侧 S-10。
2. **I-10 工作流模板页：可定为验收通过**。AC-16 的「只读 + 无增删改入口」在按可见面板严格作用域后逐项为 0（按钮/输入/链接/选择列/文件控件/排序/行点击副作用全 0），解释行到位；「三行 vs 4 行」是已登记的「3 + 1」收窄，**建议文档侧把 AC-16 措辞与实现对齐**，不影响通过判定。
3. **AC-11（工具页 4 + 5 条）本批不达成**，且**不判 I-04/I-10 红**：工具页是 I-03 落的可路由空壳，条目归 I-06；本轮实测的只有「两组标题 + 来源标记 + 零条目 + `comfy.` 只出词表名」。
4. **不影响上轮结论**：地基批 I-01/I-02/I-03 仍可作为后续页面批的基座。本轮新发现的 OBS-9（站点级 CSS 压制）与 OBS-18（`UiModal` 硬编码中文 aria-label）都**不在地基批的判据面上**，属样式层与库层，需要单独排修批。
5. 需要 Leader 拍板/路由的三件事：① OBS-9 是否开修批（13 条同型失效声明，含本批 2 条）；② OBS-10/11 的小字对比度是否按 AA 收紧；③ AC-16「三行」措辞与「3 + 1」实现的对齐（文档侧，勿在实现侧改数据）。
6. **载体自纠（不影响上述判定，但要记账）**：OBS-22 —— 指派要求的「仓外 `APPDATA`/`LOCALAPPDATA` 隔离」在 Windows/Electron 上实测**不成立**，两轮实点（上轮 §0 与本轮 §8.0）都跑在真实本地档案上；界面判据的证据链与此无关（读的是渲染层计算值与 DOM/AX 实况），故 **I-04 / I-10 的通过判定维持**，但数据副作用已按事实披露（§8.4 末段），且**后续批次必须改用显式 `--user-data-dir=<临时目录>`**（iso-test 已实测有效，真实档案 mtime 零变化）。上轮 §0「数据隔离」行的同一表述需按此更正，我未回改上一节文字以免打断既有编号，特此交叉引用。

## 8.7 证据清单（本轮新增 78 张，均在 `docs/test-evidence/`，未跟踪；累计 101 张 = 上轮 23 + 本轮 78）〔2026-12-06 第七轮补入库口径：上句的「未跟踪」只描述取证时点，不再描述仓库现状——被正文引用的 **28** 张已随 `8ba2be1` 入库，其余 **73** 张按用户决定留在本机不入库；磁盘 101 / 入库 28 / 被引用 28 三集的复算命令见 1091 前端对接 §19.5 与台账 §Q.2，死引用 **0**、被引用集合与入库集合逐名相等〕

| 前缀 | 张数 | 内容 |
| --- | --- | --- |
| `1091-i04-v1320-{grid,howto,custom}.png`、`1091-i04-v1024-{grid,howto,custom}.png` | 6 | 两视口的三卡 grid、howTo 展开态、自定义区 |
| `1091-i04-modal-{1320,1024}{,-scrolled,-tabfocus}.png`、`1091-i04-modal-req-1024x700.png`、`1091-i04-modal-stress-1024x420{,-scrolled}.png`、`1091-i04-modal-stress-1024x360{,-scrolled,-bottom}.png` | 13 | 浮层两视口三态 + 420 / 360 受控压缩滚动三态 |
| `1091-i04-detail-{v1320,v1024}.png` | 2 | 卡内形状行与 7px 来源标记的目视取证 |
| `1091-i04-theme-<id>-{page,modal}.png` | 6 | 三主题（ironcore / nexus / daylight）× 页 / 浮层 |
| `1091-i04-lang-<loc>-{page,modal}-{1320,1024}.png` | 24 | 六语 × 页 / 浮层 × 两视口 |
| `1091-i04-howto-card1-fresh.png`、`-howto-card2.png`、`-custom-before.png`、`-custom-firstclick.png`、`-custom-clicked.png` | 5 | 刷新后初态的 AC-09 / AC-10 取证 |
| `1091-i10-workflows-{v1320,v1024}.png`、`-workflows-rowclicked-{v1320,v1024}.png`、`-workflows-after-clicks.png`、`-tools-{v1320,v1024}.png`、`-theme-<id>-workflows.png`、`-lang-<loc>-wf-{1320,1024}.png` | 22 | 模板页两视口 + 行点击后 + 点击批次后、工具页两视口、三主题模板页、六语模板页 × 两视口 |

结构化量测 JSON 与驱动脚本留在仓外临时目录 `C:/Users/jsong/AppData/Local/Temp/sf1091/`（不入库）：`q1-grid.json`（两视口三卡几何 + howTo/custom 态）、`q2-modal.json`（浮层 role/aria/三块/8 行 dt-dd 几何/chips/axis/Esc/Tab 环）、`q3-shape.json`（形状先行 + 30 步 Tab + AX 树 410 节点，附 `ax-modes-zh-CN.json`）、`q4-stress.json`（420/360 受控压缩滚动）、`q5-i10.json` / `q5b-rows.json`（模板页与工具页只读面、逐行/逐表头点击）、`q6c-rules.json` / `q6g-deadcolor.json` / `q6h-colors.json`（级联命中表、13 条同型失效、三主题对比度）、`q8-i04detail.json`（卡内细节与 7px 标记）、`q9-lang.json`（六语 × 两视口 × 三页 + 六语 AX name）、`q11.out.json` / `q12.out.json` / `q13.out.json`（q11 为被污染的初版，q12/q13 为按可见面板重做的权威读数）、门禁日志 `gates2/g1..g5`。

## 8.8 工作树完整性核对与现场复原（第二批收尾）

- `git rev-parse --short HEAD` = **`ca8f146`**，未新增提交；`git diff --cached --name-only` = **0 行**（无暂存）。
- `git diff --numstat HEAD` 关键项：`SettingsScreen.tsx 52 13`（与上轮逐项一致，本轮未改）、六语 `desktop.json` 各 `57 7`（一致）、`desktop.css 213 0`、`tests/domain/product-mode.test.ts 8 4`（均为本轮开工时已在的编码侧改动，验收过程未触碰）；`git status --porcelain` 直方图 = `23 × " M"` + `106 × "??"`，无 `A`/`D`/`R`。
- 未跟踪的非证据文件只有 4 项：`SettingsModesPanel.tsx` / `SettingsToolsPanel.tsx` / `SettingsWorkflowsPanel.tsx`（被测主体，编码侧产出）与 `docs/02-需求/1091-…/`（文档侧并行产出）。`docs/test-evidence/1091-取证与归属映射.md`（151,364B，16:03 落盘）**非本轮产出**，属文档侧取证台账，本轮未改动。
- 本轮唯一写入 = 本报告 + `docs/test-evidence/1091-*.png`（本轮新增 78 张，累计 101 张）；`git status --porcelain docs/test-evidence/ | grep -v 1091-` = **空**，未写 `docs/02-需求/**`、未写任何源码或测试。收尾审计（`integrity.mjs`，只读）复核：`docs/test-evidence/` 里今日 15:00 后修改的 79 个文件**全部**是 `1091-` 前缀（78 张我的 PNG + 1 份文档侧 16:03 的取证 md），非 `1091-` 前缀的今日改动 = **0**；同一时间窗内 `docs/README.md`（15:57:30）、`docs/REQUIREMENTS.md`（15:58:06）、`docs/02-需求/108x–109x/**`（15:36–16:03）mtime 有变，属**文档侧并行改动**，mtime 均早于我本节的写入动作（16:35），我未触碰。
- 现场复原：语言已切回 `zh-CN`、主题 `ironcore`（`q9-lang.json` `langAfterRestore`/`themeAfterRestore` 与 `q13.out.json` `state` 一致），`window.__sfErrs` 全程 `[]`；浮层与搜索框均已关闭，无遗留 modal。
- 收尾复跑（关进程之后、写本节之前，日志在仓外 `sf1091/final/`）：G1 `exit=0`（1 file / 10 tests）、G2 `exit=0`、G3 `exit=0`（`PASS：启动、插件装配、界面加载与退出顺序均符合预期。`）、G4 `exit=0`、G5 `exit=0` 且逐 workspace 读数与 §8.1 完全一致（73/598 + 9/73 + 40 + 12 + 16 = **82 files / 739 tests / fail 0**）——本轮期间工作树无新改动，门禁稳定。
- 我启动的 Electron 实例已全部关净：主批实点实例 pid **34456**（端口 9321）用 `taskkill /PID 34456 /T /F` 终止，回执列出 3 个子进程（27824 gpu / 18640 network utility / 32540 renderer）+ 主进程共 4 个；载体自证用的隔离实验实例 pid **42068**（端口 9322）同样 `/T /F` 关净（含 39552 / 11008 / 18888）。收尾实测：`tasklist /FI "IMAGENAME eq electron.exe"` 的 electron 行数 = **0**，`netstat -ano | grep 9321` 无监听（9322 仅剩一条 `TIME_WAIT` 客户端套接字，非监听）。仓外临时目录（`sf-live-*`、`sf-iso-*`、`sf1091/`）留在系统 Temp 内，未写入仓库。


---

# 1090 测试验收报告 · I-07 → I-07d 会话锁定语义链（子集）

- 验收人：Test Engineer（Forge 阶段「测试验收」）
- 日期：2026-12-05（取证时段 08:49–09:32 +08:00）
- 环境：Windows 11 10.0.26300 / x64 / Git Bash / Node v24.21.0（Electron 45.4.1）
- 被测版本：取证起点为 `e210aba` + 38 条未提交改动；期间编码批把它们提交为
  `75c41d1 feat(domain): 1090 I-02b/I-07c/I-07d …` 与 `a9c5e7f docs(1090) …`，当前工作树 clean。
  **代码内容与我静态取证的working tree 逐指标一致**：`WorkspaceView.tsx` md5 `c9520398cf3f573e8aed9bd9f80b5a71`、
  `wc -l` 3461；`core/workspace/data/workspaceSync.ts` 806 行；`grep -c 'ports.store.put('` = 1；
  `grep -c 'putSyncDoc(ports,'` = 7；`product-mode.ts:196` = `create: 'create',`。
- 范围：**只验「会话一旦开始即锁定的语义与运行时行为」**。band 化界面（I-08a–I-08d）零行落地，
  本轮对界面形状/徽标位置/下拉与芯片样式**不作任何判定**。
- 红线遵守：未修改仓内任何**既有**文件（本报告与 `docs/test-evidence/` 为新增文件）；未 `git add`/commit/push/amend；
  未触碰 `config/config.local.yaml`、`dist/`、`out/`（只读运行）、`node_modules/`（只在仓外副本里重建 junction）；
  日志与本报告不含任何密钥/端点真值（DEF-05 只报现象与位置）。

---

## 1. 判据表（8 条行为面）

| # | 判据 | 结论 | 取证方式与证据原文 |
|---|---|---|---|
| 1 | 三档均可达 + 未知形态回落不抛错 | **实测通过**（含边界） | 仓外探针 `tier-probe.mjs` 直接 import 真模块执行（非用例）：`analyze→analyze / create→create / extract→analyze / minimal→minimal`；未知入参 `"nope" / "" / undefined / null / 0 / {} / "ANALYZE"` 七例全部回落 `analyze` 且零抛错；`INPUT_FORM_TIERS` 值集合 `{analyze:'analyze',create:'create',extract:'analyze',minimal:'minimal'}`，`distinct tiers = ["analyze","create","minimal"]`。**边界**：创作档目前只是「可达的身份」——生产预设装配处自带口径注释 `packages/harness-agent/src/commerce-preset-kit.ts:237`「analyze/create 本批共用上面这份长任务计划常量（逐档文案差异属 I-15）」，且 `slot-probe.mjs` 实测 `resolveLlmSlot` 三档九组合恒为 `user.active` → 行为面尚无差异 |
| 2 | 守这条的用例很薄（变异探针） | **实测通过（薄度证实）** | 在忠实仓外副本 `D:/tmp/1090-mut2/soforge`（`node_modules/@soforge/*` 重建为指向副本自身的 junction，`harness-domain` exports 指 `src/index.ts`，故变异对 vitest/`node --test` 均可见）把 `product-mode.ts:196` 由 `create: 'create'` 改回 `create: 'analyze'`，跑控制/变异两轮：`npm run check:ai` **控制 0 → 变异 0**；`contract-snapshot --check` 两轮 0；`session-lock-view.test.ts` 两轮 **EXIT 0 / Tests 10 passed (10)**；变红者恰好两条——`tests/domain/session-lock.test.ts`（EXIT 0→1，`× …形态轴 → 档位轴只有 INPUT_FORM_TIERS 一张表，create 落创作档…`）与 `packages/harness-agent/test/run-tier.test.ts`（EXIT 0→1，`✖ resolveRunTier：三档都可达——create 形态取创作档…`）；桌面全量 vitest 变异后 `1 failed | 601 passed (602)`（602 = 仓内基线 598 + 我那份真链用例当时的 4 条；该文件后来补到 5 条，见 §1 判据 6 与 §3）。**结论：AC-03 追加行的「只有两条在守」与负探针数字被逐字证实** |
| 3 | 原地改写归零 + 唯一定格点 + 改写不采纳 | **实测通过** | `grep -rnE "session\.(mode\|productMode\|agentPresetId)\s*=[^=]" apps/desktop/src host/src core packages` → **0 处赋值**，唯一命中是注释 `WorkspaceView.tsx:2931`「原先这里就 `session.mode = request.mode` + 落盘…」；落点唯一 `ensureActiveSession` `:1550` `productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current), agentPresetId: lock.agentPresetId ?? activeAgentIdRef.current`，早退 `:1540 if (current) return current`；三条发送路径的消息推送一律沿用定格值（`:534`/`:2570`/`:2891` `productMode: session.productMode`）。运行时面见 §3 `10-host-chain`：已定格会话改档/改智能体均被真宿主拒 |
| 4 | 宿主单点拒绝仍是唯一强制点；新 ID 自不一致仍被拒 | **实测通过** | 生产调用面实数 **3**（见 §5 订正 4）：拒写点 1 处 `host/src/main/workspace-db.ts:1147`，另两处只作复算/路由（`WorkspaceView.tsx:1193`、`workspaceSync.ts:617`）→「唯一**强制**点」成立。真进程证据：`10-host-chain` 里 `dirtyNewId` 返回 `{ok:false, message:"会话已开始，模式与智能体已固定，本次改动未写入"}` 且 `sessionListAll` 读回**没有** `probe-dirty` 这条。副本真链用例：`zz-1090-livechain.test.ts` 第 1 条断言拒写后 `db.listAllSessions(USER).length` 不变 |
| 5 | S2 全收口：7 出口经 `putSyncDoc`；脏对端文档 + 本机无同 ID → 一轮不抛、采纳且归一、游标推进、二轮不刷副本 | **实测通过（引擎层真链）**；**未执行（真机双设备）** | 计数复验 1 裸 `ports.store.put(` / 7 `putSyncDoc(ports,`（`:429/:439/:448/:546/:568/:584/:624`）。真链用例 `apps/desktop/tests/workspace/zz-1090-livechain.test.ts`（**Test Engineer 自写，落在仓外副本**）**5 passed**，其 store 端口 = 真 `WorkspaceDb.putSession`（node:sqlite + 生产门禁），仅云端 API 脚本化：拉取侧用例断言 `summary.error` 为空、库内该文档被采纳、`tierSet(adopted) = {'analyze'}`、`sessionLockCarrier(...).inconsistent === false`、`cursor.value === 77`、第二轮 `conflicts === 0` 且「对端会话」标题只剩 1 篇。真机双设备/双账号推不起来 → 记未执行（§3） |
| 6 | 本地优先 + 副本给败方（N-02） | **实测通过（引擎层真链）** | 同用例第 2 条：原 ID 保本机内容（`retained.title='本机会话'`、`messages=['本机内容']`、`revision=7`、`deriveSessionTier='analyze'`）、`sync.remoteRevision` 推到对端修订号；副本取**对端那篇**（标题含「对端会话」、两条正文都在）、身份字段全部重挂本机（`userId='user-1'`、`workspaceId=WORKSPACE_DEFAULT_ID`、新 `id`、`revision=0`、`deletedAt=null`、`sync.state='pending'`）且归一后可再写（`db.putSession(copy·改)` 不抛）；`conflicts=1`、游标 42、第二轮 `conflicts=0` 且库内仍 2 篇。墓碑不另存由第 5 条用例实测：本机墓碑 × 对端墓碑 → `conflicts=1` 且 `db.listAllSessions().length === 1` |
| 7 | H2 拒绝可见 + `revision` 不凭空进位 | **数据面实测通过 / 文案面静态通过 / UI 实点未执行** | 可见性文案齐备：渲染层 `apps/desktop/src/renderer/src/locales/<六语>/workspace.json:369` 全有 `sessionLocked`（zh-CN「该会话的模式已固定，本次改动未保存；要换模式请新建会话」），宿主 `host/src/main/locale.ts` 命中 6 处；调用点 `WorkspaceView.tsx:1190-1201 reportSaveFailure` → `showToast(t('workspace.toasts.sessionLocked'))`，且因 IPC 把错误码压平成 `desktop_error` 而**重算** `assertSessionLock(stored, attempt)`。不进位：`queueSave` 先 `await targetStore.put(doc)` 成功后才 `sessionRevisionsRef.current.set(sessionId, revision)`（`:1628→:1638`）；运行时 `10-host-chain` 读回 `probe-locked` 仍 `rev:1`（两次改写尝试都没推进库内 revision）。**UI 实点未执行**：见 §3 登录门 |
| 8 | 权威载体：顶层 `mode` 已删 / 消息内嵌派生 / 历史 `extract` 不迁移 / 无 schemaVersion 递增、无新列 | **实测通过** | `packages/harness-domain/src/types/workspace.ts:332-349` 的 `WorkspaceSessionDoc` 字段表**无 `mode`**（`schemaVersion/workspaceId/skill/title/cover/imageCount/messages/createdAt/updatedAt/revision/deletedAt/sync`）；视图模型 `WorkspaceSession.mode` 仍是技能位（`packages/harness-domain/src/workspace.ts:392` 注释「`mode` 仍是技能位（`SkillId`）…档位另起字段（B-19）」）→ 评审 H4 判定「不成立」被复验；水合派生唯一读点 `WorkspaceView.tsx:902 mode: doc.skill, productMode: deriveSessionTier(doc) ?? undefined`（AC-29 ① 计数实测 = 1）；历史 `extract` 只在水合归一 `:960-961 // 1089：历史 extract 快照不改写、不迁移 … mode: hydrateAgentMode(doc.mode)`；`workspace-db.ts:100 SCHEMA_VERSION = 5` 未递增，`putSession` 列白名单（`:1148-1160`）不含 `mode`；`10-host-chain` 实测：无内嵌字段的历史文档照常写入成功、读回 `msgs=['历史首条#-','历史第二条#-']` |

---

## 2. 门禁表（8 条命令 × 退出码）

日志目录 `C:/Users/jsong/AppData/Local/Temp/1090-gates/`（HEAD `e210aba` + 38 脏文件；取码一律 `cmd > /tmp/o 2>&1; echo $?`，不经管道）。

| # | 命令 | EXIT | 关键输出 |
|---|---|---|---|
| 1 | `npm run typecheck` | **0** | 08:49:55→08:50:09 |
| 2 | `node scripts/check-package-boundaries.mjs` | **0** | 6 条规则（根目录确无 `check:boundaries` script） |
| 3 | `node scripts/contract-snapshot.mjs --check` | **0** | 「MCP 契约快照一致（4 个工具，tools sha256 `4bff648958c6…`；skills.list 字段 11 个，sha256 `5e6eb34f8caa…`）」→ 零 diff |
| 4 | `npm run check:ai` | **0** | 「AI 约束检查通过：11 个包内检查入口（8 个智能体包 + 内置智能体清单 + 内置技能 + 分辨率词表）」 |
| 5 | `npm test` | **0** | **双口径**：vitest 桌面 `Test Files 73 passed / Tests 598 passed`；vitest `ui/react-ui` `9 passed / 73 passed`；`node --test` harness-agent **40** / harness-core **12** / harness-domain **16** 全绿 → vitest 671 + node 68 = **739**，与你给的基线逐字对齐 |
| 6 | `npm run build` | **0** | 08:50:31→08:50:41 |
| 7 | `npm run smoke:desktop` | **0** | `host/smoke-main.cjs` 注入面：`window did-finish-load` → `bridge present` → `llmTest {...}` → 定时 `app.quit()` |
| 8 | `npm run check:docs` | **0** | 扇出面确为 **6 份文档（1089 五件套 + 变更说明）**，「共 **1380** 条引用」，「强 **681** / 弱 **502**（占已判定引用 **42.4%**，上限 45%）」 |
| + | `git diff --check` | **0** | 无空白错误 |

---

## 3. 运行时走查（真应用）

**取证通道**：`D:/tmp/1090-live/launch2.mjs` + `driver2.cjs`（仓外）复刻 `scripts/smoke-desktop.mjs` 的隔离口径——全新临时
`APPDATA/LOCALAPPDATA`（`%TEMP%\sf-1090-live-*`）、清空 `ELECTRON_RUN_AS_NODE`、入口指向仓外 driver 再 `require`
仓内已构建主进程 `apps/desktop/out/main/index.js`，窗口 `setBounds(1320×860)`，走查脚本经 `webContents.executeJavaScript`
注入、`capturePage` 落图。截图 **1983×1293 设备像素（DPR 1.5，CSS 1320×860）**。

| 走查项 | 结果 | 证据 |
|---|---|---|
| 启动 | 真进程起得来，Electron 45.4.1，内核 `plugins:25 / active:25`，渲染层 `app://spaceforge/index.html`，`window.spaceforgeDesktop` 桥 80 个方法 | `live2.log`、`results-b.json` `info.version` |
| **选档 → 发第一条消息** | **未执行（被登录门挡住）**：未登录态下把提示词写入输入框并点「生成」，界面**直接切到登录二维码面板**（`dialogOpen:true`，按钮集变为「返回工作台 / 账号密码登录 / 刷新二维码」，面包屑变「鉴权 · 未登录」），会话未建、消息未追加 | `docs/test-evidence/1090-I07d-03-send-hits-login-gate.png`（二维码绘制面已按红线遮蔽，见 §6）；代码同源的三道门禁：`WorkspaceView.tsx:2447 if (!authStore.get().session) return 'login'`、`:2448 if (!memberActiveRef.current) return 'membership'`、`startAgentFromComposer:481-487` 同样先查登录与会员 |
| 发条后改档/改智能体的 UI 提示（H2 toast） | **未执行**：需要「已登录 + 会员激活」的会话才能产生一次失败的存档写，从而走到 `reportSaveFailure` | 同上 |
| 重进会话后档位是否仍为定格值 | **未执行**（需先有真实会话） | — |
| **历史会话（I-07 前无锁定字段）的锁：空转还是一次性补齐** | **实测结论：既不是永久空转、也不是一次补齐即定格——是「可补齐、可被抹掉、补齐后即锁死」** | `10-host-chain`（真 Electron 进程 + 真 IPC + 真 SQLite）：`legacyCreate ok` → `legacyBackfill ok`（补齐成功）→ `legacyAfterBackfill {ok:false,"会话已开始，模式与智能体已固定，本次改动未写入"}`（补齐后改档被拒）→ **`legacyDropLock ok`** 且读回 `probe-legacy rev:4 msgs=['历史首条#-','再改#-']`——一条**不带内嵌值**的整篇新版本把已补齐的锁定值**抹回未定格态**（`assertSessionLock` 规则 3「新版本不带该字段也放行」的直接后果） |
| 新 ID 写自不一致文档 / 已定格会话改写（宿主单点） | **实测通过** | `dirtyNewId`/`lockedRewrite`/`lockedPresetRewrite` 三条全部 `ok:false` 且带宿主原生文案；读回只剩 `probe-locked(rev:1, ['首条#create'])` 与 `probe-legacy`，`probe-dirty` 未落库 |
| 多设备冲突（真机双设备/双账号） | **未执行**——无可用账号与第二台设备，按你的要求不用单元测试冒充运行时证据。替代取证已明确标注为「引擎层真链」（§1 判据 5/6），不是运行时证据 | — |
| band 界面两视口实点 | **不属本轮**（I-08a） | — |

补充实测（非判据、但影响验收口径）：

1. **`MemorySessionStore` 无锁定门禁**：`apps/desktop/src/renderer/src/workspace/data/sessionStore.ts:135 if (!owner || !bridge()) return new MemorySessionStore(owner)`——未登录/无桥时走内存态 store，其 `put()` 只做归属校验，**不调 `assertSessionLock`**。故「宿主单点」在桌面**已登录**路径上成立；Web C 端/未登录路径上锁定只剩渲染层约定（无原地赋值）。同一函数 `remove()` 仍是 `revision: doc.revision + 1`（已知缺口复现）。
2. **DEF-05 复现**（只报现象与位置）：`npm run smoke:desktop` 日志第 7 行由 `host/src/main/config-loader.ts:99` 打印启动摘要，内含 `llm.baseUrl=<真实端点>` 与两个配置文件绝对路径；本次真应用走查同样触发。值一律未抄录。

---

## 4. 总体结论

**有条件通过**：I-07 → I-07d 这条会话锁定语义链，**语义与数据面已经算完成**（判据 1/3/4/5/6/8 实测通过，判据 2 的薄度被证实），但**不得按「全部通过」收**，因为两处仍只有静态或引擎层证据：

- 判据 7 的 **H2「用户看得见」从未在真界面被点出来**（登录门挡住），目前证据 = 六语文案 + 调用点 + 数据不进位。
- **多设备真机冲突未执行**，S2/N-02 的证据止于「真宿主存档 + 真同步引擎 + 脚本化云端」。

并且本轮新增一条**必须在 I-08a 前定夺的发现**（存量会话锁定可被整篇无锁定值的版本抹掉，见 §3 历史会话行）。

### I-08a 之前必须补/必须定夺

1. **H1 新发现的处置**：`assertSessionLock` 规则 3 允许「新版本不带该字段」放行——实测后果比文档记载更宽：不止读不到，而是**已补齐的锁定值可被撤销、并可再补齐成任意档**。要么给存量会话加一次性定格（首条新消息写入时强制带当前派生值），要么在方案验收 AC-12/AC-29 把这个失效面写实并登记 DEF。判定权在评审，不在本验收。
2. **判据 7 的 UI 实点**：需要一个可用账号 + 会员态（或 dev-only fixture）才能走到 `reportSaveFailure` 的 toast；否则 H2 永远只有静态证据。
3. **三档可达的守护强度**：变异探针证实全仓只有 2 条用例守着 `INPUT_FORM_TIERS.create`，且 `check:ai` 完全拦不住。建议把「三档映射 + 未知回落」补成 `check:ai` 的一条硬检查或 `session-lock-view.test.ts` 的一条断言（成本极低）。
4. **1090 文档行锚从未被机器验过**（独立发现，见 §5 订正 5）：实测 **1020 条引用 / 166 项不符 / 弱占比 73.4%**。它**不阻塞**本链验收（不符处绝大多数是 I-07c/I-07d 自身改动的行位漂移，非语义错误），但 I-08a 一旦再动 `WorkspaceView.tsx`/`workspaceSync.ts` 行位，验收文档的可追溯性会进一步失真——建议随 I-08a 一起把 1090 纳入 `check:docs` 扇出面。
5. 已知缺口照旧（不在本轮通过项内）：`WorkspaceView` 回放「先写后记账」（现行号 `:1057` set 早于 `:1070` put）、`MemorySessionStore.remove()` 的 `revision+1`、工作区元数据出口未收口（无锁定语义，不属 S2）、typecheck 盲区（`apps/desktop/tests/**`、`host/tests/**` 不在任何 tsconfig include）。

---

## 5. 对你消息里数字/前提的逐条订正

| 你的写法 | 实测 | 判定 |
|---|---|---|
| `git status --short` = 38 条（全部未提交） | 取证过程中被提交：`75c41d1`（24 个代码文件）+ `a9c5e7f`（14 个文档/HTML 文件）= 38；当前工作树 **clean** | 前提成立、状态已推进；代码内容逐指标复验一致 |
| `WorkspaceView.tsx` 3461 行 | `wc -l` = **3461**；`grep -c ""` = 3462（文件末字节是 `}`、无结尾换行） | 一致；差异只是计数口径，建议文档统一写 `wc -l` |
| `check:docs` 1380 条 / 强 681 / 弱 502 = 42.4% | 逐字复现 | 正确 |
| vitest 671（598 + 73）+ node 68（40/12/16）= 739 | 逐字复现（桌面 73 files / react-ui 9 files） | 正确 |
| 契约快照两个 sha256 | `4bff648958c6…`、`5e6eb34f8caa…`，零 diff | 正确 |
| AC-29「`assertSessionLock` 生产调用面 **2**（另一处 `workspaceSync.ts:590`）」 | 现为 **3** 处：`host/src/main/workspace-db.ts:1147`（唯一拒写点）、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1193`（H2 复算，I-07c 新加）、`core/workspace/data/workspaceSync.ts:617`（原 :590，已位移） | **需改**：计数 2→3、行号 590→617；「唯一强制点」的表述仍成立（只有宿主拒写） |
| AC-19「workspace.json 六语 330 键」 | 叶子键现为 **331** ×6（`sessionLocked` 是第 331 条）；`desktop.json` 850 ×6；六语差集 **0** | **需改**：330→331 |
| 「1090 克隆闸门实测 1020 条 / **156** 项不符 / 弱占比 73.4%」 | 我在副本里把 `check-doc-refs.mjs` 的 `targetDocs()` 改成只扇 `docs/02-需求/1090-*` 后实测：**1020 条 / 166 项不符 / 强 227 弱 627 = 73.4%**；不符分布按文档：实施方案 72、前端对接 36、方案验收 33、需求清单 18、方案评估 7 | 引用数与弱占比逐字吻合；**不符项 156→166**（差 10，应为 `a9c5e7f` 改锚后新增位移） |
| 已知缺口锚 `WorkspaceView.tsx:1044-1058` | 现为 **`:1051-1070`**（`sessionRevisionsRef.current.set(doc.id, …)` 在 :1057，`void currentStore.put(nextDoc)` 在 :1070） | 行位漂移，语义未变 |
| I-07d 作为独立批次 | 实施方案 §7 **没有 I-07d 行**，正文写它「只动 `workspaceSync.ts` 一个文件……是本行 ② 的收口半段，不是第二十条批次；若编码批坚持独立编号，须与本文『二十一个批次』计数和 §9 同批改」 | **前提缺失**：本批实际按独立编号落库（提交信息含 I-07d），文档侧计数与批次表未同改 → 属文档待办，不影响语义验收 |
| H4 不成立 | 复验同意：`WorkspaceSessionDoc` 无顶层 `mode`，水合取 `deriveSessionTier(doc)`（`:902`），你点名的两处 `mode: doc.mode`（`:978`）/`mode: hydrateAgentMode(doc.mode)`（`:961`）都在**消息面**（生成/智能体卡），不是会话档位居 | 判定正确 |
| `npm run dev:desktop` 起真应用 | 我改用**等价且更可控**的路径：仓外 driver 启动已构建的 `out/main/index.js` + 隔离临时 profile + `executeJavaScript` 注入（同一份主进程与渲染层产物，`did-finish-load` 与桥均可用）。`dev:desktop` 走 vite dev server，但**同样过登录门**，不会解开 §3 的阻塞 | 方法与你的指定有偏差，已如实登记 |

---

## 6. 证据与清理

**新增文件（本报告唯一写入）**

- `docs/test-report.md`
- `docs/test-evidence/1090-I07d-01-loggedout-workspace.png`（未登录工作区，1983×1293 设备像素 / CSS 1320×860）
- `docs/test-evidence/1090-I07d-02-after-host-chain.png`（真链取证后同一窗口）
- `docs/test-evidence/1090-I07d-03-send-hits-login-gate.png`（点「生成」落到登录二维码面板；**二维码 SVG 已在截图前置为 hidden**，因为扫码登录码含一次性登录挑战，属「令牌不进报告」红线——面板标题、按钮集、倒计时与协议文案仍完整可见）

**仓外临时产物（验收结束即可删，未进仓）**

- `C:/Users/jsong/AppData/Local/Temp/1090-gates/`（8 条门禁日志 + `codes.txt` + `tier-probe.mjs` / `slot-probe.mjs`）
- `D:/tmp/1090-live/`（`launch2.mjs`、`driver2.cjs`、`steps/*.js`、`steps-a.json`、`results-a.json`、`results-b.json`、`live2.log`、`shots/`、`mkcopy.sh`、`mutate-probe2.sh`、`node-probe.sh`）
- `D:/tmp/1090-mut2/soforge/`（忠实副本：变异探针 + 真链用例 `apps/desktop/tests/workspace/zz-1090-livechain.test.ts`、被改过 `targetDocs()` 的 `scripts/check-doc-refs.mjs`）
- `D:/tmp/1090-mut/soforge`（第一份副本，因 robocopy 排除 `dist` 且把 workspace 符号链接解引用成实体目录而**失真**，仅历史留档，其早期变异结论不可信，已被 `1090-mut2` 重做取代）
- `C:/Users/jsong/AppData/Local/Temp/1090-mut-probe/`（控制/变异两轮日志与 `result.txt`）
- 真应用隔离 profile：`C:/Users/jsong/AppData/Local/Temp/sf-1090-live-*`（含 `sf-1090-live-al7wGL` 等）

**建议清理顺序**：确认证据无需再取后 `rm -rf D:/tmp/1090-mut* D:/tmp/1090-live "$LOCALAPPDATA/1090-mut-probe"` 与 `%TEMP%/sf-1090-live-*`；仓库侧本报告与三张截图是否入库，由 Leader/文档负责人决定（我未 `git add`）。
