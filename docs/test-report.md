# 1097 第 6 轮 · 真机验收（授权档位是否真生效 + 第 5 轮修复轻回归）

- 验收人：测试验收（Forge 阶段）。日期：2026-12-09，构建 18:21、界面取证首拍 19:08:52、末拍 19:24:48（+08:00，以证据件 mtime 为准）。
- 任务书要回答的那一句话：**档位是装饰，还是真生效** ⇒ 见 V5.2，答案：**在智能体链上真生效（有差值、有审计、有 OS 侧模态框为证）**；但生效的载体与 1093 的应用内审批对话框不是同一个面（V5-04），且直调链完全不读档位（V5-05）。
- 授权边界：**只取证、不改码**——零源码改动、零 `git add`、零 commit、零 push，未动闸值/闸脚本/`contract-snapshot.json`，未写任何数据库。本轮只写 `docs/test-report.md`（本段）与 `docs/test-evidence/1097-r6/`。
- 编号纪律：纯顶部插入，下方各轮段落逐字未动；本段一律 **V5-nn**（`grep -c "V5-"` 插入前为 0，与前序 V4-nn / R4.x 无撞号）。

## V5.0 载体、指纹与读数口径（环变量）

| 项 | 实况 |
| --- | --- |
| 被测产物（本轮结论作于哪个入口） | 重建后 renderer 入口 **`index-DIAVucp6.js`**（18:21:56）、css `index-C4GhfXU3.css`；`out/main/index.js` 与 preload **18:21:52**。第 5 轮入口是 `index-BlzP8hYe.js`——**不同**，故本轮不是旧入口测新档位。每段探针开头均复读 `script[src]` 自检，日志 `build1097.out` + 各 `p*.out` 首行 |
| 运行实例 | 同一 Electron 45.4.1 实例（主进程 PID 11732），**显式 `--user-data-dir=C:\Users\jsong\AppData\Local\Temp\sf-accept-1094\userdata`**（仓外隔离档案，内含用户手工登录态，本轮未删任何档案文件） |
| 视口 | `Emulation.setDeviceMetricsOverride` 1320×860（主）与 **1024×700**（窄屏腿）；Electron 45 不暴露 CDP `Browser` 域，故为视口覆盖而非真窗 resize（真实外框 1411×808、dpr 1.5） |
| 点击护栏 | 落点前先重测矩形，`y>44` 且 `elementFromPoint` 命中自身/后代才点；本轮被护栏拦截 6 次（全部发生在语言下拉，见 V5.6 缺口③），标题栏零命中 |
| 键盘事件口径（方法限制） | 用 `Input.dispatchKeyEvent`（含 `rawKeyDown`/带 `char` 变体）——事件是**受信**的（`isTrusted=true`），但仍是合成派发，非物理键盘：真实键距（5–30ms）与硬件 WM_KEYDOWN 时序不在本轮覆盖范围 |
| 探针纪律 | 本批改用**可逆区域隐藏**（`MASKBOX`/`UNMASK`）出图，不再给容器 `textContent` 赋占位符；凡沿用破坏性 `MASK` 的旧探针读数（尤其上轮 hero/侧栏名）一律标为不可信并重取或改判为缺口（V5.5 的 V4-03 行） |
| 宿主侧真值 | 读 `sf-accept-1094/userdata/harness-audit.jsonl`（**只读**，取证收口后实测 130 行 / 17939 字节，本批从 120 行起新增 10 条），字段 `time,client,tool,runId,status,skillId,confirmation,errorCode`；打印前按 `prompt|text|detail|message|args|body` 过滤键名，未回显会话正文 |
| OS 侧真值 | `EnumWindows` + `GetClassNameW`/`IsWindowEnabled`（`wins3.ps1`）取原生窗口；标题「外部 AI 技能调用」在控制台是 CP936 乱码，故以 `host/src/main/locale.ts:122-127` 的原文为准，图证不入库（框内直出提示词正文） |
| 隐私口径 | 截图全部遮罩后出图；未读凭据文件； prefs 只见键名形状；本轮所有提示词为探针自拟（雾中守塔人 / 雪夜电塔巡检），不含用户会话内容 |

## V5.1 逐腿结果表

| 腿 | 判据 | 真机实况（关键取证） | 判定 | 证据 |
| --- | --- | --- | --- | --- |
| T-01 默认档与零枚举外泄 | 芯片=内置兜底档（`apps/desktop/src/renderer/src/workspace/authTiers.ts:97` `BUILTIN_DEFAULT_TIER='auto-approve'`），芯片文案/aria/title/模式徽章四者一致；档名不得出现在协议与设置页 | 新会话有 `activeSessionId` 后芯片在场：`data-tier=auto-approve`、文案「自动审批」、aria「自动化任务授权档位 · 自动审批」、title「自动审批」，模式徽章独立为「创作模式」；hero/无会话路由整枚不渲染（`apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1198`）；菜单 3 行、行名与芯片同名；可见文本/`title`/`aria`/localStorage/URL 五路档名命中 **0**；`protocol-auth-tier-terms.test.ts` 3 例通过 | **通过**（`data-tier`/`data-tone` 属性值含线上档名，属 DOM 钩子、不可见，登记为观察） | `p200-t01.out` `p210-menu.out` `p284-T04c.out` `shots/v5-01` `v5-12` |
| **T-02 档位真的改变审批次数** | 两档各≥2 次带工具调用的运行取差值，不能只看 UI 回显 | 见 V5.2：默认档出 1 次询问（OS 原生模态）且 45s 未应答即挂住；完全访问同面同链 **0 次询问**、放行时延 1.9s、运行成功。⇒ 差值成立、非装饰 | **通过（差值成立）**，但载体错位另记 V5-04；`ask-every-time` 相对默认档的**增量**腿未跑（V5.6 缺口①） | `p310-T02.out` `p316-T02b.out` `p316-native.out` `shots/v5-10` `v5-13` `v5-14` |
| T-03 在途改档不改当前运行（Q-01） | 运行途中切档，本轮运行行为不变 | full-access 在途（1.9s 已放行、技能执行中）切到 ask-every-time：卡片恒 `is-running`→最终 `is-succeeded`，期间无新询问框、无取消 ⇒ **行为未变**；载荷侧 `authTierRunPolicy()` 在 `apps/desktop/src/renderer/src/services/agents.ts:144` 一次性 spread 进启动 payload，token 已固化 | **通过（行为）**；**✗ 用户可见说明行缺失** ⇒ V5-02（在途两次开菜单 `auth-tier-run-hint` 计数均 0） | `p316-T02b.out` `shots/v5-09` `v5-13` |
| T-04 完全访问行内一次确认（Q-05） | 必须行内确认、确认后才生效、取消回原档、同挂载不反复追问；须等真帧 | 真帧两次复现：点行后 `confirm=1`、`role=group` aria「确认放开全部询问？」、`取消`/`确认放开` 两钮、`modalCount=0`（未叠第二层模态）、芯片仍是原档；取消后 `confirm=0` 且 `aria-checked` 仍指原档；按「确认放开」后芯片才变 `full-access` 并播报；同挂载降档再升仍问一次（每次升级各一次，非同一选择内复问） | **通过**；旁路观察 1 条 ⇒ V5-03 | `p280-T04.out` `p284-T04c.out` `p316-T02b.out` `shots/v5-02` |
| **T-05 R-07 规划/评审态压过档位** | 即使 `full-access`，规划/评审态写面仍须被拒，取拒绝理由原文（不过即 P0） | 芯片 `full-access` + `planChip=规划中` 提交运行 9ad3c6cf：11:15:18 `agents.run` → **1.0s 后** 审计 `client:'agent','skills.invoke','t2i','confirmation:"denied"'` → `agents.run.settled status=failed errorCode=execution_failed`；卡片逐字：**「工具 文生图工作流 已被拒绝：规划态只读：只允许读取技能与改写/评审计划」**（与 `host/src/main/harness-agent-host.ts:105` `PLAN_READ_ONLY_REASON` 原文一致）；源码侧 `host/src/main/harness-agent-host.ts:243-245`（`planReadOnly` 展开点）先带 `policyOverride`、规划态紧随改写，且 `host/src/main/harness-agent-host.ts:123`（`policyOverride: 'deny'`）在每次调用时现读 `sessionPlanPhaseOf` 相位 | **通过**（review 相同一函数覆盖，未单独真机跑 ⇒ V5.6 缺口②） | `p306-T05c.out` `p290-T05.out` `shots/v5-05` `v5-08` |
| T-06 `engine.start`/`engine.stop`/`net.agent` 不受档位影响 | 注册表断言 + 面不变 | `authTierTableProblem()`（`apps/desktop/src/renderer/src/workspace/authTiers.ts:215`，引擎面断言 `:252`）所在 `auth-tier-registry.test.ts` **17 例全绿**；菜单只有注册表 3 行、无这些面（窄屏与宽屏两拍 `menuCount=3`）；`UNGOVERNED_SURFACES`（`:43`）在册 | **通过（闸级 + DOM 级）**；真机驱动引擎/网络面未跑（本档案无可运行面）⇒ V5.6 缺口⑥ | 本轮 `npx vitest run` 输出（V5.4） |
| T-07 键盘/焦点 | 芯片可 Tab 聚焦、方向键选档、Escape 关菜单且焦点回芯片 | Tab 链 `.composer-add → auth-tier-chip`（焦点环 `solid 2px rgb(240,160,48)`）、`aria-haspopup=menu`、无多余 `tabindex`；**Space 开菜单 ✓，Enter 开菜单 ✗**（两次信任级 Enter，含带 `char` 变体，菜单不在场、`aria-expanded=false`）；**ArrowDown×2 无任何移动**（无 `aria-activedescendant`、无 `:focus`、无高亮类）；菜单在场时 Tab 可逐行到 3 个 `auth-tier-row`（故 Tab+Space 可用）；Escape 关菜单且焦点回芯片 ✓ | **部分通过** ⇒ V5-01（Enter 与方向键两项不成立；源码 `apps/desktop/src/renderer/src/components/workspace/AuthTierMenu.tsx` 无 `onKeyDown` 分支，与真机一致） | `p280-T04.out` `p282-T04b.out` |
| T-08 六语播报 + 窄屏 | 播报六语齐备且不泄枚举；1024×700 菜单/芯片不溢出、不遮挡发送钮 | 窄屏：菜单 (300,412,430×189) 全在视口、`overlapSend=false`、`scrollW/scrollH` 等于视口、溢出普查 `[]` ✓（芯片塌成 45×26 只剩图标，`aria-label` 仍完整，登记观察）；六语：`locales/*/workspace.json` 的 `authTier.*` **25 键 × 6 语无缺无冗**、词条**值**内档名/字段名命中 0、产物 bundle 含六语档位串（`Immer fragen`/`Ask every time`/`毎回確認`/`매번 확인`/`每次詢問` 各≥1）、`locale-auth-tier-terms.test.ts` 8 例全绿（第 19 轮复算：该文件现为 **15** 枚 `test(`，8 是本轮读数）；zh 播报三条真机已见（自动审批 / 每次询问 / 完全访问，见 `p284` `p316`） | **窄屏通过**；六语**渲染态**只到源+包+闸级 ⇒ V5.6 缺口③ | `p312-UI.out` `shots/v5-11` 词条普查输出 |
| T-09 红线（绝对路径 / 凭据） | 档位可见面命中 0；已知旧项不计数 | 芯片/菜单/确认/播报四态五路普查 0 命中；设置页档位面 0 命中、localStorage 含 `tier/auth` 的键 **[]**（与「本次运行内设置（未落盘）」口径自洽）；全文子串分流 3 处命中全为 `http://`：`http://127.0.0.1:8188`（ComfyUI 端点字段值 ×2）与提示句「必须包含 http:// 或 https://。」⇒ 非盘符/非家目录/非凭据；`sk-`/`Bearer`/盘符/`/Users/`/`/home/` 0 命中；入仓证据 39 件自查 0 残留 | **通过**（`apps/desktop/src/renderer/src/components/settings/SkillPackagesSection.tsx:329` 信任框全路径按任务书属旧待裁决项，不计本批） | `p320-SET.out` `p322-LOC.out` `p210-menu.out` |

## V5.2 T-02 核心差值：档位不是装饰

同一隔离档案、同一会话、同一座位（角色智能体 · 手动改选）、同一技能面（`t2i` 文生图工作流），只换档位：

| 档位 | 运行 | 审批询问 | 应用内 `ToolApprovalDialog` | OS 侧窗口 | 放行→收口 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| 默认 `auto-approve`（不注入覆盖） | `b82f817a` 11:18:14Z | **1 次**：原生模态 `#32770`「外部 AI 技能调用」，主窗口 `enabled=False` | **0**（`live=0` 全程 43 拍） | 运行在途复扫到 2 个可见窗口，收口后回 1 | 45s 无人应答 ⇒ 我以 `SendMessageW(WM_CLOSE)` 关闭（按 `cancelId=1`=拒绝） | 审计 `confirmation:"denied"` + `agents.run.settled failed` |
| 高危 `full-access`（注入 `policyOverride:'allow'`） | `3b80d5f5` 11:19:39Z | **0 次** | 0 | 每 3s 复扫：`n=1 / dialog=0 / mainDisabled=0` 全程 | **1.9s** 即 `confirmation:"allowed"` → 技能 132.1s 完成 | 卡片「已完成」+ `settled succeeded` |

- 差值方向与注册表声明一致（`apps/desktop/src/renderer/src/workspace/authTiers.ts`：`full-access.policy='allow'` 且 `suppresses:['tool.approval']`），且**只在智能体链上成立**。
- 需要说清的边界（不是本轮跑不动就略过的口径）：`t2i` 自身声明 `ask`，所以 `ask-every-time` 与 `auto-approve` 对 `t2i` **本来就无差值**——注册表注释自证「`auto-approve` 的 `policy:null` 与当前已上线行为逐字相同」。`ask-every-time` 的真实增量只体现在①声明 `allow` 的命令/网络面被抬成询问、②不读会话级放行（同工具第二次仍问）两处，本档案既无可驱动的引擎/网络面、又因下列 V5-04 无法在应用内观测二次放行 ⇒ 该子差值**未跑**，列 V5.6 缺口①，不充作通过。

## V5.3 两条错位（本轮最重要发现）

| 编号 | 级别 | 事实 | 复现 |
| --- | --- | --- | --- |
| **V5-04** | **P1（载体错位 / 挂死风险）** | 智能体链的审批**不落**在 1093 I-02 的应用内 `ToolApprovalDialog`，而落在 OS 原生模态：`host/src/main/bindings/confirm-native.ts:23`（`request.client === 'desktop'`）才走 `createToolApprovalBridge()`（→ `IPC.toolApprovalEvent` → 渲染层对话框），其余 client 一律落 `host/src/main/bindings/confirm-native.ts:62-63`，而 `host/src/main/harness-agent-host.ts:326` 给智能体运行时置 `client:'agent'`。后果：①档位管辖的链路里，用户看到的是**原生框**（只有「允许本次执行 / 拒绝」两钮，没有 `allow-session`，也没有 1097 的语义色与播报）；②原生框把主窗口 `enabled` 置 False，**无人应答即整条运行挂死**——这极可能就是第 5 轮记为「宿主队列停滞」的真因；③原生框正文 `{client} 请求执行技能「{skill}」` 把线上枚举 `agent` 直出给用户（「agent 请求执行技能…」），`detail` 还直出提示词全文；④图证按红线不入仓（见索引表末段） | 默认档提交 t2i 运行 → `live=0` 而 `EnumWindows` 见 `#32770` |
| **V5-05** | P2（覆盖面不一致） | 档位只接了**智能体链**：`authTierRunPolicy` 全仓唯一消费点是 `apps/desktop/src/renderer/src/services/agents.ts:144`。应用内审批对话框真正出现的链路是直调链（`host/src/main/bindings/ipc/harness-ipc.ts:6` 置 `client:'desktop'`），而直调链**不读档位** ⇒ 同一条「每次询问 / 自动审批 / 完全访问」的用户承诺，在两链路上一个是策略、一个是无关量。芯片文案未区分链路 | 对照 V5.2 两行 + 源码消费点计数（本轮 grep 实录：非测试代码里仅 `agents.ts` 一处） |

## V5.4 本批跑的闸（单独取 EXIT 码）

| 闸 | 命令 | EXIT | 备注 |
| --- | --- | --- | --- |
| 档位单测 | `npx vitest run tests/renderer/auth-tier-{registry,run-payload,locale-auth-tier-terms,protocol-auth-tier-terms}.test.ts*`（在 `apps/desktop`） | **0** | 33 例（17+5+8+3）全绿（第 19 轮复算：同名四文件的 `test(` 现为 17+5+15+3 = **40**，增量全在 `locale-auth-tier-terms.test.ts`，属轮次间新增用例、非本轮复跑），覆盖 `authTierTableProblem()` 引擎面断言与六语词条 |
| 档位 DOM 闸 | `npx vitest run tests/renderer/auth-tier-composer-dom.test.tsx` | **0** | 17 例全绿（含「加一行表 = 菜单多一行」的注入用例；第 19 轮复算：`auth-tier-composer-dom.test.tsx` 现为 **22** 枚 `test(`） |

（`npm run check:docs` / `npm run check:ai` 的 EXIT 码见本段末尾 V5.9。）

## V5.5 第 5 轮修复净态快检（V4-01 / V4-02 / V4-03）

| 残余项 | 本轮净态复测 | 判定 |
| --- | --- | --- |
| **V4-01** 直调链同刻门闸 | 新会话、正文**不含智能体命中词**（「把这段文案翻译成英文：山雾未散，塔灯已熄。」）、同 tick Enter×3（6 条键事件 `Promise.all`，实测发键 14ms）：用户气泡增量 **1**、智能体卡增量 **0**、`[class*=draft]` +5，座位只读「直接生成（不归属智能体）」且模式徽章不在场 ⇒ 走直调链且只发一次 | **通过**（`p314-V4.out`，`shots/v5-15`） |
| **V4-02** 乐观座位写在途不崩 | 智能体在途 43 拍逐拍读：`composer-mode-badge` 恒「创作模式」、`agent-seat-locked` 恒「角色智能体」、`.composer-seat-badge.is-manual` 恒「手动改选」、模型下拉在场；`[class*=tier]` 命中 2 处即芯片自身（工具位不冒充档位） | **通过**（`p316-T02b.out` 轮0–轮40） |
| **V4-03** hero 芯片名 vs 记录名 | 本批首次读数 `rail` 出现 `‹ws›` 占位符 ⇒ **上轮破坏性遮罩污染了文本**，该拍作废；重载（`Page.reload`，入口指纹不变）后无遮罩重取：hero 候选集 **空**（我的选择器在重载路由上命不中）、`rail=["工作区","dawn-forge"]`（其中「工作区」是标签非名）⇒ **名实判定不成立，不能宣布已闭合** | **未闭合**（缺口，须用无遮罩新探针专跑一腿；不以 V4-03 已闭合口径沿用） |

## V5.6 未跑腿清单与证据缺口

1. **`ask-every-time` 的增量差值**（声明 `allow` 的引擎/命令/网络面被抬成询问；同工具二次调用不吃会话级放行）——本档案无可驱动面，且智能体链审批不在应用内（V5-04 ⇒ 第 19 轮复算：该载体错位自第 7 轮起已改判，`host/src/main/bindings/confirm-native.ts` 的 `createNativeConfirmBinding` 现把 desktop/agent 两支转应用内框，故本条只作本轮读数）⇒ **未跑，不充作通过**。
2. **评审（review）相的 R-07 真机腿**——只真机跑了 planning；review 由同一 `planReadOnly()` 的 `phase` 分支覆盖（源码级），未单独取帧。
3. **六语渲染态真机切换**——设置页语言下拉 `.ui-select__trigger` 全部 rect `0×0`（在折叠面板内不可点），三次尝试均被护栏拦下 ⇒ 六语只到「源 25/25 + bundle 含串 + 词条闸 + zh 真机」四级；**de/en/ja/ko 的渲染态为缺口**。附带一条文案观察：`ko-KR` 播报「… commit/push · 배포레드라인」缺一个空格。
4. **跨工作区隔离腿**——档案只有 1 枚工作区（`.ws-row` 计数），本轮**未**用界面「+」新建空临时目录工作区（也就没有新建/删除动作可记）⇒ 显式登记为跳过，未造数据、未写库。
5. **V4-03 无遮罩重取**（见 V5.5 行）。
6. **engine/net 面的真机不变性**——只到闸级 + DOM 级。
7. 系统 TEMP 侧原始探针件（`sf-accept-1097-r6/`）未全部入仓：入仓 **28 份日志（含 `check:docs` / `check:ai` 两份闸口输出）+ 14 张图**，其余为重复拍与失败拍；`p274-pending.out` 已不存在（暂存目录只剩同名 `.mjs` 脚本，日志当时未落盘），其读数已在 V5.2 正文引用，登记为**未入仓证据**。

## V5.7 本批新登记缺陷（修不修、口径怎么定，交 Leader 派活；实现我不代做）

| 编号 | 级别 | 现象 | 定位线索 |
| --- | --- | --- | --- |
| **V5-01** | P2 | 档位芯片**不响应 Enter**、菜单**无方向键导航**（`aria-activedescendant` 不在场、无高亮态）；纯键盘用户只剩 Tab+Space 逐行 | `apps/desktop/src/renderer/src/components/workspace/AuthTierMenu.tsx` 全文无 `onKeyDown`；`apps/desktop/src/renderer/src/components/workspace/AuthTierChip.tsx:80-84` 只有 Escape 收合+回焦 |
| **V5-02** | P2 | 智能体运行在途时 `auth-tier-run-hint`（「自下一次工具调用起生效」）**不出现**，Q-01 的告知缺位 | `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1322` 传的是直调链 `running`（同文件 `:804` 注明 `running` 只跟踪直调出图） |
| **V5-03** | P2 待裁决 | 行内确认框在场时**再点同一行**即直接生效（不等「确认放开」钮）：两次间隔一帧以上的点击就能把最高危档落下去 | `apps/desktop/src/renderer/src/components/workspace/AuthTierMenu.tsx:29-36` `pick()` 的 `pending === id` 分支直接 `state.select()` |
| **V5-04** | **P1** | 见 V5.3：智能体链审批落 OS 原生模态框、主窗口被 disable、无人应答即挂死（疑即第 5 轮「宿主队列停滞」真因）、无 `allow-session` 第三选项、`{client}` 与提示词全文直出 | `host/src/main/bindings/confirm-native.ts:23` / `host/src/main/harness-agent-host.ts:326` / `host/src/main/locale.ts:122-127` |
| **V5-05** | P2 | 见 V5.3：档位只接智能体链，直调链（应用内对话框唯一出现的链路）不读档位 ⇒ 同一「询问」语义两链路不一致 | `apps/desktop/src/renderer/src/services/agents.ts:144` 为 `authTierRunPolicy` 唯一消费点 |
| **V5-06** | P2（非 1097，阻断可测性） | 智能体调用 t2i 带采样参数时**在进审批前**就失败：「cfg 必须为 0–30 的数字」——`packages/harness-tool/src/tools.ts:76` 向模型声明 `cfg:{type:'string'}`，而 `packages/harness-runtime/src/skills.ts:454-458` `numberOption` 只收数值 ⇒ 模型按声明传字符串必失败（本轮三次运行踩同一坑，改用「只填 prompt 与 count」绕开后才能测审批） | 两处源码；本轮 `p262-why.out` / `p264-card.out` 实录 |

## V5.8 隔离档案副作用记账（未清理项，动它们要另行授权）

- 本轮在隔离档案当前会话里留下 **1 枚探针误建的「未命名计划」**（19:11，规划态探针 p290 的 Enter 落进了计划正文编辑器所致），并往该计划正文写入了 61 字探针文本；**未保存、未删除**（删除会动用户数据，交回 Leader 定口径）。
- 档位内存态收尾停在 `auto-approve` / 个别会话 `ask-every-time`（**刷新即回默认**，本就不落盘，无需清理）。〔2026-12-10 第 33 轮 · 同步批改判：括号那句「刷新即回默认」自落盘批起**不再是本仓实况**——会话档与工作区默认档已各落 prefs 键 `session.<id>.tier` / `ws.<id>.defaultAuthTier`，复位腿改成「先清内存 → 按当下归属载盘 → 按默认链推镜像」；本行原句按 V5.8 那轮的收尾台账保留（当轮确实不落盘，「无需清理」在那一轮成立），带行锚的逐枚复算见 `docs/test-evidence/1097-accept-r33/d33s-04-change-manifest.md` §A。本行新增处一律不写成带行号的锚：`docs/test-report.md` 在 `check-doc-refs` 判定集内，多写一枚带行号的锚就会多改一条引用台账计数，而本批的验收口径要求该计数一字不动。〕
- 运行态：1 条运行由我以 `WM_CLOSE` 主动按「拒绝」收口（`b82f817a`，审计已记 denied/failed）；其余运行自然跑完。
- 语言轴：**未改动**（切换失败，仍是简体中文，已复核 h2 列表为中文）。
- 档案文件零删除：`sf-accept-1094/`（含用户手工登录态）完整，仅新增探针与 TEMP 侧证据件。

## V5.9 判词与闸口

- `npm run check:docs`：**EXIT=0**（收口复跑；闸口输出入仓 `gate-docs-r6.out`）——2090 条引用、死路径 65 条已逐条点名豁免、弱断言占比 42.9%（上限 45%）。**自曝**：本段首版落盘后该闸曾 **EXIT=1（14 项不符，全部落在我新写的 1–112 行）**，成因是裸 basename 锚与两处「行号↔符号」错配：一处把 `host/src/main/bindings/confirm-native.ts:62-63` 的符号 `dialog.showMessageBox` 配到了 `host/src/main/bindings/confirm-native.ts:23` 的 `request.client` 判据行上，另一处是 harness-agent-host 的行锚 120–122 被闸回落到 `apps/desktop/src/renderer/src/workspace/authTiers.ts`。已改写为仓根全路径 + 符号对齐后复跑归零，逐条修正在 V5.10。
- `npm run check:ai`：**EXIT=0**（同上，输出入仓 `gate-ai-r6.out`）——8 份智能体预设清单、内置技能 3 个、分辨率词表均通过。
- 取证后的载体漂移提示：`host/src/main/bindings/confirm-native.ts:23` 的 `request.client` 判据行与同文件 62–63 行的原生框调用，在本批收口时逐行复核**仍未变**（该文件 mtime 19:38:36 晚于我最后一次读它，工作树改动仍是 1093 I-02 那一版，**不是我写的**）；若并发批随后改了 approval 路由，V5-04 须在新产物上复验。

**判定：有条件通过。**

- 成立：**档位不是装饰**——T-02 在智能体链上取到真实差值（询问 1→0、放行 45s+→1.9s、失败→成功），且以 OS 侧窗口枚举 + 宿主审计收口，不靠 UI 回显；T-05（任务书标「最重要」）在真机上成立，拒绝理由原文与 `host/src/main/harness-agent-host.ts:105` 逐字一致，**R-07 压过 `full-access`**，无 P0；T-01/T-04/T-09 与窄屏 T-08 全部成立；第 5 轮 V4-01/V4-02 净态通过。
- 不成立、须回实现批/交 Leader 定口径：**V5-04（P1，审批载体在档位管辖的链路上根本不在应用内，且无人应答即挂死）**、**V5-05（P2，档位只接一链）**、**V5-01（P2，Enter/方向键不可用）**、**V5-02（P2，在途说明行缺失）**；V5-03（P2，行内确认可被同行二次点击旁路）与 V5-06（P2，`cfg` 声明形状与校验互斥）交 Leader 定归属。
- 不作数、须补：V5.6 的①②③④⑤⑥⑦（其中①③是任务书点名腿，⑤是上轮残余项的改判前提）。

## V5.10 本批净变更自报

| 项 | 实测 | 口径 |
| --- | --- | --- |
| 本段落占 | 文件行 **1–123**（V5.10 之前为 1–112，本节自报又加 11 行），段内 24 处 `V5-` 编号；125 行起是第 5 轮段 | 纯顶部插入；125 行起的前序各段（V4 段、1096 实现批段、1094/1095 各轮、1091 两段）**逐字未动**，只整体下移 |
| `git diff --numstat -- docs/test-report.md` | 收口实测 **994 18**（文件现 **1388** 行） | **删除行 18 不变** ⇒ 本批自身零删除、零改写（18 行属前序批的同位替换，与 V4 段自报同口径） |
| 本批净增行数 | **+123 行**（可直接核验：本段跨度 1–123） | 简报给的开工基线「1201 行 / 807 18」是**第 5 轮收尾时**的快照（收口实测在 1320 行；行号会随后续插入漂移）。按现测反推本批开工时约 **1265 行 / 约 871 18**：开工基线与本批之间另有约 **64 行**由并发批写入。我不认领那 64 行、也无法复元——若按「994 − 807」算，本批会被记成 +187 行，**该差额属基线快照过期，不是我的写入量** |
| 锚点规范化批处理 | 18 处替换（把裸 basename 抬成仓根全路径） | **替换全部落在本段 1–112 行内**，零行位位移。核验三条：① 替换键以「反引号 + 文件名」起头，已成全路径的写法（前缀是 `/`）不可能命中；② 脚本自检「双前缀」为空；③ 本段之外（收口实测 564/590/768/787/839/842/1350/1351）都是本批之前已成文的写法，逐条文义未变。**坦白**：脚本原意是按标题切片只改本段，但切分标记串未命中（返回 −1），实际作用域是全文——结果面经上述三条收敛为「只动了本段」 |
| 证据件 | `docs/test-evidence/1097-r6/`：**28 份 `.out` 日志 + 14 张遮罩 PNG（`shots/`）+ `screenshot-index.md`** | 全部经遮罩/脱敏后入仓；`.gitignore:49` 的 `*.log` 对 git 不可见，故证据一律 `.out` 后缀；原生确认框截图与「重载前 hero 名」拍按红线**未入仓**，在索引表末段登记为缺口 |
| 工作树 | `git status --porcelain`：本批新增只有 `docs/test-report.md`（M）与 `docs/test-evidence/1097-r6/`（??） | 未 `git add`、未 commit、未 push、未改 `contract-snapshot.json`、未改任何被验收源码；其余 M/?? 项均属并发实现批与文档批 |
| 顺带观察（不修） | 第 5 轮验收段（现 125 行起）**没有自己的 H1 标题**，直接以要点行开段 | 属前序批格式遗留，非本批引入；本批未动，交 Leader 决定是否补 |

- 验收人：测试验收（Forge 阶段）
- 日期：实例于 01:30 新产物建成后重启，界面取证首拍 01:41:03、末拍 02:20:04（+08:00，以证据件时间戳为准）
- 授权边界：**只取证、不改码**——未改任何被验收源码、未 `git add`、未 commit、未 push、未动闸值与闸脚本、未动数据库（工作区第二枚由用户在界面侧添加，我未造数据）；探针与截图一律落系统 TEMP 下的 `sf-accept-1094-r4/`，仓内零新产物。
- 本段纪律：**纯顶部插入**，下方实现批第 4 轮修复段与第 3/2/1 轮、1091 各段逐字未动；插入前后 `git diff --numstat` 的删除行均为 18（该 18 行属前序批的同位替换，非本段所加）。编号用 **V4-nn** 前缀，避免与本文件里既有的 R3-nn / N3-nn / N4-nn 撞号。

## V4.0 载体、指纹与读数口径

| 项 | 实况 |
| --- | --- |
| 被测产物 | `apps/desktop/out/main/index.js` 与 preload 01:30:52、renderer 入口 01:30:55（`apps/desktop/out/renderer/assets/index-dNDO351x.js`） |
| 开工前残留实例 | 页面脚本为旧入口 `index-CDXoO_99.js`（探针 p00 实录），**已按任务书命令用同一 `--user-data-dir` 重启到新入口**；重启后首拍（探针 p01）入口指纹为 `index-dNDO351x.js`，此后全部判定均在该入口上取；收尾再复点（探针 p62/p64）指纹仍是 `index-dNDO351x.js` |
| 登录态 | 随档案带过来：`.rail-user` 在场、无「登录」按钮、正文邮箱形态命中 0、手机号形态命中 0（探针 p01 / p55b / p57 三拍一致） |
| 工作区枚数 | **1**（`.ws-row` 计数，探针 p55b / p60 / p61 三次复点均为 1）⇒ 跳工作区隔离两腿按任务书口径跳过，见 V4.8 |
| 视口 | `Emulation.setDeviceMetricsOverride` 强制 1320×860（窄屏腿用 1024×700），Electron 45 未暴露 `Browser` 域，故用视口覆盖而非真窗 resize |
| 点击护栏 | 每次点击前先 `scrollIntoView` 重测矩形，**y>44 且 `elementFromPoint` 命中自身或其后代才落点**，否则记「护栏拦截」并放弃。实测：本轮所有落点最小 y=**62**，日志里「护栏拦截」**0 条**，标题栏零命中（也无一次误点关闭钮） |
| 隐私口径 | 截图前对账号块（含头像图形 `visibility:hidden`）、工作区名、hero 芯片、会话标题、用户气泡做**逐叶**替文；prefs 读回把 UUID/ULID 替成 `<WSID>`/`<SID>`；报告只写形状（如「36 位十六进制连字符串」「len 67–71」），不抄值；未读任何凭据文件；夹具为本轮自拟的「潮汐灯塔」章节段，与上轮短句无关 |
| 取证自纠（三处，如实登记） | ① 早前一拍我用探针读 hero 芯片得到「4 字符名、与侧栏名一致」，实为**上一探针遗留遮罩**把文本替成 4 字符占位符造成的假绿；已用全程无遮罩的 p58 / p59 / p60 / p61 重取并据此改判（见 V4.6）。② p51 的取消运行与删会话两条腿沿用了上一轮的选择器 `.ws-session .session-more`，真机不存在该节点，故日志里出现 4 次「会话操作钮 无元素」；属探针缺陷，已由 p53 / p63 / p64 用真入口 `[aria-label="会话操作"]` 补正并重跑。③ p60 的第 ③ 腿（提交后会话态复扫）探针自身漏了 `send` 的 import 而抛 `ReferenceError` 中断，该腿读数与 R58 / R59 两拍均未产出；已由 p61 以同一探针逻辑重取，**读数齐全但缺对应截图**（见 V4.6 行 2） |

## V4.1 用户最初要求的三件事（定稿口径）

| 诉求 | 真机判定 | 一句话依据 |
| --- | --- | --- |
| 两枚控件退场 | **成立** | 净态只 1 枚座位下拉（文案「自动（按需求）」）+ 1 枚模型下拉；窄屏 1024×700 溢出元素 0（p56）；可见文本零枚举外泄（p40 / p56） |
| dsh 式会话态交互（含可配默认） | **成立** | 档位可在「+」菜单里切、带撤销条且切档保正文；默认档位四层链实测可用（内置 / 工作区 / 会话 / 手选），冷重启首帧即取工作区默认，「恢复内置」是删键（p12 / p21 / p55） |
| 按需求自动分派智能体 | **判定与记账成立，在途显示不成立** | 命中词、`presetId`、`source: auto` 与卡片头、重载后真值四方一致；但自动分派的运行在途期，座位只读标签把命中结果显示成「直接生成（不归属智能体）· 未分派」（5 个探针 / 8 次运行 / 21 拍错显，非必现：p20 / p22 两次读到正确值）⇒ V4-02 必修 |

## V4.2 面 1 — N3-01 冷重载（逐腿）

| 腿 | 实点动作（坐标 / 选择器） | 实测读数 | 判定 | 证据 |
| --- | --- | --- | --- | --- |
| 设工作区默认=分析 | 设置入口 `.rail-user-action[aria-label="设置"]` @266,831 → 导航「智能体管理」@124,153 → 默认态下拉 @1054,680 → 选项「分析模式」@1056,728 | 生效行「当前生效值 来源：本工作区默认值 分析模式 内置：创作模式」；撤销钮 `disabled=false`；prefs `{"ws.<WSID>":{"defaultMode":"analyze"}}`（`wsKeys` 1、`nullKeys` 空） | 通过 | p10b · R11 |
| **真冷重载**（关窗重起同档案）后欢迎首帧 | 重启 → CDP 连上即按 ~1 / 404 / 804 / 1505 / 3007 / 6014ms 连拍 | 六拍全部 badge「分析模式」+ 占位「粘贴或上传小说章…」+ 座位「自动（按需求）」+ `document.readyState=complete`；同拍入口指纹 `index-dNDO351x.js`；同页 prefs 仍只有工作区那一行；路径泄漏四项全 0 | **通过（缺陷已修）** | p12 · R13 |
| 冷重载后设置页来源文案 | 同腿 1 路径进设置页 | 生效行仍读「来源：本工作区默认值 分析模式」，撤销钮 `disabled=false` | 通过 | p12 尾拍 · R14 |
| 首帧残影量化（挂载前 rAF 采样器） | 同页 reload + 预挂载采样 | 序列 `t=9ms 空 → t=2187ms 创作模式 → t=2220ms 分析模式` ⇒ **内置层残影 33ms** | 观察 V4-04（P4，不挡验收） | p13 |
| 手选让位（工作区默认不得覆写手选） | 「+」菜单 @367,795 → 组内「创作模式 写创作指令，智能体从零生成」@516,629 | 当帧 badge 由「分析模式」改读**「创作模式」**（工作区默认仍是 analyze、`wsKeys` 仍 1、会话层未多写行），撤销条同时在场「已切到创作模式，正文仍保留」⇒ 手选压过工作区默认 | 通过 | p14 · R18 |
| 会话记忆优先（让位的最强形式） | 打开跑过的会话行 @146,166 | 该会话读回 badge「创作模式」、座位只读「角色智能体」、`title`「角色智能体 · 自动分派」，而工作区默认仍是 analyze ⇒ 会话层压过工作区层，未被水合补算覆写 | 通过 | p21 · R25 |
| 新会话取工作区默认 | 点「新会话」@232,63 | 新会话首帧 badge「分析模式」（手选过创作也不污染下一枚会话） | 通过 | p14 · R19 |
| 「恢复内置」必须是删键 | 设置页撤销钮 `[data-testid="settings-default-mode-reset"]` 点击 | `wsKeys` 1→**0**、`nullKeys` 空、prefs 原文里查不到 `"ws.` 字面量（也查不到 `:null`）；生效行改口「来源：内置默认 创作模式」；钮的 `disabled` 转 true；重载后仍 创作模式 | 通过 | p55 · p55b · R49 |
| 同挂载内改默认对当前帧的影响 | 设默认 → 关设置 → 立即读输入框 | 当前帧仍是改前的「创作模式」，重载后才变「分析模式」（反向亦然）⇒ 默认只对新会话/新水合生效 | 口径确认（非缺陷，建议写进设计文） | p10b · p65 · p55b |

## V4.3 面 2 — N3-03 真双击（逐腿）

| 腿 | 实点动作 | 实测读数 | 判定 | 证据 |
| --- | --- | --- | --- | --- |
| **同 tick 并发双 Enter**（真键盘事件，4 条 CDP 键事件不串联 await，派发耗时 9–16ms） | textarea 里预置含命中词的正文 → 并发打两下 Enter | 运行层：**`agent-card` 恒为 1**、卡片态 `is-queued→is-running`、prefs 只 1 行会话记账 ⇒ 只发起一次运行；消息层：`msg-user` **=2**（第二条是孤儿气泡） | 运行层通过 / 消息层失败 ⇒ **V4-01** | p20 · p22 · p54 · R22 R23 |
| 孤儿气泡是否入库 | 同 tick 后等 3s → `location.reload()` → 再数 | 重载后 `msg-user` 仍 **=2**、`agent-card`=1（态转 `is-interrupted`）；另一拍冷重载后读到的会话细节是 `msgCount` 2 且两条正文**等长（34 / 34）** ⇒ 同一条指令重复入库，不是两条不同消息，也不是本地乐观态 | 失败（升级依据） | p54 · p21 会话细节 · R44 R45 |
| 键距 5 / 10 / 20 / 30ms（清队列后重跑） | 每档：新会话 @232,63 → 写正文 → Enter → 按 ms 真距 → Enter → 3.5s 后读数 | 四档全部 `msg-user`=**1**、`agent-card`=**1**、正文清空、无「队列已满」 ⇒ 真实键距下守卫完全生效 | 通过 | p51 · R43-gap05/10/20/30 |
| 30ms 单档（本轮首跑，队列未塞满时） | 同上，命中词「定妆图」 | `msg-user`=1、`agent-card`=1，二次 Enter 被守卫吞掉并播报「先写一句提示词，再开始铸造」 | 通过 | p40 · R39 |
| 空正文再按 Enter | 同一会话提交后 400ms 再按 Enter | 播报「请填写创作指令或章节文本」，气泡数与卡片数不变 ⇒ 空正文守卫在场 | 通过 | p22 第 2 段 · R27 |
| 队列守卫 | 连跑多轮后按 Enter | 播报「队列已满（最多 3 个等待运行）」，**正文留在框里**（`msg-user`=0、`textLen` 18–19）⇒ 失败不留假账 | 通过 | p41 |
| 单发 Enter 对照组 | 新会话 → 命中词正文 → 一次 Enter | `msg-user`=1、`agent-card`=1，重载后仍 1/1 ⇒ 上两行的 2 不是基线噪声 | 通过（对照成立） | p23 · p24 · R28 R29 R30 |

## V4.4 面 3 — 章节导入 / 对称回切 / N1 复验（逐腿）

| 腿 | 实点动作 | 实测读数 | 判定 | 证据 |
| --- | --- | --- | --- | --- |
| 草稿在场时导入前的明告（任务书 N3-05） | 先写 16 字草稿（不含命中词，故当时座位是 直接生成 · 未分派）→ 开「+」菜单 @367,795 | 菜单首行文案「导入章节文本 **读入章节文本，替换框里内容并切到分析模式**」⇒ 覆盖动作已在菜单里明告，取的是**明告支**（非拦截弹窗支）；菜单底部另有「附件与指令只影响本轮，不改会话归属」 | 通过 | p30 · R32 |
| 导入后有播报 | 不给原生目录框（CDP 关不掉），改把自拟夹具直接赋给应用自己的隐藏 `input[type=file]`（`accept=".txt,.md,.markdown,text/plain"`，`hidden=true`）再派发 `change`，走同一个 `onChapterFile` | 播报「已导入 fixture-chapter-r4.txt，框里内容已替换」；正文长度 **512**、首 12 字「第十二章 灯塔的换班表」；档位自动切到分析模式 | 通过 | p30 · R33 · R36 |
| 对称回切后正文仍在场（N1 修复判据） | 「+」菜单 → 「改用创作指令 **正文保留并改按创作指令提交**」@521,567 | 回切后 `textLen`=**512**、首 8 字仍是「第十二章 灯塔的」、badge「创作模式」、撤销条出现「已切到创作模式，正文仍保留」 ⇒ **N1 已修** | 通过 | p31 · R34 · R37 |
| 撤销回到切前形态且正文仍在 | 撤销钮 @1229,744 | badge 回到「分析模式」、`textLen` 仍 **512**、座位仍「家具智能体」 | 通过 | p31 · R35 · R38 |
| 无章节时不跑提取步的明示 | 分析模式下直接打字提交 | 播报「本轮不跑章节提取步：没有章节文本，已按创作指令提交」；菜单行副文案同口径「框里没有章节文本，本轮不跑章节提取步」 | 通过 | p20 · p22 · p30 |

## V4.5 面 5 — 自动分派命中态的来源徽章

| 腿 | 实测读数 | 判定 | 证据 |
| --- | --- | --- | --- |
| 提交前命中预览 | 座位下拉文案「角色智能体」、徽章「自动分派」、分派行「已分派给 角色智能体 · 命中词 立绘 · 改选 / 按纯生成」 | 通过 | p25 · R21 |
| **提交后在途（自动分派支）** | 座位只剩只读标签，文本「直接生成（不归属智能体）」、`title`「直接生成（不归属智能体） · 未分派」、徽章「未分派」、模式徽章消失、模型下拉换成「文生图」；同屏卡片头却是「角色智能体 创作模式 排队中」，prefs 行为 `presetId=agent-character / mode=create / source=auto`。**错显面**：p24 六拍（t+150→t+6000）、p25 九拍、p51 四拍、p54 A 腿一拍、p61 一拍 ⇒ **5 个探针 / 8 次运行 / 21 拍**，且 p51 是「基线 会话行 0 排队卡 0」的空队列首跑，与队列深度无关。**非必现**：更早的 p20 / p22 两次同 tick 运行在途与开跑后读到的都是正确值（lockedText「角色智能体」·badge「自动分派」，模型轴也未切走）⇒ 该回填窗口随时序翻转，须实现批定位 | **失败 ⇒ V4-02** | p24 · p25 · p51 · p54 · p61（对照正解 p20 · p22）· R31 R43 |
| 手选支（对照） | 手选「角色智能体」@1184,423 后提交：只读标签「角色智能体」、`title`「角色智能体 · 手动改选」、徽章「手动改选」，重载后一致 | 通过（证明缺陷只在 auto 支的回填窗口） | p54 · R46 R47 |
| 自愈条件 | 同一运行（p61 拍错显、p62 / p62b 约 1 分钟后拍）在**仍是 `is-queued`** 时已回正为「角色智能体 · 自动分派」⇒ 错显是提交后一段时间窗内投影未回填，不是非要等真正开跑；被取消后（卡片转 `is-cancelled`）也读正确值（p64）；页面重载同样回正（p21 / p54） | 补充依据（定位用） | p61 · p62 · p62b · p64 · R60 |
| 锁态控件计数（实现批留给验收的面 ①） | 同一在途态里 `[data-testid="agent-seat"]` **0 枚**、`agent-seat-locked` 1 枚、座位内 `[disabled]` 控件 0 枚；余下唯一 combobox 是模型轴 | **通过**（计数口径成立，只是内容错） | p25 · p54 · p61 |

## V4.6 面 4 — N3-02 回归（真机路径泄漏）

| 腿 | 实测读数 | 判定 | 证据 |
| --- | --- | --- | --- |
| `title` 不得再出现本机绝对路径 | 新入口欢迎态：`titleHits` / `textHits` / `ariaHits` / 超长 title **全 0**；hero 芯片 `title` 长度 2、头两字是词条「本地」。旧入口同探针实录：`heroTitle` 是本机绝对路径、`absPathTitles` 命中 2 枚（含「打开目录：…」） ⇒ 改前/改后对照成立 | **绝对路径腿已闭合** | p00（旧入口对照）· p56 · p57 · p60 · R52 R53 |
| 会话态与提交后复扫（全程无遮罩） | 提交后（运行排队中）`titleHits` 0 / `textHits` 0 / `ariaHits` 0 / 超长 title 0；同拍并读到只读标签「直接生成（不归属智能体）」、徽章「未分派」、`msgUser` 1 / `cards` 1 ⇒ 该拍即 V4-02 的 p61 那次运行。p60 的会话腿因探针自身漏 import 崩掉，故本腿只有日志、无截图 | 通过（截图缺口已登记） | p61 会话态段（见 V4.0 自纠 ③） |
| hero 芯片显示的是记录名还是目录名 | 无遮罩重载后：hero 文本长度 **36、UUID 形**（`heroUuid=true`），而侧栏 `.ws-row .ws-name` 是 10 字符非 UUID 形，`same=false`；重载后 +400ms / +1200ms / +2s / +8s 四个时点均不回正，欢迎态与窄屏态一致 | **名腿未闭合 ⇒ V4-03**（与实现批「早已由默认工作区回退记录名闭合」的口径不符） | p57 · p58 · p59 · R54 R55 |
| 同类红线的另一落点（非本批面） | 设置页 13 个面板逐面板扫，每面板都是 `attr=3 / text=6`——面板常驻 DOM ⇒ 同一批节点被重复计入，**去重后真实 3 枚** `span.skills-root-path`，其 `title` 与可见文本都是本机绝对路径（长度 67 / 71 / 69）；另外 3 处 `text` 命中是 `http://` 示例串（`<code>` 与字段提示），属我正则把「`:` + `//`」当盘符的副作用，已排除 | 登记交 Leader 定口径 ⇒ **V4-05**（技能根目录展示，属 1091 面） | p60 设置态段 · p61 逐面板明细 · R57 |

## V4.7 抽查复验（前几轮已过面，只抽不重跑）

- 净态座位可选：下拉 10 项 = 自动（按需求）+ 8 枚智能体 + 直接生成（不归属智能体），无重复无空项（p40 · p54 · R40）。
- 锁态「控件不存在」而非禁用：`agent-seat` 缺席、只读标签在场、`[disabled]` 计数 0（p25 · p54 · p61）。
- 零枚举外泄：可见文本查 `agentRunContext` / `presetId` / `modeSource` / `"auto"` / `"create"` / `"analyze"` / `ws.` / `session.` / `defaultMode` 命中集为空（p56）；`nsKeys` 类内部键名不外泄。
- 窄屏 1024×700：`scrollWidth` 1024 = `clientWidth`，越界元素 0，composer 在场且档位徽章仍读「创作模式」（p56 · R51）；1320×860 无回归（p56 · R52）。
- 在途期除座位轴外未死锁：错显拍里模型轴 combobox 仍在场（每拍 `combos` 两枚）、`disabledCtl` 恒为 0，卡片上「取消运行」可用（p53 借此清队列，清后 prefs 该行被剪除）。**注**：「运行排队中可否切档 / 改选座位」这一腿本轮未专门取证（p14 / p30 / p31 的切档腿均在净态跑），登记为残余缺口。

## V4.8 仍未覆盖的面与原因

| 面 | 原因 | 性质 |
| --- | --- | --- |
| 跳工作区隔离两腿（A 改默认不影响 B / 新会话取工作区默认、已有会话取会话记忆） | 界面侧工作区枚数仍为 **1**，任务书要求「不要去改数据库造工作区」⇒ 未跑 | **环境不可达**（等用户加第二枚） |
| 运行「成功」终态下的来源徽章 | 本档案跑真运行时链只到 **`is-failed`**（卡片头「角色智能体 创作模式 失败 … 已完成 1.6s 技能 文生图」，失败详情文案本轮未逐字留档）；成功链在本环境未跑通 | 环境/模型配置侧，非代码判定；排队→运行→失败→重启中断（`is-interrupted`「在途已终止」）各态均已读 |
| N3-02 宿主侧同红线（协议 / 审计 / 日志 / 快照） | 本轮只做真机 DOM 面，宿主侧取证需另开面 | 未测（实现批 R4.4 也自陈未做） |
| 导入章节的「拦截弹窗」支 | 现取明告支且明告在场；拦截支按任务书不是判据 | 未测（口径内） |
| 六语词条面 | 上两轮已过 + 词表闸本轮仍绿（C-09a/b/c/d 全过），未重跑 | 抽查替代 |
| 运行排队中的「切档 / 改选座位」是否仍可操作 | 探针设计时把切档腿都放在净态跑，未留排队态的对照 | **取证缺口**（非环境限制，可由实现批或下轮补一腿） |

## V4.9 本轮新缺陷与观察（按严重度）

| 编号 | 级别 | 一句话 | 复现 | 取证 |
| --- | --- | --- | --- | --- |
| **V4-01** | **P2（数据/记录污染）** | 同 tick 连打两次 Enter 会留下**第二条孤儿 user 气泡**，且重载后仍在场 ⇒ 已落库；运行本身只发起一次 | 同 tick 并发共 3 次（p20 / p22 / p54）⇒ **3/3 出 `msgUser`=2**；真实键距 5/10/20/30ms 各 1 次 ⇒ **0/4**；单发对照 2 次均 1（p23 / p24） | p20 · p22 · p54 · R22 R23 R26 R44 R45 |
| **V4-02** | **P2（用户可见错显）** | 自动分派命中的运行在途期间，座位只读标签与徽章显示「直接生成（不归属智能体）· 未分派」，模式徽章消失、模型轴换成「文生图」；真值（卡片头、prefs、重载后）都是 角色智能体 / auto。非必现：8 次运行错显、p20/p22 两次读到正确值 ⇒ 定位「锁定回填之前那段投影」 | 同 tick / 单发均可见；p51 空队列首跑也错 ⇒ 与队列深度无关 | p24 · p51 · p54 · p61 · R31 R43 |
| **V4-03** | P3（名实不符） | 重载后的 hero 工作区芯片显示 36 位 UUID 形目录名，而侧栏显示 10 字符记录名（`same=false`），与实现批「已回退记录名」的口径不符 | p58 / p59 / p60 / p61 四探针一致 | R54 R55 |
| **V4-04** | P4（残影） | 冷重载首帧仍先显内置层档位约 33ms 才补算到工作区默认（用户实际难察，但判据「首帧即默认」严格说是“接近成立”） | p13 挂载前 rAF 采样 | p13 |
| **V4-05** | 交 Leader 定口径 | 设置页技能面板把技能根目录本机绝对路径写进 `title` 与可见文本（3 枚，长度 67–71），属 N3-02 同类红线的另一落点，不在本批改动面 | p61 逐面板扫 | R57 |
| **V4-06** | 观察（词表口径） | 导入章节文本后座位被自动改选到「家具智能体」，命中词是正文里的「抽屉」——夹具是灯塔章节，属词条归属面（词表闸自身绿，「刀」那条挂账仍在） | p30 | R33 |
| **V4-07** | 观察（删除语义） | 带「排队中」运行的会话点「删除会话」并确认后**静默不生效**（会话行与 prefs 行都在，无播报）；先取消运行再删才成功 | p63 定位 · p64 反证 | R60 R61 |

## V4.10 门禁、回归与完整性复算（本段写完后现读）

| 检查 | 命令 | 退出码 | 关键读数 |
| --- | --- | --- | --- |
| 文档闸 | `npm run check:docs` | 0 | 2050 条引用；强 931 / 弱 708 = **43.2%**（上限 45%，与本批开工基线齐平）；含豁免口径 1054/1985 = 53.1%；死路径 65 条全为逐条点名豁免、判失败 0；简写锚 0；本段**零新增 `路径:行` 锈**、零拄违规串 |
| AI 闸 | `npm run check:ai` | 0 | 3 个包内检查入口 + 8 份 AGENT.md + 内置技能 + 分辨率词表全过 |
| 单测（本段写完后独立复跑） | `npm run test` | 0 | 113 文件 / 937 条全绿：`apps/desktop` 套件 **104 / 864**（桌面自身 `tests/` 48 + `host/tests` 49 + `core/tests` 7 文件，去重计数）耗时 9.56s；`ui/react-ui` **9 / 73** 耗时 2.44s；与实现批 R4.3 自报的桌面口径逐位相符（日志 `final-test.out`） |
| 工作树完整性 | `git diff --numstat` / `git status --porcelain -uall` | — | 本段前后对比：`docs/test-report.md` 删除行 **18**（未变，属前序批），插入行 615 → **760**（**本段净插入 145 行、自身零删除**）。暂存区只有实现批的 `docs/design-preview/1094-会话输入区交互重构-设计预览.html`，我未 `git add` 任何文件。`docs/` 未跟踪件共 162 枚，全部属前序批（`docs/test-evidence/` 155 枚 = 1091 前缀 73 + 1093 前缀 48 + 1095 前缀 34，另有 1093 五件套等 7 枚）；按 `1096-r4` 命名过滤命中 **0** ⇒ 本轮证据确实全部留在仓外 TEMP，未往仓内落一件 |
| 终态实例 | CDP 现读 | — | prefs 命名字空间 `{"wsKeys":0,"sessionKeys":0,"nullKeys":[]}`、原文查不到 `"ws.`；会话行 0；工作区枚数 1；登录态在场且无邮箱/手机号/绝对路径可见；入口指纹 `index-dNDO351x.js`（探针 p62 / p64 / p55b）。写报告时该实例仍在 9333 端口在线（CDP `Chrome/156.0.8078.100`，对应 Electron 45），用户可直接复核；我未关窗、未清档案 |

## V4.11 总判定与交回清单

**判定：有条件通过。**

- 成立并已闭合：N3-01（冷重载首帧，含让位与删键两面）、N3-03 的**运行层**、N1（对称回切保正文）、任务书 N3-05（明告 + 播报）、N3-02 的**绝对路径腿**、四层默认链、恢复内置删键、座位两态控件计数、窄屏与零枚举外泄。
- 不成立、必须回实现批：**V4-01**（同 tick 双发留下已落库的孤儿 user 气泡）、**V4-02**（在途期把自动分派命中显示成「直接生成 · 未分派」，正是用户第三条诉求的可见面）。
- 待补测：跳工作区隔离两腿（环境只有 1 枚工作区，**非代码原因**）、运行成功终态的徽章（本档案真运行时链只到 `is-failed`）、N3-02 宿主侧同红线面、排队态的切档/改选腿（取证设计缺口）。
- 交 Leader 定口径：V4-03（hero 名 vs 记录名，与实现批自述不符）、V4-05（技能根目录绝对路径）、V4-07（带在途运行的删除静默失败）、V4-04 / V4-06（观察级）。

**需回填 `docs/test-evidence/` 的证据清单（建议命名 `1096-r4-<腿>-<态>.png`，源件均在系统 TEMP 的 `sf-accept-1094-r4/shots/`）**

- `1096-r4-01-coldload-firstframe.png` ← R13；`1096-r4-02-settings-wsdefault-effective.png` ← R14；`1096-r4-03-reset-deletes-key.png` ← R49
- `1096-r4-04-sametick-double-enter.png` ← R22；`1096-r4-05-sametick-afterreload-orphan.png` ← R45；`1096-r4-06-gap05/10/20/30ms.png` ← R43-gap05 / gap10 / gap20 / gap30；`1096-r4-07-single-enter-control.png` ← R29
- `1096-r4-08-import-announce-menu.png` ← R32；`1096-r4-09-import-toast-payload.png` ← R33；`1096-r4-10-switch-back-keeps-text.png` ← R34；`1096-r4-11-undo-restores-mode.png` ← R35
- `1096-r4-12-inflight-seat-misattribution.png` ← R31；`1096-r4-13-manual-seat-correct.png` ← R46；`1096-r4-14-locked-count.png` ← R47
- `1096-r4-15-hero-uuid-vs-record-name.png` ← R55；`1096-r4-16-narrow-1024.png` ← R51；`1096-r4-17-final-clean.png` ← R60
- 明文件回填建议：`1096-r4-<探针名>.log` ← p00（旧入口对照）· p01 · p10b · p12 · p13 · p14 · p20 · p21 · p22 · p23 · p24 · p25 · p30 · p31 · p40 · p41 · p51 · p54 · p55b · p56 · p57 · p58 · p59 · p60（**只前两腿有效**，第 ③ 腿探针自身报错）· p61 · p62 · p63 · p64 · p65（探针脚本同目录同名 `.mjs`，共用件 `cdp.mjs` / `p0lib.mjs`，夹具 `fixture-chapter-r4.txt`）
- 隐私处置：R56-clean-welcome / R57-clean-settings 两张是**刻意不遮罩**的取证拍（为排除遮罩自污染，画面可含账号块与工作区名）⇒ **只留仓外、不入库**；R58 / R59 因探针中断未产出，故「会话态无泄漏」这一腿只有日志读数、无截图。探针日志中曾出现的 UUID 与本机绝对路径已就地脱敏（现仅存 `<WSID>` / `<SID>` / `<PATH>` 占位），报告正文只写形状与长度。

---

# 1096 第 4 轮修复批（实现侧 · 第 3 轮验收清单 N3-01/02/03/05/06 + 评审闸门债务 N-1…N-6）

- 执行人：编码实现（Forge 阶段）
- 日期：2026-12-09 00:2x 起，末次门禁读数 01:3x（+08:00）
- 授权边界：**只改工作树**——未 `git add`、未 commit、未 push、未跑快照写模式、未动数据库、未做任何数据迁移；`docs/design-preview/1094-会话输入区交互重构-设计预览.html` 的 index 状态一字未动（本批也没改其内容）；**未向仓内写任何临时产物**——探针/备份/复算脚本一律落系统 TEMP，用完即删（一度落在 `apps/desktop/src/renderer/src/workspace/` 的一枚反证备份已当场删除，现树该目录只有源码）。
- 本段纪律：**纯插入**。下方第 3 轮 / 第 2 轮 / 第 1 轮 / 1091 各段逐字未动，只整体下移；`git diff --numstat -- docs/test-report.md` 写本段前是 552 18，写本段后是 615 18 —— 删除行仍为 18（全部属第 3 轮批的既有原地改写），**本段自身零删除、零改写**。
- 被测面口径：本批新增判据一律走**真实挂载**（真 `WorkspaceView` + 真「+」菜单 + 真座位下拉 + 真提交链），替身只补宿主能力（把一枚 Proxy 挂到 `window.spaceforgeDesktop`，桥接取值点唯一），判定路径没有任何一行被替身接管；替身形状与取舍写在 `apps/desktop/tests/renderer/workspace-view-hydrate-send-dom.test.tsx` 的文件头注释里。
- 反证口径：每条新判据都做一次「把修复改回缺陷」的注毒复跑，红/绿逐条记在 R4.1 的「反证」列；注毒只在内存/临时副本上做，末了按字节还原并复跑全绿。

## R4.0 编号对账（修复任务书 ↔ 本文件 §3.9 第 3 轮表）

| 任务书编号 | 本文件既有编号 | 对账结论 |
| --- | --- | --- |
| N3-01 | N3-01（面 5 冷重载腿） | 同一条，本批闭合 |
| N3-03 | N3-03（面 7 同 tick 双发） | 同一条，本批闭合（守卫窗口前移） |
| N3-02 | N3-02（P3，两腿：hero 名显目录 UUID + 其 `title` 是本机绝对路径） | 同一条。**UUID 腿**早已由「默认工作区回退记录名」闭合；**绝对路径腿**本批闭合，并顺带做了全仓同类写法普查（见 R4.1-③） |
| N3-05（任务书义 = 导入章节会默默盖掉框里草稿） | §3.9 表内 N3-05 = `.composer-send` 无 `aria-label`/`title` | **编号撞车，是两条不同的缺陷**：台账那条（发送键可访问名）本批实测已闭合；任务书那条另登记为 R4.1-④，后续引用请以「任务书 N3-05 / 台账 N3-05」区分 |
| N3-06（任务书义 = 注册表 `carryText` 字段零消费者） | 表内无（实现侧自查项，经 Leader 转来） | 本批按「删字段」处置，登记为 R4.1-⑤ |
| N3-04 | N3-04（P4 观察，形态记账先降后升） | 未动，仍按 1095 B2 口径挂账，非缺陷 |

## R4.1 逐条闭合（根因 / 改动位置 / 怎么被测到 / 反证 / 仍未覆盖）

| 编号 | 根因（一句话） | 改动位置（全路径，不带行锚） | 判据（测试名） | 反证（注毒 → 结果） | 仍未覆盖 |
| --- | --- | --- | --- | --- | --- |
| **N3-01** | 首帧形态只在挂载那一拍算，`activeWorkspaceId` 是水合到位后才有的 ⇒ 工作区层永远进不了首帧 | `apps/desktop/src/renderer/src/workspace/composerMode.ts` 新增 `hydratedComposerMode()`（补算 + 三条让位），`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 在水合落地处调用一次 | `workspace-view-hydrate-send-dom.test.tsx` 的「N3-01：工作区默认在 activeWorkspaceId 水合到位后补算进首帧输入框（改前停在内置层）」与「N3-01 让位面：用户手选过的形态不得被水合补算覆写」（后者把「手选过 / 会话行有记忆 / 工作区号未到」三条让位一次钉死，并留反面「无记忆未手选 ⇒ 补算到工作区默认」） | 把补算的让位条件删掉 ⇒ 让位面用例红；把补算整体摘掉 ⇒ 首帧停在内置层，第一条用例红 | 真 Electron 冷重载（非 jsdom）与「四层链」的其余两层（账号默认 / 内置层）仍由第 3 轮 §R3.2 的 CDP 面覆盖，本批没重跑 |
| **N3-03** | 在途标记在首个 `await queueSave()` **之后**才置位，同 tick 的第二次 Enter 穿过守卫 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx`：`startAgentRun` 腿里把「同会话已在途即 return」的判读与 `setAgentRunStarting(session.id)` 一并提到 `await queueSave()` 之前；两条失败清标记（`queueSave` 抛错、`startAgentRun` 抛错）一字未退 | 同文件的「N3-03 同 tick：一次 act 里连打两次 Enter 只落一条气泡、只发起一次运行」（两次 keydown 塞进同一次 `act`，此刻 `agents:run` 未回、快照未进 store，只有首 await 前置位的标记拦得住） | 把置位挪回 `await` 之后 ⇒ 实测 `msg-user`=2、`agent-card`=2、`agents:run` 调用 2 次，用例红（`expected 2 to be 1`） | 1095 B1 的「失败清标记后仍可重发」腿沿用旧用例未动；跨 tick 的真界面双击仍属第 3 轮 CDP 面 |
| **N3-02** | hero 工作区芯片把 `environment.path` 插进 `title`——本机绝对路径进了可被采集的 DOM 属性 | `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx`：芯片 `title` 改取词条 `composer.context.local`；全仓同类普查另核过 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 与 `apps/desktop/src/renderer/src/components/workspace/` 下的 `title={…path}` 写法，其余命中处插值的是工作区**名**、不是路径 | 同文件的「N3-02：挂载到位后整棵 DOM 里查不到本机绝对路径」（夹具故意喂两枚可辨认的绝对路径：桥的 `workspaceEnv.path` 与工作区记录的 `path`，判据是整棵 `document.body.innerHTML` 都查不到） | 把 `title` 改回插值 `environment.path` ⇒ 用例红（HTML 里命中注入串） | `path` 仍随 `ComposerEnvironment` 进渲染层内存（提交载荷不带它）；宿主侧协议/审计/快照红线不在本批面内 |
| **N3-05**（任务书） | `importChapter()` 无条件 `setPrompt(text)`，覆盖前不告知、覆盖后不播报 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 的 `importChapter()` 与 `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx` 的「+」菜单行；词条面六语齐备：`composer.addMenu.chapterHint`（写明「替换框里内容」）与 `composer.addMenu.chapterDone`（「已导入 {name}，框里内容已替换」），目录为 `apps/desktop/src/renderer/src/locales/` 的六个 locale 同名文件 | 同文件的「N3-05：草稿在场时导入章节——覆盖前菜单已明告、覆盖后有播报」（先打字造草稿 → 开「+」读到说明含「替换」→ 灌文件 → 断框里已替换且 toast 含「已替换」） | 抹掉菜单说明 ⇒ 「说明含替换」红；抹掉 toast ⇒ 「已替换」红。夹具侧另注：jsdom 25 无 `File.prototype.text`，只补这一枚宿主能力，读取仍由组件自己发起 | 取的是「明告 + 播报」支，没做覆盖前拦截弹窗；真界面 toast 可视性与时长仍属 CDP 面 |
| **N3-06** | 注册表行留着一枚 `carryText` 布尔位：与同行另一枚判定等价、且全仓零消费者——假装能表达而没人读 | `apps/desktop/src/renderer/src/workspace/composerModes.ts`：字段从类型与全部表行里删掉，原位置留一行说明「判定由 `carries` 单点回答」；`apps/desktop/src/renderer/src/workspace/composerMode.ts` 的读侧同步收口 | 结构判据：全仓 `carryText` 命中 0（本批复算）；行为判据由既有 `apps/desktop/tests/renderer/composer-mode-menu-dom.test.tsx` 与 `apps/desktop/tests/domain/composer-modes.test.ts` 的切档保留正文腿继续兜 | 复活字段 ⇒ 类型面即红（表行多余属性），不是静默漂移 | 「改成真不变量并断言」的另一支未采用；若后续要按形态区分是否带正文，得先补消费者再补判据 |
| **D-06 / N-6** | 上一批只补了文档半边：合并态在挂载树里从没被读过数，`智能体座位` 的可访问名也没进过断言 | 只动测试：`apps/desktop/tests/renderer/workspace-view-hydrate-send-dom.test.tsx` 两条合并态用例 + `apps/desktop/tests/renderer/agentRouting.test.ts` 锁定分支补 `showToolSlot` 一枚（原地单行改写，零行位位移） | ①「D-06 合并态（锁定 + 未分派）…」：锁前座位可访问名按三段式 `/^智能体座位 · .+ · (自动分派\|手动改选\|未分派)$/`；锁后只读标签 1 枚、可点座位 0 枚、`.composer-tool-slot` 1 枚、hero 行可写回下拉 **1** 枚、标签文本「直接生成（不归属智能体）」；②「D-06 合并态（锁定 + 命中）…」：真入口手选归属后开跑 ⇒ hero 行可写回下拉 **0** 枚、`.composer-tool-slot` 0 枚、hero 行 `button + [role=combobox]` 0 枚、标签文本 = 目录名「角色设计」 | 把锁定分支的 `showToolSlot` 从 `!presetId` 改常量 `false` ⇒ ①红（`expected 0 to be 1`）；改常量 `true` ⇒ 模型层 `agentRouting.test.ts` 的锁定+已命中那条红（`expected true to be false`，注毒后已按字节还原并复跑全绿） | **要写清钉不了的那一半**：挂载态里「auto 来源 + 已命中 + 锁定」这一支不可达——自动分派只活在 `resolveAgentRouting` 的预测里、不写回 `activeAgentId`，而替身喂的是空投影（`projectSession([])`）⇒ `lockedAgentOf` 恒 null，`syncLockedAgent` 不触发。该支的取值现由 `apps/desktop/tests/renderer/agentRouting.test.ts` 的模型层断言钉住（本批补上 `showToolSlot: false`），**合并控件数「会话中锁定且已命中 = 0」在真界面里仍未实测**，需带真投影的 CDP 面复现。另：只读标签实测 `aria-label` 为 `null`——三段式可访问名只约束下拉那一支，标签支靠可见文本 + `title` 表意，本批不把它抬成契约 |

## R4.2 闸门与文档债务（N-1 / N-2 / N-3 / N-4）

- **N-1（判定集外普查，只加可见性、不扩判定集）**：`scripts/check-doc-refs.mjs` 在最后一个被引用行位之后追加一段独立普查——按闸门面重扫同一批目标文档，凡「行锚形态、但被 `FILE_REF` 的全匹配放过」的写法单列计数并逐条点名。新统计行原样读数：
  `判定集外 basename 写法 3 处（判定集外行锚 30 条，FILE_REF 不认非 ASCII 名与 html 等扩展名，不计入上面任何一类）`
  普查口径：30 条里 **24 条是中文文件名**、**2 条是 `.html` 扩展名**、其余 4 条是判定集外的其它写法；3 处 basename = 1091 两份文档里各一条指向 1089 方案验收的裸名锚，与本文件里一条指向 1094 设计预览 html 的裸名锚。**判定集未扩大**：存量 30 条不进分子也不进分母，不改退出码（按你的要求先给数字，扩不扩由你拍）。
- **N-2（`inputModes` 退场指向）**：8 份前端对接文档共 **11 行**逐行加了指向 1095 A1 方案 ② 的退场说明，全部原地改写、零行位位移，行数与 HEAD 一致（59 / 96 / 108 / 105 / 120 / 170 / 98 / 362 逐份比对相符）。另外在 `docs/CONTRACTS.md` 声明了「descriptor 字段集不受 MCP 快照保护」，落点选在最大被引行位之下（该文件 310 行 → 318 行，插入起于 101 行之后，历史行位零位移）。
- **N-3（含豁免口径）**：统计行同时打印两把尺子，弱锚占比的分母口径不再只读裸弱锚：
  `强断言 931 条 / 弱断言 708 条（占已判定引用 43.2%，上限 45%；含豁免口径 (弱+豁免) 1054/1985 = 53.1%）`
- **N-4（脚本注释重算）**：两处注释按现树复算并改正——同名 `package.json` 的份数**不是 13 而是 12**（`packages/harness-mode` 整包已随 1093 I-06 删除，13 是 HEAD 里的 tracked 份数，注释已把两个口径并写）；指向 `package.json` 第 23 行那类裸名锚在闸内 14 份面里实测**不是 5 条而是 6 条**（原记 5 已按「2026-12-09 复算」标注，由同段的豁免口径收编）。
- **N-5（本批无新增）**：无。

## R4.3 门禁与回归现读（本批，全部自己跑的退出码）

| 检查 | 命令 | 退出码 | 关键读数 |
| --- | --- | --- | --- |
| 单测 | `npm run test -w @soforge/desktop` | 0 | **104 个文件 / 864 条**全绿（第 3 轮收口基线 103 / 857 ⇒ 本批 +1 文件 / +7 条） |
| 类型 | `npm run typecheck -w @soforge/desktop` | 0 | 双工程 `tsconfig.web.json` + `tsconfig.node.json`（`apps/desktop/tsconfig.json` 是 solution 文件，恒 0，不作为判据） |
| 文档闸 | `npm run check:docs` | 0 | 2050 条引用；强 931 / 弱 708 = **43.2%**（上限 45%，与本批开工基线齐平、未上升）；死路径 65 条全为逐条点名豁免、判失败 0；简写锚 0。过程记账：本段第一稿把一枚裸名行锚原样拄进了登记表，当场读到弱 709（占比仍印 43.2%）；按「不得拄违规串」改写成散文后复跑回到 708，两把尺子与开工基线逐位相符 |
| AI 闸 | `npm run check:ai` | 0 | 3 个包内检查入口 + 8 份 AGENT.md + 内置技能 + 分辨率词表全过 |
| 词表 | `node scripts/check-agent-keywords.mjs` | 0 | C-09a 键集 8 == manifest 8；一级词条槽 144（下限 144）；严格可溯源独占 93 条 |
| 包边界 | `node scripts/check-package-boundaries.mjs` | 0 | 六层依赖矩阵、秩与环检测通过 |
| 产物重建 | `npm run build -w @soforge/desktop` | 0 | main/preload 01:30:52、renderer 入口 01:30:55；入口指纹由 `index-CDXoO_99.js` 换成 `index-dNDO351x.js`（9333 实例需重载） |

## R4.4 残余与交回验收需要

- **9333 实例**：本批改过渲染层，产物已按 01:30:5x 重建；仍在跑的实例（CDP 9333）加载的是 23:53 那份 ⇒ **要看本批修复必须重启实例或让页面重载到新入口指纹**，否则读到的还是旧 renderer。
- **未做**：未 commit/push、未跑快照写模式、未做数据库迁移、未动 `docs/design-preview/` 的版本状态；`AGENTS.md` 与 `README.md` 在本批只随前序批的既有改动，未为本次再动口径。
- **留给验收的面**：① 合并态「会话中锁定且已命中 = 0」的真界面实测（R4.1-⑥ 已写清挂载态为何钉不了）；② N3-02 的宿主侧同红线面（协议 / 审计 / 日志 / 快照里是否另有绝对路径）本批只查了 DOM 面；③ N3-05 取「明告 + 播报」而非拦截弹窗，若验收要求拦下，得改「+」菜单行的动作分支；④ N-1 的普查若扩判定集，一次性引爆的存量是 30 条（24 条中文名 + 2 条 html + 4 条其它），等数字拍板。
- **本批索引**：设计预览面 `docs/design-preview/1094-会话输入区交互重构-设计预览.html`（帧 6 值域表 / 帧 12 合并计数口径 / 帧 19 ③ 形态来源，R4.1-⑥ 两条合并态用例即按帧 6 与帧 12 的读数钉的）；判据文件 `apps/desktop/tests/renderer/workspace-view-hydrate-send-dom.test.tsx`；闸门面 `scripts/check-doc-refs.mjs`。

---

# 1094/1095 复验收口报告（第 3 轮 · 补跑 B 档三面：默认会话态四层链 / B1 在途 / 会话锁定态）

- 验收人：测试验收（Forge 阶段）
- 日期：2026-12-08 23:3x 起，末次界面读数 2026-12-09 00:0x；开工基线门禁读数 00:11:03，本段写完后末次复跑 00:17:38（`check:ai` 00:15:51）（+08:00，跨零点）
- 被测版本（**轮中被重建过一次，分两段记**）：

  | 段 | 产物 | 本段覆盖的读数 |
  | --- | --- | --- |
  | 开工基线 | `apps/desktop/out/main/index.js` mtime **21:55:33**、`apps/desktop/out/renderer/index.html` **21:55:38**（与第 2 轮同源：含 D-01…D-04 修复，**不含** N1 批改动） | §R3.2 腿 1–8 前段、§R3.3 首段 |
  | 轮中重建 | N1 批 `npm run build -w @soforge/desktop` 于 **23:53:06 / 23:53:10** 重写 `out/`（main、preload、renderer 与字体资产），renderer 入口指纹 `assets/index-CDXoO_99.js` | 实例重启后的**全部判定**：§R3.2 腿 1/3/4/7/8、§R3.3 全部、§R3.4 全部均在 23:53 产物上复现 |

  **本轮结论一律以 23:53 产物为准**；21:55 产物上的读数只作同判据的第二证并逐条标注。（事故段说明见 §R3.5：重启前有一段「新 renderer + 旧 main」的混态，该段读数已作废重取。）
- 本轮纪律：**未改任何被验收源码、未 `git add`/commit/push、未动数据库**；仓内唯一写入 = 本段（插在本文件最前，下方第 2 轮 / 第 1 轮 / 1091 各段逐字不动、只整体下移）。
- 凭据处置：**本轮未读取任何凭据文件**（任务书提到的 `.soforge-account` 不需要，也没打开过）。登录态来自你在隔离档案 `sf-accept-1094/userdata` 里的手工登录；我只读非敏感在场判据：`.rail-user` 在场 = true、页面全文里邮箱正则命中 **0**、手机号正则命中 **0**、无「登录 / Sign in」按钮 → 判「已登录」。**未输入过任何凭据值**。
- 隐私护栏：每张截图前先执行遮罩脚本抹掉 `.rail-user` 子树文本与其 `title` 属性；报告、探针日志、文件名一律不写账号标识、工作区名、本机绝对路径、会话正文。两处残留如实登记在 §R3.6。

## R3.0 载体与读数口径（先说清是什么、不是什么）

| 项 | 实况 |
| --- | --- |
| 载体 | 真实 Electron 桌面产品入口：`apps/desktop/out` 产物 + `--remote-debugging-port=9333`。开工时 pid **48576**（23:06:31 起，命令行与第 2 轮 §3.0 同）；00:0x 被我误关后按你的授权**用同一 `--user-data-dir` 原样重启**（见 §R3.5），`/json/version` 现读 `Chrome/156.0.8078.100` |
| 交互方式 | CDP `Input.dispatchMouseEvent` 真实鼠标三件套 + `Input.dispatchKeyEvent` 真实 Enter；文本注入走原生 value setter + `input` 事件；下拉选项先 `scrollIntoView` → **重测矩形** → `elementFromPoint` 命中校验 → 真点。**不是** `el.click()` 脚本点击充数（唯一例外：§R3.3 的「同 tick 双 Enter」用 `dispatchEvent(KeyboardEvent)` 刻意造 0ms 键距，属时序取证不是交互替代） |
| 存储读回法 | 不读 leveldb，直接解析 `localStorage['sf.desktop.prefs']` 的 `plugins.values['spaceforge.agentRunContext']`。依据链现读确认：`apps/desktop/src/renderer/src/runtime/services/prefs.ts` 的 `writePluginValue` 在 `value === undefined` 时走 `delete next[key]`（**删键**，不是写 null），快照再整体落 `localStorage` → 该读法对「删键 vs 写 null」是判据级的 |
| 视口 | `Emulation.setDeviceMetricsOverride` 锁 **1320×860**（Electron 45 调试端口不暴露 `Browser` 域） |
| 证据目录 | 仓外 `C:/Users/jsong/AppData/Local/Temp/sf-accept-1094-r3/`：探针 `r00`–`r10` **27 个 `.mjs`**（含复用的 `cdp.mjs`）、探针 stdout `*.out` 11 份、门禁日志 3 份、`shots/*.png` **48 张（13 MB）**；**未写入 userdata 档案** |
| 不是 | 不是 jsdom 单测充数、不是纯 renderer 预览页、不是设计稿静态页 |

## R3.1 总判定：**不通过**（面 2/3 全过；面 5 除恢复面一条外全过；面 7 有一条判据字面失败）

| 验收面 / 判据 | 判定 | 一句依据（本轮实测，均 23:53 产物） |
| --- | --- | --- |
| 面 5 工作区层落盘形状（Q-15/Q-16「命名空间内键布局只增」） | **通过** | 键形 `ws.<36 字符工作区 id>` = `{"defaultMode":"analyze"}`（对象非裸串），`nullValuedKeys` 恒空 |
| 面 5 「设置改默认 → 新会话生效」 | **通过** | 存 analyze 后点 `button.new-session`：形态徽章「分析模式」、占位符切到「粘贴或上传小说章节文本…」，两次独立复现 |
| 面 5 优先级 会话记忆 > 工作区默认 | **通过** | 同页同 prefs（工作区层仍是 analyze）下，会话行记 `mode:"create"` → 重载后该会话打开即「创作模式」 |
| 面 5 会话层不外溢 | **通过** | 会话 #1 手选创作态后新建会话 #2 仍「分析模式」；手选形态只写进本会话行 |
| 面 5 「恢复内置」= **删键**（不是写 null） | **通过** | `wsKeys` 1→**0**、`nullKeys` 仍 `[]`、prefs 串里 `"ws.` 命中 **false**；徽章回「来源：内置默认 创作模式」、撤销钮重新置灰 |
| 面 5 会话删除后记账收敛 | **通过** | 删掉本轮 5 条夹具会话后 `sessionKeys` 4→**0**（`pruneAgentContext` 真生效） |
| 面 5 默认值在**冷重载欢迎首帧**生效 | **不通过（N3-01，P2）** | 同一次会话里：重载 → 「创作模式」；紧接着点「新会话」→ 「分析模式」。工作区层已落盘且设置页此刻读作「来源：本工作区默认值」 |
| 面 5 跨工作区隔离（A 改默认不影响 B） | **未覆盖** | 第二枚工作区只能走原生 `showOpenDialog`，CDP 不可驱动；我**没有**去点「添加工作区」以免把模态系统框挂在你实例上（确切动作见 §R3.8） |
| 面 7 真发一次智能体运行 | **通过（已真发）** | 手选「角色智能体」+ 真实 Enter → 会话落库、卡片进流、`session.<ULID>` 行在运行成功后写盘；本机 DeepSeek-V4.1 Flash 可用、ComfyUI 0.46.2 在 8188 应答 |
| 面 7 在途时座位按锁定渲染 | **通过** | 首发后 90ms 即 `agent-seat-locked`=1、`[data-testid="agent-seat"] [role=combobox]`=**0** |
| 面 7 「同一会话不重复发起」 | **不通过（N3-03，P2）** | 同一 tick 连发两次 Enter → `msg-user`=**2**、`agent-card`=**2**（两条都进队列）。守卫排在首个 `await` 之后，窗口起点比判据要的晚 |
| 面 7 失败不得留「从未成功采纳的 presetId」假账 | **通过（三型注入）** | 空正文拒 / 队列满拒 / 应用重启中断——三种失败后 prefs 都没有多出与界面不符的归属行，重载后徽章与投影一致 |
| 面 2/3 会话中座位 = 只读标签（AC-40：控件不存在，非 disabled） | **通过** | `seatShellPresent`=0、`lockedPresent`=1、全页 `[role=combobox]` 只剩「模型 · …」一枚、含「座位/智能体/归属/恢复自动」字样的可点控件 **0** 枚、`[disabled]` 计数 0 |
| 面 2/3 来源徽章 + 锁后「+」菜单 | **通过** | 徽章「手动改选」；锁定态「+」菜单 4 项（导入章节文本 / 改用创作指令 / 分析模式 / 创作模式），**无**「指定智能体」项 → 第 2 轮 D-03 的锁态腿补齐 |
| 面 2/3 投影行在会话中有用户消息后出现 | **通过** | 2 条 `msg-user` + 2 张 `agent-card`（chip 记「创作模式」）+ 锁位「角色智能体」；重载后仍锁、播报「在途已终止…已有产物保留」 |

## R3.2 面 5 — 默认会话态四层链（逐条：目标 / 实点动作 / 实测读数 / 判定 / 证据）

1. **工作区层落盘形状**
   - 目标：`spaceforge.agentRunContext` 命名空间内新增 `ws.<workspaceId>` = `{defaultMode}`，属「只增」，老版本读到当普通键透传。
   - 实点动作：`.rail-user-action[aria-label="设置"]`（真点）→ `.settings-nav-item`（文本含「智能体」）→ 默认会话态行的 `button[role=combobox]` → 展开后真点「分析模式」选项（选项 rect 现读 y=728/771，均在视口内）。
   - 实测读数：prefs 串 = `{"ws.<工作区 id>":{"defaultMode":"analyze"}}`（工作区 id 是 36 字符 UUID，本段不抄录其值；`session.` 行的后缀是 26 字符会话 id，两者不同形）；设置页「当前生效值 来源：本工作区默认值 分析模式 内置：创作模式」；撤销钮 `disabled` false。
   - 判定：**通过**。值确为对象而非裸串，键前缀与 `session.` / `promptOrganize` 三前缀并存互不越界。
   - 证据：`shots/R34-newbuild-ws-default-set.png`、`shots/R47-final-ws-analyze.png`；探针 `r08a-newbuild-chain.mjs`、`r09-timing-prune.mjs`。
2. **设置改默认 → 新会话生效**
   - 实点动作：存 analyze 后真点 `button.new-session`（rect 中心 232,63）。
   - 实测读数：`composer-mode-badge` = 「分析模式」、`textarea.placeholder` = 「粘贴或上传小说章节文本…」、座位回到「自动（按需求）」、`agent-seat-locked` = 0。
   - 判定：**通过**（21:55 与 23:53 两产物各复现一次）。证据：`shots/R36-newbuild-newsession.png`、`shots/R49-newsession-analyze.png`、`shots/R5-newsession-ws-default.png`。
3. **优先级：会话记忆 > 工作区默认**
   - 实点动作：会话内提交一轮（形态记成 create）→ `location.reload()` → 读回。
   - 实测读数：工作区层仍是 `analyze`，而该会话重载后徽章 = 「创作模式」、占位符 = 创作指令；另一条手选过形态的会话行带 `"modeSource":"manual"`，重载后同样按会话行走。
   - 判定：**通过**。证据：`shots/R22-session-memory-beats-ws.png`、`shots/R25-manual-memory-after-reload.png`；探针 `r05-session-memory.mjs`、`r06-manual-and-reset.mjs`。
4. **会话手选形态的记账形状（帧 19 ③ / C-20 ③）**
   - 实点动作：锁定会话里真点 `.composer-add` → `.composer-add-menu [data-composer-mode="analyze"]` → 再切回 `create`。
   - 实测读数：会话行由 `{"presetId":"agent-character","mode":"create","source":"manual"}` → `+ "modeSource":"manual"` 且 `mode` 随选；**另一条会话行字节不变**（不外溢）；撤销条同步出现「已切到分析模式，正文仍保留 撤销」。
   - 判定：**通过**（只写 manual、缺字段读 auto 的口径与实现一致）。证据：`shots/R24-mode-manual-in-session.png`。
5. **「恢复内置」必须是删键**
   - 实点动作：设置 → 智能体 → `[data-testid="settings-default-mode-reset"]`（该钮在 860px 视口外，先 `scrollIntoView` 重测到 1202,680 再真点）。
   - 实测读数：`wsKeys` **1→0**；`nullKeys` 全程 `[]`；`localStorage.getItem('sf.desktop.prefs')` 里 `"ws.` 子串命中 **false**；徽章「来源：内置默认 创作模式」；钮 `disabled` false→**true**；此后新建会话 = 创作模式。
   - 判定：**通过**（21:55 产物 `r06b` 与 23:53 产物 `r08c`/`r10` 各一次，终态命名空间 `{}` 零残留）。证据：`shots/R28-reset-deleted.png`、`shots/R44-final-reset.png`、`shots/R50-final-state.png`。
6. **会话删除后的偏好收敛**
   - 实点动作：`.session-more` → 「删除会话」→ `.ui-modal` 内「删除」（只删标题含本轮夹具字样的行）。
   - 实测读数：5 条会话逐条删净、侧栏 `.ws-session` 归 0，`sessionKeys` 4→**0**。判定：**通过**。证据：`shots/R46-after-prune.png`。
7. **N3-01 冷重载欢迎首帧不吃工作区默认（本轮面 5 唯一失败腿）**
   - 目标：四层链的取数入口是 `resolveEffectiveMode`，欢迎态（无会话、无锁值）应落「工作区层」。
   - 实点动作：清干净会话（0 条）→ 存 `ws.<A>={defaultMode:"analyze"}` → `location.reload()` → 读徽章 → **不刷新**直接点「新会话」再读。
   - 实测读数：重载后「创作模式」（内置层），此刻 prefs 里工作区层确为 analyze、设置页此刻也读「来源：本工作区默认值」；**同一次会话**里点「新会话」立刻变「分析模式」。
   - 机理（读码定位，不改码）：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 的 `composerMode` 用 `useLive` 取初值 `defaultComposerMode(activeWorkspaceIdRef.current)`，而同文件里 `activeWorkspaceId` 自身初值是 `null`、要等异步恢复才落位；首帧那次求值因此跳过工作区层直落内置层，且**没有**任何以 `activeWorkspaceId` 为键的效应把已成型草稿的形态重算一次（`defaultComposerMode` 的其余调用点都在 `newSession` / `clearThreadState` / 会话水合里）。`new-session` 走的是重算路径，所以两点之差就是时序之差。
   - 判定：**不通过（P2）**。影响面：设了工作区默认的用户，每次重启/刷新看到的第一个输入框仍是内置态，要点一次「新会话」才纠正；同一坏值在设置页与输入区还会读出两种结果。
   - 证据：`shots/R48-welcome-coldload-clean.png`、`shots/R49-newsession-analyze.png`（同页前后对照）、`shots/R10-reload-composer-create.png`、`shots/R11-settings-effective-analyze.png`（21:55 产物上的双侧读数）。
8. **跨工作区隔离** → **未覆盖**，见 §R3.8。

## R3.3 面 7 — B1 在途回归（逐条）

1. **真发一次智能体运行**
   - 实点动作：新会话草稿 → 真点座位下拉（trigger 中心 1148,688，展开 10 项：自动 + 8 预设 + 直接生成）→ 真点「角色智能体」→ 注入自拟短句 → 真实 Enter。
   - 实测读数：播报「本轮不跑章节提取步：没有章节文本，已按创作指令提交」（B2 降级如实播报）；`msg-user` 1、`agent-card` 1；prefs 新增 `session.<会话 id>` = `{"presetId":"agent-character","mode":"analyze","source":"manual"}`；卡片在 1320×860 下 >120s 仍 `is-running`/`is-queued`（本机 DeepSeek-V4.1 Flash 单轮实跑就是分钟级）。
   - 判定：**通过**（归属行只在 `startAgentRun` 成功后落账，与代码注释口径一致）。证据：`shots/R37-newbuild-agent-picked.png`、`shots/R38-newbuild-inflight.png`、`shots/R39-newbuild-settled.png`。
2. **在途窗口内座位按锁定渲染**
   - 实测读数：首发后 90ms 即 `agent-seat-locked`=1、`[data-testid="agent-seat"]`=0（第 2 轮 P0 D-01 的欢迎态误锁没有复发：欢迎态两次读数 `locked`=0）。判定：**通过**。
3. **同一会话不重复发起 → 不通过（N3-03，P2）**
   - 实点动作：新会话草稿 → 手选「角色智能体」→ 注入同一句 → **同一 JS tick 内连发两次 Enter**（`dispatchEvent` 两次，键距 0ms）。
   - 实测读数：`msg-user` = **2**、`agent-card` = **2**（两枚都 `is-queued`）、播报「已加入队列（第 3 位）」；`textLen` 0。→ 第二条 Enter 没被 `agentRunStarting` 守卫吞掉，而是合法起了第二轮。
   - 机理：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 的 `startAgentFromComposer` 里，守卫判在 `ensureActiveSession(...)` 之后那句 `await queueSave(session.id)` 的**下一行**——首个 `await` 让出时 `agentRunStartingRef` 还没置位，同 tick（或几毫秒内）的第二次提交因此直接穿过；`setAgentRunStarting(session.id)` 排在其后，窗口起点整体偏晚。
   - 判定：**不通过（P2）**。判据字面是「在途时再按 Enter → 同一会话不重复发起」，本轮实测重复发起了。修复取向（交 Leader/实现批裁决，我不改码）：把守卫提到 `ensureActiveSession` 之前按 `activeSessionIdRef` 判，或在首个 await 之前先占位在途号。
   - 证据：`shots/R41-same-tick-double-enter.png`；探针 `r08c-guard-hit-cleanup.mjs` 第 1 段。
4. **真实键距（30ms）腿 → 未定**
   - 实测读数：`msg-user`=0、`textLen`=15、播报「队列已满（最多 3 个等待运行）」→ 提交被队列上限挡在守卫之前，本轮无法给出 30ms 键距下的结论。**注**：队列上限 3 是既有直调队列口径，不是本轮新缺陷，但它决定了面 7 的复测必须先清队列。
5. **失败注入不得留假账（三型，全部通过）**
   - 空正文：`msg-user` 0、无会话行新增、播报「请填写创作指令或章节文本」。
   - 队列满：同上，正文原样留在框里（`textLen` 15），无新行。
   - 应用重启中断：重载后两枚卡片转 `is-interrupted`，播报「在途已终止：应用重启时该运行被标记为中断，已有产物保留。」；prefs 行仍是那条 `agent-character`，与锁位徽章「角色智能体 · 手动改选」一致 → **没有**「从未成功采纳的 presetId」假账。
   - 证据：`shots/R45-enter-30ms.png`、`shots/R40-newbuild-reload-audit.png`。
6. **观察（不算缺陷，登记备查）**：同一轮提交里 prefs 先被写成降级后的 `create`，随后投影水合又按界面态写回 `analyze`（终值 = 用户选的形态，符合 1095 B2「记忆写着资料形态但本轮不发 chapterText」的设计口径；代价是一次提交两次写盘，且卡片 chip 显示「创作模式」而输入框徽章显示「分析模式」——`shots/R40` 同框可见）。

## R3.4 面 2/3 — 会话中锁定腿（逐条）

- 目标：首条消息后座位转只读标签 + 来源徽章；AC-40 要求**控件不存在**而非 disabled；DOM 内不得留任何可写回 `activeAgentId` 的入口；投影行正常出现。
- 实点动作：真发一轮使会话有用户消息 → 全页枚举 `button,[role=combobox],[role=menuitem],select,input` → 真点 `.composer-add` 枚举锁定态菜单 → `location.reload()` 复读。
- 实测读数：`seatShellPresent`=**0**、`lockedPresent`=**1**（锁位 `<b>` 文本「角色智能体」，`title` 长 12 字符 = 归属+来源，不含账号信息）、`[data-testid="agent-seat"] [disabled]`=0、全页 combobox 只剩「模型 · DeepSeek-V4.1 Flash」一枚、含「座位/智能体/归属/恢复自动」字样的控件 **0** 枚；锁定态「+」菜单 4 项且**无**「指定智能体」；草稿期才有的投影行「本框固定为 角色智能体 / 恢复自动分派」在锁定后撤下（`composer-routing`=null）。
- 判定：**通过**（AC-40 是「不存在」而非「禁用」，实测两者都成立）。证据：`shots/R39-newbuild-settled.png`、`shots/R40-newbuild-reload-audit.png`、`shots/R20-addmenu-locked.png`；探针 `r08b-newbuild-run.mjs` 第 4 段。

## R3.5 载体事故与自纠（如实登记）

- **我把被测实例点关了**：关设置面板时用 `/关闭/` 匹配 `aria-label`，命中的是**标题栏的窗口关闭钮**（中心 1299,19）而不是 `.settings-back`，真点之后 pid 48576 退出。按你任务书的授权用**同一 `--user-data-dir`** 与同一命令行原样重启（`--remote-debugging-port=9333`，指向 `apps/desktop/out/main/index.js`），登录态、prefs、会话列表全部延续。
- 重启后 main 与 renderer 统一到 23:53 产物；重启**之前**有一段「23:53 renderer + 21:55 main」的混态读数（探针 `r04`/`r04c`/`r04d`/`r05`/`r06`），凡与重启后重复的判据我都以新产物复现过一遍，混态段只保留作第二证。
- 后续所有点击加了两道护栏：目标中心 y<44 直接放弃（避开标题栏）、`elementFromPoint` 命中校验；设置面板一律用 `.settings-back` 选择器。
- 探针侧两次「下拉打不开 / 撤销钮点了没反应」经定位都是**我的几何缺陷**（UiSelect 触发钮与撤销钮落在 860px 模拟视口之外），改为 `scrollIntoView` → 重测矩形 → 再点后复现正常，**不是**产品缺陷。

## R3.6 隐私残留（两处，均在仓外图片里）

1. 遮罩只抹了 `.rail-user` 的文本与 `title`，**账号头像图形**仍在截图左下角（是应用内头像图形，不含邮箱/手机号/凭据）。
2. 会话线程与侧栏标题里出现的是**本轮自拟的短句夹具**（如「验收夹具甲：…」等 15–24 字），非项目正文、非你的语料；本轮**未落盘任何夹具文件**（面 4 按任务书跳过，没有喂章节文件）。若要求彻底脱敏，下轮可在截图前一并抹掉 `.msg-user` 文本节点。

## R3.7 本轮新发现缺陷（按严重度，与上轮 D/N 系列对照）

| 编号 | 级别 | 一句话 | 与上轮关系 |
| --- | --- | --- | --- |
| **N3-01** | P2 | 默认会话态四层链在**冷重载欢迎首帧**不生效：工作区层已落盘且设置页读作「来源：本工作区默认值」，输入框却给内置态，需点一次「新会话」才纠正 | 新增（第 2 轮面 5 整面未覆盖，无从对照）；属 1094 会话态可扩展轮的取数时序 |
| **N3-03** | P2 | B1 在途守卫窗口起点晚于首个 `await`，同 tick 双 Enter 会重复发起第二轮（2 条用户消息 + 2 张排队卡片） | 新增；是**第 2 轮之后 B1 修复自身**的覆盖不足，与 P0 D-01 同族（时序/窗口判据） |
| **N3-02** | P3 | 输入区 hero 的工作区名显示为**目录 UUID**（36 字符），与侧栏工作区名不一致；其 `title` 直接是本机绝对路径 | 新增；帧 1/2「只读工作区名」的取数口径问题（`composerEnvironment` 的 `directoryName` 优先于记录名） |
| **N3-04** | P4 观察 | 一轮提交里形态记账先写降级值、后被水合按界面态覆写；卡片 chip 与输入框徽章同框异值 | 设计内（1095 B2 口径），登记为可读性/写盘次数观察项 |
| **N3-05** | P4 | `.composer-send` 无 `aria-label`/`title`（读屏只剩图标） | 与 1091 已登记的库侧无障碍遗留同族，非本轮新增面 |
| 源码注释级 | — | `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx` 内一条注释里的裸行号写 910，而 `agent-seat-locked` 实际在该文件 922 行（注释锚已漂） | 交实现/文档批，不属界面缺陷；也提醒本仓「注释内裸行锚」不在闸门覆盖内 |

上轮遗留项对照：**N1（`clearChapter` 撤销条虚假保证）已在 23:53 产物里落码**（本轮实点撤销条文案为「已切到分析模式，正文仍保留」且正文确实仍在场，方向与 N1 修复一致），但**面 4 整面按你的任务书留给下一轮在新产物上跑**，本轮不据此宣布 N1 关闭；N2/D-02/D-03/D-04 的对应腿本轮只补到了 D-03 的锁态半腿（见 §R3.4）。

## R3.8 仍未覆盖的面（含需要你做的确切动作）

| 面 | 为什么没覆盖 | 确切动作 |
| --- | --- | --- |
| 面 4 表单粘性 + 章节导入端到端（C-20 可见面 + N1 复验） | 按任务书主动跳过：本轮开工时 N1 正在改 `WorkspaceView.tsx` 的 `clearChapter` 与六语 `modeUndo` 词条。**现在 23:53 产物已含该改动**，下轮可直接在新产物上跑 | 无需你操作；下轮我跑 `DOM.setFileInputFiles` 喂自拟章节夹具的四步 |
| 面 5 跨工作区隔离（A 改默认不影响 B） | 第二枚工作区必须经原生 `showOpenDialog` 建目录，CDP 不可驱动；我没有替你点「添加工作区」，因为系统模态框可能把你的实例挂住 | 你在实例里点侧栏「+」（`.rail-add`，aria「添加工作区」）→ 在系统目录选择器里选第二个已存在目录 → 回来告诉我，我补 A/B 两层互不影响的两条腿（各存 analyze / create 后交叉新建会话读徽章） |
| 面 7 真实键距（30ms）双 Enter | 被「队列已满（最多 3 个等待运行）」挡在提交前 | 下轮先等队列排空（或先取消在途运行）再打这一腿 |
| 面 7 自动分派命中态的来源徽章在锁定后的显示 | 本轮锁定腿走的是**手选**（badge「手动改选」）；自动分派命中后提交未复现到锁定态 | 下轮用第 2 轮 §3.3 的命中句夹具（如「给末世世界观下的女性角色出定妆图」）走一遍「自动分派 → 提交 → 锁定 → 重载」，核徽章是否读「自动分派」 |
| 面 5 换账号后的 `pruneAgentContext` / `pruneWorkspaceDefaults` | 隔离档案里只有一个账号登录态，切账号要重来一遍登录 | 需要你允许我登出并换号，或提供第二账号的可用登录方式 |

## R3.9 门禁与完整性复算（收尾现读）

- `npm run check:docs` 插入本段前基线退出码 **0**（00:11:03 现读：强断言 931 / 弱断言 708 = **43.2%**，上限 45%；死路径 65 条全部为逐条点名豁免；简写锚判失败 **0** 条）。本段**零新增 `路径:行` 形态引用**（只写全路径 + 符号名），弱锚分布里 `docs/test-report.md` 前后同为 **36** 条 → 占比读数不变。插段后首次复跑曾报 1 项：本小节上一版在此行挂了一条不覆盖任何引用的 `doc-ref:ignore`（空豁免即判失败），已撤掉该注释；撤后 00:17:38 复跑退出码 **0**，读数见下一行。
- `npm run check:ai` 退出码 **0**（现读：8 份预设置 `agent-character/scene/monster/weapon/vehicle/ecommerce/food/furniture` 与内置技能、分辨率词表全通过，与本盘面 5 的 10 项座位菜单相互印证）。
- `git diff --numstat -- docs/test-report.md`：本段插入前 **385 / 18**，插入后 **552 / 18**（文件 779 → 946 行）。**删除行数 18 不变** → 历史段零改写，本段纯顶部插入；下方第 2 轮段起始标题与 1091 各段逐字未动。
- 插段后复跑 `npm run check:docs` 现读：共 2050 条被判定引用，`docs/test-report.md` 弱锚仍 **36** 条（与基线同值）。
- 工作树完整性：本轮未 `git add`、未 commit、未 push；`git status --porcelain` 计数与开工时同为 328 项（唯一新增改动是本文件）。
- 被测实例收尾：**仍在跑**（未关闭），renderer 指纹 `assets/index-CDXoO_99.js`；`spaceforge.agentRunContext` 命名空间终态 = `{}`（本轮把默认值与会话行都清干净，未留测试残留）；侧栏会话 0 条（本轮夹具会话已全部删除）。

## R3.10 证据清单（48 张截图 + 27 个探针，均在仓外 `sf-accept-1094-r3/`）

- 面 5：`shots/R34-newbuild-ws-default-set.png`、`R35-newbuild-coldload.png`、`R36-newbuild-newsession.png`、`R47-final-ws-analyze.png`、`R48-welcome-coldload-clean.png`、`R49-newsession-analyze.png`、`R22-session-memory-beats-ws.png`、`R24-mode-manual-in-session.png`、`R25-manual-memory-after-reload.png`、`R28-reset-deleted.png`、`R44-final-reset.png`、`R46-after-prune.png`、`R50-final-state.png`，以及 21:55 产物段的 `R3`、`R5`–`R11`、`R26`、`R27`
- 面 7 / 面 2-3：`shots/R37-newbuild-agent-picked.png`、`R38-newbuild-inflight.png`、`R39-newbuild-settled.png`、`R40-newbuild-reload-audit.png`、`R41-same-tick-double-enter.png`、`R45-enter-30ms.png`、`R20-addmenu-locked.png`、`R12-seat-options.png`、`R13-agent-picked.png`
- 载体与隐私：`shots/R33-restart-baseline.png`（重启后首帧，含遮罩后的账号位）、`R42-after-cleanup.png`、`R43-welcome-coldload.png`
- 探针（Node 24 + CDP，仓外）：`r00-state.mjs`、`r01-dom-outline.mjs`、`r02`–`r02e`（设置面板与 UiSelect 几何）、`r03-session-layers.mjs`、`r03b-rail-inventory.mjs`、`r03c-chain.mjs`、`r03d-identity.mjs`、`r03e-mode-source.mjs`、`r03f-coldload-vs-settings.mjs`、`r04`/`r04b`/`r04c`/`r04d`（真发与 AC-40 反查）、`r05`–`r07`、`r08a`/`r08b`/`r08c`、`r09-timing-prune.mjs`、`r10-final-tidy.mjs`、`cdp.mjs`
- 复现要点：`node r08a-newbuild-chain.mjs`（面 5 腿 1/2 + N3-01 复核）→ `node r08b-newbuild-run.mjs`（面 7 真发 + AC-40）→ `node r08c-guard-hit-cleanup.mjs`（同 tick 双 Enter + 恢复内置删键）→ `node r09-timing-prune.mjs`（30ms 腿 + 删除收敛 + 欢迎态冷重载）

---

# 1094/1095 复验收口报告（第 2 轮 · D-01 修复后重跑浏览器验收）

- 验收人：测试验收（Forge 阶段）
- 日期：2026-12-08（实测时段 **23:06–23:31 +08:00**，取自探针输出与截图 mtime：M/N/P/Q/R 系列 23:07–23:11，S/T/U/V 23:12–23:15，W 登录路径 23:16，X 系列 23:18，Y 系列 C-20 方向补测 23:23，门禁复跑 23:3x）
- 被测版本：工作树（1094/1095 落码**未 commit**）+ 已构建产物 `apps/desktop/out`（`main/index.js` mtime 21:55:33、`renderer/index.html` 21:55:38）。**构建新鲜度已实测**：`find apps/desktop/src apps/desktop/tests host/src packages core -newermt "2026-12-08 23:00" -type f` → **0 文件** → 本轮界面读数来自含 D-01 修复的产物，且探针窗口内无人改码。
- 本轮纪律：**未改任何被验收源码、未 `git add`/commit/push**；仓内唯一写入是本段（插在本文件最前，下方 1094 第 1 轮段与 1091/1090 段逐字不动，只整体下移）。
- 上一轮判定：不通过（P0 D-01）。本轮判定：**有条件通过**（条件全部落在 B 档需登录态的四面，见 §5）。

## 3.0 载体、隔离与凭据处置（先说清是什么、不是什么）

| 项 | 实况 |
| --- | --- |
| 载体 | **真实 Electron 桌面产品入口**：`apps/desktop/out` 产物 + `--remote-debugging-port=9333`（我本轮起的实例，pid 48576；收报告时现读 `/json/version` = `Chrome/156.0.8078.100`） |
| 交互方式 | CDP `Input.dispatchMouseEvent` 真实鼠标三件套（moved/Pressed/Released）+ 原生 value setter 驱动的 `input` 事件；章节导入用 `DOM.enable`/`DOM.getDocument`/`DOM.querySelector`/`DOM.setFileInputFiles` **真实喂文件**给隐藏 `input[type=file]`（等价原生选择器选片，绕开的是 OS 弹窗而非应用逻辑）。**不是** `el.click()` 脚本点击 |
| 视口 | CDP `Emulation.setDeviceMetricsOverride` 锁 **1320×860** 与 **1024×700**（Electron 45 调试端口不暴露 `Browser` 域，`Browser.getWindowForTarget` 返回 `wasn't found`；响应式全走 CSS 媒体查询，故布局视口覆盖对断点判定等价） |
| 用户数据隔离 | 显式 `--user-data-dir=C:/Users/jsong/AppData/Local/Temp/sf-accept-1094/userdata`（仓外）；隔离档案内 `spaceforge.agentRunContext` 命名空间 **0 命中** → 证明本轮确实没有真实运行落库 |
| 凭据处置 | **未读取任何凭据文件**：任务给的 `D:/code/work/mock-work/code/workspace/.soforge-account` 现读 `No such file or directory`（`/d/code/work` 整条不存在）→ 无凭据值可读、可写、可泄漏。**未输入账号密码**（探针停在空表单，见 W2）、**未触发二维码登录**、本报告/34 张截图/探针日志**不含任何凭据串** |
| 证据目录 | 仓外 `C:/Users/jsong/AppData/Local/Temp/sf-accept-1094/`：探针 `s20`–`s31`（含 `.out` 读数 4 份）、`shots/*.png` **34 张**、`fixtures/chapter-fixture.txt`（自拟 341 字符章节夹具，非真实语料） |
| 不是 | 不是 jsdom 单测充数、不是 `dev:desktop:web` 纯 renderer 预览、不是设计稿静态页 |

## 3.1 总判定：**有条件通过**

P0 **D-01 已在真实界面确证修好**：欢迎态座位可选、锁定标记不存在、四态分派投影逐句可复现。A 档（不依赖登录）全部跑完并通过；B 档四面因登录态不可得**未覆盖**——按要求不降级为读码充数。

| 验收面 / 修复项 | 判定 | 一句依据（本轮实测） |
| --- | --- | --- |
| 面 1 两枚控件退场 + combobox 计数（C-01…C-08） | **通过** | 两视口读数逐字段相同：`skillRow=0`、四枚 chip 类 `=0`、`modeSelect=0`、`.composer [role=combobox]` = 1 且正是模型位；`+` = BUTTON 32×32 / 999px |
| 面 2 座位两态（C-05、C-06）· 新会话期 | **通过**（D-01 修好） | 净态 `seat=1 / locked=0 / seatAria="智能体座位 · 自动（按需求）"`；下拉 10 项、8/8 预设落位 |
| 面 2 · 会话中锁定后半（C-05 第二条、C-06） | **未覆盖** | 需真实会话（登录态），见 §5 |
| 面 3 四态自动分派投影（C-12、C-16、C-18） | **通过** | 5 句夹具实点，`data-tier` 与文案档位与 `resolveAgentRouting` 单测期望逐条一致 |
| 面 4 表单粘性 + 章节导入端到端（C-20 可见面） | **通过（载荷腿未覆盖）** | 导入→粘性→对称回切→撤销四步真做；「不把短指令当章节文本发出」属提交载荷，需登录 |
| 面 5 默认会话模式四层链（C-19） | **未覆盖** | 需登录 + 真实工作区 ×2，见 §5 |
| 面 6 UI 零枚举字面（C-18、C-13） | **通过** | 含章节态的 DOM 全文扫四枚字面 `=0`；六语 valueLiterals 全 0、keyNames 全 5（键集仍相等） |
| 面 7 B1 在途回归 | **未覆盖** | 无法发起真实运行，见 §5 |
| 面 8 窄口 1024×700（C-14） | **通过** | 计数同宽口；座位 105×24 可见、菜单 340×278 全在视口内、长名 ellipsis 不破版、`overflowX=0` |
| D-02 撤销条方向 | **通过** | 切到分析播报「已切到分析模式」、回切播报「已切到创作模式」——播报对象 = 切**后**那一档 |
| D-03 锁态移除「指定智能体」 | **解锁腿通过 / 锁态腿未覆盖** | 解锁态实点菜单里该项在场（4 项与 5 项两次读数）；锁态需真实会话 |
| D-04 切态可见性（hero 徽章 + 占位符随态） | **通过** | `composer-mode-badge` 在场且为 SPAN 信息位（`role/tabindex=null`、不可聚焦）；placeholder 随形态换文案 |
| D-05（C-08 源码级） | **通过** | `WorkspaceComposer.tsx` 内 `composer-agent-pick`/`COMPOSER_RUN_MODE_ICONS`/`composerModeName` **各 0** |
| A1 方案 ② 形态白名单退场 | **通过** | 8/8 预设都能到分析态（reload-per-preset 复测）；代码面 `inputModes` 只剩「断言其不存在」的负向用例与说明注释 |
| C-20 两轴正交 + 回切不丢载荷 | **通过（发现 1 条 P2 文案）** | ①②③ 三条腿实点全过；但 `clearChapter` 路径的撤销条文案做了虚假保证（§3.9-N1） |

## 3.2 P0 D-01 复验（本轮主判据）

- 目标：欢迎态（无消息、无在途运行）不得判锁——座位必须可选、`agent-seat-locked` 不得存在、输入框不得停读、投影块不得因锁而不显。
- 实点动作：`location.reload()` → 等首屏就绪 → 读 `[data-testid="agent-seat"]` / `agent-seat-locked` / `textarea` 可读写状态 → 真鼠标点座位下拉 → 逐枚选 8 个预设（每枚之间 reload，避免上一枚的手动态污染）。
- 实测读数（净态首帧）：`seat=1`、`locked=0`、`seatAria="智能体座位 · 自动（按需求）"`、`placeholder="创作指令（如：赛博朋克世界，义体少女剑士）"`、`composer-routing=null`（此时 `state==='auto'`，**不是** D-01 残留，见 §3.3 末段）。下拉展开 **10 项** = 自动 + 8 预设 + 直接生成；手选「角色智能体」后 `seatAria="智能体座位 · 角色智能体 · 手动改选"`、徽标「手动改选」、投影行换成「本框固定为 角色智能体 恢复自动分派」、`.composer-tool-slot` 计数 0。
- 判定：**通过（D-01 已修）**。修复锚点现读在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:975-977` 的 `seatLocked`（右腿已加 `agentRunStarting !== null` 空值守卫），与任务书给的定位一致；新增挂载级回归护栏 `apps/desktop/tests/renderer/workspace-view-seat-dom.test.tsx:69` 的 `agent-seat-locked` 断言（3 条用例随 855 条全量绿）。
- 上轮锚位漂移登记：第 1 轮 §2.2 的根因行把锁座判据钉在 `WorkspaceView.tsx` 的 963 行（写法为该文件的裸 basename），D-01 修复把这一行推到 **975-977**（+12 行位移）——**历史段留痕不追改**，本轮起以 975-977 为准。
- 证据：`shots/M0-clean-firstframe.png`、`shots/M1-seat-open.png`、`shots/M2-seat-picked.png`；探针 `s20-firstframe.mjs`、`s21-dispatch.mjs`。

## 3.3 面 3 — 四态分派投影（与单测夹具逐句对齐，C-12/C-16）

- 目标：命中一级 / 命中二级（弱线索）/ 多智能体同分 / 未命中四态在真实界面可辨，且 `data-tier`、命中词暴露与文案分档符合帧 5/7/12。
- 实点动作：逐句 `输入 → 读投影行 → 截图 → reload 复位`。句子取自 `apps/desktop/tests/renderer/agentRouting.test.ts:189-213` 的 `resolveAgentRouting` 夹具表（**用被测实现自己的用例语料**，不另造）。
- 实测读数（1320×860，逐句）：

| 输入句 | 单测期望 | 实点 DOM 读数 | 一致 |
| --- | --- | --- | --- |
| `给末世世界观下的女性角色出定妆图` | hit / agent-character / tier 1 / score 4 | 投影「已分派给 角色智能体 命中词 女性角色 / 定妆图 改选 按纯生成」，`tier=1`，badge「自动分派」，座位 `角色智能体 · 自动分派` | ✅ |
| `定妆图` | hit / tier 1 / score 2 | 投影「已分派给 角色智能体 命中词 定妆图 改选 按纯生成」，`tier=1`，`heroTestids=[agent-seat, composer-mode-badge]` | ✅ |
| `角色` | hit / tier 2（弱线索） | 投影「按弱线索分派给 角色智能体 弱线索 角色 改选 按纯生成」，`tier=2`，命中词位显示为「弱线索」措辞 | ✅ |
| `这张沙发的场景怎么搭` | ambiguous / tier 2 / 候选 [场景, 家具] / 无命中词 | 投影「只有弱线索且多个智能体同分，无法自动定夺：场景智能体 · 家具智能体」+ 两枚候选按钮，`tier=2`，`routingWords=[]` | ✅ |
| `帮我把这张图换个纯色背景` | miss / tier 0 / 纯生成 | 投影「未识别到匹配的智能体，按纯生成执行 选智能体」，`tier=0`，座位「直接生成（不归属智能体）」、badge「未分派」、`modeBadge=null`、`.composer-tool-slot=1`（出图工具位回归） | ✅ |
| 清空输入 | auto / 无投影 | 座位回「自动（按需求）」、`composer-routing=null` | ✅ |

- **「空输入不渲染投影」是设计如此，不是 D-01 残留**：判据由渲染条件本身给出——`apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1038` 的 `seatLocked` 与 `seat.state !== 'auto'` 合取，`auto` 态本就不显投影行；实点佐证是同一次会话里输入一句 L1 命中句后投影行**立刻**出现（上表第 1 行），说明块在场且受控于状态，而非受控于锁。
- 判定：**通过**。
- 证据：`shots/N0-net-auto.png`、`shots/N-hit-tier1.png`、`shots/N-hit-single.png`、`shots/N-weak-tier2.png`、`shots/N-tie.png`、`shots/N-miss.png`；读数 `s21.out`。

## 3.4 面 4 — 章节导入端到端 + 表单粘性（C-20 可见面）

- 目标：导入章节确实把提交形态与载荷字段一起切到资料态、正文进框；从座位改选智能体不得把形态打回默认；对称回切只清资料不改座位归属。
- 实点动作：`DOM.setFileInputFiles` 喂 341 字符夹具（nodeId 406）→ 读态 → 座位改选「角色智能体」→ 读态 → `.composer-add` → 「改用创作指令」（该项 hint 现读「清空已导入的章节文本，回到默认会话态」）→ 读态。
- 实测读数（`s23.out`）：导入后 `modeBadge=分析模式`、`placeholder="粘贴或上传小说章节文本…"`、`textLen=341`、`textHead="第一章 暮色下的废弃工厂…"`、撤销条「已切到分析模式，正文仍保留 撤销」，座位因夹具含「主角」自动分派到角色智能体（`tier=2`）；改选后 `badge=手动改选`、`modeBadge` **仍** 分析模式、`textLen` 仍 341（形态不被座位动作打回 → C-20 ① 成立）；回切后 `textLen=0`、`modeBadge=创作模式`、座位**仍是**「角色智能体 · 手动改选」（只动形态与正文，不改归属）。
- 判定：**通过（提交载荷腿未覆盖）**。「改选 preset 不把短指令当章节文本发出」要读 `agents:run` 入参，需登录；本轮只覆盖到可观察面（载荷字段随形态换、框内正文与章节载荷不互串）。
- 证据：`shots/P4-import-modal.png`（导入面）、`shots/Q1-after-chapter-import.png`、`shots/Q2-chapter-plus-agent.png`、`shots/Q3-chapter-off.png`；探针 `s23-chapter-e2e.mjs`、读数 `s23.out`。

## 3.5 C-20 三条腿专测（含 23:23 的方向补测）

- 目标（帧 12 C-20，已签字生效）：① 座位动作后 `mode`/`modeSource` 不变；② 从 `requiresPayload = true` 的形态切走且资料非空时**不得静默清空**；③ 撤销一次即回原形态与原载荷字段。
- 实点动作与读数：
  - **①** 座位改选/改回自动全程 `modeBadge` 不变（§3.4 读数：分析态在改选后仍是分析态）→ ✅。
  - **② 关键腿（普通切形态方向）**：14 字正文在分析态 →「+」→「创作模式」（不是「改用创作指令」）→ 实测 `textLen=14` 未清零、`dialogs=0`、占位符与徽章同步换档 → **不弹确认也不清空**，因为正文被带进新载荷位，C-20 ② 成立 ✅（实现落点：`apps/desktop/src/renderer/src/workspace/composerModes.ts:316-322` 的 `carries`/`carryText`，以及 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:551-563` 的 `switchComposerMode` 只落形态不动 `prompt`）。
  - **③** 上一步点撤销 → `modeBadge=分析模式`、`textLen=14`、`placeholder` 回资料态文案 → 一次撤销回原形态与原载荷位 ✅（落点 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:566-574` 的 `undoComposerMode`）。
  - **反向（create→analyze）**：14 字正文切到分析态同样保留，再撤销回创作态正文仍在；随后从座位改选另一枚预设，正文与形态都不被串改（`shots/X1`–`X3`）。
- 判定：**通过**，但发现 1 条 P2 文案缺陷（§3.9-N1）：`clearChapter` 路径（「改用创作指令」）确会清空资料正文（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 的 `clearChapter` 里原有 `setPrompt('')`），撤销条却仍播报「正文仍保留」，且清空后点撤销只回形态、正文不回（实测 `textLen=0`）。**2026-12-08 23:5x 纠偏批：该腿已按「保留正文」修并复验，见 §3.9-N1 的处置列；本行的实测读数与截图（`docs/test-evidence/1095-c20-10-chapter-off-claims-kept.png`、`docs/test-evidence/1095-c20-11-undo-after-clear-empty.png`）记的是改前实况，不回改。**
- 证据：`shots/Y1-analyze-carry.png`、`shots/Y2-analyze-to-create.png`、`shots/Y3-undo-back-analyze.png`、`shots/Y4-chapter-off.png`、`shots/Y5-chapter-off-undo.png`、`shots/X1-c20-carry.png`、`shots/X2-c20-undo.png`、`shots/X3-c20-repick.png`；探针 `s30-c20.mjs`、`s31-c20-direction.mjs`。

## 3.6 D-02 / D-04 修复复验

- 目标：撤销条播报对象 = 切**后**那一档（D-02）；切态后用户能在界面上看见当前是哪一档（D-04），且这一位是信息不是控件。
- 实测读数：`+`→分析模式后撤销条 = 「**已切到分析模式**，正文仍保留 撤销」；反向切回后 = 「**已切到创作模式**，正文仍保留 撤销」→ 方向两向都对，旧缺陷（把源档名播出去）已消。`data-testid="composer-mode-badge"` 现读 `SPAN`、`role=null`、`tabindex=null`、`focusable=false`，文本随档位 = 分析模式/创作模式，与占位符同源（两者共读 `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:440` 的 `modeUndoRow`/`agentModeRow` 注册表行，不另立值集）。
- 判定：**通过**。D-04 的「可见性」在座位下拉、hero 徽章、占位符三处都实测到；「非控件」由 computed 读数固定。
- 证据：`shots/P1-analyze-undo-bar.png`、`shots/P2-after-undo.png`、`shots/T1-placeholder-check.png`。

## 3.7 A1 方案 ② 复验（按预设形态白名单整体退场）

- 目标：形态合法性只来自全局声明表，任何已注册预设都接受表内形态；不再存在 per-preset `inputModes` 的第二事实源。
- 实点动作：逐枚选 8 个预设，**每枚之间 reload**（首版探针复用同一页面导致占位符读数互相污染，见 §3.9-N3），每枚读「+」菜单里分析模式项是否可达、切后徽章与占位符。
- 实测读数：`是否全部可达分析态 = true`（8/8，`toast` 全空，无「该智能体不支持该形态」类拒绝）；分析态徽章集合 = `["分析模式"]`（唯一值）；分析态占位符集合 = **2 个成员**——概念图域「粘贴或上传小说章节文本…」与商品域「粘贴商品资料：标题、参数、卖点、评价都可以…」→ 形态轴收口为一张表、文案轴仍按预设分域，符合「形态退场、per-preset copy 保留」。
- 源码面（作旁证，不替代实点）：唯一事实源是 `packages/harness-agent/src/run-modes.ts:37-41` 的 `AGENT_RUN_MODE_SPECS`；协议元组的 IPC 白名单在 `host/src/main/bindings/ipc/agent-ipc.ts:9` 的 `VALID_MODES`；`packages/harness-agent/src/executor.ts:357` 的注释记录 `inputModes` 退场；残留出现面全部是负向断言——`packages/harness-agent/scripts/check.mjs:181` 的 `inputModes` 拒收、`scripts/lib/ai-doc-checks.mjs:238` 的 frontmatter 键闭集拒绝，以及 5 个测试文件断言 `'inputModes' in descriptor === false`。
- 判定：**通过**。
- 证据：`shots/V1-a1-sweep2.png`（reload-per-preset 的干净轮）、`shots/U1-seat-list-geometry.png`（8 项全在视口内，最大底边 706 < 860）。

## 3.8 面 1 / 面 6 / 面 8 计数与几何（C-01…C-08、C-13/C-18、C-14）

- 计数（1320×860 与 1024×700 **逐字段相同**，读数 `s24.out`）：`C-01 skillRow=0`；`C-02` 四类 chip 全 0；`C-03 modeSelect=0`；`C-04 .composer [role=combobox] = ["模型 · DeepSeek-V4.1 Flash"]`（计数 1）；`C-05 hero [role=combobox] = ["智能体座位 · 角色智能体 · 手动改选"]`（计数 1）；`C-06` 可写回 `activeAgentId` 的控件 0；`C-07` `+` = BUTTON 32×32 / `border-radius 999px`；`docOverflowX=0`。
- 源码级 C-08（本轮现读 `grep -c`）：`composer-agent-pick=0`、`COMPOSER_RUN_MODE_ICONS=0`、`composerModeName=0`，另 `composer-agent-clear=0`、`composer-skill-chip=0`、`composer-mode-select=0`。
- C-09 词表规模旁证：`grep -c "pluginId: 'agent-" packages/harness-agent/src/presets/index.ts` = **8**，与座位下拉的「8 预设 + 自动 + 直接生成 = 10 项」实点读数吻合。词表门禁自身读数（23:33:34 现读，随 `check:docs` 第四段）：C-09a 键集 8 == manifest 8；C-09b 词条槽 158（一级 144 + 二级 14，弱词登记 14 条）、黑名单 7 条未回表；C-09c 签字补齐 60/60 逐条可溯源独占、严格独占命中 character 9 / scene 4 / monster 7 / weapon 7 / vehicle 9 / ecommerce 12 / food 21 / furniture 24；C-09d 18 句夹具正确命中 12（一级 10 / 二级 2）、**误派 0、误回落 0**。另有 1 条「待观察（不计违规）」：「刀」挂在 agent-weapon，语料却只在 agent-food——与本轮界面读数无冲突，但会让含「刀」的句子在武器位与食品位之间摇摆，转给词表负责人判断。
- C-13 六语：`composer.agentChip.*` 孤儿键六语均 **0**；`agents.form` 仍在用（注册表 `labelKey` 指它，故非孤儿）；枚举字面作为**值**出现次数六语均 **0**，作为**键名**均为 5（键集仍相等）。
- C-18 界面文本扫描：含章节态的多状态整页文本与属性扫 `analyze`/`create`/`extract`/`minimal` → `{"analyze":0,"create":0,"extract":0,"minimal":0}`（读数 `s23.out` 第 4 段）。
- 面 8 窄口几何（1024×700）：座位 `x=759 y=479 w=105 h=24` 可见未裁切；徽章 `55×20`、右缘 987 ≤ 1024；hero 行宽 702；「+」菜单 `x=300 y=323 w=340 h=278`、`inViewport=true`、四项 =「导入章节文本 / 分析模式 / 创作模式 / 指定智能体」（解锁态，D-03 的反向腿）；把座位名注入超长串后 `text-overflow: ellipsis`、`clipped=false`、`overflowX=0`。
- 判定：**面 1 / 面 6 / 面 8 通过**。
- 证据：`shots/R1-wide-1320.png`、`shots/R2-narrow-1024.png`、`shots/R3-narrow-menu.png`、`shots/R4-narrow-longname.png`。

## 3.9 本轮缺陷与观察清单

| 编号 | 级别 | 现象（实测） | 影响判据 | 建议处置（经 Leader 转实现负责人，本轮未改码） |
| --- | --- | --- | --- | --- |
| **N1** | **P2** | `clearChapter`（「+」→「改用创作指令」）会清空资料正文（实测 341→0），但撤销条沿用同一条文案「已切到创作模式，**正文仍保留**」——词条现读 `apps/desktop/src/renderer/src/locales/zh-CN/workspace.json` 的 `composer.modeUndo.text`（六语同形，`{name}` 单参数、无条件分支）；且清空后点撤销只回形态不回正文（实测 `textLen=0`），用户按文案预期去撤销会拿到空的分析态框（提交即撞 `emptyPayloadError`「分析模式需要提供待分析的文本内容」） | C-20 ③ 的可理解性、帧 12 之外的文案一致性 | **已闭合（2026-12-08 23:5x 纠偏批，取 Leader 首选的「切档保留正文」支）**：`clearChapter` 里的 `setPrompt('')` 已删，回切只换形态与载荷字段位，正文按注册表 `carryText` 语义带进指令位，与普通切档同形 → 撤销条那句「正文仍保留」自此在所有切档路径上都成立；撤销的对称性由「切档不碰 `prompt`」结构性保证（`undoComposerMode` 仍只回形态与 `chapterLoaded`，见 C-20 ③ 原文)。词条面只动 1 条 × 6 语：`composer.addMenu.chapterOffHint` 由「清空已导入的章节文本，回到默认会话态」改为「正文保留并改按创作指令提交，回到默认会话态」（六语同批，键集不变、行数不变）；`modeUndo.text`/`chapterOff`/`chapterOffIdle` 未动。空框提交腿：清框只剩用户自己删，落 `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx` 的 `submit()` 空值闸（shake + `composerModeEmptyError` 取形态轴 `emptyErrorKey`），已有可理解拦截。复验用例：`apps/desktop/tests/renderer/workspace-view-seat-dom.test.tsx` 的「N1：资料位回切保留正文，撤销对称回到切前形态与正文（原缺陷是清空）」（挂载真 `WorkspaceView` + 真「+」菜单，注回 `setPrompt('')` 即红 `expected '' to be '第一章 暮色下的废弃工厂，看台空无一人'`，已实测反证）、`composer-mode-menu-dom.test.tsx` 的「N1 第三腿：空框回车被分析态空值文案拦下，不发起运行」、`composer-plan-toggle.test.tsx` 两条菜单说明分档用例 |
| **N2** | **P3** | C-05 的算术在**未命中态**不闭合：净态/命中态 hero 行 `[role=combobox]` = 1（只有座位），但 miss 态座位 + `composer-tool-slot`（出图工具 · 文生图）= **2**（实测 `heroTestids=["agent-seat","composer-tool-slot"]`，`allCombobox` 3 项）。工具位的出现条件是 `showToolSlot = !presetId`，即「未分派的新会话」天然会多一枚 | C-05（新会话期 = 1） | 与上轮 D-06 同源，仍在。请在判据里把「新会话期 hero combobox」写成「座位位 = 1，工具位按 `!presetId` 另计」，或给工具位摘掉 `role=combobox`；否则下批复跑会再现口径分歧。**已闭合（2026-12-08 23:5x 纠偏批，判据侧改文，未动码）**：帧 12 的 C-05 就地改写为**两位分计**——座位位「未锁 = 1、会话中锁定 = 0 且 `agent-seat-locked` = 1」，工具位（`seat.showToolSlot`，`resolveAgentSeat` 里 manual / locked 两支取 `!presetId`、同分待定与未命中兜底为真）「未命中 / 同分待定 = 1、命中或手选 = 0、空框 = 0」，并明写「合并总数不再写死『= 1』——实测读数为未命中新会话期 2、命中或手选 1、会话中锁定且已命中 0」；改写落点 `docs/design-preview/1094-会话输入区交互重构-设计预览.html` 帧 12 判据表 C-05 那一行，**行数零位移**（仍 1087 行）。工具位保持 `role=combobox` 不动（与模型位同款 `UiSelect`，摘 ARIA 形状是倒退）。上轮 D-06 与本条同源，随本条一并销账：历史段 §2.x 的 D-06 原文不回改，读到本行即为终态口径 |
| **N3** | **P3（方法学，非产品缺陷）** | 逐预设扫形态时**复用同一页面**会让上一枚的占位符读数残留，一度把商品域文案读成「电商」组（探针 `s25.out` 的伪影）。加 reload-per-preset 并先量几何（8 项全在视口内、无裁切）后，8/8 落位正确 | 无（已自纠，未据此报缺陷） | 后续批次的 sweep 类探针请默认 reload-per-case；本条登记是为防止有人拿 `s25.out` 旧读数当结论 |
| **N4** | **P3（环境口径）** | Electron 45 的 CDP 端口不暴露 `Browser` 域；视口只能靠 `Emulation.setDeviceMetricsOverride`。默认 Node 现读 v24.21.0（任务书写 24.22.1），仍满足 AGENTS.md 的 `>=24.16.0` | 无 | 已写进 §3.0 方法偏离段，供复跑者照抄 |
| **N5** | **登记（非本轮引入）** | 本文件相对 HEAD 的 `git diff --numstat` = **170 18**（写本段前实测）：第一条 hunk 为 `@@ -0,0 +1,152 @@`（第 1 轮段，纯追加零删除），其余 **16 条 hunk 共 18 行落在 1091/1090 历史段做原地改写**（含把 1091 段标题行换掉的那一条）。这些改写与追加非本轮验收所为，本轮未追改、也未复核其内容 | 文档一致性 | 「零删除」只能限定于**本轮**：本轮段落是纯头部插入；文件整体的 −18 行属并发编辑，请文档负责人按各自批次认领 |

## 3.10 门禁与回归读数（现读实况，带时间戳）

以下都是**我自己跑的退出码**，不沿用任何他方结论。本仓文档正被多批并发编辑，`check:docs`/`check:ai` 的读数因此是**分钟级时敏**的——请以「谁在何时读到什么」而非「门禁永久绿」来引用本段。

| 命令 | 读数 | 时刻（+08） |
| --- | --- | --- |
| `npm run check:docs` | 写本段**前**：**EXIT 0**（三次复跑一致，最近一次 23:18 前后）；写本段**后**先红后绿，逐条时刻见下方「写本段之后的复跑」 | 23:1x → 23:31 |
| `npm run check:ai` | **EXIT 0** | 23:18:05 |
| `npx tsc --noEmit -p tsconfig.web.json`（apps/desktop） | **EXIT 0** | 本轮 |
| 桌面全量 vitest | **EXIT 0**，`Test Files 103 passed`、`Tests 855 passed` | 本轮（含 `workspace-view-seat-dom.test.tsx` 3 条、`composer-mode-menu-dom.test.tsx` 的 D-03 用例）。**23:50 纠偏批复跑：EXIT 0，`Test Files 103`、`Tests 857`（+2 = N1 挂载态用例与 N1 空框拦截腿）；`npm run typecheck -w @soforge/desktop` 双工程同批 EXIT 0** |
| `npm run build -w @soforge/desktop` | 第 1 轮 EXIT 0；本轮**未重建**，改用新鲜度证据（`out/` mtime 21:55:33/21:55:38 + `find … -newermt 23:00` = 0） | — ；**23:53 纠偏批已重建：EXIT 0，`out/main/index.js` mtime 23:53:06、`out/renderer/index.html` 23:53:10，1805 modules；渲染层改过，9333 那个实例要重载窗口（产物文件名带哈希）才吃到新文案与新回切行为，主进程未改但建议一并重启** |
| 工作树规模 | `git status --porcelain` = **294** 条；`apps/desktop/src` + `apps/desktop/tests` = **74** 条 | 写本段前 |

并发读数分歧登记（照实写，不裁决谁对）：本轮期间有反馈称 `check:ai` 一度 EXIT 1（红 5 条，指向当批新写文档的 basename 引用），并称随后已补齐。**我这边 23:18:05 现读为 EXIT 0**，此后未再复红；同理，「预览页文件名变更导致三处引用悬空」这条转述我**未采信也未写入结论**——我实测目录里现在只有一个预览文件 `docs/design-preview/1094-会话输入区交互重构-设计预览.html`（未跟踪态），且本文件的历史段对它**没有任何 `路径:行` 引用**（`grep -n "design-preview/109" docs/test-report.md` 现读 0 命中），门禁也因此不受影响。

### 写本段之后的复跑（这段是本轮自己的责任面，照实登记）

| 时刻（+08） | 命令 | 读数 | 说明 |
| --- | --- | --- | --- |
| 23:31:27 | `npm run check:docs` | **EXIT 1**，红 **1** 项 | 靶点是我刚写的本段 §3.2 末条：把上轮锚按「裸 basename + 963 行」的形式抄了一遍，被第二段判成「路径只写 basename」。**本轮写入自己把门禁按红了一次**，不是我接手时的状态 |
| 23:31:53 | `npm run check:docs` | **EXIT 0** | 改成不带行号的叙述后复绿（简写锚 0 条、死路径 65 条全部逐条点名豁免） |
| 23:32:20 | `npm run check:docs` | **EXIT 1**，红 **1** 项 | 第二次复红同样是自伤：我在下面这张登记表里**原样引了那个违规串**，引用本身又成了简写锚。教训是「登记违规写法时不能把违规形态抄进正文」 |
| 23:32:37 | `npm run check:docs` | **EXIT 0**（终态） | 共 2051 条引用、强断言 932 / 弱断言 708（43.2%，上限 45%）、豁免 346 条 |
| 23:31:58 | `npm run check:ai` | **EXIT 0** | 3 个包内检查入口 + 8 份 `AGENT.md` + 内置技能 + 分辨率词表全过 |
| 23:32:37 / 23:33:12 复确认 | `git diff --numstat -- docs/test-report.md` | **385 18**（末次校正） | 首条 hunk `@@ -0,0 +1,367 @@` = 我两轮段落全为头部纯插入（**本轮零删除**，18 行删除仍只落在 1091/1090 历史段的并发改写，见 §3.9-N5）；文件现 779 行，我的新段占 1–215 行，第 1 轮段完整下移到 216 行起；23:33:12 双门禁复跑 **check:docs 0 / check:ai 0** |

## 3.11 B 档未覆盖（原因 + 用户需做的确切动作）

四面全部标注 **未覆盖，原因：需用户手工登录**（凭据路径不存在，且按要求不用读码降级充数）。**测试实例我特意没关**：pid 48576、端口 9333、仓外隔离档案 `sf-accept-1094/userdata` 仍在跑，你可以就地登录后让我接着补面；不需要时 `taskkill /PID 48576 /F` 即可，档案目录在仓外、删不删都不影响仓库。

1. **面 4 提交载荷腿**：`agents:run` 的入参形状与「未命中态 0 次 `agents:run`」（C-10、C-11，以及「改选 preset 不把短指令当章节文本发出」的护栏）。
2. **面 5 默认会话模式四层链**（C-19 四条）：`session > workspace > builtin > registry-first`；含「恢复内置」应**删键**而非写 `null`，以及跨工作区隔离需两枚真实工作区。
3. **面 7 B1 在途回归**：运行中改选/重敲 Enter 不得把失败或未发生的运行记进会话来源账。
4. **面 2 / 面 3 的「会话中」腿**：首条消息落库后的 `agent-seat-locked` 只读标签、来源徽标两型，以及锁态下「+」菜单里「指定智能体」确被移除（D-03 锁态腿，C-05 第二条）。

用户动作清单（做完任意一条我就能补对应面，我会复用现起的 9333 实例与仓外档案）：

| # | 到哪儿 | 做什么 | 我随后测什么 |
| --- | --- | --- | --- |
| 1 | 侧栏账号区 →「登录」→「账号密码登录」（我已把探针走到该表单，见 `shots/W2-password-form.png`，字段是 `#signinEmail` / `#signinPassword`，我**没有输入任何值**、**没有点二维码登录**） | 输入凭据并登录成功 | 登录态确认后 2–6 全部解锁 |
| 2 | 登录后回主界面 | 确认会员态可用（否则提交会在 `startAgentFromComposer` 的成员闸处停住，我会照实写「会员态不足」） | C-10/C-11 是否可达 |
| 3 | 左栏「添加工作区」 | 挂**两枚**真实工作区目录 | 跨工作区默认值隔离 |
| 4 | 设置 → 智能体 →「默认会话模式」节 | 改一档 → 回工作台 → 点「+ 新会话」→ 看座位来源徽标与 hero 徽章是否该档；再点「恢复内置」 | C-19 ①②③④ + 「恢复内置」是否真删键（我只读键名，不写值） |
| 5 | 第一枚工作区的新会话 | 发一条消息让会话真正开始（触发锁定），必要时再按一次 Enter 造在途 | `agent-seat-locked`、来源徽标两型、D-03 锁态腿、面 7 B1 刷新后投影 |
| 6 | （可选）任一智能体运行失败的场景 | 让失败运行发生一次 | 失败运行不记账（B1） |

## 3.12 回填 `docs/test-evidence/` 的截图清单（34 张，2026-12-08 23:5x 纠偏批已全部落库）

命名沿用历史约定（`<需求号>-<批次码>-<序号>-<slug>.png`，如既有的 1090-I07d-01-loggedout-workspace.png）。**2026-12-08 23:5x 纠偏批已按本表逐行落库**：34 张全部按「建议回填名」写入 `docs/test-evidence/`（`ls -1 docs/test-evidence/1095-*` 现读 34），字节与源文件相同，登记表里的文件名即仓内真实名，复跑者直接按 `docs/test-evidence/1095-c20-10-chapter-off-claims-kept.png` 这种带目录前缀的路径读。入库前抽查 4 张（`docs/test-evidence/1095-b-02-signin-empty-form.png`、`1095-c20-01-file-import-341.png`、`1095-a1-03-seat-list-geometry.png`、`1095-c14-04-narrow-longname.png`）：全部是**未登录净态**（侧栏「登录」在位、左栏 `NO WORKSPACE`、无真实工作区路径），登录表单停在空占位 `you@example.com`，框内正文是验收自拟夹具且自带「本段为验收自拟夹具，非项目正文」标注，超长名那枚也是自拟串——**无凭据、无真实会话正文、无用户数据**。**两处口径纠正**：① 本表源目录是仓外 `sf-accept-1094/shots/`（34 张，逐名对上），任务转述里给的 `sf-verify-1094/` 是**第 1 轮**那批（36 张、另一套命名 `00-boot.png`/`A1-plus-menu-1320.png`…），两者不是同一批，本批未从那批取图；② 表中 `1095-a1-01-sweep-harness-artifact.png` 原标「可不入库」，仍按 34 张齐数入库，仅作方法留痕。`1095-c20-10-*`／`1095-c20-11-*` 两张记的是 **N1 改前实况**（清空后仍播报「正文仍保留」、撤销后正文不回），纠偏后不复现，保留为缺陷证据不回改。源文件位于仓外 `sf-accept-1094/shots/`。

| 建议回填名 | 源文件 | 证明什么 |
| --- | --- | --- |
| 1095-d01-01-welcome-firstframe-seat.png | M0-clean-firstframe.png | D-01 净态首帧：`seat=1 / locked=0` |
| 1095-d01-02-seat-dropdown-10opts.png | M1-seat-open.png | 座位下拉 10 项（自动 + 8 预设 + 直接生成） |
| 1095-d01-03-seat-manual-pick.png | M2-seat-picked.png | 手动改选态：徽标「手动改选」+ 固定投影行 |
| 1095-route-00-net-no-projection.png | N0-net-auto.png | 空输入 `auto` 态不显投影（设计如此） |
| 1095-route-01-hit-tier1-4words.png | N-hit-tier1.png | 一级命中 + 命中词暴露（女性角色 / 定妆图） |
| 1095-route-02-hit-tier1-single.png | N-hit-single.png | 单词命中（定妆图）tier 1 |
| 1095-route-03-weak-tier2.png | N-weak-tier2.png | 二级弱线索措辞（区别于命中词） |
| 1095-route-04-ambiguous-candidates.png | N-tie.png | 同分候选两枚按钮、无命中词 |
| 1095-route-05-miss-direct.png | N-miss.png | 未命中 → 直接生成 + 出图工具位回归（N2 证据） |
| 1095-d02-01-undo-bar-direction.png | P1-analyze-undo-bar.png | D-02 播报方向 = 切后档 |
| 1095-d02-02-after-undo.png | P2-after-undo.png | 撤销回原档、条退场 |
| 1095-menu-03-imported-chapter.png | P3-after-import-chapter.png | 导入后形态/载荷字段随态 |
| 1095-menu-04-import-modal.png | P4-import-modal.png | 导入面（粘贴或上传） |
| 1095-c20-01-file-import-341.png | Q1-after-chapter-import.png | 真实喂文件后 `textLen=341` |
| 1095-c20-02-sticky-after-pick.png | Q2-chapter-plus-agent.png | C-20 ① 座位动作不改形态 |
| 1095-c20-03-chapter-off.png | Q3-chapter-off.png | 对称回切只清正文不改座位归属 |
| 1095-c14-01-wide-1320.png | R1-wide-1320.png | C-14 宽口实点 |
| 1095-c14-02-narrow-1024.png | R2-narrow-1024.png | C-14 窄口实点 |
| 1095-c14-03-narrow-add-menu.png | R3-narrow-menu.png | 窄口「+」菜单 340×278 全在视口、含 4 项 |
| 1095-c14-04-narrow-longname.png | R4-narrow-longname.png | 长名 ellipsis、无横向溢出 |
| 1095-a1-01-sweep-harness-artifact.png | S1-a1-sweep.png | **可不入库**（N3 伪影轮，仅方法留痕） |
| 1095-a1-02-placeholder-per-preset.png | T1-placeholder-check.png | 占位符随预设分域 |
| 1095-a1-03-seat-list-geometry.png | U1-seat-list-geometry.png | 8 项列表几何（排除滚动裁切解释） |
| 1095-a1-04-sweep-reload-per-preset.png | V1-a1-sweep2.png | A1 有效轮：8/8 可达分析态 |
| 1095-b-01-login-entry.png | W1-login-entry.png | B 档阻塞点：登录入口 |
| 1095-b-02-signin-empty-form.png | W2-password-form.png | 停在空表单、未输入凭据 |
| 1095-c20-04-create-to-analyze.png | X1-c20-carry.png | 正文带入资料态 |
| 1095-c20-05-undo-restore.png | X2-c20-undo.png | C-20 ③ 撤销回原形态与原载荷 |
| 1095-c20-06-repick-keeps-both.png | X3-c20-repick.png | 改选另一预设不串正文与形态 |
| 1095-c20-07-analyze-holds-material.png | Y1-analyze-carry.png | 资料态正文仍在 |
| 1095-c20-08-analyze-to-create-no-clear.png | Y2-analyze-to-create.png | **C-20 ② 关键腿**：普通切形态不清空、无确认弹窗 |
| 1095-c20-09-undo-back-analyze.png | Y3-undo-back-analyze.png | 撤销回资料态且正文仍在 |
| 1095-c20-10-chapter-off-claims-kept.png | Y4-chapter-off.png | **N1 证据**：清空后仍播报「正文仍保留」 |
| 1095-c20-11-undo-after-clear-empty.png | Y5-chapter-off-undo.png | **N1 证据**：撤销回分析态但正文为空 |

---

# 1094 测试验收报告 · 会话输入区重构（座位两态 / 自动分派 / 会话态轴 / 默认值链）

- 验收人：测试验收（Forge 阶段）
- 日期：2026-12-08（实测时段 19:45–20:41 +08:00，取自探针与截图 mtime；34 张 PNG 落在 19:45:36–20:30:59，末段计数与快照复跑至 20:41）
- 被测版本：`HEAD = 09b7f8c`（`main`）+ 工作树 287 项未提交改动（1094 落码在工作树，未 commit）。构建：`npm run build -w @soforge/desktop` **EXIT 0**（含 typecheck）。**本轮未修改任何被验收源码、未 `git add`/commit/push**；本轮写入的既有文件只有本报告（在本文件头部插入，下方 1091/1090 段逐字未动、零行位位移——除整体下移）。
- 环境：Windows 11 10.0.26300 / x64 / Git Bash / **Node v24.21.0**（任务书写的是 v24.22.1，实测默认 PATH 为 24.21.0，仍满足 AGENTS.md 的 `>=24.16.0`）/ Electron 45.4.1。

## 0. 实点载体与隔离（先说清是什么，不是什么）

| 项 | 实况 |
| --- | --- |
| 载体 | **真实 Electron 桌面产品入口**：`apps/desktop/out` 产物，`spawn(electron, ['--user-data-dir=<仓外临时目录>', '--remote-debugging-port=9333', '--remote-debugging-address=127.0.0.1', '.'])`，主进程日志确认加载 `app://spaceforge/index.html` |
| 交互方式 | CDP `Input.dispatchMouseEvent` 真实鼠标（moved/Pressed/Released）+ `Input.insertText`/原生 setter 驱动的 `input` 事件，**不是** `el.click()` 脚本点击；每步回读 DOM 断言 |
| 视口 | CDP `Emulation.setDeviceMetricsOverride` 锁定 **1320×860** 与 **1024×700**，两视口分别复测。方法偏离已实测说明：Electron 45 调试端口不暴露 `Browser` 域（`Browser.getWindowForTarget` 返回 `wasn't found`），无法按 OS 窗口 bounds 驱动；本屏响应式全走 CSS 媒体查询（`workspace.css` 的 1180/980/760 断点），故布局视口覆盖对断点判定等价 |
| 用户数据隔离 | **显式 `--user-data-dir`**（任务书口径）。实测校验：`%APPDATA%\SoForge Harness` 最新 mtime 仍是 02:08:34Z，`find -newermt "-70 minutes"` 为空 → 真实档案零写入。**顺带纠一条旧口径**：仅改 `APPDATA`/`LOCALAPPDATA`（1091 段用的 env 法）在 Windows 上不足以隔离主进程 userData，后续批次请统一带 `--user-data-dir` |
| 证据目录 | 按任务书「截图与读数写入仓外临时目录」：`C:/Users/jsong/AppData/Local/Temp/sf-verify-1094/`（探针脚本 `s00`–`s14`、`shots/*.png` 34 张、`userdata/`）。**本轮未向仓内 `docs/test-evidence/` 落图**；如需证据入库，请由 Leader 拍一次口径（历史 1090/1091 是入库的） |
| 禁区 | 未读、未写、未转录任何凭据与会话正文；探针只输入自拟短指令（如「帮我整理这一章的节奏」），不落仓 |
| 不是 | 不是 `dev:desktop:web` 纯 renderer 预览、不是 Qoder in-app browser、不是设计稿静态页 |

## 1. 总判定：**不通过**

一条 P0 直接把帧 5/6/7 的座位两态与帧 10 的四态分派打在了「新会话期即锁死」的位置上：净态实测 `agent-seat=0 / agent-seat-locked=1 / composer-routing=null`，且**与输入内容无关**（空输入与 L1 命中指令两次快照读数逐字段相同）。验收面 2 前半与面 3 在真实界面结构上不可达；面 5、面 7 被登录/成员/工作区三重门挡住，本轮只能给出代码与单测佐证，明确标注为非实点。

| 验收面 | 判定 | 一句依据 |
| --- | --- | --- |
| 1 两枚控件退场 + combobox 计数 | **通过** | `.composer` 内 skill-row/四枚 chip 类/`composer-mode-select` 全 0，combobox=1 且正是模型位 |
| 2 座位两态（可选期 / 锁定后只读） | **不通过** | 新会话期座位已锁（P0）；锁定后半为 blocked，无法造出真实会话 |
| 3 四态自动分派投影 | **不通过** | 连带 P0：`composer-routing` 渲染条件含 `!seatLocked`，锁死即四态整块不显 |
| 4 表单粘性（+→导入章节文本 / 回切） | **不通过（部分）** | 切档与回切在真实界面可点且不回退默认，但撤销条文案方向错（P1）；「不把短指令当章节文本发」的护栏无真实提交不可证 |
| 5 默认会话模式配置链 | **未覆盖** | 设置面板该节仅在有真实工作区+登录态下渲染；隔离档案里 `agentRunContext` 命名空间 0 命中 |
| 6 UI 无内部枚举字面量 | **通过** | 六语 × 每状态 DOM 全文扫 `analyze`/`create`/`extract`/`minimal`，命中 0 |
| 7 B1 回归（失败运行不记账） | **未覆盖** | 无法发起真实运行；只能给出源码路径与既有单测，非实点 |
| 8 窄口 1024×700 | **通过** | 座位读数不隐藏、`+` 菜单可达、长名截断不破版、无横向溢出 |

## 2. 逐条验收（目标 / 实点动作 / 实测读数 / 判定 / 证据）

### 2.1 面 1 — 两枚控件退场与 combobox 计数（C-01…C-04、C-07）

- 目标：`.composer` 内 `composer-skill-row`=0、四枚 chip 类=0、`composer-mode-select`=0、`[role=combobox]`=1；`+` 为 32×32 圆形单钮。
- 实点动作：净态（`location.reload()` 后等首屏就绪）整页快照；选择器作用域显式分 `.composer` 与 `.composer-hero-end` 两段；再输入一条 L1 命中指令复测。
- 实测读数：文档内 `.composer` 实例数 **1**（可见，宽 990）；空输入与有文本两次读数逐字段一致 —
  `C-01 skillRow=0`；`C-02 chips=[agent 0, mode 0, skill 0, form 0]`；`C-03 modeSelect=0`；
  `C-04 combobox=['模型 · DeepSeek-V4.1 Flash']`（计数 1，且落在模型位）；
  `C-07 add = BUTTON 32×32 / border-radius 999px / aria-label="添加内容或指令"`。
- 判定：**通过**。✨角色智能体× 与 👁分析模式▾ 两枚控件在真实界面确已消失，`+` 独立成圆形钮。
- 证据：`shots/L0-clean-net.png`、`shots/L1-clean-l1text.png`、`shots/A1-plus-menu-1320.png`；探针 `s14-authoritative.mjs`、`s02-counts.mjs`。

### 2.2 面 2 — 座位两态（C-05、C-06）

- 目标：新会话期座位可选、默认「自动（按需求）」；首条消息后只读标签 + 来源徽标；且任何状态都不存在可写回 `activeAgentId` 的控件。
- 实点动作：净态读 `[data-testid="agent-seat"]` / `agent-seat-locked` / `composer-seat-badge`；点 `.composer-add` → 「指定智能体」再读；1320×860 与 1024×700 各一遍。
- 实测读数：`agent-seat=0`、`agent-seat-locked=1`（图标 `#i-lock`，文本「直接生成（不归属智能体）」）、徽标「未分派」、`heroTestids=["composer-seat-label","composer-tool-slot"]`；**空输入与输入命中指令两次读数相同**。可写回控件计数 **0**（C-06 达成——但成因为「根本没渲染」）。点「指定智能体」后：菜单关闭、焦点仍在 `BUTTON.composer-add`、无下拉/无浮层/无 toast。
- 判定：**不通过**（新会话期不可选，帧 5 的可选下拉与默认「自动（按需求）」在真实界面从未出现）；锁定后的**来源徽标口径**（自动命中 / 手动改选 两型）**未覆盖**（造不出真实会话）。
- 根因（定位到行）：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:963`
  `const seatLocked = messages.some((item) => item.kind === 'user') || agentRunStarting === activeSessionId`
  —— 新会话尚未建会话时 `agentRunStarting` 与 `activeSessionId` **同为 `null`**，右侧析取式恒真，欢迎页从一开始就锁座；`apps/desktop/src/renderer/src/workspace/agentRouting.ts:367` 的锁定分支随即停止读输入框并把 `state` 压成 `presetId ? 'hit' : 'miss'`，`apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1015` 的投影行渲染条件 `!seatLocked && seat.state !== 'auto'` 因此整块不显。
- 证据：`shots/J1-pick-agent-when-locked.png`、`shots/J2-pick-agent-locked.png`、`shots/L0-clean-net.png`；探针 `s11-pickagent.mjs`、`s11b.mjs`、`s14-authoritative.mjs`。

### 2.3 面 3 — 四态自动分派投影（帧 10）

- 目标：L1 命中显命中词、未命中显纯生成、并列显「待定」、L2 弱线索显「弱线索 · <词> · 改用其他智能体」。
- 实点动作：输入「帮我整理这一章的节奏」（L1）、「给这张图换一套金属材质」（未命中）、以及并列/弱线索构造词，逐次读 `[data-testid="composer-routing"]` 的文本与 `data-tier`。
- 实测读数：四组输入全部 `composer-routing = null`（元素不存在）、`badge = 未分派`、座位文本不变。B 组四张截图里可见的是**锁座标签**，不是四态投影。
- 判定：**不通过**（连带面 2 的 P0；四态在真实界面结构性不可达）。附带发现：C-08 要求 `WorkspaceComposer.tsx` 内 `composerModeName` 计数为 0，实测仍在使用（`:20` 引入、`:1091` 渲染），属计数类判据未清。
- 证据：`shots/B-hit-l1.png`、`shots/B-miss.png`、`shots/B-tie.png`、`shots/B-weak-l2.png`；探针 `s03-dispatch.mjs`。

### 2.4 面 4 — 表单粘性与对称回切

- 目标：`+ → 导入章节文本` 后切到分析态并保持；对称回切回默认态；改选其他 preset 不得把短指令当章节文本发出；无章节时给出「本轮不跑章节提取步」的明示。
- 实点动作：点 `.composer-add` → 菜单项 `<b>导入章节文本</b>`（`data-composer-add="chapter"`，矩形中心约 x≈850 / y≈388）；再经「会话态」组点 `data-composer-mode="analyze"` / `"create"` 往返；读占位符、菜单当前项、撤销条。
- 实测读数：
  - 明示项**达成**：无章节载荷时菜单出现「改用创作指令 / 框里没有章节文本，本轮不跑章节提取步」（`chapterOffIdle` 文案按 `holdsPayload` 出现）。
  - 会话态轴**确在切档**：`aria-current` 随点击在 分析模式 ↔ 创作模式 间移动，两次快照可复现。
  - 但净态下切档**只有菜单自身响应**：`composer-seat-label` 文本、徽标、投影行、textarea 占位符四项在 `create → analyze → create` 往返前后逐字不变；带智能体的形态下占位符才随模式改写（早前非净态复测可见），而该路径在本环境不可达。
  - **P1 文案方向错**：点「分析模式」之后撤销条显示 `已切到创作模式，正文仍保留`。链路：`apps/desktop/src/renderer/src/workspace/composerModes.ts:322` 的 `undo: { mode: current }`（原记 305，2026-12-08 复锚） 存的是**上一档**，`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:560` 原样 `armModeUndo(plan.undo)`，`apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1091` 把它喂给语义为「已切到<新档>」的模板。撤销条本身按 `MODE_UNDO_TTL_MS = 6000`（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:528`）自动消失（C-14 的自动消失腿实测通过）。
  - 「改选 preset 不把短指令当章节文本发出」与导入载荷的端到端粘性：需真实提交，**未覆盖**。
- 判定：**不通过（部分）**——明示与轴切换在真实界面成立；撤销条文案不通过；粘性端到端未覆盖。
- 证据：`shots/H1-after-analyze.png`、`shots/H2-menu-in-analyze.png`、`shots/H3-after-back-to-create.png`、`shots/H4-after-undo.png`、`shots/K1-fresh-analyze.png`、`shots/K3-fresh-back-create.png`；探针 `s09-mode-switch.mjs`、`s12-modeaxis.mjs`、`s13-fresh.mjs`。

### 2.5 面 5 — 默认会话模式的四层链（C-19）

- 目标：设置里可配默认会话模式、只作用新会话、「恢复内置」是删键（读 prefs 确认不留 `null`）、按工作区隔离、既有会话记忆优先于工作区默认。
- 实点动作：设置 → 智能体面板找「默认会话模式」节；点 `settings-default-mode-reset`；尝试造第二条会话验隔离。
- 实测读数：该节的渲染前提是 `{defaultLayer?.workspaceId && defaultMode && ...}`（`apps/desktop/src/renderer/src/components/settings/SettingsAgentsPanel.tsx:193`），而本环境无登录态、无真实工作区：发送落到模态「尚未登录 登录后才能开始生成；未登录时输入的内容不会被保存。」，`+ 添加工作区` 落到 toast「请先在左侧添加工作区；会话与产出都会保存到该目录」；`F1` 复测「新建会话」后仍是欢迎态（会话在首次提交时才建，`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1805` 附近）。隔离档案 `userdata/Local Storage/leveldb` 全扫 `spaceforge.agentRunContext` **0 命中**（只有一条 `spaceforge.workspace.comfyEndpoint`）→ 写入路径从未在真实界面触发，「恢复内置=删键」也无从读回。
- 判定：**未覆盖（阻塞）**。仅代码与单测佐证：`agent-context-prefs.ts` 的 `writeWorkspaceDefaultMode(ws, null)` 走 `writePluginValue(..., undefined)`（删键语义）、`resolveEffectiveMode` 的 session > workspace > builtin > registry-first 四层降序；`defaultableComposerModes()` 供选项源。**这些不是实点。**
- 证据：`shots/D1-settings-open.png`、`shots/D2-settings-agents.png`、`shots/C1-login-gate-on-send.png`、`shots/C2-login-gate-on-add-workspace.png`、`shots/F1-after-new-session.png`；探针 `s05-settings.mjs`、`s07-newsess.mjs`。

### 2.6 面 6 — UI 零内部枚举字面量（C-13、C-18）

- 目标：界面不出现 `analyze`/`create`/`extract`/`minimal` 等内部枚举。
- 实点动作：净态、锁座态、`+` 菜单展开、分析态往返、窄口共 5 组状态下扫 `document.body.innerText`；六语（zh-CN / zh-TW / en / ja / ko / de 各 `workspace.json`）扫词条值。
- 实测读数：DOM 命中 **0**；六语词条命中 **0**；键名层面的枚举仅作 key 存在，不外泄。
- 判定：**通过**。
- 证据：`shots/G1-1024-base.png`、`shots/G2-1024-plus-menu.png`、`shots/E4-wide-1320.png`；探针 `s02-counts.mjs`、`s06-narrow.mjs`。

### 2.7 面 7 — B1 回归（运行中再按 Enter 不得钉死未成功采用的 presetId）

- 目标：真实/构造失败运行后刷新，徽标与投影自洽；失败不留假账。
- 实点动作：尝试触发运行 → 登录闸；尝试以不存在 preset / 断链模型强制失败。
- 实测读数：`startAgentFromComposer`（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:635` 起）依次要过 `authStore.get().session` → `memberActiveRef.current` → `activeWorkspace()`，本环境第一条即为假 → 直接 `onLoginRequired()`，发送被闸在 `readSkill` 之前；后端为远端 `https://spaceforge.krado.cn`，无可用凭据且任务书禁止动用凭据；本机亦无 ComfyUI/模型。故**连「发起一次会失败的运行」都不可达**，未覆盖到的层是 `startAgentFromComposer` 之后的派发与投影落库。
- 判定：**未覆盖（阻塞）**。非实点佐证：`tests/renderer/minimal-mode-gate.test.ts:531-537` 断言 catch 块零副作用，全套 101 files / 840 tests 通过；风险点在于 `:562` 用源码字符串断言把当前锁座表达式 `agentRunStarting === activeSessionId` **写死**，等于把 D-01 锁进回归网——修 D-01 时这条必改，且修完需要挂载级（mount）用例守住，而不是继续守字符串。
- 证据：`shots/C1-login-gate-on-send.png`；`electron.log`（桥接就绪、无会话）。

### 2.8 面 8 — 窄口 1024×700

- 目标：hero 收起行为、座位不被藏、`+` 可达、长智能体名不破版。
- 实点动作：`Emulation.setDeviceMetricsOverride` 置 1024×700，读矩形可见性与 `document.documentElement.scrollWidth`；菜单展开态与长名态各拍一张。
- 实测读数：`.composer` 宽 990 可见；`+` 钮中心实测（约 x≈850 / y≈388）命中且菜单在视口内；座位锁定标签可见、`aria-label` 仍携「智能体座位 · 当前值 · 来源」全量语义（徽标降级为 title，不丢语义）；长智能体名以省略号截断，`docOverflowX=0`；1320×860 同项复测一致。
- 判定：**通过**。
- 证据：`shots/E1-narrow-1024.png`、`shots/E2-narrow-plus-menu.png`、`shots/E3-narrow-long-name.png`、`shots/G1-1024-base.png`、`shots/G3-1024-long-name.png`、`shots/E4-wide-1320.png`；探针 `s06-narrow.mjs`、`s08-viewport-mode.mjs`。

## 3. 门禁与测试复算（实际退出码）

| 命令 | 退出码 | 输出要点 |
| --- | --- | --- |
| `npm run build -w @soforge/desktop` | **0** | 主/preload/renderer 三段产物齐，typecheck 过 |
| 桌面测试套件（vitest，`apps/desktop`） | **0** | `Test Files 101 passed`，`Tests 840 passed` |
| 五件套门禁 `check:gate`（五件合一） | **0** | — |
| `npm run check:docs` | **0** | 四段全绿；**注意：任务书引用的帧 12 里 18:33 那次「27 项红」现已不复现，现值 EXIT 0** |
| `check:pkg-boundaries` / `check:agent-keywords` / 契约快照 | **0** | 无漂移 |

## 4. 缺陷清单（按严重度，回实现批）

| 编号 | 严重度 | 现象与定位 | 判据 | 建议修法（不改代码，仅提口径） |
| --- | --- | --- | --- | --- |
| D-01 | **P0** | 新会话期座位即锁死，帧 5 可选下拉与默认「自动（按需求）」永不出现，四态投影整块不显，且「指定智能体」变死钮。`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:963` 两操作数同 `null` 相等于真 | C-05、C-06 的达成条件、面 2/3 | 右腿加空值守卫（如 `activeSessionId !== null && agentRunStarting === activeSessionId`）；同时改 `apps/desktop/tests/renderer/minimal-mode-gate.test.ts:562`，把字符串断言换成挂载级断言 |
| D-02 | **P1** | 撤销条把「上一档」写进「已切到<新档>」模板：切到分析模式却播报「已切到创作模式」。`apps/desktop/src/renderer/src/workspace/composerModes.ts:305` → `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:560` → `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1091` | 帧 16 的粘性回退语义 | 要么模板喂新档名（把 `plan.mode` 一并 arm），要么文案改「可切回 X」 |
| D-03 | **P2** | 锁态下「+ → 指定智能体」提示「跳到上方座位改选归属」，但座位不存在，点击零反馈（焦点仍在 `+`） | 可用性 | 锁态隐藏或禁用该项（`seatLocked` 已在 props 里） |
| D-04 | **P2** | 净态（无智能体）下「会话态」切档只改菜单 `aria-current`，占位符/座位读数/投影零变化；可观察反馈全压在不可达路径上 | 帧 17 Q-17=B 的可用性意图 | 明确无归属会话切档应改什么，至少让占位符随轴改写 |
| D-05 | **P2** | C-08 计数未清：`composerModeName` 仍在 `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:20/:1091` 使用 | C-08 | 与帧 12 对齐：要么按判据退场，要么把判据改写为允许该引用 |
| D-06 | **P3** | 判据算术待明确：C-05 数 hero 行 `[role=combobox]`，而工具位（`出图工具 · 文生图`）也落在 `.composer-hero-end` 且净态计数为 1——未分派会话的 hero 计数永远不为 0 | C-05 | 判据补一句「工具位不计」或改用 `agent-seat` 专用 testid 计数 |
| D-07 | **P3** | 回归网自身有盲区：无任何用例挂载 `WorkspaceView`，D-01 这类跨组件布尔塌陷测不到 | 仓规「类型检查通过不等于功能正确」 | 加一条 welcome 态 mount 用例，断言 `agent-seat` 存在且 `agent-seat-locked` 不存在 |

## 5. 本轮没能覆盖的面（需要环境或授权才能补）

1. **面 5 全链**、**面 7 B1 真实/失败运行**、**面 2 锁定后的来源徽标**、**面 3 四态投影**、**面 4 的端到端载荷（改选 preset 不把短指令当章节文本发出）**——共同前置：可用登录态 + 至少两枚真实工作区。请由 Leader 决定：提供测试凭据、或提供可注入的假 auth/会员桩（仓内已有 `onLoginRequired` 与 `memberActiveRef` 的可测面），否则这几面在验收上永远只能停在「单测 + 读码」。
2. **旧版本应用的 prefs 读回**（升级兼容）：需第二份历史档案，本轮未做。
3. 六语**界面复算**只覆盖 zh-CN（其余五语为词条静态扫描，未逐语实点）。

## 6. 与任务书 / 设计稿的口径差异（取证优先，逐条已复算）

| 出处 | 写的 | 实测 |
| --- | --- | --- |
| 任务书 | Node v24.22.1 | 默认 PATH 为 **v24.21.0**（满足 `>=24.16.0`，桌面测试可跑） |
| 任务书 | 帧 12 判据 C-01…C-16 | 预览页帧 12 实为 **C-01…C-20**，本报告按 C-20 全量走 |
| 任务书 | 帧 12 记 `check-doc-refs` 27 项红 | 现值 **EXIT 0**（该读数是历史时点，不是当前态） |
| AGENTS.md 12 条速查 | 未明写 userData 隔离法 | Windows 上 env 法不足以隔离主进程，**必须 `--user-data-dir`**（本轮已实测，建议写进仓规第 12 条） |

> 本报告与 `shots/` 未提交（`git status` 中本仓 1094 相关源码状态未动）。任何 commit 需 Leader/用户明确授权。

---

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
| AC-05「旧 `skills` 深链仍命中技能页」 | 查 `openSettings` 调用点集合与 hash / 协议路由解析 | **未执行**——本 checkout 无该子判据的载体（实测，非引用文档）：`apps/desktop/src/renderer/src/App.tsx:525` `openSettings(section: SettingsSection = 'profile')`，全仓 renderer 里 `openSettings('…')` 字面量调用点只有 `'profile'`×3、`'appearance'`×2、`'connection'`×2、`'general'`×2，**无 `'skills'`、也无 `'model'`**；`apps/desktop/src/renderer/src/components/workspace/RailAccountCard.tsx:9` `type RailSettingsSection = 'profile' \| 'general' \| 'appearance' \| 'connection' \| 'model'` 只有 5 值（不含 skills）；renderer 内 `location.hash` / `location.search` / `deepLink` grep 命中 **0**（无外部深链载体）。与方案验收 §8.3 DEF-09 判定一致。上行「主题外观」深链是 `initialSection` 路由机制的等价替代证据，**不等同于**该子判据成立 | **未执行**（判据在本 checkout 不可执行，非环境问题） | `redline.json` 的 `deepLink`；上述 grep |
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

**方法学坑（本轮自纠，后续批次请沿用）**：设置 14 个面板全部常驻 DOM，只靠 `display:none` 切换（`apps/desktop/src/renderer/src/components/SettingsScreen.tsx:197-199` `visibility()`，原记 204-206，2026-12-08 复锚），因此**文档级 `querySelectorAll` 会把隐藏页的控件算进当前页**。本轮第一批探针（q11）即因此得出被污染的「按钮清单」，随后 q12/q13 全部改为「取 `display!=='none'` 的可见 `section.settings-page` + `offsetParent`/`getClientRects` 复核」，并断言 `aria-label` 命中目标页；下表所有只读性/计数结论均以 q12/q13 为准。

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
| AC-16 ②「三行」字面 | 数行 | 实测 **4 行**（3 条绑定 + `image.custom` 显式 `null`）+ 解释行「自定义技能（custom-*）统一绑定自定义工具，没有静态模板可列。」（`.settings-agents-empty` 11px）。源码注释按线框帧 9「3 + 1」实现（`apps/desktop/src/renderer/src/components/settings/SettingsWorkflowsPanel.tsx:25-26`），与 §2 AC-16 写的「三行」差 1 行 | **通过（口径待文档侧对齐）** | `1091-i10-workflows-v1320.png`（目视 4 行 + 注） |
| ⑥双解释冗余目视判定 | 看 `null` 单元格 + 下方注 | `null` 与真实值**同色同字号**（rgb(222,217,205)、`.settings-mono` 10.5px，无弱化、无「—」或译文）；下方注给原因。判定：单元格给值、注给解释，**轻度冗余可接受**；但 `null` 字面量对非开发用户偏开发者向 | **判定完成（记 OBS-15）** | `1091-i10-workflows-v1320.png`、`1091-i10-workflows-v1024.png` |
| AC-11 工具页两组 | 走查工具管理页（可见面板断言） | 两组标题 + 来源标记实测「能力工具 / `IMAGE_TOOL_IDS`」「宿主原语 / `comfy.*`」；**条目实测 0**：`tables 0`、`rows 0`、`listItems 0`、可见按钮 0、可见交互控件 0、占位句 0；页文本仅 eyebrow+h1+lead+两行标记 | **AC-11「4 条 + 5 条」本批不达成（归 I-06，不判 I-04/I-10 红）** | `1091-i10-tools-v1320.png`、`1091-i10-tools-v1024.png`（q12 toolsScoped） |
| ⑤工具页 `comfy.*` 只出词表名 | 正则扫可见面板 innerText | `comfy[A-Za-z0-9._-]*` 命中只有 **`comfy.`**（词表名本身），无任何具体原语 id；`text2image/imageEdit/generate/inpaint/upscale/controlnet` 等具体 id 扫描 **false** | **通过（Q-06=A 口径未被界面破）** | q12 toolsScoped `comfyUnique`/`hasConcreteIds` |
| ⑦三主题走查 | 主题外观页真实点三张主题卡，逐主题回读 `data-ui-theme` + localStorage，再回模式页/浮层/模板页量对比度 | `ids` 顺序 = ironcore / nexus / daylight，点击后 `theme-mode` + `theme-style` 落库、页面即时换肤；muted-2 小字对卡底对比度：**ironcore 3.35 / nexus 3.4 / daylight 4.98**（badge 8px、pending 10px、mono id 10px）；来源标记 7px：3.66 / 3.61 / 4.63；说明文字：5.77 / 7.01 / 6.07；浮层 dt/dd：9.33 / — / 16.43；虚线框对卡底 1.56 / 1.30 / 1.33。本批新 CSS（`apps/desktop/src/renderer/src/styles/desktop.css:5320-5520`）**零硬编码色值**，全部走 `var(--muted-2)/var(--cyan)/var(--line)/var(--fg)`；daylight 截图实测白卡墨字青开关，**未发现只适配暗色的残留** | **通过（对比度记 OBS-10 / OBS-11）** | `1091-i04-theme-{ironcore,nexus,daylight}-{page,modal}.png`、`1091-i10-theme-{ironcore,nexus,daylight}-workflows.png`（q6h-colors.json） |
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
| **OBS-9** | **站点级重置压掉本批强调色与小字号**：`apps/desktop/src/renderer/src/styles/website.css:230-236` `.sf-site button, .sf-site input, .sf-site select, .sf-site textarea { font: inherit; color: inherit }`（特异度 0,1,1）压过 `apps/desktop/src/renderer/src/styles/desktop.css:5410` `.settings-modes-link`（0,1,0，声明 `var(--cyan)` / 11px）与 `apps/desktop/src/renderer/src/styles/desktop.css:5431` `.settings-modes-custom`（声明 `var(--muted)` / 11.5px）。实测两者计算值 = **14px / `var(--fg)`**（ironcore rgb(222,217,205)、nexus rgb(230,233,255)、daylight rgb(23,32,43)），并因此成为**卡内最大字号**（说明文字只有 11px），层级倒挂在 de-DE 1024 截图上肉眼可见 | CSSOM 逐规则命中表（q6c-rules.json：`.sf-site button` order 0 → `.settings-modes-link` order 2 → `:where(...)` order 3/4，胜出者特异度更高）；同型**失效声明全库 13 条**：`.ui-control`×2、`.window-control`、`.settings-back`、`.settings-nav-item`、`.settings-copy`、`.settings-theme-card`、`.settings-inline`、`.skills-item-main`、`.composer-skill-chip`、`.settings-modes-link`、`.settings-modes-custom`、`.ui-tab`（q6g-deadcolor.json 去重计数） | 走 Leader → 样式负责人。属跨批共性问题（非本批引入），建议单开修批并加一条「声明色/字号 == 计算色/字号」的守卫脚本 | <!-- doc-ref:ignore OBS-9 是 HEAD 版 styles/desktop.css 的特异度实测；.settings-modes-* 类族已随 1091 设置面板收口删除，行号与类名只作当时留痕 -->
| **OBS-10** | muted-2 小字对比度低于 AA：badge 8px / pending 10px / 卡头 id 10px 在 ironcore **3.35**、nexus **3.4**（AA 需 4.5），daylight 4.98 达标 | q6h-colors.json 逐主题计算值 | 设计口径拍板：要么把这三处升到 `--muted`，要么显式接受「装饰性次要文本」 |
| **OBS-11** | 取数来源标记（`PRODUCT_MODES` / `IMAGE_TOOL_IDS` / `comfy.*` / `TOOL_WORKFLOW_TEMPLATES`）用 **7px** 等宽承载，对比度 3.61–4.63；它是 AC-08「字段全部来自 `PRODUCT_MODES`」在界面上唯一的可核对凭据，却最不可读 | q8-i04detail.json `spanFs 7px`、q12 toolsScoped `markerFs 7px` | 同上，建议升到 ≥9px 或换 `--muted` |
| **OBS-12** | 内置档位与自定义档位**两组都标 `PRODUCT_MODES`**，而自定义组当前无数据源，标记易被读成「已有自定义档位数据」 | q8-i04detail.json `sectionHeads[2]` | 文档侧决定是否给自定义组换标记或加「（空）」 |
| **OBS-13** | 线框 `.mctl` 的形状控件**缺文字标签**（「启用 / 停用」「设为默认档」与 `.qtag`），卡身也缺「编辑说明」文字与「可编辑入口（形状）」tag；AC-07 要求的「带『形状先行』标注」目前由**卡底一条 10px 注记**满足，而非逐控件标注 | 实测形状行 `textContent` 为空（q13 `shapeText: ""`、`leafTexts` 只有 thumb 与 radio 两个空 span）；线框 `1091-…-设计预览.html:107-116` | 设计预览负责人 |
| **OBS-14** | `extract` 在界面出现（浮层两行），卡内不出现；属跨需求口径冲突（1090 已把 `extract` 记为退役词，`INPUT_FORM_TIERS` 仍含它），**本轮未自行删** | q2-modal.json `axis[]` + `1091-i04-modal-1320.png` | Leader 汇给需求侧，与本批验收解耦 |
| **OBS-15** | 模板页 `null` 字面量与真实值同色同字号、无弱化，与下方解释行构成轻度双解释 | q12 wfScoped `nullCell`（rgb(222,217,205)/10.5px） | 界面负责人（可考虑 `—` + 译文，但需新词条，与「六语零新增键」冲突） |
| **OBS-16** | 模板页只落 2 列（982px 宽表体第二列右侧大片空白），源码已登记为对线框帧 9 六列的**刻意收窄**（列名复用 `settings.tools.colTemplate`） | `1091-i10-workflows-v1320.png`、`apps/desktop/src/renderer/src/components/settings/SettingsWorkflowsPanel.tsx:28-34` | 无需动作，留档即可 |
| **OBS-17** | 工具页零条目零占位句；`settings.tools.*` 13 键中 **7 键当前零读者**（`colId`/`colName`/`colStatus`/`colDefaults`/`colReferrers`/`outOfScopeNote`/`noTemplateLabel`），6 键有读者（`eyebrow`/`title`/`lead`/`imageGroup`/`primitiveGroup`/`colTemplate`） | q10c 键清单 + 全库 grep 读者计数 | I-06 落地时回填 |
| **OBS-18** | **S-10 库侧缺陷**：`ui/react-ui/src/components/UiModal.tsx:128-137` 关闭按钮 `aria-label="关闭弹窗"` 硬编码中文，六语 AX name 恒中文；同树内 dialog 标题已本地化，反差直接可见。**只取证未修复** | q9-lang.json 六语 `ax1320/ax1024`（片段见 §8.2 下方） | 走 Leader → react-ui 库负责人（需新词条或 i18n 注入，属库侧改动，不在本批范围） |
| **OBS-19** | 浮层正文可滚，但**焦点在唯一可聚焦的关闭按钮时，方向键 / PageUp 不滚动正文**；滚轮与拖动滚动条可 | q4-stress.json + 键盘实验（scrollTop 只在滚轮后变化） | 与 OBS-13 同族（形状先行期无内容可滚，影响小），留档 |
| **OBS-20** | 自定义入口的说明首点后**常驻**（`role="note"` 不回收），二次点击无任何变化；与 AC-10「未开放提示 + 零写入」一致，但没有「一次性可关」语义（AC-19 的提示条是另一物件，不混判） | q13 afterCta / afterSecond | 留档 |
| **OBS-21** | 探针方法学：面板常驻 DOM + `display:none` 切换导致文档级查询串页（本轮 q11 曾被污染，q12/q13 已按可见面板重做）。后续批次的「零控件 / 零写入」类判据**必须**带可见面板断言 | `apps/desktop/src/renderer/src/components/SettingsScreen.tsx:204-206`；q11 vs q12 差值即污染量 | 写进验收方法学备忘 |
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
  `grep -c 'putSyncDoc(ports,'` = 7；`product-mode.ts:196` = `create: 'create',`。 <!-- doc-ref:dead product-mode.ts 裸 basename 写法，实指 packages/harness-mode/src/product-mode.ts；该包已随 1093 I-06 整包删除，本行是当时台账读数 -->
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
| 2 | 守这条的用例很薄（变异探针） | **实测通过（薄度证实）** | 在忠实仓外副本 `D:/tmp/1090-mut2/soforge`（`node_modules/@soforge/*` 重建为指向副本自身的 junction，`harness-domain` exports 指 `src/index.ts`，故变异对 vitest/`node --test` 均可见）把 `product-mode.ts:196` 由 `create: 'create'` 改回 `create: 'analyze'`，跑控制/变异两轮：`npm run check:ai` **控制 0 → 变异 0**；`contract-snapshot --check` 两轮 0；`session-lock-view.test.ts` 两轮 **EXIT 0 / Tests 10 passed (10)**；变红者恰好两条——`tests/domain/session-lock.test.ts`（EXIT 0→1，`× …形态轴 → 档位轴只有 INPUT_FORM_TIERS 一张表，create 落创作档…`）与 `packages/harness-agent/test/run-tier.test.ts`（EXIT 0→1，`✖ resolveRunTier：三档都可达——create 形态取创作档…`）；桌面全量 vitest 变异后 `1 failed | 601 passed (602)`（602 = 仓内基线 598 + 我那份真链用例当时的 4 条；该文件后来补到 5 条，见 §1 判据 6 与 §3）。**结论：AC-03 追加行的「只有两条在守」与负探针数字被逐字证实** | <!-- doc-ref:dead product-mode.ts 裸 basename 写法，实指 packages/harness-mode/src/product-mode.ts；该包已随 1093 I-06 整包删除，本行是当时台账读数 -->
| 3 | 原地改写归零 + 唯一定格点 + 改写不采纳 | **实测通过** | `grep -rnE "session\.(mode\|productMode\|agentPresetId)\s*=[^=]" apps/desktop/src host/src core packages` → **0 处赋值**，唯一命中是注释 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2931`「原先这里就 `session.mode = request.mode` + 落盘…」；落点唯一 `ensureActiveSession` `:1550` `productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current), agentPresetId: lock.agentPresetId ?? activeAgentIdRef.current`，早退 `:1540 if (current) return current`；三条发送路径的消息推送一律沿用定格值（`:534`/`:2570`/`:2891` `productMode: session.productMode`）。运行时面见 §3 `10-host-chain`：已定格会话改档/改智能体均被真宿主拒 | <!-- doc-ref:ignore I-07d 验收行的行号是对修订 75c41d1 的当时读数，1094/1095 批次后渲染层整体位移；本行只记账不复锚 -->
| 4 | 宿主单点拒绝仍是唯一强制点；新 ID 自不一致仍被拒 | **实测通过** | 生产调用面实数 **3**（见 §5 订正 4）：拒写点 1 处 `host/src/main/workspace-db.ts:1147`，另两处只作复算/路由（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1193`、`core/workspace/data/workspaceSync.ts:617`）→「唯一**强制**点」成立。真进程证据：`10-host-chain` 里 `dirtyNewId` 返回 `{ok:false, message:"会话已开始，模式与智能体已固定，本次改动未写入"}` 且 `sessionListAll` 读回**没有** `probe-dirty` 这条。副本真链用例：`zz-1090-livechain.test.ts` 第 1 条断言拒写后 `db.listAllSessions(USER).length` 不变 |
| 5 | S2 全收口：7 出口经 `putSyncDoc`；脏对端文档 + 本机无同 ID → 一轮不抛、采纳且归一、游标推进、二轮不刷副本 | **实测通过（引擎层真链）**；**未执行（真机双设备）** | 计数复验 1 裸 `ports.store.put(` / 7 `putSyncDoc(ports,`（`:429/:439/:448/:546/:568/:584/:624`）。真链用例 `apps/desktop/tests/workspace/zz-1090-livechain.test.ts`（**Test Engineer 自写，落在仓外副本**）**5 passed**，其 store 端口 = 真 `WorkspaceDb.putSession`（node:sqlite + 生产门禁），仅云端 API 脚本化：拉取侧用例断言 `summary.error` 为空、库内该文档被采纳、`tierSet(adopted) = {'analyze'}`、`sessionLockCarrier(...).inconsistent === false`、`cursor.value === 77`、第二轮 `conflicts === 0` 且「对端会话」标题只剩 1 篇。真机双设备/双账号推不起来 → 记未执行（§3） |
| 6 | 本地优先 + 副本给败方（N-02） | **实测通过（引擎层真链）** | 同用例第 2 条：原 ID 保本机内容（`retained.title='本机会话'`、`messages=['本机内容']`、`revision=7`、`deriveSessionTier='analyze'`）、`sync.remoteRevision` 推到对端修订号；副本取**对端那篇**（标题含「对端会话」、两条正文都在）、身份字段全部重挂本机（`userId='user-1'`、`workspaceId=WORKSPACE_DEFAULT_ID`、新 `id`、`revision=0`、`deletedAt=null`、`sync.state='pending'`）且归一后可再写（`db.putSession(copy·改)` 不抛）；`conflicts=1`、游标 42、第二轮 `conflicts=0` 且库内仍 2 篇。墓碑不另存由第 5 条用例实测：本机墓碑 × 对端墓碑 → `conflicts=1` 且 `db.listAllSessions().length === 1` |
| 7 | H2 拒绝可见 + `revision` 不凭空进位 | **数据面实测通过 / 文案面静态通过 / UI 实点未执行** | 可见性文案齐备：渲染层 `apps/desktop/src/renderer/src/locales/<六语>/workspace.json:369` 全有 `sessionLocked`（zh-CN「该会话的模式已固定，本次改动未保存；要换模式请新建会话」），宿主 `host/src/main/locale.ts` 命中 6 处；调用点 `WorkspaceView.tsx:1190-1201 reportSaveFailure` → `showToast(t('workspace.toasts.sessionLocked'))`，且因 IPC 把错误码压平成 `desktop_error` 而**重算** `assertSessionLock(stored, attempt)`。不进位：`queueSave` 先 `await targetStore.put(doc)` 成功后才 `sessionRevisionsRef.current.set(sessionId, revision)`（`:1628→:1638`）；运行时 `10-host-chain` 读回 `probe-locked` 仍 `rev:1`（两次改写尝试都没推进库内 revision）。**UI 实点未执行**：见 §3 登录门 |
| 8 | 权威载体：顶层 `mode` 已删 / 消息内嵌派生 / 历史 `extract` 不迁移 / 无 schemaVersion 递增、无新列 | **实测通过** | `packages/harness-domain/src/types/workspace.ts:332-349` 的 `WorkspaceSessionDoc` 字段表**无 `mode`**（`schemaVersion/workspaceId/skill/title/cover/imageCount/messages/createdAt/updatedAt/revision/deletedAt/sync`）；视图模型 `WorkspaceSession.mode` 仍是技能位（`packages/harness-domain/src/workspace.ts:392` 注释「`mode` 仍是技能位（`SkillId`）…档位另起字段（B-19）」）→ 评审 H4 判定「不成立」被复验；水合派生唯一读点 `WorkspaceView.tsx:902 mode: doc.skill, productMode: deriveSessionTier(doc) ?? undefined`（AC-29 ① 计数实测 = 1）；历史 `extract` 只在水合归一 `:960-961 // 1089：历史 extract 快照不改写、不迁移 … mode: hydrateAgentMode(doc.mode)`；`workspace-db.ts:100 SCHEMA_VERSION = 5` 未递增，`putSession` 列白名单（`:1148-1160`）不含 `mode`；`10-host-chain` 实测：无内嵌字段的历史文档照常写入成功、读回 `msgs=['历史首条#-','历史第二条#-']` | <!-- doc-ref:ignore 权威载体行的行号与 SCHEMA_VERSION 读数是对修订 75c41d1 的当时快照（现值 6，见 CONTRACTS.md），本行只记账不复锚 -->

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
| **选档 → 发第一条消息** | **未执行（被登录门挡住）**：未登录态下把提示词写入输入框并点「生成」，界面**直接切到登录二维码面板**（`dialogOpen:true`，按钮集变为「返回工作台 / 账号密码登录 / 刷新二维码」，面包屑变「鉴权 · 未登录」），会话未建、消息未追加 | `docs/test-evidence/1090-I07d-03-send-hits-login-gate.png`（二维码绘制面已按红线遮蔽，见 §6）；代码同源的三道门禁：`WorkspaceView.tsx:2447 if (!authStore.get().session) return 'login'`、`:2448 if (!memberActiveRef.current) return 'membership'`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:641-648` 同样先查登录与会员（原记 startAgentFromComposer 481-487，2026-12-08 复锚） |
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
5. 已知缺口照旧（不在本轮通过项内）：`WorkspaceView` 回放「先写后记账」（2026-12-08 复锚：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1351` 的 set 早于 `:1364` 的 put；原记 1057/1070）、`MemorySessionStore.remove()` 的 `revision+1`、工作区元数据出口未收口（无锁定语义，不属 S2）、typecheck 盲区（`apps/desktop/tests/**`、`host/tests/**` 不在任何 tsconfig include）。

---

## 5. 对你消息里数字/前提的逐条订正

| 你的写法 | 实测 | 判定 |
|---|---|---|
| `git status --short` = 38 条（全部未提交） | 取证过程中被提交：`75c41d1`（24 个代码文件）+ `a9c5e7f`（14 个文档/HTML 文件）= 38；当前工作树 **clean** | 前提成立、状态已推进；代码内容逐指标复验一致 |
| `WorkspaceView.tsx` 3461 行 | `wc -l` = **3461**；`grep -c ""` = 3462（文件末字节是 `}`、无结尾换行） | 一致；差异只是计数口径，建议文档统一写 `wc -l` |
| `check:docs` 1380 条 / 强 681 / 弱 502 = 42.4% | 逐字复现 | 正确 |
| vitest 671（598 + 73）+ node 68（40/12/16）= 739 | 逐字复现（桌面 73 files / react-ui 9 files） | 正确 |
| 契约快照两个 sha256 | `4bff648958c6…`、`5e6eb34f8caa…`，零 diff | 正确 |
| AC-29「`assertSessionLock` 生产调用面 **2**（另一处 `core/workspace/data/workspaceSync.ts:590`）」 | 现为 **3** 处：`host/src/main/workspace-db.ts:1147`（唯一拒写点）、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1193`（H2 复算，I-07c 新加）、`core/workspace/data/workspaceSync.ts:617`（原 :590，已位移） | **需改**：计数 2→3、行号 590→617；「唯一强制点」的表述仍成立（只有宿主拒写） |
| AC-19「workspace.json 六语 330 键」 | 叶子键现为 **331** ×6（`sessionLocked` 是第 331 条）；`desktop.json` 850 ×6；六语差集 **0** | **需改**：330→331 |
| 「1090 克隆闸门实测 1020 条 / **156** 项不符 / 弱占比 73.4%」 | 我在副本里把 `check-doc-refs.mjs` 的 `targetDocs()` 改成只扇 `docs/02-需求/1090-*` 后实测：**1020 条 / 166 项不符 / 强 227 弱 627 = 73.4%**；不符分布按文档：实施方案 72、前端对接 36、方案验收 33、需求清单 18、方案评估 7 | 引用数与弱占比逐字吻合；**不符项 156→166**（差 10，应为 `a9c5e7f` 改锚后新增位移） |
| 已知缺口锚 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1044-1058` | 现为 **`:1051-1070`**（`sessionRevisionsRef.current.set(doc.id, …)` 在 :1057，`void currentStore.put(nextDoc)` 在 :1070） | 行位漂移，语义未变 | <!-- doc-ref:ignore 订正表行：左列是对方原文引用，右列是 2026-12-06 的复测读数，两者均为留痕、不随后续位移追改 -->
| I-07d 作为独立批次 | 实施方案 §7 **没有 I-07d 行**，正文写它「只动 `workspaceSync.ts` 一个文件……是本行 ② 的收口半段，不是第二十条批次；若编码批坚持独立编号，须与本文『二十一个批次』计数和 §9 同批改」 | **前提缺失**：本批实际按独立编号落库（提交信息含 I-07d），文档侧计数与批次表未同改 → 属文档待办，不影响语义验收 |
| H4 不成立 | 复验同意：`WorkspaceSessionDoc` 无顶层 `mode`，水合取 `deriveSessionTier(doc)`（`:902`），你点名的两处 `mode: doc.mode`（`:978`）/`mode: hydrateAgentMode(doc.mode)`（`:961`）都在**消息面**（生成/智能体卡），不是会话档位居 | 判定正确 | <!-- doc-ref:ignore 订正表行：978/961/902 是对方点名的消息面锚与本台账当时读数，属留痕不追改 -->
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

---

## V4.12 第 4 轮取证入库清单（归档批 · 零浏览器腿）

本节只登记 V4.11 回填清单的执行结果，**不新增任何判定**。执行时编码批正在改工作台与 composer 源码，故本批一次浏览器操作都没跑，也没重跑任何 UI 腿；被验对象身份仍按 V4.1 的入口指纹口径（`index-dNDO351x.js`，ref `b2265e18` 构建）。

**入库总量：`docs/test-evidence/1096-r4/` 共 47 件 = 20 张 PNG + 26 段取证 stdout + 1 份索引（同目录 `screenshot-index.md`）**。图腿命名严格沿用 V4.11 契约，未改名、未并腿、未补拍；日志扩展名相对契约改了唯一一处（`.log` → `.out`），原因见 §2。

### 1 图（17 条命名腿 / 20 个文件）

- 清单（均带 `1096-r4-` 前缀、`.png` 后缀）：`01-coldload-firstframe` · `02-settings-wsdefault-effective` · `03-reset-deletes-key` · `04-sametick-double-enter` · `05-sametick-afterreload-orphan` · `06-gap05` / `06-gap10` / `06-gap20` / `06-gap30` · `07-single-enter-control` · `08-import-announce-menu` · `09-import-toast-payload` · `10-switch-back-keeps-text` · `11-undo-restores-mode` · `12-inflight-seat-misattribution` · `13-manual-seat-correct` · `14-locked-count` · `15-hero-uuid-vs-record-name` · `16-narrow-1024` · `17-final-clean`
- 尺寸核验：19 张 1980×1290（1320×860 @dpr 1.5），`16-narrow-1024` 为 1536×1050（1024×700 @dpr 1.5）⇒ 视口覆盖确实生效，不是窗口 resize 的产物。
- **V4.11 点名的 2 张刻意不遮罩探针未入库**（源 `R56-clean-welcome.png`、`R57-clean-settings.png`）：它们在判定时已被「遮罩自污染」反证链推翻（V4.0 自纠 ①），且画面文本未替文，按隐私红线只留仓外。源 `R58` / `R59` 从未落盘，所以「会话态无泄漏」那条腿至今仍是**只有日志、无截图**，缺口登记维持。
- 入库 20 张**全部是遮罩后**出图 ⇒ 带来一处图证降级，见 §3 的 V4-03 行。
- **图证错配两处（本批新查，不改历史行）**：V4.4 表的「对称回切后正文仍在场」与「撤销回到切前形态且正文仍在」两行，证据列分别写作 `p31 · R34 · R37` 与 `p31 · R35 · R38`；但按脚本反查，`R34` / `R35` 出自 `p30` 的第 ③④ 腿——那两次落点**未命中**（日志原文「未找到匹配元素」），拍到的仍是导入后态。真正完成两拍的出图是 `p31` 的 `R37` / `R38`，而它们不在 V4.11 契约里、本批未入库。⇒ N1 面自此是「**日志可查、图证错配**」：判定不变（`p31` 两次 `ok=true` 读数在场），但按 `1096-r4-10` / `1096-r4-11` 两个文件名去找「切档瞬间」的人会找错图。索引 §1 已就地写明，补图只需拷 `R37` / `R38` 两张并按契约改名。
- 每张图的腿名、判定要点、遮罩状态、配对探针、出图时刻与像素，逐项写在 `docs/test-evidence/1096-r4/screenshot-index.md` §1。

### 2 日志（26 段）

- 清单（均带 `1096-r4-` 前缀、`.out` 后缀）：`p00-pre` · `p01-post-restart` · `p10b` · `p12` · `p13` · `p14` · `p20` · `p21` · `p22` · `p24` · `p25` · `p30` · `p31` · `p40` · `p51` · `p54` · `p55b` · `p56` · `p57` · `p58` · `p59` · `p60` · `p61` · `p62b` · `p63` · `p64`
- **扩展名偏离契约的一处**：V4.11 建议写 `.log`，但仓根 gitignore 的 `*.log` 规则（该文件第 49 行）会让这批件在 `git status` 里彻底隐身——按 `.log` 入库等于只落盘、进不了版本控制；既有前例已踩：`docs/test-evidence/1093-fix03/` 的 11 段 `.log` 取证件对 git 全不可见。故本批改用未被屏蔽的 `.out`，其余命名不变。**这条同时是给文档负责人的仓内卫生项**（1093 那 11 段要补 `.out` 重命名或加豁免，需另行拍板）。
- 临时会话档案（`--user-data-dir`）只记名不拷内容：`sf-accept-1094/userdata`。
- 拷入时定向脱敏共 4 处：1 处测试会话标题（`p63`）→ `<FIXTURE-SESSION-TITLE>`；2 处夹具章节首句（`p30` / `p31`）→ `<FIXTURE-BODY>`；1 处崩溃栈内的脚本绝对路径（`p60`）→ `fil<PATH>`。其余件在源里已是 `<WSID>` / `<SID>` / `<盘符路径>` 占位形态。
- 入库后复扫 26 段：盘符绝对路径、用户名、仓名、UUID、32 位十六进制串、邮箱形态、手机号形态、凭据关键字命中 **0**；仅剩的**词面**命中是路由预览/芯片文本里的单个命中词——`p40` 的「定妆图」与 `p20` / `p24` / `p25` 的「立绘」，属界面可见文案而非会话正文，与本报告既有写法同口径。
- **26 段上限的代价**：V4.11 的建议清单实为 29 段，本批按任务书收口在 26 段。差额里只有 `p41`（V4.3「队列守卫」行的唯一源）在仓内**没有替代件**；`p10` / `p23` / `p53` / `p55` / `p62` / `p65` 各有同事实的入库件（逐条对照见索引 §3.3）。若 Leader 要求引用面零缺口，补拷 `p41` 一段即可。

### 3 三个残余缺陷的取证位置变化

| 缺陷 | 拷入前（含 V4.11 落笔时） | 本批入库件 | 图证可用性 |
| --- | --- | --- | --- |
| **V4-01** 同 tick 双 Enter 留下已落库的孤儿 user 气泡 | **只有仓外取证**（系统 TEMP 的 `sf-accept-1094-r4/`） | 图 `04` `05` `06-gap05/10/20/30` ＋ 日志 `p20` `p21` `p22` `p51` `p54` | 可用；`05` 即「重载后仍 2 条气泡」那一拍 |
| **V4-02** 在途期把自动分派显示成「直接生成 · 未分派」 | **只有仓外取证** | 图 `12` `13` `14` `17` ＋ 日志 `p24` `p25` `p51` `p54` `p60` `p61` `p62b` `p64` | 可用；`12` 是错显拍，`13` / `14` 是手选支对照，`17` 是回正拍 |
| **V4-03** hero 芯片显示 36 位 UUID 形而非记录名 | **只有仓外取证** | 图 `15` ＋ 日志 `p57` `p58` `p59` `p60` | **降级**：入库的 `15` 是遮罩拍，那串 UUID 在图上已被替换成占位符；名实判定只能靠 `p58` / `p59` 的读数（长 36、`heroUuid=true`、`same=false`）。能直接看见 UUID 的原拍属刻意不遮罩的对照件，按红线不入仓 |

⇒ 三个残余缺陷的判定依据自此**在仓内可查**（V4-03 为「日志可查、图证降级」）。V4.10 工作树行里的「按 `1096-r4` 命名过滤命中 0」描述的是拷入前状态，按纪律不改历史行，此处只声明其已失效。

### 4 完整性与门禁（本批写完后现跑）

| 检查 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| 文档闸 | `npm run check:docs` | **0** | 2050 条引用、强 931 / 弱 708 = **43.2%**（上限 45%，与本批开工基线齐平）、含豁免口径 1054/1985 = 53.1%、死路径 65 条全为点名豁免、简写锚 0；`docs/test-report.md` 弱断言仍 36 条 ⇒ 本段**零新增 `路径:行` 锈** |
| AI 闸 | `npm run check:ai` | **0** | 3 个包内检查入口 + 8 份 AGENT.md + 内置技能 + 分辨率词表全过 |
| 报告纯插入 | `git diff --numstat -- docs/test-report.md` | 0 | 拷入前 **760 18** ⇒ 本段写完后现测 **807 18**：删除行仍 **18**（属前序批），本段净插入 **47 行、自身零删除**（总行 1154 → 1201；`git diff -U0` 末个 hunk 为 `-412,0 +1155,47`，即全部落在文件尾） |
| 七份前端对接文档未动 | `git diff --numstat` + 行数/md5/mtime 复算 | 0 | 1070（59 行，md5 前缀 0bae7c318e）· 1078（96，e5a0944dee）· 1084（108，8183597cee）· 1085（105，a785c78a70）· 1086（120，a9ed176210）· 1088（170，b179172e08）：numstat 仍 **1 1**、行数与 md5 与本批开工时逐一相同。**任务书第七枚 362 行的是 1090**（我开工时错把 1089 当第七枚，且那次测 1090 的命令因 glob 未命中整体退出 2，所以「开工时 1090 无改动」这句当时并不成立——本节自纠）。复算现值：1090 行数仍 **362**、numstat **3 3**、mtime **01:16:48**，与本批任何写入（02:48 起）相隔 92 分钟，且那 3 行是前序文档批补的「2026-12-09 第 4 轮复算退场指向」附注 ⇒ **改动真实存在，但不是我这批的手**；本批对七枚文档的写入数为 **0** |
| 入库件计数 | `git status --porcelain docs/test-evidence/1096-r4 \| wc -l` | 0 | 默认口径 **1**（整个目录未跟踪，porcelain 折叠成一行）；加 `-uall` 后 **47**（20 图 + 26 日志 + 1 索引）。我未 `git add` 任何文件 |
| 源码与快照 | `git status --porcelain -uall` 过滤 | 0 | 本批只写 `docs/test-evidence/1096-r4/` 与 `docs/test-report.md`；未动任何 `apps/` / `packages/` / `ui/` 源文件，未动 `contract-snapshot.json`，未 commit / 未 push |

---

## V4.13 第 5 轮定稿复验（真机坐实五处修改）— 2026-12-09 凌晨

判定：**通过（带 3 项登记：1 枚待裁决、1 腿跳过、1 处入库缺口）**。上轮 V4.11/V4.12 的「有条件通过」所悬的 V4-01 / V4-02 / V4-03 与轻①轻②，本轮全部在**新产物真机**上重取并坐实；实现批只给挂载级，本轮无一条判定沿用挂载级。

### 0 被测目标与指纹

| 项 | 读数 | 取证 |
| --- | --- | --- |
| 渲染层包名 | `index-BlzP8hYe.js`（2 232 144 字节，2026-12-09 03:38） | `p00.out` 首行 / `p152-v401-clean.out` 首行；上轮为 `index-dNDO351x.js` ⇒ **指纹已换**，确系新产物 |
| 主进程包 | `apps/desktop/out/main/index.js` 03:38:21 | 三枚源文件 mtime（03:30:19 / 03:11:45 / 01:21:02）**均早于** `apps/desktop/out/renderer/index.html` 03:38:25 ⇒ 被测包含本轮交付码 |
| 源指纹 | `WorkspaceView.tsx` md5 `1edcce56…` · `WorkspaceComposer.tsx` `57aaf123…` · `SkillPackagesSection.tsx` `67ac6602…` | 开工/收工两次复算同值 |
| 批号可解析性 | 任务书写的 `a8d03239` / `b2265e18` **不是本仓 git 对象**（`git log -1 a8d03239` → unknown revision；HEAD 为 `09b7f8c`，工作树未提交） | 按纪律未 commit，故目标只能以「工作树 + 构建产物」登记，不能以 commit 锚定 |
| 档案 | `--user-data-dir` 隔离档案 `sf-accept-1094/userdata`，端口 9333 | 全程未用主档案 |

### 1 五处修改的逐枚真机读数

| 项 | 判据 | 真机读数 | 判定 |
| --- | --- | --- | --- |
| **V4-01** 直调链同刻门闸 | 同刻 Enter ×3 只 append 一条气泡 | `p152-v401-clean.out` 三试次各自新会话、连发耗时 0–1 ms：气泡增量 **1 / 1 / 1**，智能体卡增量 **0**，`[class*="draft"]` 每试次 +5（一枚草稿节点集，非三份）；座位只读名为「直接生成（不归属智能体） · 未分派」且 `[data-testid="composer-mode-badge"]` 不在场 ⇒ 走的是 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:3187` `draftSubmitRef` 那条链，不是智能体链 | **通过** |
| V4-01 反证（真实键距） | 真实键距必须仍发得出第二条 | `p150-v401-direct.out` 键距目标 5/20/30/60 ms、实测 22/32/48/74 ms：四档气泡增量**全为 2**，播报无拒绝项 ⇒ 门闸只拦同刻，未扩成「拦双击」 | **通过** |
| V4-01 释放与持久 | 释放推迟一拍；重载后不复活重复气泡 | `p150-v401-direct.out` C 段：同刻后 0→1，下一拍换文本 →2（并播「已有草稿被新请求替换…」）；D 段重载后：同刻试次会话持久 **1** 条气泡、真键距会话持久 **2** 条 ⇒ 落库侧同样无孤儿气泡。源码侧对应 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:3213` `queueMicrotask` | **通过** |
| **V4-02** 乐观座位写 + 退回 | 在途窗口徽章不消失、工具位不冒充档位；故意失败不留残留 | `p54.out` 逐秒 8 拍：`modeBadge` 恒「创作模式」、`seatBadge` 恒「自动分派」、只读锁定芯片恒「角色智能体」、`tierish` 恒 `[]`（工具位不显档位形）、模型轴恒在；`p104-v402-decisive.out` 宿主拒绝当刻：正文仍在框内（23 字）、无假气泡、无假卡、prefs 键数 21→21，座位回正；`p102-v402-fail2.out` 把草稿清空后座位即退回提交前值 ⇒ `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:682` `seatPrev` 两处 catch 有效 | **通过** |
| **V4-03** hero 芯片显记录名 | 两档视口都不得显 36 位 id | `p70.out` 1320×860：`heroUuid` `false`、`heroHex32` `false`、长度 4、`sameAsRecord` **true**、`title` 为「本地」非路径；1024×700：长度 10、`sameAsRecord` **true**、`titleIsPath` false；净态溢出元素 `[]`。源码面 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2428` `name: record.name \|\| directoryName \|\| null` | **通过（图证降级）**：1320 那张是遮罩拍，名实正证只有日志读数 |
| **轻①** 技能根行折路径 | 可见文本与 `title` 都不得铺绝对路径 | `p80.out` 三行 title 形 `…/resources/skills`、`~/AppData/Local/Temp/sf-accept-1094/userdata/skills/custom`（同形态 user）；`PATHLEAK` `titleHits 0` / `ariaHits 0`；全文档 `textHits 3` 逐条核到 `p81.out`：两枚 `<code>` 首串为 `htt`（即 `https://` 抄本）+ 一枚提示语，**零条文件系统路径**。源码面 `apps/desktop/src/renderer/src/components/settings/SkillPackagesSection.tsx:226` `rootPathHint`（可见文本与 `title` 同源，函数在 :41 `rootPathHint`） | **通过** |
| 轻① 待裁决面 | 信任确认框仍显完整包路径 | `p134-trust3.out`：弹窗在场，`<code>` 两枚——长 **87** 含盘符与 Users 形（未折）、长 8 为哈希前缀；即 `apps/desktop/src/renderer/src/components/settings/SkillPackagesSection.tsx:329` `trustTarget.path` 原样输出。本轮未改动、也不由我判为缺陷：**待用户裁决「确认框是否需要同样折路径」** | **待裁决** |
| **轻②** 排队删除给因 | 有排队运行 ⇒ 不得静默；无排队 ⇒ 正常删 | `p95-health-l2.out` 腿1：确认弹窗 `present:0`、播报「当前会话仍在运行，结束后才能删除」、会话行不变；腿2 取消运行后：弹窗 `present:1`、删除成功、会话行 20→19。入口判据在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2252` `hasLiveRun`（`return task` 在 :1932） | **通过** |

### 2 不退步回归（本轮重取，全部无退步）

- **D-01 seatLocked 两半**：空会话 `[data-testid="agent-seat"]` 可编辑（`p110-regression.out` 段 3 前半）；开跑后 `seatCtl false` / 锁定芯片在场 / 下拉计数 0（`p180-n303-final.out` 首发段）。
- **N1 清资料不吞正文 + 对称撤销**：`p122-n1-n303.out` 导入后正文 55 字、明告播报「已导入 fixture-chapter.md，框里内容已替换」；「改用创作指令」后正文仍 55 字；撤销条回显「已切到分析模式，正文仍保留 撤销」，点撤销后形态回正且正文不变（`p126-undo-sym.out`）。
- **N3-01 首轮默认只修 UI 不写盘**：`p110-regression.out` 段 1 连开 5 个无归属会话，prefs 会话键恒 **22**；`p160-cleanup.out` 收尾仍 `wsKeys 0`、无 `ws.` 前缀。
- **N3-03 在途串行**：`p180-n303-final.out` 一腿定音——同刻 ×3 ⇒ 气泡 1 / 卡 1 / 正文清 1 次，并**播「当前仍有铸造任务在运行」**（不是静默吞）；真键第二发在途 ⇒ 气泡 1→2、卡 `["is-queued"]`→`["is-running","is-queued"]`、播「已加入队列（第 1 位）」。
- **来源徽标**：自动支 `p54.out` 在途恒「自动分派」；手选支「手动改选」+ 预览行「本框固定为 角色智能体 恢复自动分派」。

### 3 三个用户问题（真机作答）

1. **两项旧控件是否真移除**：是。`p70.out` 1024×700 反查 `modeSegment 0` / `runButton 0` / `seatLockedInIdle 0` / `inputModesText false`；`p72.out` 1320 全文档枚举 `[role=combobox]` 仅「智能体座位」「模型」两枚，`modeSeg 0`、`legacyModeChips 0`、`enumLeak []`，`runButtons []`。
2. **dsh 式交互是否到位**：到位。`p110-regression.out` 段 3 座位下拉 10 项（自动 / 8 枚注册表智能体 / 直接生成，各带解释句）；「+」菜单 5 项（导入章节文本、分析模式、创作模式 当前、指定智能体、LLM 整理）+ 独立的「进入规划」开关；撤销条、按会话记忆归属（prefs `session.<SID>` 行）、分派预览行「已分派给 角色智能体 命中词 立绘 改选 按纯生成」。
3. **自动分派是否真机可见**：可见且真跑通。在途 8 拍徽章/锁定芯片稳定（`p54.out`）；重启后健康态下一次自动分派运行走到 `is-succeeded`（`p174b-inflight2.out` 首发轮询 #3），同刻支被拦且给因（`p180-n303-final.out`）。

### 4 跳过与残余（不写库伪造）

| 项 | 状态 | 依据 / 建议 |
| --- | --- | --- |
| **跨工作区隔离腿** | **跳过，待用户新增** | `p00.out` 侧栏类名聚合只有 `ws-row` **1 枚**（工作区仅 1 个，会话行 2 枚）。按任务书「绝不得写库伪造」，我未自行建工作区；两工作区互不串味这条至今**未验证** |
| 宿主队列停滞（环境侧） | 登记，不计入本批缺陷 | `p174-inflight2.out` 重启前：2 枚 `is-queued` 运行 90 s 不动，随后所有提交被 `packages/harness-agent/src/executor.ts:66` `AGENT_QUEUE_LIMIT` 判「队列已满（最多 3 个等待运行）」，**正文保留在框内**（21 / 22 字）不丢；重启后同一段立刻清空并跑通（`p174b-inflight2.out`）。队列无超时/无自愈是产品面可疑点，建议另立缺陷单（非 1096 交付项） |
| V4-01 链位错判自纠 | 已在 §1 重建 | 上一段我用「立绘」类命中词做的 `p10` / `p11` / `p12` / `p20` 同刻腿，实际走的是智能体链守卫（`agentRunStartingRef`），**不能算 V4-01 证据**；且 `p11` 因脚本语法错提前中止（10/20/20/30 ms 档从未测到）、`p12` 的键距数不可靠。本轮改用无命中词正文重做（`p150` / `p152`），旧腿的 V4-01 结论一并作废替换 |
| p110 的 N3-03 读数被取代 | 登记 | `p110-regression.out` 段 4 第二发「气泡 1→1 / 文本 0」采自队列停滞窗口、且未在 250 ms 内采播报；`p180-n303-final.out` 是同场景的健康态复测，判定以复测为准 |
| 取证失效（前序已述） | 登记 | 僵尸 CDP 会话污染的 `p92` 全件、`p88` / `p90` 部分读数，本轮未引用为判定依据 |
| 取证件未入库 | **缺口** | 本轮 48 张遮罩后出图与 40 段 `.out` stdout 仍在系统 TEMP 的 `sf-accept-1096-r5/`（图名腿 `R150-*` `R152-*` `R172-*` `R174-*` `R180-*` 等，日志同名）。`docs/test-evidence/1096-r5/` 尚未建；入库需按 `1096-r4` 的拷贝+脱敏口径另批执行，请 Leader 拍板是否本轮就做 |
| 隔离档案脏度 | 登记 | 收尾 `p160-cleanup.out`：会话行 **41**、prefs 会话键 **25**（开工基线 2 / 1，见 `p00.out`）；本轮夹具包已删除（`skills/custom/accept-r5-trust/` 在场 false），全档案 `*.json` 反查 `trustedHash` 命中 0、夹具 id 仅出现在被删的两枚夹具文件里 ⇒ **无信任/启用残留**；删后技能页 `skill-packages-empty` 在场、含夹具名行 0 |

### 5 门禁与完整性（本轮写完后现跑）

| 检查 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| 交付方新增用例 | `npx vitest run tests/renderer/workspace-view-hydrate-send-dom.test.tsx tests/renderer/skill-packages-dom.test.tsx` | 0 | 2 文件 **20 passed**；含 V4-01 直调链同刻、V4-01 30 ms 反证、V4-02 在途窗口、V4-02 失败退回、轻② 写盘失败真因各一枚（`apps/desktop/tests/renderer/workspace-view-hydrate-send-dom.test.tsx`、`apps/desktop/tests/renderer/skill-packages-dom.test.tsx`） |
| 文档闸 | `npm run check:docs` | **0** | 2060 条引用、强 939 / 弱 710 = **43.1%**（上限 45%，比开工基线 43.2% 还降 0.1 pt）、含豁免口径 1056/1995 = 52.9%、死路径 65 条全为点名豁免、简写锚 **0** 条；点名清单里落在本段的行 **0 条** ⇒ V4.13 **零新增 `路径:行` 锈**（全部按「全路径 + 行锚 + 同行符号名」写） |
| AI 闸 | `npm run check:ai` | **0** | 3 个包内检查入口 + 8 份 AGENT.md（composePreset 派生、每条恰 1 个确认门）+ 内置技能 3 ∪ 扫描 3 = 3 + 分辨率词表全过 |
| 报告纯插入 | `git diff --numstat -- docs/test-report.md` | 0 | 本段追加前 **807 18** ⇒ 追加后 **872 18**：删除行仍 **18**（全是前序批），本段净插入 **65 行、自身零删除**（总行 1201 → 1266） |
| 源码与快照 | `git status --porcelain -uall` 过滤 | 0 | 本轮验收只写 `docs/test-report.md` 一枚；未动任何 `apps/` / `packages/` 源文件、未动 `contract-snapshot.json`、未 commit / 未 push |

## 第 19 轮（19a 文档汇总批）状态面回填与真值更正（2026-12-10，只改文档）

本段是文档批：零源码改动、零 `git add`、零 commit、未跑 `contract-snapshot.mjs --write`、未动 `scripts/check-*.mjs` 与豁免口径。上方各轮段落里的读数属**轮次内实测**，一律不覆写（覆写会把当时的取证变成假证据）；本段只登记当前工作树的复算值、五件真正改变行为的事实，以及工单里数错的地方。

| 项 | 当前工作树值（2026-12-10） | 口径来源 |
| --- | --- | --- |
| 全仓单测 | `npm test`：**123 文件 / 1102 例** 全绿（2026-12-10 第 20 轮后的现值，Leader 已独立复跑坐实） | 19a 批原记 **122 / 1096** 是第 18 轮收口读数，保留不删；差额 = 第 20 轮新增 `host/tests/main/agent-load-skill-tier.test.ts` 1 文件 6 例。第 6 轮的 113/937、第 3 轮的 104/864 都是各轮自身读数，不改 |
| 文档闸 | `npm run check:docs` EXIT **0**：强 **959** / 弱 **720** = **42.9%**（上限 45%） | 本批实跑（退出码与统计行见本段末尾） |
| AI 闸 | `npm run check:ai` EXIT **0** | 本批实跑 |
| 类型与契约 | `npm run typecheck` EXIT **0**；契约快照比对 EXIT **0**，sha 仍 `4bff648958c6…` | 第 18 轮收口读数，本批未覆写基线 |
| 用例数复算 | `host/tests/main/audit-store.test.ts` **5** 枚 `it(`、`host/tests/main/harness-runtime.test.ts` **35** 枚 `it(`；渲染层档位四文件 **17 / 5 / 15 / 3** 枚 `test(`，DOM 闸 **22** 枚；第 22 轮补记：第 20 轮新增 `host/tests/main/agent-load-skill-tier.test.ts` **6** 枚 `it(`（分两枚 describe，行为级——真管道下 ask 弹一次 / 拒装只留 `denied` 一行 / allow 与缺省都不问），该文件同时充当 `host/src/main/harness-agent-host.ts:219` 的 `policyOverride` 装配锁 | 本批 `grep -cE` 逐文件现数（与 1093 方案验收表 AC-59 格同步回填）；那 **6** 枚经 Leader 独立复跑坐实（与 `agent-plan-mode` 同跑 18 passed） |

五条改变行为的事实（18a/18b/18d 已落码，逐条可在当前工作树复算）：

1. **档位管到外部 MCP 技能链**：`host/src/main/harness-plugins.ts` 的 `withExternalConfirmPolicy()` 在解析出 `allow`（即 `full-access`）时于工具管道之前注入覆盖，并写一条 `tool:'skills.autoapprove'`、`confirmation:'allowed'` 的决策时审计行；其余两档把原 context 原样转发。
2. **外部链 `client` 加不可伪造前缀**：同文件的 `EXTERNAL_CLIENT_PREFIX`（值 `mcp:`）由 `withExternalClientTag()` 套在策略装饰器**外层**（装配点见 `createHarnessPlugins` 的 `api:` 一行）。判据源是 `packages/harness-runtime/src/tool-pipeline.ts` 的 `scope`：外部链不带 sessionId，恒走 `client:` 支 ⇒ 外部作用域恒为 `client:mcp:*`。
3. **技能包装载受档管控（运行时侧）**：`packages/harness-runtime/src/runtime.ts` 的 `loadSkill` 透传 `policyOverride`/`policyReason` 并补 `consent` 端口，被拒装载写 `confirmation:'denied'`；`packages/harness-tool/src/skills/skill-load.ts` 的 `SKILL_LOAD_TOOL` 声明值仍是 `allow` ⇒ **默认档零注入、装载照旧不问**这句成立，别写成「装载一律要问」。应用链挂载已于 2026-12-10 第 20 轮补上（见下方 R2 的已修记录）。
4. **原生弹框静默面收窄**：`host/src/main/bindings/confirm-native.ts` 的 `createNativeConfirmBinding` 自第 7 轮把 desktop/agent 转应用内框；本批起自报 `agent` 的外部调用加了 `mcp:` 前缀后只能落 OS 原生框——这是 P1-1 的修复目的。
5. **外部确认等待时长可配**：`host/src/main/confirm-prefs.ts` 的 `externalConfirmDeadlineMs()` 读写 `confirm-prefs.json` 的 `externalConfirmWait` 单键；`never` 刻意不在 `EXTERNAL_CONFIRM_DEADLINE_MS` 表内、对它返回 `null`，`host/src/main/bindings/confirm-native.ts` 的 `withinNativeConfirmDeadline` 对 `null` 不挂计时器 = 永等，「`undefined` 被当 0ms」那枚缺陷已修。

更正与残余：

- **R2（新登记 · 2026-12-10 第 20 轮已修）装载档位已挂上应用链**：登记时点的原陈述——「`host/src/main/harness-agent-host.ts` 的 `skill_load` 分支给 `runtime.loadSkill` 组上下文时只带 `client`/`signal`/`sessionId`/`agentRunId`，未像同文件 `invoke` 路径那样透传档位两枚」——在 19a 批成立，本批起不再成立：`host/src/main/harness-agent-host.ts:219` 的 `policyOverride` 已按调用支 `host/src/main/harness-agent-host.ts:245` 同形补齐，「写了但没挂上」的那一环自此闭合。事实 3 的现口径必须两句并列书写：**已签口径「最严档也要问技能装载」在应用链生效**，同时**默认档（`auto-approve` = `policy:null`）仍零注入零新问，第 20 轮唯一新增询问面 = `ask-every-time` 档**，别读成默认档变严。装配锁是新增文件 `host/tests/main/agent-load-skill-tier.test.ts`（6 枚：网关→`loadSkill` 的形制两枚、缺省零注入一枚、真管道下 ask 弹一次 / 拒装只留 `denied` 一行 / allow 与缺省都不问三枚），回退该行透传有 4 枚变红（另 2 枚绿的是「不该问时不问」，与挂载点无关）；老用例 `host/tests/main/agent-loop-session-events.test.ts:207-251` 的 `callTool` token 不带档位 ⇒ 只证缺省形制，仍不构成挂载证明。装载支未叠 `planReadOnly()`（口径未签，规划态仍允许装载）。本行原先的「本批是文档批，只登记不改码」限指 19a 批，代码改动在第 20 轮。
- **第 20 轮交付回复的四处真值更正（落盘前改掉，原句未拄进文档）**：① 反幻影——全仓 `grep -rn "'plan mode'" --include=*.ts packages host` **0 命中**，「`loadSkill` 的 `deny` 分支带 `reason: run.policyReason ?? 'plan mode'`」那串不存在；拒因真值只出现在 `packages/harness-runtime/src/tool-pipeline.ts:82-83` 的 `policyReason` 三元文案（冻结件、只读引用），形制声明在 `packages/harness-runtime/src/runtime.ts:48-59` 的 `HarnessRuntimeContext`，装载支透传在 `packages/harness-runtime/src/runtime.ts:192-193` 的 `policyOverride`，调用支同形在 `packages/harness-runtime/src/runtime.ts:327-328`（19a 批口述的第 193 行与第 328 行只指到成对 spread 的第二枚，落盘改取两枚区间）。② 行锚错位——裸 `loadSkill` 用例的真实区间是 `host/tests/main/agent-loop-session-events.test.ts:207-251` 的 `callTool`（不是口述的第 166–175 行，那格属上一例的 runtime 构造区）。③ 描述反向——`host/src/main/bindings/confirm-native.ts:23` 的 `request.client` 分支是把 `desktop`/`agent` **从 OS 原生框里摘出来**交给渲染层 `ToolApprovalDialog`（无应答面即 `Promise.resolve('unavailable')`，不回落原生框），故装载审批是应用内对话框、不是原生框。④ 口径词见上一条 R2 的并列句。
- **R1 审计可见性差异（不是放行面差异）**：传输层自写的审计行仍用对端自报的 `client`（`packages/harness-runtime/src/mcp.ts` 里 `skills.*` 成功支与失败支各一处 `this.audit`，本批一字未动）⇒ 同一次外部调用在 `harness-audit.jsonl` 里会同时出现 `agent` 与 `mcp:agent` 两种形态。放行判定只看加前缀后的作用域。
- **三处计数按实测更正**：`AgentRunSnapshot`（`packages/harness-protocol/src/index.ts`）实为 **7** 键（声明块里有一行是注释）；`ToolConsentRequest`（`packages/harness-runtime/src/tool-pipeline.ts`）实为 **8** 键（此前流传的 9 是沿用未复算）；`HarnessAuditEntry`（`packages/harness-runtime/src/contracts.ts`）**8** 键成立。本批不在任何文档里新增这类计数句，只做既有处的更正。
- **复算后「不改才对」的项**：`host/src/main/locale.ts` 的 harness 词条区间、`apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx` 的 `authTierSessionId` 守卫行、`apps/desktop/src/renderer/src/workspace/authTiers.ts` 的 `BUILTIN_DEFAULT_TIER`/`authTierTableProblem()`/`UNGOVERNED_SURFACES` 三锚、`protocol-auth-tier-terms.test.ts` 的 3 枚与 `auth-tier-registry.test.ts` 的 17 枚——本批实测**未漂**，原值保留。
- **闸门扫描面实况**：`scripts/check-doc-refs.mjs` 的 `GATED_REQ_DIRS` 只含 1089 与 1091 两个需求目录的五件套，加上 `docs/test-evidence/` 的 1091 证据件、`docs/变更说明-2026-12-0`+`4`–`9` 起始的变更说明与本文件；1093 目录、`docs/CONTRACTS.md`、`AGENTS.md` 都**不在扫描面**，`.html` 与非 ASCII 文件名不被引用识别 ⇒ 本批对这后几份的「零位移」是自证结论，不是闸门证明。

## 第 24 轮（文档批）1097 授权档位真机四轮收口与当前态（2026-12-10，只改文档）

**本节锚点为 2026-12-10 快照**（被测基线 = HEAD `09b7f8c` + 工作树 157 条未提交改动），后续批次引用前须复算。本段是文档批：零源码 / 零测试改动、未 `git add`、未 commit、未 build、未跑迁移、未 `contract-snapshot --write`。上方各轮段落是轮次内读数，一律不覆写（覆写会把当时的取证变成假证据）；本段把 1097 的四轮真机验收（第 19 / 26 / 27 / 28 轮）按「逐轮 + 当前态」两层登记，并就地更正本批复算出的三处口径。**凭据面**：本段只落哈希、键名与计数，不含任何令牌或凭据内容。

### 逐轮判定（历史读数原样保留，细节以各轮报告为准）

| 轮 | 证据件 | 当轮结论 | 现在怎么读 |
| --- | --- | --- | --- |
| 第 19 轮（8 条判据 · 真机首验） | `docs/test-evidence/1097-accept/r19-verdict.md` | 有条件通过：判据 1 部分通过（`ask` / `auto` 分离腿未执行），判据 2…7 通过，判据 8 由用户本人点验、不代判；回收面四腿 (a)(b)(c)(d) 各取到真机读数；另登 11 条路由项（R-1…R-11） | R-1 与 R-3 已在第 25 轮落码修掉，其余 9 条路由项未动 ⇒ 当轮判定不改写，只在 `docs/test-evidence/1097-accept/r19-verdict.md` 末尾追加日期化 addendum |
| 第 26 轮（补测三条腿） | `docs/test-evidence/1097-accept-r26/r26-verdict.md` | 三条真机腿**未执行**（同一个已实测的阻塞链：无登录态 ⇒ 无会话 ⇒ 芯片不渲染，见 `apps/desktop/src/renderer/src/components/WorkspaceComposer.tsx:1198` 的 `authTierSessionId` 三元）；唯一真机读数是设置轴替代腿：`repickSameRestores:false` + `twoHopRestores:true` | 该轮自跑 3 次 build（`docs/test-evidence/1097-accept-r26/p950-build-recheck.out` 的 `BUILD_EXIT`），渲染层产物由第 19 轮的 `index-BM3L46WD.js` 换成 `index-DLee52Xi.js`；主包哈希仍 `6d28e356…` 的成因在第 26 轮报告 §2 已自证——第 25 轮只改渲染层源文件，主进程源码未动 |
| 第 27 轮（等一次真登录） | `docs/test-evidence/1097-accept-r27/r27-verdict.md` | 三条腿仍**未执行**：主窗口 20 分钟 60 次轮询 + 窗口外 4 分钟 12 次补检，`hasSession:true` 出现 0 次；实例按红线保留（未杀进程、未删 userdata） | 该轮的轮询探针把会话读成 `a.session`，正确路径是 `a.data.session`（桥面 `authLoad()` 返回 `{ok,data}` 信封）⇒ 探针是盲的，「窗口内确实没有登录」只能算时间线成立、不能当正面证据；本批不覆写该轮读数，改判以第 28 轮为准 |
| 第 28 轮（登录已就位 → 拆机） | `docs/test-evidence/1097-accept-r28/r28-verdict.md` | **有条件通过**：腿①（判据 1 分离 / R-5）真机通过；腿②（R-1 芯片轴回收后重新授权）四跳 ASKED→SILENT→ASKED→SILENT 完整通过；腿③（R-3 令牌过期）**未执行**，只有替代取证 | 腿②的「回收态同值重选」子面仍未执行——回收手段 `location.reload()` 会把渲染层内存与芯片显示一起清掉，于是第 5 跳是一次值变化再授权（ask→allow）而非同值写 ⇒ 第 19 轮那枚 `REPICK_SAME ASKED` 至今没有被真机改判，只在单测层钉住 |

### 当前态（2026-12-10）

- **台账基线**：`npm run test`（仓根，两段相加）= **125 文件 / 1115 例**（第 29 轮复跑：desktop 段 116 文件 1042 例 + react-ui 段 9 文件 73 例；第 26 轮记的 1112 例与其差 3 例，差额全部落在第 29 轮新增的三枚用例上）；档位相关 7 文件 **87 例** 绿（第 28 轮记 84 例），读数在 `docs/test-evidence/1097-accept-r29/p931-vitest-r29.out` 的 `Tests` 行。〔2026-12-10 第 35 轮 · 同步批复跑（记第 34 轮实况）：仓根 npm test 现值 = desktop 段 117 文件 / 1073 例 + react-ui 段 9 文件 / 73 例 ⇒ 两段相加 126 文件 / 1146 例，EXIT 0（另有 harness-agent 28、harness-core 12、harness-llm 16 枚 node --test 用例，不在「两段相加」口径内）。与本行 1115 例的差额 = 第 33 轮新建的落盘测试件 +1 文件（desktop 段 116→117 文件）与两批共 +31 例（该件 16→25 例、auth-tier-composer-dom.test.tsx 25→28 例，后者 HEAD 是 576 行 / 现树 707 行）。上面 1115 例按第 29 轮时点读数保留、一字未改写。本批复跑读数在 docs/test-evidence/1097-accept-r35/e35-02-npm-test.out〕
- **外部链的免应答是宿主进程级作用域，不是会话级**：那枚镜像位是 `host/src/main/external-confirm-policy.ts:21` 的单值 `slot`，缺省形态取 `packages/harness-protocol/src/desktop-ipc.ts:803` 的 `DEFAULT_EXTERNAL_CONFIRM_POLICY`（`policyOverride: 'ask'`），写侧唯一入口是同文件的 `setExternalConfirmPolicy()`。⇒ 任一会话抬到 `full-access` 覆盖整进程的全部外部调用，任一回收腿也打回整进程；这与判定核 `packages/harness-runtime/src/tool-pipeline.ts:64` 里按 `scope = run.sessionId ?? client:<run.client>` 记账的会话级放行集合是两套东西。本批按「保持现状 + 文档明写」落这条口径，不改 `host/`、`packages/` 任何代码，也不改六语 `full-access` 的档名文案。
- **回收面五腿 + 一处重镜像 = 已落码（第 29 轮起）**：`host/src/main/harness-plugins.ts:228` 的 `setExternalConfirmPolicy(null)`（切账号）、`apps/desktop/src/renderer/src/App.tsx:575` 的 `resetAuthTierMemory()`（挂载同步）、`apps/desktop/src/renderer/src/App.tsx:501` 处的 `resetAuthTierMemory()`（登出腿）、`apps/desktop/src/renderer/src/App.tsx:516` 处的 `resetAuthTierMemory()`（令牌过期腿，第 25 轮 R-3）、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 的 `resetAuthTierMemory()`（**同机换账号不登出腿**，第 29 轮 A1：宿主 `host/src/main/bindings/ipc/auth-ipc.ts:20` 的 `notifyAccountChange` 在 `previousUserId !== nextUserId` 时广播，登出与否都会走到），加会话收敛重镜像 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:141` 的 `pruneSessionTiers()`（命中镜像源**且无存活会话持同档**时由 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:145` 的 `pushExternalConfirmPolicy` 按生效链默认层重推，第 29 轮 B1 收严），调用点 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1369` 的 `pruneSessionTiers` 与 1088 的 `pruneAgentContext` 共用同一份 id 清单。渲染层复位面恰好**四处**调用，由 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:188` 的 `sites` 计数断言钉住（挂载 / 登出 / 令牌过期 / 换账号四条腿各另有函数体同形锁）；产物层同名计数在 bundle 里是 5，它把 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149` 的 `resetAuthTierMemory` 定义行也计入，真生产调用是 4。**第 30 轮两处精确化**：其一，钉「四处」的是两枚计数锁而非一枚——`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:69` 的 `toHaveLength(3)` 只数 `App.tsx` 文件内，`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:189` 的 `toBe(4)` 才跨文件，且「四处」只含渲染层（不含宿主 `host/src/main/harness-plugins.ts:228`），与「五腿」差一层口径；其二，`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 那条换账号腿之所以必需（同形锁见 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:185` 的 `resetAuthTierMemory`），是因为渲染层没有自发的整页重载，而宿主侧唯一一处在归档导入收尾的 `host/src/main/bindings/ipc/data-ipc.ts:60`，换账号路径上没有它。〔2026-12-10 第 34 轮 · M-1/M-2 改判：本行标题那句「一处重镜像」按第 29 轮时点保留，实况是**六处镜像推送点**——auth-tier-prefs.ts 内 :104 芯片写、:137 设置页写、:145 会话 prune 重镜像、:152 复位收尾推、:341 工作区 prune 重镜像、:367 syncAuthTierMirror()（后两枚本批新增）；后者由 WorkspaceView.tsx 的 :824 自动回落与 :2443 的 selectWorkspace() 在两处作用域指针写入之后各调一次。工作区指针此前是能改变生效链却没挂重镜像的第五个输入：从配了 full-access 的工作区切到未配的工作区，界面已回「逐次确认」而宿主位仍停在上一工作区推上去的 allow（fail-open），本批补上这条触发腿。另 M-1 把盘上行的 owner 由「只是载盘过滤条件」升成**删除闸**（auth-tier-prefs.ts 的 ownedRow() 与 dropOwnedSessionTier()），两条 prune 只收当下账号命中的行，别账号的行留在盘上等自己账号回收。当前态总述见 docs/CONTRACTS.md 第 330 行与 docs/02-需求/1097-授权控制交互/ 五件套的本批修订行。〕〔2026-12-10 第 36 轮 · 文档同步批：本行标题那句「一处重镜像」自第 34 轮起就仍偏低，现态总账是**六处镜像推送点 + 七枚作用域指针写点**——syncAuthTierMirror() 的调用面由两枚补到七枚（WorkspaceView.tsx 的 :824 / :1452 / :1565 / :2443 / :2475 / :2573 / :2639，随 4692bf0 入库），枚数由落盘件 ⑤ 组那枚表驱动锁钉住（WRITES 逐枚 + writeLastWorkspace( 全文本计数恰 7）；本行标题与正文按第 29 轮时点保留、不覆写，当前态以 docs/CONTRACTS.md 第 330 行与本文件末尾那节为准。〕
- **腿①（R-5 分离）通过**：默认档 `auto-approve` 下 `skill_load` 不抬应用内框、审计无 `skills.load:denied`、`skills.autoapprove` 不落行，而出图工具仍按 `packages/harness-tool/src/skills/skill-load.ts:28` 的自声明 `policy` 询问 ⇒ 「默认档零注入 + 装载免应答」与「最严档要问」两条口径同时被真机坐实。
- **腿②（芯片轴回收后重新授权）四跳通过、同值子面未执行**：四跳读数在 `docs/test-evidence/1097-accept-r28/p160-c5-rearm-reload.out` 的 `VERDICT` 行（`fourHopComplete:true`）；同值子面要严格复现只剩两条生产路径——`authSave` 换账号、或删掉承载 `pushedTier` 的会话触发 `pruneSessionTiers`——本批一律禁止 ⇒ 记**未执行**（不是不通过），单测层由 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:138` 的 R-1 效力例覆盖。
- **腿③（令牌过期）未执行**：生产链唯一入口是 `apps/desktop/src/renderer/src/runtime/services/auth.ts:102` 的 `onUnauthorized`（要命中必须让真实账号的在途请求吃到 401，即真登出 / 服务端撤销 / 中间人拦截，本批一律禁止），桥面 103 枚键里没有「让当前会话立刻过期」的入口（`docs/test-evidence/1097-accept-r28/p130-c9-trigger-probe.out`）⇒ 收口口径 = 三条替代取证全绿：锁①（`p921-locksites28.out` 给出 `resetAuthTierMemory` 定义 + 恰好三处生产调用，并在 bundle 里逐一对上挂载链）、锁④（同文件的账号切换 / 过期链装配 + `p920-artifacts28.out` 的 `LOCK_MAIN.setExternalConfirmPolicyNull: 1` 与 `cancelOwnerThenNull_normalized: 1`）、单测 7 例绿；真机面维持未执行（第 26/27/28 三轮实测一致）。
- **同值早退撤除的产物层证据（三层，互不派生）**：对 `apps/desktop/out/renderer/assets/index-DLee52Xi.js` 全文计数 `sessionTiers.get(sessionId) === tier` = 0（`docs/test-evidence/1097-accept-r26/p950-build-recheck.out` 的 `SHORT_CIRCUIT_IN_BUNDLE_COUNT`、`docs/test-evidence/1097-accept-r27/p920-artifacts.out` 的 `LOCK_RENDERER` 行）；bundle 内 `writeSessionTier` 函数体整段直读，末句无条件推送；`docs/test-evidence/1097-accept-r28/p920-artifacts28.out` 在同指纹产物上复算同值。源码侧对应位置是 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:95` 的 `writeSessionTier`（第 19 轮报告当时记的 `:101` 已是撤除说明注释的行位）。〔2026-12-10 第 34 轮 · 产物换代：本行对旧产物的三处计数只能作第 19/26/28 轮时点台账、不可复跑——npm run build 之后现树渲染层入口是 apps/desktop/out/renderer/assets/index-JSVcLXeO.js（2,279,214 字节、mtime 2026-12-10 19:10:34、sha256 前缀 53ab3d4d975a41a951c8、md5 a59d53bb483ea4693af23beec7b3c0aa），其内 spaceforge.authRunTier 出现 1 次 ⇒ 落盘面已进产物；旧件 index-DLee52Xi.js 与 index-CgSwn3La.js 随重建清出盘上。宿主产物 out/main/index.js 与第 30 轮基线逐字符同值（md5 6c12775a40ed634f8cc6f185628e8ed7）⇒ 本批宿主面零变化，与 contract-snapshot --check 零漂移互证。读数在 docs/test-evidence/1097-accept-r34/e34-02-artifact-lock.out。残余缺口照旧：压缩后函数名被抹平，M-2 的调用点证据只能由源码锁与真机腿承担，产物 grep 证不了挂载。〕

### 残余与未覆盖（按实测写，不得读成已修）

- **设置轴同值吞写未修**：根因在共享件 `ui/react-ui/src/utils.ts:35` 的受控同值早退（`Object.is` 比较），不在档位模块。现状口径两句并列：**设置页要两跳才恢复**（第 26 轮替代腿读数），**芯片轴可原地复位**——`apps/desktop/src/renderer/src/components/workspace/AuthTierMenu.tsx:127` 的 `state.select` 由确认钮无条件触发；芯片侧的写入面是 `apps/desktop/src/renderer/src/components/workspace/AuthTierChip.tsx:58` 的 `writeSessionTier`（每次点选都调）。芯片轴那条缺真机读数（见上）。`ui/react-ui` 是已发布包，受控语义外溢到全部下拉与开关，改它要另批授权。
- **本批新增/改写的测试文件不在 `npm run typecheck` 射程（真实缺口，非省略）**：实测更正工单前提——仓内**没有** `host/tsconfig.node.json`（`host/` 目录下无 tsconfig），两份桌面工程配置里也**没有 `exclude` 字段**：`apps/desktop/tsconfig.web.json:27` 与 `apps/desktop/tsconfig.node.json:31` 的 `include` 白名单只列 `src/renderer/src/**`、`src/preload/**`、`src/shared/**`、`../../core/**` 与 `../../host/src/main/**`，测试目录是被**根本不覆盖**排除在外的（`grep -rn tests --include='tsconfig*.json' .` = 0 命中）。⇒ `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` 与 `host/tests/main/external-policy-account-reset.test.ts` 只由 vitest 绿 + 人工复核兜住，`npm run typecheck` EXIT 0 **不代表**它们被类型检查过；同理 `apps/desktop/tsconfig.web.json` 开了 `noUnusedLocals` 也管不到测试文件。
- **证据可见性已修，历史读数不改**：`docs/test-evidence/1097-accept-r26/` 原有 5 份 `.log` 命中 `.gitignore` 的 `*.log` 规则、对 `git status` 隐身，本批已改名 `.out`（`checkdocs-r26.out` / `vitest-desktop.out` / `vitest-root.out` / `snapshot-r26.out` / `mock.out`），五份 md5 改名前后逐字节相同，`docs/test-evidence/1097-accept-r26/r26-verdict.md` 的两处件名引用同批改齐；改名后 `git check-ignore` 对整个目录复核为**空**（退出码 1 = 无命中）。**未改名也不补写**的一处：该目录 `p950-build-recheck.out` 正文提到的 `build-r26b.log` 从未入库（只在取证人本机），属断链引用，登记为缺口。
- **1097 没有五件套**：`docs/02-需求/` 现存最大编号目录是 `1093-DSH架构全量对齐`，1094–1097 都没有需求目录 ⇒ `npm run check:docs` 的第一段（五件套形式检查，现记 25 个目录 × 5 份）对 1097 这支**无从复算**，本批的落码口径只由本文件、`docs/CONTRACTS.md`、`AGENTS.md` 与 `docs/test-evidence/1097-accept*` 四份承载。是否补登 1094–1097 五件套待拍。
- **仍未收口的真机面**：判据 8（OS 通知恢复腿）自第 19 轮后没有新读数，且属用户本人点验项；腿①若要「真出图」正证需另批计费授权；第 28 轮末尾列出的四项待拍（回收态同值写的授权、腿③的可控凭据批、仓外取证实例残余与脚本目录处置）本批一律未处置。

### 本批命令与退出码（文档批写完后现跑）

| 检查 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| 文档闸（四段） | `npm run check:docs` | 0 | 五件套通过（25 目录 × 5 份）；引用闸通过：14 份文档、共 **2121** 条引用（本段净增 21 条），强 987 / 弱 723 = **42.3%**（上限 45%），死路径 65 条全部逐条点名豁免（判失败 0）、简写锚 0 条、判定集外行锚 30 条；包边界通过；智能体词表门禁通过 |
| 证据可见性 | `git check-ignore -v docs/test-evidence/1097-accept-r26/*` | 1 | 无任何命中（改名前 5 条命中 `*.log`） |
| 零源码改动 | `md5sum` 四枚代码件 | 0 | `apps/desktop/src/renderer/src/App.tsx` = `2d037efdf501b97715d76909be3552f9`（700 行）、`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` = `ca93441b494f47edacfa3df1184fce63`（219 行）、`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` = `8d658d4e69cbcfa4f461d3c189f29dac`（176 行）、`host/tests/main/external-policy-account-reset.test.ts` = `2d401f3b5cab84afd2ec83f9b1443049`（203 行）——四枚与第 26/27 轮记录的基线逐字相同。〔2026-12-10 第 33 轮 · 同步批复算，原值按「第 26/27 轮台账读数」保留、不覆写：本表四枚里现树已变两枚——`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` 现为 49dcbcfc30d6b31652bac148edb60ef6／342 行（落盘批在文末单段追加 123 行，1–219 行位未漂），`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` 现为 26ddd01c1396d06754f25a7d68e499dd／228 行（该文件自第 29 轮 B2 起就是 228 行，本行记的是第 26 轮那批的 176 行基线，属本表自身的滞后项）；未变的两枚复算同值：`apps/desktop/src/renderer/src/App.tsx` = 2d037efdf501b97715d76909be3552f9／700 行、`host/tests/main/external-policy-account-reset.test.ts` = 2d401f3b5cab84afd2ec83f9b1443049／203 行。本批另有一枚落码件不在本表内：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` = ed25f9a2894ee38186671609deff376e／3991 行（三处同行扩写，零行位位移）。〕〔2026-12-10 第 35 轮 · 收尾批〕本行括号里那两枚「现为」到本批已再度过期，实况为 apps/desktop/src/renderer/src/services/auth-tier-prefs.ts = 9fd65e03f00e9568b42b5e004db40abd／369 行、apps/desktop/src/renderer/src/components/WorkspaceView.tsx = 3508e40188090d6b2495bdf9d2c073bb／3991 行（两者行数与第 33 轮所记相同、内容已变，属「同长不同内容」）。本批另复算出第三枚同样过期的现值：apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts 现为 6eddfd006957cc026270a559bcafe91c／228 行（上面括号里记的 26ddd01c1396d06754f25a7d68e499dd 是第 34 轮 7 枚等行改写之前的值，行数列未变）。仍未变的两枚复算同值：apps/desktop/src/renderer/src/App.tsx = 2d037efdf501b97715d76909be3552f9／700 行、host/tests/main/external-policy-account-reset.test.ts = 2d401f3b5cab84afd2ec83f9b1443049／203 行。落盘件 apps/desktop/tests/renderer/auth-tier-storage.test.ts 现值 494 行 / 25 例 / 六个 describe，不在本表四枚之内；该件已随 d3605a4 入库。本行全部按「历史台账不新增可解析锚」的既定口径写成无反引号散文。〔2026-12-10 第 36 轮 · 文档同步批复算：本行括号里第 33/35 轮记的「现为」再度过期六枚，现值按 wc -l 与盘上 md5 复算为——auth-tier-prefs.ts = 7f337355e1ca5abb55796cc9afc061e9／369 行（9fd65e03… → 45cfd4e 只改 :364 组号注释）、WorkspaceView.tsx = 124485688dea9fcbd7d7b93602b22990／3991 行（3508e401… → 4692bf0 五枚指针写点补镜像）、auth-tier-host-mirror-reset.test.ts = 141efa420204ac8da37f438c607b4f14／228 行（6eddfd00… → ffbad31 读侧 :43）、auth-tier-storage.test.ts = 7924ad5a355f717917b0a21230152fd8／494 行（b4841e43… → :84 读侧收口；该件行数本行末已记 494，本批只换代 md5）、auth-tier-scope-mirror-r36.test.ts = 1fe3efc247f7dc63d4ade0515d1e7df5／167 行（a0b36234… → :62；该件由 4692bf0 新建）、auth-tier-composer-dom.test.tsx = a5021bbb49e2be71432eaf323c050596／707 行（047ae319… → :507-509 与 :699）。六枚行数与上一版记录全部相同，属「同长不同内容」；逐枚对照表在 docs/test-evidence/1097-accept-r36/e36-08-docs-sync.md。〕 |
| 本文件零位移 | `node -e` 取前 1417 行拼回后算 md5 | 0 | 本段纯末尾追加：文件由 1417 行增至 **1458 行**（+41），前 1417 行拼回的 md5 = `a58d0da66dcbf01f30d918a24f3ea210` = 本批开工时整文件的 md5 ⇒ 上方所有历史段落逐字节未动、被闸内文档引用的 `:75/:285/:369/:456/:493/:523/:566-568` 全部不漂移；LF 未变（CR 计数 0） |

## 第 29 轮（评审返修批）换账号复位 / 镜像源按实况记账 / prune 不再过回收（2026-12-10，落码 + 台账同步）

**本节锚点为 2026-12-10 快照**（本批只动「档位回收」这一支：渲染层两枚源文件 + 两枚测试件 + 三份闸内文档，未 `git add`、未 commit、未跑迁移、`contract-snapshot` 只 `--check` 未 `--write`）。取数途中本工作树被外部连续做了三个 commit（现 HEAD `981b7ab`，此前开工基线记的是 `09b7f8c` + 137 条未提交改动），并暂存了 `docs/test-evidence` 下约 250 枚 png 的删除与 `.gitignore` 的四行新增 ⇒ **均非本批所为**，本批五项改动仍逐枚留在工作树（`git diff --numstat` 见下表）。上方各轮段落与第 24 轮的逐轮判定表一律不改写；本节只把「当前态」的两处计数面同步到新实况，并新开这段日期化正文。

### 五项落点（评审 A1 / A2 + B1 / B2 / B4，逐条实测）

- **A1 同机换账号复位**：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 的 `resetAuthTierMemory()` 是 `storeSignature` effect 内的同行扩写，排在同值守卫之后——守卫语句是 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1098` 的 `storeSignaturePrevRef.current` 比较（行内 `storeSignaturePrevRef` 的声明在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1096`，第 30 轮按实测把两行分列）——重载会话之前（prune 就在 `loadSessions()` 里跑，晚一步会拿上一账号残留的档位把宿主位又镜像回去）；import 侧同行扩写在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:82` 的 `pruneSessionTiers` 那条上。成因由三枚实测坐实：宿主 `host/src/main/bindings/ipc/auth-ipc.ts:20` 的 `notifyAccountChange` 只要 `previousUserId !== nextUserId` 就广播（不需要登出）、渲染层此前只有挂载 / 登出 / 过期三处复位、渲染层自身没有自发的整页重载。第 30 轮更正：上一批把第三枚成因写成「renderer 没有任何整页重载手段」不实——宿主侧确有一枚，在归档导入收尾的 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()`（计数口径见第 30 轮那节，登记句自身不带被计数模式串），而那枚重载之后接住档位内存的正是 `apps/desktop/src/renderer/src/App.tsx:575` 的挂载腿，`authSave` 换账号不触发重载 ⇒ 这条腿的必要性反而更强。该文件行数 **3991 不变**（同形锁 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:185` 的 `resetAuthTierMemory` 串）。〔2026-12-10 第 33 轮 · 同步批复算：那枚 import 行本轮又被同行扩写一次——第 82 行现追加 pruneWorkspaceTierDefaults 的引入（落盘批把工作区默认档的回收面并到同一处收敛），文件仍 3991 行、零行位位移；第 1100 行的 resetAuthTierMemory() 与第 1369 行的 pruneSessionTiers() 两处调用点本批复算同值。同形锁仍绿，但要写清它绿在哪一层：该锁用的是 toContain 子串判据，只校「那段 import 串还在」，行尾再挂一条 import 语句不会让它转红 ⇒ 它不校行尾形状，落盘批能过它并不说明形制未变。带行号的逐枚复算见 docs/test-evidence/1097-accept-r33/d33s-04-change-manifest.md。〕〔2026-12-10 第 34 轮 · 注：本行末尾那句「行尾再挂一条 import 语句不会让它转红」在本批不再成立——S-3 把两条同 specifier 语句并成一条四值 import 后，第 33 轮那枚 toContain 子串在源文件里出现 0 次，锁与源串都改成了合并形制（详见下一条的第 34 轮注）。本行其余读数复算同值：:1100 的 resetAuthTierMemory() 与 :1369 的 pruneSessionTiers() 两处调用点行位未漂、行内形制未变。〕
- **A2 镜像源按最后一次成功推送认定**：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:91` 的 `pushedTier` 记账由「调用即记」搬进 `.then()` 成功分支（失败支 `() => undefined` 不记账）；配套把 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:76` 的 ③ 号口径由「推送失败不改变本模块状态」改成实测的「推送失败不记账」——原句在 `pushedTier` 上是假注释。**不采**「prune 后无条件重镜像」，那会与 B1 的过回收叠加。**不采**「加读回通道」，协议面没有该入口（属未授权的传输形状变更）。
- **B1 prune 不再过回收**：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:145` 的 `pushExternalConfirmPolicy` 条件前加「仍存活会话是否持同档」那一眼（`![...sessionTiers.values()].some((survivor) => survivor === pushedTier)`），文档同步写在 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:141` 的 `pruneSessionTiers` 函数头与其紧邻注释上。该文件行数 **219 不变**。两枚反证并存：唯一镜像源被删 ⇒ 重推缺省（`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:197` 的 `pruneSessionTiers` 反证 A，即第 23b 轮主案不坏）；同档会话存活 ⇒ 一次都不多推（同文件 `:211` 的 `pushes` 计数仍为 2）。
- **B2 死 mock 撤除（选零位移路线）**：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:10` 现在放 `flushPushes` 助句，替换掉原先那枚 `vi.mock('@/services/desktop', …)`——它打在不在被测模块 import 图里的包上（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:2` 的 `desktopBridge` 是唯一桥面入口，而 bridge 已在同文件上层整层 mock），属死代码。选「换成一条真正需要的同形语句」而不是删行：删一行会让本文件行号整体 −1，把闸内引用的 `:57/:69/:138` 与既有证据件的行锚一起漂。A2 之后记账在异步成功分支，用例断言 prune 前必须让队列走完 ⇒ `:114` 与 `:133` 的 `pruneSessionTiers` 调用改为 `await flushPushes(); pruneSessionTiers(...)`，**期望值一字未改**。本文件 176 → **228 行**（末尾新增一个 describe、三枚用例）。〔2026-12-10 第 33 轮 · 同步批复算：prefs 那条 import 行现并排挂三枚引入（desktopBridge、prefsService 与 readLastWorkspace、authStore），「desktopBridge 是唯一桥面入口」那句按 import 图仍成立——该符号在文件内只此一处引入；测试文件第 18 行本轮补进 writeWorkspaceDefaultTier 的引入，行数仍 228，本行记的 :10 / :57 / :69 / :114 / :133 / :138 逐枚复算同值。〕
- **改既有断言一枚（原值 / 新值对比）**：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:89` 的 import 同形串——原值以 `import { pruneSessionTiers } from` 结尾，新值改为含 `resetAuthTierMemory` 的同形串（A1 改了 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:82` 的 `pruneSessionTiers` import 形制，锁不跟着改就是一次假绿）。〔2026-12-10 第 33 轮 · 同步批：同一行本轮又加了一条 import（pruneWorkspaceTierDefaults），第 82 行的行内形状再变一次，而测试文件第 89 行那枚锁是 toContain 子串判据、只包到 resetAuthTierMemory 那条语句为止 ⇒ 锁不必跟改也照绿，但它不校行尾；本行原句的「形制」二字按此读，不要当成整行等值锁。〕〔2026-12-10 第 34 轮 · 改判：本行末尾第 33 轮那句「锁不必跟改也照绿」在本批为假，须按三代形制并列读——原值（第 29 轮）：} from 前一条 agent-context-prefs 的收尾 + 独立一条只引 pruneSessionTiers 的 auth-tier-prefs 语句；第 33 轮值：同一行并排挂两条 auth-tier-prefs 语句（一条引 pruneSessionTiers / resetAuthTierMemory，一条引 pruneWorkspaceTierDefaults）；第 34 轮值（S-3 合并导入）：并成一条花括号四值 import，四个 specifier 是 pruneSessionTiers、pruneWorkspaceTierDefaults、resetAuthTierMemory、syncAuthTierMirror。WorkspaceView.tsx 第 82 行的行号一字未漂、行内容全变，第 33 轮那枚子串（包到 resetAuthTierMemory 那条款式为止）在文件里计数为 0 ⇒ auth-tier-host-mirror-reset.test.ts 第 89 行与 auth-tier-storage.test.ts 第 ⑤ 组的源码锁都已改写成合并串；反向注入探针 P-S3 把源文件的合并串拆开即令这两枚锁变红，读数在 docs/test-evidence/1097-accept-r34/e34-01-probes.out 的 15 条基线里（PROBES_EXIT=0）。本行原句的「形制」二字自本批起按「整行等值锁的等价子串」读，不再是不校行尾的子串判据。〕
- **B4 假件返回值回到闭集**：`host/tests/main/harness-plugin-cascade.test.ts:72` 的 `confirm` 由 `async () => true` 改为 `async () => 'allowed-once' as const`。`ConfirmOutcome` 是五元闭集（`packages/harness-core/src/services.ts:41` 的 `ConfirmOutcome`，取值 `allowed-once` / `allowed-session` / `rejected` / `cancelled` / `unavailable`），布尔不在其中；判定分支在 `packages/harness-runtime/src/tool-pipeline.ts:121` 的 `decision` 一串里只拦 rejected / cancelled / unavailable / allowed-session，其余落穿即放行 ⇒ 旧假件「碰巧」等价，但把拒绝分支的可达性写成了不可证。**诚实义务已履行**：改前、改后各跑一次该文件，均 **3 例全绿、EXIT 0**，无断言由绿转红或由红转绿（三例名 = 卸载 comfy-gateway / skill-registry / skill-provider-custom 三条级联腿，逐例断言只查插件状态与工具集，不含 confirm 取值；变的是 `call.decision` 与审计 payload 由 `true` 变 `'allowed-once'`）。

### 回退探针（反向注入 ⇒ 每枚新断言都要变红）

三枚都是**整行替换**（行号零位移），跑目标用例后从临时备份整文件还原并复核 md5 回到落码值；脚本与逐枚读数在 `docs/test-evidence/1097-accept-r29/p940-probes29.out`（驱动件 `docs/test-evidence/1097-accept-r29/scripts/r29-rollback-probe.mjs`），复跑三枚结果一致。

| 注入 | 改回的行 | 变红用例 | 其余用例 | 还原 md5 |
| --- | --- | --- | --- | --- |
| 拆掉 A1 接线 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 去掉 `resetAuthTierMemory(); ` 前缀 | 「源码锁⑤（A1）」（`expected … to contain 'resetAuthTierMemory(); void handlersR…'`，测点 :185） | 9 passed / 10 | 命中 `54b62610…` |
| A2 搬回结算前 | `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:91` 退回 `pushedTier = tier; void` 调用前记账形 | 「效力层（A2）」（`expected [ …(2) ] to have a length of 3 but got 2` ⇒ 宿主位被永久留在 `allow`） | 9 passed / 10（B1 反证、R-1、主案不受影响） | 命中 `49c4fc6f…` |
| 去掉 B1 那一眼 | `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:145` 退回 `if (droppedMirror)` 单条件 | 「效力层（B1）」反证 B（`expected [ …(3) ] to have a length of 2 but got 3`） | 9 passed / 10（反证 A 在两形制下都绿 ⇒ 本枚只锁过回收那侧） | 命中 `49c4fc6f…` |

### 门禁与退出码（本批跑完现记）

| 检查 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| 目标件（node 项目） | `npx vitest run --project node tests/renderer/auth-tier-host-mirror-reset.test.ts` | 0 | 10 passed (10)（探针前、探针后各一次，同值） |
| 宿主主进程面 | `npx vitest run --project node ../../host/tests/main` | 0 | **51 文件 / 382 例** 全绿 |
| 渲染层 DOM 面 | `npx vitest run --project dom tests/renderer` | 0 | **15 文件 / 117 例** 全绿（含 `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx` 的 22 例） |
| 档位相关 7 文件 | `npx vitest run`（七枚件名，见证据） | 0 | **7 文件 / 87 例**（第 28 轮记 84 例，+3 = 本批新增），读数 `docs/test-evidence/1097-accept-r29/p931-vitest-r29.out` |
| 仓根全量 | `npm run test` | 0 | **125 文件 / 1115 例** = desktop 段 116/1042 + react-ui 段 9/73 |
| 包边界 | `node scripts/check-package-boundaries.mjs` | 0 | 六层依赖矩阵、秩与环检测通过 |
| 契约快照 | `node scripts/contract-snapshot.mjs --check`（**不带 `--write`**） | 0 | 4 个工具、`skills.list` 11 字段，与入库快照一致 ⇒ 本批未动协议面 |
| 智能体词表 | `node scripts/check-agent-keywords.mjs` | 0 | 键集 8 == manifest 8；词条槽 158；黑名单 7 条未回表 |
| 文档闸（四段） | `npm run check:docs` | 0 | 14 份文档、**2155** 条引用（第 24 轮记 2121，本批 +34）；强 1017 / 弱 727 = **41.7%**（上限 45%）；死路径 65 条全部逐条点名豁免、判失败 0；简写锚 0 条；首轮 8 项不符、二轮 2 项、三轮通过（不符原因全部是新写锚点的 basename 简写与「符号不在被引行」，一律按实测改锚，未加豁免、未改任何代码期望值） |
| 类型 + 产物 | `npm run build -w @soforge/desktop`（含两段 `tsc --noEmit`） | 0 | 新产物见下节；`ui/react-ui` 一字未改 |

### 产物层复算（本批改了渲染层源码 ⇒ 旧产物失效）

读数落盘 `docs/test-evidence/1097-accept-r29/p920-artifacts29.out`（脚本 `docs/test-evidence/1097-accept-r29/scripts/p920-artifacts29.mjs`）。渲染层 bundle 由第 26–28 轮的 `index-DLee52Xi.js`（2274670 B）换成 **`index-CgSwn3La.js` / 2274788 B**，mtime `2026-12-10T07:21:05.219Z`，sha256 `8c00d5415c3c2722d0ce68ff979c42c865a113b5efea88d29df115ad963219c7`，md5 `3e6d92863f2e073dd1b071da577c6e80`（旧名已从 `out/` 消失）；主进程包逐字节未变：`apps/desktop/out/main/index.js` 1051339 B，sha256 `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401`、md5 `6c12775a40ed634f8cc6f185628e8ed7`——本批没动 `host/` 源码，产物一致是自洽而非巧合。渲染层锁：`resetAuthTierMemory` 文本 5 枚 = 1 定义 + **4 处生产调用**，逐处归函数为「定义（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149` 的 `resetAuthTierMemory`）／换账号 effect／登出／令牌过期／挂载 effect」（bundle 里匿名箭头回调不构成具名函数头，故挂载与换账号两处的「最近具名函数」分别报成 `runPlanAction` 与 `handleAppCommand`，实际落点由 context 串逐字对上源码锁）；`sameValueShortCircuitCount = 0`，且同批两条控制组证明这不是「按源码引号搜必然得 0」：`sessionTiers.set(sessionId, tier)` 命中 1、`sessionTiers.get(sessionId) === pushedTier` 命中 1 ⇒ 标识符在本产物里逐字存活。新落码三条也在产物中可见：`resetAuthTierMemory(); void handlersRef.current?.loadSessions()` = 1、`setExternalConfirmPolicy(value).then(() => { pushedTier = tier; }, () => void 0)` = 1（旧形 `pushedTier = tier; void` = 0）、B1 的存活会话条件 = 1。`pushExternalConfirmPolicy` 出现 5 处（定义 + 四处调用）。源码终值 md5：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` = `49c4fc6f193366572ad50bc33c06db50`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` = `54b626105d0182cb4a04230311dffb1b`、`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` = `9b848f21009a0f3617e926c7b7bbf7e8`、`host/tests/main/harness-plugin-cascade.test.ts` = `03124757431902fe326690d997667798`。其中 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 的 `resetAuthTierMemory()` 那行尾注释做过一次措辞修正（原句用了「整页重载模式串 + 命中 0」的绝对形，而登记句自身就含被计数串，属自指）；修正只动注释 ⇒ 行数仍 3991、重跑 build 后 bundle 逐字节不变，三枚探针在两版源码上各跑一遍红点一致（见 `docs/test-evidence/1097-accept-r29/p940-probes29.out` 末段）。**该修正后的措辞在复评中被判不实、已在第 30 轮改掉**：渲染层虽无自发重载，宿主侧仍有一枚在 `host/src/main/bindings/ipc/data-ipc.ts:60`，本行只作过程记录。

### 本批仍覆盖不到 / 与实况不符之处

- **A2 的两条竞态残余（第 30 轮按实测改判，勿再读成第 29 轮的口径）**：① 同一 tick 内「推送在途 + 立刻删掉该会话」⇒ `pushedTier` 尚未结算，prune 判不出镜像源、少一次重镜像；可达窗口比上一批记的窄——人手序「点档 → 删会话」的间隔远大于一次 invoke 往返，而「复位 → `loadSessions()` → prune」这一支不构成危害，因为 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:150` 的 `sessionTiers.clear()` 是同步的（`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149-152` 的 `resetAuthTierMemory` 不清 `pushedTier`，镜像源照旧留着）。② 「多次快速改档时 `.then()` 乱序结算、把镜像源记成最后落地那一枚」**改判为当前装配下不可达**，三条实测支撑：`host/src/main/bindings/ipc/app-ipc.ts:122-125` 的 `handle` 是同步体、`apps/desktop/src/preload/index.ts:161` 是唯一一条 `invoke` 通道、`host/src/main/index.ts:231` 是全仓唯一 `new BrowserWindow`；既有 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:133` 的 `flushPushes` 那枚用例本身就依赖 FIFO 结算序才成立。前提一变（handler 改异步 / 多窗口 / 新增通道）即回到可达，故按**条件性残余**留账。序号令牌收严方案按复评结论**不采**：它会把「重镜像推送在途、被更晚发出的旧推送覆盖」这一新形状引进来，收益不抵不确定性。两者都只影响 prune 的比较基准，不影响运行载荷取档（那条走 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:217` 的 `authTierRunPolicy`，现取生效链）。〔2026-12-10 第 33 轮 · 同步批改判：本句原先还写着「prune 随后无键可比」，该前提自落盘批起**只在内存这一侧成立**——同段第 151 行在 clear 之后调 hydrateAuthTierMemory()，按当下 uid 把盘上会话行载回内存，prune 的扫描集合同轮改成「内存键 ∪ 盘上键」（同段第 144 行的 storedSessionTierIds()），所以复位之后 prune 仍拿得到键。方向不劣化：载回来的只属于当下账号，登录态缺失时 hydrate 直接早退、宿主位按默认链推 ask。故本条残余的窗口口径由「无键可比」改写为「清完又按归属载回」，属**削弱既有理由**、不是撤销该残余；②的三条实测支撑未受影响。〕
- **同机换账号这条腿只有单测与源码锁**：真机面在本环境**不可执行**——没有第二账号的凭据链（第 26/27/28 三轮已实测：合成账号卡 `boot`、MCP 401、无芯片），放宽红线也跑不通，**不是红线取舍**；第 29 轮本节原写「要跑通得改真实账号的 `authSave`（本批红线禁做）」把成因归错，第 30 轮改判。故「真机三条腿未执行」的结论不变，A1 仍是「落码 + 闸内锁、真机待补」的一面。
- **测试文件不在 typecheck 射程（延续第 24 轮的更正）**：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` 与 `host/tests/main/harness-plugin-cascade.test.ts` 都不在任何 tsconfig 的 `include` 里，只由 vitest 绿 + 人工复核兜住。
- **设置轴同值吞写未修**：根因仍在共享件 `ui/react-ui/src/utils.ts:35` 的受控同值早退，本批一字未改（该文件 md5 `28d85ca1e058424f6ebd995b905b0a61` 不变）。
- **工单自带锚点更正一处**：工单写 `host/src/main/bindings/ipc/auth-ipc.ts:17-23` 的 `handle(IPC.authSave,…)` 分支，实测形制起于 `host/src/main/bindings/ipc/auth-ipc.ts:16` 的 `handle(IPC.authSave, …)`，广播那一句落在 `host/src/main/bindings/ipc/auth-ipc.ts:20` 的 `notifyAccountChange` 上（17–23 里第 23 行已越出该分支）。本批按实测写。
- **`docs/test-evidence/1097-accept-r29/` 是本批新增目录**（三枚 `.out` + 两枚 `.mjs`），既有 `1097-accept*` 读数文件一律未删未改。


## 第 30 轮（评审返修批 II）措辞与口径校正：只改注释与文档、零行为改动（2026-12-10）

**本批范围**：复评报「阻断项 0、必改 5、精确化 2、登记不改 1」，逐条对盘后全部成立并落地。未动任何行为代码，未动任何用例与期望值；未 `git add`、未 commit、未跑迁移，`contract-snapshot` 只 `--check`。落点由 `docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs` 以「模式串命中恰 1 次 + 落点行号 == 申报行号 + 行数与 CRLF 不变」三重断言施加，逐枚读数在 `docs/test-evidence/1097-accept-r30/p930-patch30.out`。

### 零位移与历史不动的举证

- 行位复算（改写后与第 29 轮同值；〔2026-12-10 第 33 轮 · 同步批〕首枚行数已变，原值按当时读数保留：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` 当时 219 行、现 **342 行**——差异是文末单段纯追加（git 的 hunk 头是 @@ -219,0 +220,123 @@），1–219 行位一字未漂、另有 36 行为同行改写）；其余四枚本批复算同值：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` 3991 行（CRLF 3991）、`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` 228 行、`AGENTS.md` 116 行（CRLF 116）、`docs/CONTRACTS.md` 337 行。〔2026-12-10 第 35 轮 · 同步批复算（记第 34 轮实况），原值 / 新值并列，上面第 33 轮的读数一字未改写：prefs 342 行 → **369 行**（vs HEAD 仍是唯一一枚非等行 hunk @@ -219,0 +220,150 @@，其余 23 枚等行；1–219 行位未漂，但块 329–342 内构成变了——说明注释压掉一行、函数体加了一行，pruneWorkspaceTierDefaults 的签名由 :334 上移到 :333）；本批复算同值四枚：WorkspaceView.tsx 3991 行（确是 CRLF 3991）、auth-tier-host-mirror-reset.test.ts 228 行、AGENTS.md 116 行（CRLF 116）、docs/CONTRACTS.md 337 行；本文件 1590 行同值。另两枚只在本行记过别的数的：auth-tier-storage.test.ts 现 494 行 / 25 例 / 六个 describe（第 33 轮记 324 行 / 16 例 / 五个 describe），auth-tier-composer-dom.test.tsx 现 707 行 / 28 例（HEAD 576 行 / 25 例）。**行尾口径提醒**：本批用 node 逐文件数字节复算，prefs、本文件与 docs/CONTRACTS.md 都是纯 LF（CR=0），WorkspaceView.tsx 与 AGENTS.md 才是 CRLF；在 Git Bash 里用 grep -c 配 $'\r' 作模式会被吞成空模式、命中每一行而得出「CR = 行数」的假读数，凡按该法记的 CRLF 计数都须按字节数复核——上面第 33 轮那句「（CRLF 3991）」「（CRLF 116）」这次按 node 字节计数确认成立，未改。〕
- 拼回法复算：`docs/test-report.md` 前 1417 行 md5 仍是 `a58d0da66dcbf01f30d918a24f3ea210`（与第 24/29 轮同值）⇒ 历史段逐字节未动；本章之前的 1418–1509 区间里本批实际改动集合是 `1436 / 1465 / 1499 / 1503 / 1504` 五行（逐行对比改前备份所得，枚数与行号读数在 `docs/test-evidence/1097-accept-r30/p940-counts30-post.out`）。
- 源码终值 md5（本批只动注释，行数不变而内容变）：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` = `bf76e1606d096cdf19eb183490a7243e`、`apps/desktop/src/renderer/src/components/WorkspaceView.tsx` = `29b607d86247bc12d8dbad5730233ac0`、`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` = `ab1380ff56f2e117a808d8d2846afaa3`、`docs/CONTRACTS.md` = `363402307599fac9780bd1a4dbb8eccf`、`AGENTS.md` = `d0800925af817c205a03d218ae1338d3`。未授权面一字未动：`apps/desktop/src/renderer/src/App.tsx` = `2d037efdf501b97715d76909be3552f9`、`ui/react-ui/src/utils.ts` = `28d85ca1e058424f6ebd995b905b0a61`、`host/tests/main/harness-plugin-cascade.test.ts` = `03124757431902fe326690d997667798`。

### 七项落点（改前 → 改后，逐条实测）

| # | 位置 | 改前（原文摘录） | 改后要点 |
| --- | --- | --- | --- |
| 1 | `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1100` 尾注释 | 「renderer 没有任何整页重载手段」 | 改为「渲染层自身也没有任何自发的整页重载」，并点名宿主唯一那枚在归档导入收尾的 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()`；补上「那枚重载之后接住档位内存的正是 `apps/desktop/src/renderer/src/App.tsx:575` 的 `resetAuthTierMemory()`，而 `authSave` 这条路径不触发重载」⇒ 换账号这条腿的必要性反而更强 |
| 2 | `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:77` 的 ③ 号口径 | 「失败方向仍是『多问一次』」 | 双方向口径：抬档落空＝多问一次（保守、可自纠）；**回收（推 `ask`）落空＝少问一次的 fail-open**——宿主还停在 `allow` 而本模块内存与界面已回默认档，且协议面只开写侧通道（`host/src/main/bindings/ipc/app-ipc.ts:122` 的 `handle`）、无重试无读回 |
| 3 | `docs/test-report.md:1503` 的 A2 残余 | ② 记作「乱序结算把镜像源记成最后落地那一枚」 | ② **改判当前装配下不可达**（证据链见下节），按条件性残余留账；① 维持登记但把可达窗口写窄；序号令牌收严**不采**并写明理由 |
| 4 | `docs/test-report.md:1504` 的 A1 真机腿成因 | 「要跑通得改真实账号的 `authSave`（本批红线禁做）」 | 「本环境无第二账号凭据链，换账号腿不可执行（同第 26/27/28 轮），**非红线取舍**」 |
| 5 | 三处绝对形：`docs/CONTRACTS.md:330`、`AGENTS.md:51`、`docs/test-report.md:1465` | 均写成「渲染层整页重载模式串 + 命中 0」的绝对形，且登记句自身就含被计数串 | 三处统一改为「渲染层自身没有自发的整页重载 + 宿主唯一一处在 `host/src/main/bindings/ipc/data-ipc.ts:60`」，新句一律不复述被计数模式串（自指消除）；另在 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:189` 的 `toBe(4)` 之后补注释：注入态下这枚计数锁被同用例前一条断言截住、未单独变红（第 29 轮已自陈于 `docs/test-evidence/1097-accept-r29/p940-probes29.out:16`） |
| 6 | `docs/CONTRACTS.md:330` 的取证句 | 「后者把「四处复位缺一即红」写成计数锁」 | 改为**两枚**锁：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:69` 的 `toHaveLength(3)` 只数 `App.tsx` 文件内三处，`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:189` 才跨文件数四处；加限定语「这四处只含渲染层，不含宿主 `host/src/main/harness-plugins.ts:228` 那条」⇒ 与同节标题「五条腿」的口径差一层写明。当前态那条同样补写（`docs/test-report.md:1436`） |
| 7 | `docs/test-report.md:1465` 的行锚 | 把同值守卫锚在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1096` | 实测守卫语句在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1098` 的 `storeSignaturePrevRef.current` 比较，而 `storeSignaturePrevRef` 的声明在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1096`，两行分列（该串在两行都出现，旧锚不算断链，但散文精度不足） |

### ③ 号改判的证据链与不采纳由（按实测写）

- 同步体 handler：`host/src/main/bindings/ipc/app-ipc.ts:122-125` 的 `setExternalConfirmPolicy` 就地落位并 `return null`，不等任何 IO。
- 单通道：`apps/desktop/src/preload/index.ts:161` 是渲染层唯一一条 `ipcRenderer.invoke` 写侧入口（该通道名在 src 内只命中这条与 handler 那条）。
- 单窗口：`host/src/main/index.ts:231` 是全仓唯一一次 `new BrowserWindow`（`out/` 产物除外）。
- 闸内隐式依赖：`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:133` 的 `flushPushes` 那枚用例本身就靠「结算序 == 调用序」才成立 ⇒ 本批把这条依赖显式写进台账。
- ① 的窗口写窄：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:149-152` 的 `resetAuthTierMemory` 不清镜像源记账，但它同步执行 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:150` 的 `sessionTiers.clear()` ⇒ 复位之后 prune 无键可比，不构成危害〔2026-12-10 第 33 轮 · 同步批改判：「无键可比」自落盘批起只对**未登录 / 盘上无行**的形状成立——同段第 151 行的 hydrateAuthTierMemory() 会按当下归属把盘上会话行载回内存，prune 的扫描集合也并入盘上键（同段第 144 行的 storedSessionTierIds()），带登录态的复位之后 prune 照旧有键；本条残余因此不能靠「无键」注销，改按「载回的是本账号自己的档、抬档方向与界面一致」记账〕；有害的只剩「同一 tick 内推送在途 + 删掉承载镜像源那枚会话」，而人手序「点档 → 删会话」的间隔远大于一次 invoke 往返。
- 序号令牌**不采**：它只治「结算乱序」，却引入「重镜像推送在途、被更晚发出的旧推送覆盖」这一新形状（还得再配一层比较与丢弃规则），收益不抵不确定性。前提一变（handler 改异步 / 多窗口 / 新增通道）即回到可达，故按**条件性残余**留账而不是关闭。

### 计数复算（本批自己的读数，不引复评转述）

- 浏览器端整页重载模式串（口径见 `docs/test-evidence/1097-accept-r30/scripts/p940-counts30.mjs` 与 `docs/test-evidence/1097-accept-r30/scripts/p941-counts31.mjs`：模式串在脚本里拆写、计数集只取 `host`/`apps`/`packages`/`ui` 下的 `.ts|.tsx|.js|.mjs` 与 `docs/**` + `AGENTS.md` 下的 `.md|.mjs`）：**三段口径（第 31 轮复算，不带括号形）= 四棵源码树 0 行 / `docs` 下 `.md` 12 行 / `docs` 下 `.mjs` 3 行 = 15 行**。第 30 轮我报的 **14** 行差在最后一枚：那 3 行里有一枚是本批自己的补丁脚本 `docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs:38` 的 `throw` 守卫句——它为了防自指把该串**整写**进了取证树（计数脚本拆写故不自命中，补丁脚本没拆），属「登记句自身含被计数标记」的变体。故进度是：收敛前 **18** 行（`.md` 16 + `.mjs` 2；收敛掉 `docs/CONTRACTS.md:330`、`AGENTS.md:51`、`docs/test-report.md` 两行）→ 收敛后 **15** 行 → 把那枚守卫句也改成拆写形后回到 **14** 行；带括号形在 `.md` 集合上读数相同（12 行，四条被收敛的原句逐字都带括号，已从 `docs/test-evidence/1097-accept-r30/scripts/p930-edits30.json` 的 `old` 字段复核），所以两套写法只在 `.mjs` 上差那 1 枚。另两条控告：本批编辑表 `p930-edits30.json` 逐字存着收敛前原句（4 行）与 `docs/test-evidence/1097-accept-r29/p940-probes29.out`（1 行），`.json`/`.out` 不在计数集内 ⇒ 换扩展名集会得 19/20，引用本行请连口径一起引。⇒ 仓库级 grep 的命中数不能直接读成「代码内命中数」，这正是绝对形必须改的原因。
- 宿主端整页重载：源码内唯一一枚在 `host/src/main/bindings/ipc/data-ipc.ts:60`（本段只给枚数与位置，不复述模式串）。
- 镜像位的读侧通道：**0 枚**——全仓 `git grep` 找不到任何读侧键名（口径见 `docs/test-evidence/1097-accept-r30/p940-counts30-post.out` 的 `EXTERNAL_POLICY_GET` 行）⇒ fail-open 无读回。
- 产物层同值早退：`sameValueShortCircuitCount` 仍 **0**，两条控制组各命中 1（见下文产物层段）⇒ 真阴性而非「按源码引号搜必然得 0」。

### 反向敏感性（注释批也要能被证伪）

- 文档锚：把新写的 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()` 锚向前挪两行（挪到 `db.importFrom` 那一行）⇒ `npm run check:docs` 由 0 变 **1**，报「14 份文档 2171 条引用 1 项不符」并点名「要找『reload』，符号取自同行 3 字符外的行内代码」，还把实际内容打出来；改回后 md5 回到 `78d9849b10673f1137a57b1f94778e61`，复跑 EXIT 0。
- 闸的射程边界（第 30 轮发现、第 31 轮按脚本实态钉锚）：`scripts/check-doc-refs.mjs:50-57` 的 `targetDocs` 拼装扫描集——两个五件套目录常量在 `scripts/check-doc-refs.mjs:49` 的 `GATED_REQ_DIRS`、`docs/test-evidence` 下只收 `1091-` 前缀台账、`docs` 根下只收日期 ≥ 2026-12-04 的变更说明、再补一份 `docs/test-report.md`；输出文案里那句「14 份文档」由 `scripts/check-doc-refs.mjs:762` 的 `docsScanned` 插值而来 ⇒ 实测扫描面 **14 份**，**不含 `docs/CONTRACTS.md` 与 `AGENTS.md`**。三个后果如实写：① 这两份里历史上所有 `路径:行` 锚全在闸外，判不判都由不得闸，本批靠人工逐行复算兑；② 上一批我在两份里新写的锚点（含 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()`）同样没有被闸门证明过，只算自查；③ 用户 2026-12-10 拍板：**第 31 轮不改闸门扫描集，另开一批评估纳入**——纳入预计会暴露这两份的历史错锚，届时需逐条改锚或逐条点名豁免。另记一条探针缺陷：失败提示里 `whereHint` 给的符号行可能偏一行（它给的是第 59 行，而实测 `reload()` 在 `host/src/main/bindings/ipc/data-ipc.ts:60`），照它改锚会改错；本句第一版把那个偏移写成了裸冒号行锚，被闸判「与 `docs/test-report.md` 自身第 59 行不符」一条失败，遂改成不带冒号的写法——裸行锚会被就近行内代码抢配符号，这是闸的真实行为而非误报。
- 零行为改动的证伪面：本批改完注释后重跑 `npm run build -w @soforge/desktop`，渲染层产物逐字节不变（见产物层段）⇒「只改注释」被产物指纹钉住，不是自述。

### 门禁与退出码（本批跑完现记）

| 检查 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| 目标件 | `npx vitest run --project node tests/renderer/auth-tier-host-mirror-reset.test.ts` | 0 | 10 passed (10)（本批只在 `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:189` 追加同句注释，用例数不变） |
| 档位相关 7 文件 | `npx vitest run`（七枚件名，读数 `docs/test-evidence/1097-accept-r30/p950-gates30.out`） | 0 | 7 文件 / **87 例** 绿 |
| 渲染层 DOM 面 | `npx vitest run --project dom tests/renderer` | 0 | 15 文件 / 117 例 绿 |
| 宿主主进程面 | `npx vitest run --project node ../../host/tests/main` | 0 | 51 文件 / 382 例 绿 |
| 包边界 | `node scripts/check-package-boundaries.mjs` | 0 | 六层依赖矩阵、秩与环检测通过 |
| 契约快照 | `node scripts/contract-snapshot.mjs --check`（**不带 `--write`**） | 0 | 与入库快照一致 ⇒ 协议面未动 |
| 智能体词表 | `node scripts/check-agent-keywords.mjs` | 0 | 键集 8 == manifest 8；词条槽 158；黑名单 7 条未回表 |
| 类型 + 产物 | `npm run build -w @soforge/desktop`（含两段 `tsc --noEmit`） | 0 | 产物指纹见下节 |
| 仓根全量 | `npm run test` | 0 | **125 文件 / 1115 例** = desktop 段 116/1042 + react-ui 段 9/73，与第 29 轮同值 ⇒ 本批未增删用例、也未令任何例翻红 |
| 文档闸（四段） | `npm run check:docs` | 0 | 追加本章**前**：2171 条引用，强 1026 / 弱 734 = **41.7%**（上限 45%），死路径 65 条全部逐条点名豁免、判失败 0，简写锚 0 条。逐轮终值：第 30 轮收口 2209 条 / 强 1041 / 弱 757 = 42.1%；**第 31 轮口径修正批收口 2215 条 / 强 1047 / 弱 757 = 42.0%**，判失败 0、简写锚 0（新增的 4 枚锚全判强断言：补丁脚本与 `scripts/check-doc-refs.mjs` 的三处）。中间态说明：章节落稿后第一跑是 2207 / 1041 / 755，其后为计数口径补写的行锚各加一条 ⇒ 完整读数见 `docs/test-evidence/1097-accept-r30/p960-checkdocs-r30-pre-chapter.out`（2171 那轮）与同目录 `p961-checkdocs-r31.out`（2215 这轮；同内容也覆盖写进 `p960-checkdocs-r30.out`，第 30 轮那组数保留在 `p990-final30.out`） |

### 产物层（预期注释被剥离 ⇒ bundle 逐字节不变）

`npm run build -w @soforge/desktop` 退出码 0 后复算（脚本 `docs/test-evidence/1097-accept-r30/scripts/p920-artifacts30.mjs`，读数 `docs/test-evidence/1097-accept-r30/p920-artifacts30.out`）：渲染层仍是唯一一枚资产 `apps/desktop/out/renderer/assets/index-CgSwn3La.js`，**2274788 B**、md5 `3e6d92863f2e073dd1b071da577c6e80`、sha256 `8c00d5415c3c2722d0ce68ff979c42c865a113b5efea88d29df115ad963219c7`，mtime 更新到 `2026-12-10T08:07:10.060Z` 而内容三项指纹与第 29 轮逐项相等 ⇒ 无需重钉；主进程包同样未变（1051339 B / md5 `6c12775a40ed634f8cc6f185628e8ed7` / sha256 `6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401`）。锁复算：`sameValueShortCircuitCount = 0`、控制组 `sessionTiers.set(sessionId, tier)` = 1 与 `sessionTiers.get(sessionId) === pushedTier` = 1、`resetAuthTierMemory` 文本 5 枚（1 定义 + 4 处生产调用）、`pushExternalConfirmPolicy` 5 枚、第 29 轮三条新锁各 1 枚而旧形 `pushedTier = tier; void` 仍 0、`pushedTier` 出现 4 处。逐处归函数按上下文串复核：A1 紧跟 `storeSignaturePrevRef.current = storeSignature;` 同一 effect 体内（bundle 里最近具名函数仍报 `runPlanAction`，匿名 effect 不具名）；A2 在 `pushExternalConfirmPolicy` 体内；B1 在 `pruneSessionTiers` 体内 ⇒ 本批「零行为改动」在产物层成立。

### 新增残余（复评发现，前 29 轮未登记）

- **回收推送落空＝fail-open，且无从读回**：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:91` 的 `pushedTier` 记账搬进成功分支之后，若某次推 `ask` 的 IPC 落空，宿主位停在 `allow`，而渲染层内存与界面都已回默认档；协议面只开写侧通道、无重试无读回 ⇒ 偏差会一直留在宿主里，直到下一次**成功**推送或任一复位腿触发。真机表现应为「界面显示逐次确认、外部技能链照旧免应答」，与第 25 轮撤掉的同值早退缺陷同形而方向相反。本批只登记与改注释，**未加读回、未加重试**（收严要动协议面加读侧通道，属未授权面）。
- **`check-doc-refs` 不覆盖 `docs/CONTRACTS.md` 与 `AGENTS.md`**：这两份行锚无闸兜底，每改一次都得人工复算；本批已复算并把该射程边界登记在上节。

### 建议未采纳一项（登记不改）

- 复评建议把 `apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx:28` 的 `useState` 初值改成与芯片同形的「即算即读」。本批不改：复评自己未能从 UI 构造出可达路径，且本批范围已定为「只改注释与文档」。触发条件写清：该初值只在挂载时算一次，而该组件头部注释自称「写后即时复读同一解析函数、不缓存派生态」只对面板自己的写复读成立——若档位在他处变化（复位腿或 prune 重镜像）而面板未卸载重挂，界面上仍是挂载那一刻的快照。修法与代价留给下一批拍板。

### 本批仍与实况不符之处（如实写）

- 工单称「1418–1509 是上一批自己写的」不完全属实：`git diff -U0` 实测第 29 轮只改了 `docs/test-report.md` 的两条当前态 bullet 与从 `:1459` 起追加的 51 行，故 1418–1433、1435、1437–1458 属更早批次文本，本批一律未动（本批动到的那一行属第 29 轮改写过的当前态 bullet，在可改范围内）。
- 工单把第二枚落点写成 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:76-77`，实测双方向口径全部落进 `:77` 一行即够（`:76` 讲的是「失败不记账」本身，无需改），故本批只改这一行。
- 台账基线 125 文件 / 1115 例未变是**预期**而非疏漏：本批按范围不动用例，测试件只在既有断言之上追加了同句注释。
- 本批仍未 `git add`、未 commit：未提交仍是那 7 枚，外加两枚新增未跟踪证据目录 `docs/test-evidence/1097-accept-r29/` 与 `docs/test-evidence/1097-accept-r30/`；HEAD 仍是 `64bc711`。既有 `docs/test-evidence/1097-accept*` 读数文件一律未删未改。
- 三条真机腿（同机换账号、芯片轴回收态同值重选、令牌过期）本批依旧**未执行**，成因已按第 4 项改为「无第二账号凭据链」——放宽红线也跑不通。
- 真实档案只读比对已跑：`auth.bin` 仍 **1399 B**、mtime `2026-12-09T09:13:34.774Z`（本批未启动应用、未触碰凭据面），sha256 前缀 `8c613f8d`——工单给的这枚前缀是 **sha256 而非 md5**（该文件 md5 是 `8b8bd957…`），延续第 27 轮那条同名更正；指纹读数在 `docs/test-evidence/1097-accept-r30/p970-profile-readonly.out`，凭据正文一律未落盘。

## 第 34 轮 · M-1/M-2 与 S-1…S-5 落码（本节由第 35 轮 · 同步批补写，落码在上一批）

- 本节性质：第 35 轮 = 纯文档同步批，只把上一批（第 34 轮修复批）的盘面接进文档，未改任何源码、测试与词条。入库口径本批收尾时刷新：源码与测试已由用户提交为 d3605a4（main 领先 origin/main 5 个提交、未推送），本批文档与其取证读数仍在工作树未提交、待随下一批入库。下列每条都在本批按 node 读行 / wc -l / git diff -U0 复算过，工单口径与实测不符处写在「本批复算更正」里。

| 条目 | 落码实况（本批复算） | 复算依据 |
| --- | --- | --- |
| M-1 · owner 升为删除闸 | 会话侧 prune 在 :144 的循环里把盘上删除交给 :345 的 dropOwnedSessionTier()，后者只在 :346 的 ownedRow() 判定命中时才真删；工作区侧在 :333 的 pruneWorkspaceTierDefaults() 内以 :335 的 owned 过滤先行收窄，:339 的 continue 只处理本账号行 ⇒ 第 33 轮那句「盘上行的 owner 只是载盘过滤条件，不作为保留理由」作废，越界删别账号授权行的路径被关掉，别账号的行留在盘上等自己的账号回收 | apps/desktop/src/renderer/src/services/auth-tier-prefs.ts 第 144 / 333 / 335 / 339 / 344 / 346 行逐行直读；效力例在 auth-tier-storage.test.ts 第 ④ 组（换账号复位与不越界删，两例按 M-1 改判） |
| M-2 · 镜像触发面 4 → 6 处 | 档位模块内 pushExternalConfirmPolicy 的调用点现为 :104（芯片写会话档）、:137（设置页写工作区档）、:145（会话 prune 重镜像）、:152（复位收尾推默认层）、:341（工作区 prune 重镜像，本批新增）、:367（syncAuthTierMirror()，本批新增）；:366 的 syncAuthTierMirror 导出由 WorkspaceView.tsx 的 :824 自动回落与 :2443 的 selectWorkspace() 各调一次，两处都紧贴同线的 writeLastWorkspace 指针写入〔2026-12-10 第 36 轮 · 文档同步批注：本行是第 35 轮对第 34 轮实况的时点复算，「两处」到本批已补到七枚 WV 指针写点（:824 / :1452 / :1565 / :2443 / :2475 / :2573 / :2639，随 4692bf0 入库），场景名分别是自动回落 effect、loadSessions()、refreshAfterSync()、selectWorkspace()、handleAddWorkspace()、reloadWorkspaceRecords()、selectSession()；prefs 那六枚推送点行号一字未漂，本批逐行直读复算 :104 / :137 / :145 / :152 / :341 / :367 仍各命中一次 pushExternalConfirmPolicy，:366 仍是 syncAuthTierMirror() 的导出行〕 | 上述六枚行号逐行直读命中 pushExternalConfirmPolicy，两枚 WorkspaceView 行号逐行直读命中 writeLastWorkspace 与 syncAuthTierMirror；装配线源码锁在 auth-tier-storage.test.ts 第 ⑤ 组，效力例在第 ⑥ 组 |
| S-1 · 设置页作用域前置判据 | 界面条线改用 hasTierScope()：SettingsAuthTierSection.tsx 第 5 行引入该函数，第 29 行算出 scoped，第 45 行与第 51 行按 scoped 决定是否渲染「按工作区存本机」两句说明，第 61 行给 UiSelect 挂 disabled={!scoped} ⇒ 无工作区作用域时下拉不可用、也不落写，界面不再承诺一件做不到的事（第 34 轮前那句「（存本机）」在无作用域态是假话）；文件仍 97 行，六处等行改写 | apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx 第 5 / 29 / 45 / 51 / 54 / 61 行直读；S-1 效力例在 auth-tier-storage.test.ts 第 ⑥ 组末两例 |
| S-2 · 空名单整轮跳过 | 两条 prune 各加一道护栏：会话侧 :143 在名单为空且 storedSessionTierIds() 非空时直接 return（内存与盘都不动），工作区侧 :336 同形（名单为空且 owned 非空即 return）⇒ 无桥 / 工作区同步失败传进空名单时不再把盘上会话行与工作区默认档抹光；收严反证也落了：空名单且盘上也没行时空转不报错 | apps/desktop/src/renderer/src/services/auth-tier-prefs.ts 第 143 / 336 行直读，成因写在第 142 行的行内注（指向 WorkspaceView.tsx:1430 那条 listWorkspaces 兜底返回空数组的腿）；两例在 auth-tier-storage.test.ts 第 ⑥ 组 |
| S-3 · 合并 import | WorkspaceView.tsx 第 82 行原有两条同 specifier 的 auth-tier-prefs 语句，本批并成一条花括号四值 import（pruneSessionTiers、pruneWorkspaceTierDefaults、resetAuthTierMemory、syncAuthTierMirror）；行号未漂、行内容全变，文件仍 3991 行、numstat 5/5 且非等行 hunk 0 枚 | node 计数：该文件内 from 到 auth-tier-prefs 的语句现为 1 条（原 2 条），第 33 轮那枚锁子串现计 0 次；两枚源码锁已改合并串（见本文件第 1469 行的第 34 轮注） |
| S-4 · 测试口径（同值重写也推盘） | auth-tier-storage.test.ts 现 494 行 / 25 例 / 六个 describe（第 33 轮是 324 行 / 16 例 / 五个 describe），其中 :155 那例把「同值重写照旧推盘也照旧推宿主」写成断言（第 25 轮撤同值早退那条口径的落盘侧对应物） | grep 行号复算：六个 describe 在 :120 / :168 / :201 / :240 / :328 / :398，test 调用共 25 枚（该仓测试用 test 而非 it 作调用名，本批据此更正工单里「25 枚 it」的说法） |
| S-5 · 本批改判的文档面 | 上一批按工单口径不动 docs/**，只交清单 docs/test-evidence/1097-accept-r34/d34-01-docs-sync-list.md；本批（第 35 轮）才是落地那批：docs/CONTRACTS.md 第 330 行的四处当前态、本文件六处等行注与本节、五件套的 A1 七枚 :334 → :333 与行数口径全部落盘，零行位位移 | 见 docs/test-evidence/1097-accept-r35/d35-01-change-manifest.md 的逐枚原文 / 新句对照与零位移自证 |

### 第 34 轮的收尾读数（本批只引用，不复跑产物锁）

- 闸门：仓根 npm run check:docs 在第 34 轮批末 EXIT 0，读数为 14 份受闸文档 / 2215 条引用 / 强 1047 / 弱 757 = 42.0%（含豁免口径 1103/2150 = 51.3%）/ 死路径 65 条全部逐条点名豁免 / 简写锚 0 条 / 判定集外行锚 31 条 / 五件套 26 目录 × 5 份 / 词条槽 158。读数在 docs/test-evidence/1097-accept-r34/e34-00-gates.out。
- 测试：apps/desktop 两段相加 = node 项目 102 文件 / 950 例 + dom 项目 15 文件 / 123 例 ⇒ 117 文件 / 1073 例，EXIT 0（docs/test-evidence/1097-accept-r34/e34-00-gates.out 第 1、2 段）；本批定向复跑落盘两件套 auth-tier-storage.test.ts + auth-tier-host-mirror-reset.test.ts = 2 文件 / 35 例全绿，EXIT 0（读数在 docs/test-evidence/1097-accept-r35/e35-03-targeted-vitest.out）。
- 探针：第 34 轮的 15 条反向注入基线全部按预期变红 / 回退后全绿，PROBES_EXIT=0（docs/test-evidence/1097-accept-r34/e34-01-probes.out，含 P-S3 拆 import 合并串那一枚）。
- 产物：渲染层入口换代为 index-JSVcLXeO.js，spaceforge.authRunTier 命中 1 次；宿主 out/main/index.js 与第 30 轮基线逐字符同值（docs/test-evidence/1097-accept-r34/e34-02-artifact-lock.out）⇒ 第 33 轮记的「产物层证据断了」在本批闭合，但函数名被压缩抹平，M-2 调用点仍只能由源码锁与真机腿证。

### 仍未闭合的面（本批不升格）

- 真机腿：刷新 / 重启后档位仍在、令牌过期、芯片轴回收态同值重选三条仍未执行（无凭据链），方案验收 §2 的逐条判定与本节判定轴一字未动，AC-08 仍记部分通过。
- 界面句与词条：authTier.menu.unstored 的措辞在第 33 轮已随落码改判（六语各 25 枚 authTier.* 键数未变），本批不再触碰 locales。
- 行位与语义的差：docs/test-evidence/1097-accept-r26 与 -r28 两份 verdict 里指向 SettingsAuthTierSection.tsx:56-65 与 auth-tier-prefs.ts:141-145 的区间，区间内行内容已被本批改写（:61 加了 disabled={!scoped}，:142-144 重写），按「历史快照自足、当前态另表」的既定口径保留原文、不改写；当前态由 docs/CONTRACTS.md 第 330 行与本节承担。
### 第 35 轮 · 收尾批（R1–R5，纯文档）

- 基线变化：用户已把源码与测试提交为 d3605a4（第 34 轮修复批 M-1/M-2 与 S-1…S-4，14 个文件；main 领先 origin/main 5 个提交、未推送），本节与其上「第 34 轮」节的文档面改动仍在工作树。复算：git log --oneline -1、git status -sb、git show --numstat d3605a4（该提交里 docs/ 命中 0 行）。
- R1 · 过期的「现为」：本文件第 1456 行末格补第 35 轮限定注——第 33 轮写下的两枚现值指纹（prefs 49dcbcfc…／342 行、WorkspaceView ed25f9a2…／3991 行）到本批再度过期，现值为 9fd65e03f00e9568b42b5e004db40abd／369 行与 3508e40188090d6b2495bdf9d2c073bb／3991 行；本批另复算出第三枚同样过期的现值：auth-tier-host-mirror-reset.test.ts 由 26ddd01c1396d06754f25a7d68e499dd 换代为 6eddfd006957cc026270a559bcafe91c（行数仍 228，第 34 轮 7 枚等行改写所致）。清扫结果：49dcbcfc / ed25f9a2 / 26ddd01c 全仓各仅第 1456 行一处；54b62610… 在第 1478、1499 行属第 29 轮时点台账，index-CgSwn3La.js 在第 1440、1499、1572 行已按轮次记账，四处判不必动。〔2026-12-10 第 36 轮 · 文档同步批：本行那三枚「现值」到本批再度成为时点值——prefs 9fd65e03… 换代为 7f337355e1ca5abb55796cc9afc061e9（仍 369 行，45cfd4e 改的是 :364 那行组号注释 ⑥→⑤）、host-mirror-reset 6eddfd00… 换代为 141efa420204ac8da37f438c607b4f14（仍 228 行，ffbad31 改的是 :43 读侧）、WorkspaceView 的现值 3508e401… 也已过期，盘上是 124485688dea9fcbd7d7b93602b22990／仍 3991 行（随 4692bf0 入库，五枚指针写点补镜像）。本行按「历史台账不覆写」保留原文，本批六枚指纹的逐项对照写在本文件文末「第 36 轮」节与 docs/test-evidence/1097-accept-r36/e36-08-docs-sync.md。〕
- R2 · 署名轴统一：本文件第 1434、1517 行的「第 34 轮 · 同步批」改为「第 35 轮 · 同步批，记第 34 轮实况」（第 34 轮是代码批且被工单禁止动 docs/**，本仓惯例是括号里的轮次号取做事那一轮）。同类但不含「同步批」三字的四处保留原样——第 1436 行「第 34 轮 · M-1/M-2 改判」、第 1440 行「第 34 轮 · 产物换代」、第 1465 行「第 34 轮 · 注」、第 1469 行「第 34 轮 · 改判」，它们记的是第 34 轮发生的事件，不是文档同步批的署名。
- R3 · 三口径拆账：等行注 6 枚（第 1434、1436、1440、1465、1469、1517 行）、上一节文末追加 27 行（第 1591–1617 行）、同步批写作时点含「第 35 轮」或「第 34 轮 · 同步批」的标记命中行 5 行（第 1434、1517、1592、1594、1604 行）；对批前快照是 33 / 6，对文档基线是 38 / 11，两数同真（本收尾批又加 8 行文末注与 4 处等行改写，清扫前后读数见 e35-07-marker-sweep.out）。账写在 docs/test-evidence/1097-accept-r35/d35-01-change-manifest.md 第 39 行与 §12。
- R5 · 判定轴未动：方案验收的逐条计数仍为 通过 15 / 部分通过 4 / 未执行 2 / 不可执行 1 / 未闭 2（用户 35-C 裁定维持），真机「刷新 / 重启后仍在」等三条腿未执行、不升格；本批新增的文字全部写成无反引号散文，闸面读数见 docs/test-evidence/1097-accept-r35/e35-05-checkdocs-close.out。



## 第 36 轮 · 镜像触发面补全与装配锁加固（2026-12-10 · 三枚代码提交已入库，本节由 ⑨ 文档同步批补写）

**本节性质**：第 36 轮共四批——R-1 镜像触发面补全（`4692bf0`）、N-1/N-4 装配锁改走代码面（`45cfd4e`、`ffbad31`）、独立评审（`docs/test-evidence/1097-accept-r36/r36-review.md`）、本 ⑨ 文档同步批。取证在同目录 `e36-00`…`e36-08` 与可复跑 `scripts/`。行为面只多了 R-1 那五枚挂载点；两批锁加固是零行为、零例数、零生产源改动（位移件 ⑤ 段十一枚生产源双证）。

### 入库口径（台账引真哈希，不再写「未提交」）

| 提交 | 落码内容 | 改动面 |
| --- | --- | --- |
| `4692bf0` | 工作区指针的另五处写点补重镜像（WV 触发面 2 → 7 枚）；落盘件 ⑤ 组改表驱动枚数锁；新建 r36 效力件 | WV numstat 5/5 全等行 hunk + storage + 新件 167 行 / 5 例 |
| `45cfd4e` | 装配线锁首次走代码面：`apps/desktop/tests/renderer/auth-tier-storage.test.ts:378` 的 `read` 加行级过滤；`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:363-366` 的 `syncAuthTierMirror` 上方注释组号 ⑥→⑤；r36 件头注改枚数自陈 | 一例 + 两处注释，零行为 |
| `ffbad31` | 同族锁全量补齐：三枚共享读侧收口 + composer-dom 四枚等行内联，20 枚锁 `OLD:GREEN → NEW:RED` | 四件等行改写（494 / 228 / 167 / 707 行不变） |

`git status -sb` 复算：`main` 领先 `origin/main` **10 个提交未推送**；`git merge-base --is-ancestor` 逐枚判 `640c9b4` 已在 origin ⇒ `docs/REQUIREMENTS.md` 第 127 行那句「以上均未 push」据此更正。本 ⑨ 批与第 34/35 轮的文档面改动仍在工作树——未 `git add`、未 commit、未 push、未碰真实工作库（用户红线）。

### 镜像触发面现态总账：prefs 六枚推送点 + WV 七枚指针写点（共 13 枚能改宿主位）

prefs 侧六枚（行号自第 34 轮起一字未漂，本批逐行直读复算，每枚仍各命中一次）：`apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:104` 调 `pushExternalConfirmPolicy()`（芯片写：会话层解析后推），同文件 :137（设置页写）、:145（会话 prune 重镜像，带「无存活会话仍持同档」前置）、:152（复位体内第三步）、:341（工作区 prune 重镜像，第 34 轮 M-2 新增）、:367（重镜像函数体内推）；函数导出在 `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts:366` 的 `syncAuthTierMirror()`。

WV 侧七枚（每枚都是「同线先写 `writeLastWorkspace` 指针、再调重镜像」，顺序反了等于没挂；外层函数名按盘上实际声明复算——:2573 的真名是 `reloadWorkspaceRecords`，此前台账与工单里那句「归档回落」是误名，本节起按函数名写）：

| 指针写点 | 外层函数（盘上声明行） | 入库批 |
| --- | --- | --- |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:824` 挂 `syncAuthTierMirror()` | 可见集自动回落 effect（:815） | 第 34 轮 M-2 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1452` 挂 `syncAuthTierMirror()` | `loadSessions()` 声明在 :1415 | 第 36 轮 R-1 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1565` 挂 `syncAuthTierMirror()` | `refreshAfterSync()` 声明在 :1529 | 第 36 轮 R-1 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2443` 挂 `syncAuthTierMirror()` | `selectWorkspace()` 声明在 :2437 | 第 34 轮 M-2 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2475` 挂 `syncAuthTierMirror()` | `handleAddWorkspace()` 声明在 :2453 | 第 36 轮 R-1 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2573` 挂 `syncAuthTierMirror()` | `reloadWorkspaceRecords()` 声明在 :2553（归档 :2587 与恢复 :2597 两条腿共用） | 第 36 轮 R-1 |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:2639` 挂 `syncAuthTierMirror()` | `selectSession()` 声明在 :2636（:2637 守卫保证真换区才走到） | 第 36 轮 R-1 |

「七枚」不是叙述而是判据：`apps/desktop/tests/renderer/auth-tier-storage.test.ts:379` 的 `WRITES` 表逐枚点名七条完整写指针语句（少一枚即红），`apps/desktop/tests/renderer/auth-tier-storage.test.ts:381` 的 `writeLastWorkspace(` 全文本计数恰 7、`; syncAuthTierMirror()` 计数恰 7，再加一枚反序反证。

### 装配锁改走「代码面」（N-1/N-4）：口径、落点、效力、残余

- 口径：读源语句接 `.split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n')`——只剔「trimStart 后以 `//` 开头的整行」，明确**不剥**「`//` 到行尾」（WV 里有含 `//` 的字面串，剥到行尾会误剔真代码）。
- 落点四件：`apps/desktop/tests/renderer/auth-tier-storage.test.ts:84` 的 `readFileSync()` 收口一次盖住 ⑤ 组全部源码比对；`apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts:43` 的 `readFileSync()` 盖住该件五枚锁；`apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts:62` 的 `readFileSync()` 盖住顺序源码锁四枚；`apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx:507` 起的 `readFileSync()` 三枚（同件 :508 / :509）与 `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx:699` 的 `readFileSync()`——该件没有共享读侧助句，插一行就漂自身锚 ⇒ 四枚各自等行内联。
- 效力（反向注入实测）：42 legs 判定全部「符合 ✓」、E3607_EXIT=0；20 枚锁给出 `OLD:GREEN → NEW:RED`；P-N4p（r36 件 :162 的跨行 needle）实测两档同红 ⇒ 它本就敏感，敏感性不由本批取得，按实测改记为族外证据而不是达标腿。每腿都坐实汇总含 `Tests 1 failed`——`-t` 未命中时全 skip 也可能 exit 0，只看退出码会假绿。补件另纠正主件「断言消息」按 `→` 抽取会把用例名里的箭头当成 AssertionError 行的文案偏差（判定不受影响，两腿真实断言原文见 `docs/test-evidence/1097-accept-r36/e36-07-assert-msg.out`）。
- **残余三形制（登记，需另拍判据）**：`/* … */` 包住整行、JSDoc 的 ` * ` 行、HTML 的 `<!-- -->` 仍盲——`docs/test-evidence/1097-accept-r36/e36-05-comment-blind.out` 的 L5 **实测 GREEN**（残余登记，不是达标腿）。没顺手加「剔块注释」那一趟是实测理由：WV 现内 104 行以 `*` 开头、44 行含 `/*`，一并剥会连文档串与含 `/*` 的字面串掉下去。
- 另四件登记：storage 件 :378 与 :84 是幂等冗余（留双不删，删会漂 :377 用例名里的自陈串）；JSON / CSS / HTML 读侧过滤恒等（实测零枚整行 `//` ⇒ 转与不转读数相同，族外）；absence 反证（`not.toContain` / `toBeNull`）走代码面只会更严、不会造假绿；r36 那件 `apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts:86` 里的 `test()` 把五枚腿挤在一例（能各自致红、不能各自报备）。

### 评审结论与「登记不动码」清单

`docs/test-evidence/1097-accept-r36/r36-review.md`：**必须阻断 0 条**，五条裁定全部成立（触发面确已收口、WV 的 :2573 不是 stale-ref、无双推 / 顺推 / `pushedTier` 误计、新测试件确有红力、零位移与锁形制无漂）。越出本批授权面者按用户裁定只登记：

- **Q2：`:2573` 不是 stale-ref（该质疑判「不成立」）**——`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:280` 定义 `useLive()`，state 与 ref 在同一次 `update()` 里一起落；:324 是 `activeWorkspaceId` 的解构调用点 ⇒ 写进盘的是新作用域，注释自述为真。既有缺陷也不成立，本条不产生待拍项。
- **T-1**：`core/application/workspace-service.ts:90` 起另有五枚 `this.persist()`（同件 :106 / :118 / :130 / :147）写同一枚 `lastWorkspaceKey` 作用域指针而不挂重镜像。本批独立复算：该服务在桌面装配里确被实例化（`apps/desktop/src/renderer/src/runtime/account.ts:104` 的 `WorkspaceService()`），但 `selectWorkspace` / `selectSession` / `createWorkspace` / `archiveWorkspace` 四枚方法在 `apps/`、`host/`、`core/` 的非测试面**零调用点**（`grep` 复算）⇒ 现树不可达，越界（属 core 装配面），登记不改。
- **T-2**：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1373` 的 `resetWorkspaceState` 体内 :1375 那枚 `setActiveWorkspaceId()` 是十枚同名调用里唯一不写盘的，与 :1452 的 `if (activeId)` 守卫可并存「UI 无活动工作区、档位作用域仍指盘上残留指针」；方向是保守侧（多问一次），**非 fail-open**，登记待拍。
- **T-3**：宿主位推送仍是「同步一次性、无读回、无重试」，而能改它的触发点由 prefs 6 + WV 2 增至 prefs 6 + WV 7（13 枚）⇒ 暴露面变宽、失败方向未变（回收落空＝少问一次，抬档落空＝多问一次），登记待拍。
- **N-2 / composer-dom :518**：前者改 `test.each(LEGS)` 即可拆报备粒度；后者是 `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx:518` 里 `ensureActiveSession(` 这个串在 WV 有 4 枚同形代码行（:678 / :2808 / :3181 / :3230）⇒ 该锁要的是计数唯一性而非文本存在性，注释掉其中一枚 needle 仍命中；两者都属行为面 / 判据面改动，本批不动、登记。
- 评审另记 N-3（假件吞 uid）、N-4（全文本计数的假红方向）、T-4（五枚新腿缺真机腿）、T-5（已签），逐条留在 `r36-review.md`，本节不复述为结论。

### 判定轴未动（不得升格）

- 方案验收逐条计数仍为 **通过 15 / 部分通过 4 / 未执行 2 / 不可执行 1 / 未闭 2**（用户 35-C 裁定维持），`AC-08` 仍记部分通过；本轮三批代码没有改变任何判据行。
- 理由按实测写：R-1 那五枚新腿只有「假件效力 + 源码装配锁」两级证据（评审 T-4），真机面本环境仍无凭据链——第 26/27/28 轮实测合成账号卡 `boot`、MCP 401、无芯片，第 28 轮另证轮询读的是 `authLoad()` 的 `{ok,data}` 信封外层。
- 界面文案、六语词条、DOM 判据一字未动；产物换代为 0（见下）。

### 门禁读数（本批代码六闸 vs 第 36 轮 R-1 基线：逐字同值）

| 闸 | 命令 | EXIT | 读数 |
| --- | --- | --- | --- |
| node 项目 | `npx vitest run --project node` | 0 | 103 文件 / 955 例 |
| dom 项目 | `npx vitest run --project dom` | 0 | 15 文件 / 123 例 |
| 仓根全量 | `npm test` | 0 | 127 文件 / 1151 例（desktop 118/1078 + react-ui 9/73；harness-* 走 `node --test` 无汇总行，以 EXIT 为准） |
| 类型 | `npm run typecheck -w @soforge/desktop` | 0 | 两段 `tsc --noEmit` 无诊断——vitest 不做类型检查，只看前两道绿不能证 tsc 通过。上一版把它记成「仓根四段」是 `tail -8` 截断所致；仓根 `npm run typecheck` 实跑五个工作区 |
| 契约 | `node scripts/contract-snapshot.mjs --check` | 0 | 4 工具、tools sha256 `4bff648958c6…`；skills.list 11 字段 sha256 `5e6eb34f8caa…` ⇒ 零漂移 |
| 文档闸 | `npm run check:docs` | 0 | 14 份 / 2215 条 / 强 1047 / 弱 757 = 42.0%（上限 45%）/ (弱+豁免) 1103/2150 = 51.3% / 死路径 65（逐条点名豁免 65、判失败 0）/ 简写锚 0 / 判定集外行锚 31 / 五件套 26×5 / C-09b 词条槽 158 |

复算件见 `docs/test-evidence/1097-accept-r36/e36-07-gates.out`（含写完取证后的 ⑥′ 复跑，读数一字不动）。闸门自身口径：`check-doc-refs` 的取证扫描面只含 `docs/test-evidence/^1091-.+\.md$`，本目录 `1097-accept-r36/*` 不在闸面 ⇒ 新增取证件不会漂计数（这一条是读盘证明的，不是推定）；`docs/CONTRACTS.md` 与 `AGENTS.md` 同样不在射程，故本批对 CONTRACTS 的改写由人工复算锚点（见 e36-08）。

### 产物面（实测，不推定）

`docs/test-evidence/1097-accept-r36/e36-06-gates-artifacts.out` ⑦ 段：改动前后各跑一次 `npm run build`，渲染层入口件 `apps/desktop/out/renderer/assets/index-qBWAqXtQ.js` 的字节数、md5、sha256、件名全部未变（mtime 变 ⇒ 确实重建过），命名空间计数同样未变；宿主 `apps/desktop/out/main/index.js` 与 preload 件同值。`ffbad31` 一批未重跑构建——工单禁止且位移件 ⑤ 段已双证十一枚生产源与 HEAD 内容同值（去 CR 比对 + `git diff --name-only` 为空），产物必然逐字节同值。

### 六枚指纹（本批复算值：`wc -l` + 盘上 md5；行数全部与上一版记录相同，属「同长不同内容」）

| 件 | wc -l | 现 md5 | 换代前（上一版台账值） |
| --- | --- | --- | --- |
| `apps/desktop/src/renderer/src/services/auth-tier-prefs.ts` | 369 | `7f337355e1ca5abb55796cc9afc061e9` | `9fd65e03f00e9568b42b5e004db40abd`（45cfd4e 改 :364 注释组号） |
| `apps/desktop/src/renderer/src/components/WorkspaceView.tsx` | 3991 | `124485688dea9fcbd7d7b93602b22990` | `3508e40188090d6b2495bdf9d2c073bb`（4692bf0 补五枚镜像；与 HEAD 同值，⑨ 批未动） |
| `apps/desktop/tests/renderer/auth-tier-storage.test.ts` | 494 | `7924ad5a355f717917b0a21230152fd8` | `b4841e43e5388e71a2c1c1330aeb2014`（ffbad31 改 :84 读侧） |
| `apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts` | 228 | `141efa420204ac8da37f438c607b4f14` | `6eddfd006957cc026270a559bcafe91c`（ffbad31 改 :43 读侧） |
| `apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx` | 707 | `a5021bbb49e2be71432eaf323c050596` | `047ae319b9a5b049c964018066c9b8e6`（ffbad31 改 :507-509 / :699） |
| `apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts` | 167 | `1fe3efc247f7dc63d4ade0515d1e7df5` | `a0b362347171620305f6efc80b839fa6`（ffbad31 改 :62；该件由 4692bf0 新建） |

同目录未动的两件也复算了，防「以为改过」：`auth-tier-registry.test.ts` 198 行 / `afb9362d670c02aef800afdfaf4aef6d`，`auth-tier-run-payload.test.ts` 127 行 / `4671d6c97fa788fef3a646283e2a9e3a`（枚举结果 0 枚读源语句 ⇒ 无动作）。

### ⑨ 文档同步落点（本批只改文档，全部等行改写 + 文末追加）

- `docs/test-report.md`：:1436 标题那句「一处重镜像」补现态总账注、:1456 追加六枚指纹换代注、:1599 那句「两处」补七枚现态注（含实际函数名）、:1621 那三枚「现值」再过期注；本节文末追加。四枚等行改写 numstat 4/4、hunk `-N,1 -> +N,1`，除本节外零净增行。
- `docs/CONTRACTS.md`：第 330 行两处等行改写——标题格「两处作用域指针写点」→「七枚」并标「第 36 轮 R-1 补全」，行尾追加〔第 36 轮 · R-1/N-4〕注给七枚逐枚锚与 T-1/T-2 越界登记；该行「现树 494 行 / 25 例 / 六个 describe」按实况未动。文件仍 337 行。
- `docs/README.md`：第 156 行的入库口径同步（`d3605a4` + 本轮三枚、领先 10 未推），并把产物口径补一句「第 36 轮加固批实测入口件逐字节同值」。仍 162 行。工单把这条写作 `:139`——实测 `:139` 是另一句追加说明，含「领先 5 个提交未推送」的当前态在 `:156`，按盘面改。
- `docs/REQUIREMENTS.md`：第 127 行补本轮三枚提交并更正「以上均未 push」（`640c9b4` 已在 origin，十枚未推）；第 139 行的落码口径补本轮三枚与领先 10。仍 144 行。
- 1097 五件套：需求清单 :71 追加现态注 + §10 文末追加「第 36 轮 · 同步批」行（201 → 202 行）；实施方案 :6 入库口径刷新 + :51 `I-08` 追加七枚调用点注 + §9 文末追加行（94 → 95 行）；前端对接文档 :44 追加七枚现态注（并写明界面侧无新增可见态）+ §9 文末追加行（91 → 92 行）；方案验收按用户形制 nit 把 :105 那段第 35 轮收尾批长注挪进 §7 修订行（:105 等行删注、:119 文末追加吸收），判定轴一字未动（118 → 119 行）；方案评估本批无待同步项，未改（仍 95 行）。`check:five-piece` 复跑通过（见 `docs/test-evidence/1097-accept-r36/e36-08-docs-sync.md`）。
- 本文件的历史台账（:1436 / :1456 / :1599 / :1621 与第 24/26/28/29/30/33/34/35 轮各节）一律只做等行追加注、不覆写原句；`r26`/`r28`/`r33-verdict` 与本轮 `d36-01`、`e36-00`…`e36-07` 取证件一字未改。
- 本批闸门读数（改后复跑，原文在 `docs/test-evidence/1097-accept-r36/e36-08-checkdocs-post.out`）：`npm run check:docs` EXIT 0——14 份 / 2243 条引用 / 强 1071 / 弱 761 = 41.5%（上限 45%，改前是 2215 / 1047 / 757 = 42.0%）/ 死路径 65 条与简写锚 0 条同值 / 判定集外行锚 31 条同值 / 五件套 26×5 通过。本批新写 24 枚强锚、刻意保留 4 枚次级弱锚；首跑的三项判失败与后补的一项降级（形制细节见 `docs/test-evidence/1097-accept-r36/e36-08-docs-sync.md` §7）已逐枚就地改好，未新增豁免行。
