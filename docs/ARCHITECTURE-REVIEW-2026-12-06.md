# 架构评审 · 2026-12-06 · 五层链路的「模式 / 智能体 / 技能 / 工具 / 规划」对照 DSH 实况

> **范围**：回答「审查项目中的架构设计，对比当前项目中的智能体模式和 dsh 中的智能体模式的作用，
> 智能体的作用，技能的作用和工具的作用和规划」。只新增本文件与 `docs/README.md` 一行索引，
> **不改任何代码、配置、测试，不改既有 `ARCHITECTURE*.md` / `DESIGN-AGENTS-SKILLS.md` / `CONTRACTS.md` /
> `docs/02-需求/**` 五件套，不 stage、不提交**。
> **取证基线**：`HEAD = 09b7f8c`（`git rev-parse --short HEAD`）+ 工作树（`git status --porcelain | wc -l` = **75**，
> 独立复核轮 2026-12-06 复算，分解为 `docs/test-evidence` 未跟踪 73 + `docs/README.md` 修改 1 + 本文 1；
> `git status --porcelain | grep -v "^.. docs/" | wc -l` = **0**（非 docs 零脏项）；
> `git diff --cached | wc -l` = **0**，`git log --oneline origin/main..HEAD | wc -l` = **7** 笔未推）。
> 工作树在本轮取证期间可能位移，故所有断言的口径是「**取证基线 HEAD=09b7f8c + 工作树**」，
> 复算时以同一基线为准。
> **DSH 侧结论来自本 checkout 之外的本地 DSH 源码**（`D:\code\github\deepseek-harness\deepseek-harness-master`），
> **非本仓可门禁复算**；每条 DS 项都给仓外绝对路径 + 符号名 + 一条可复算命令，且一律写成纯文本路径
> （不做成仓内 markdown 链接，避免断链）。DSH 的凭据文件与会话正文按口径**未读取**。
> **本文状态**：初稿由需求分析阶段产出；**同日的独立复核轮**把 §2/§3 的每条断言对回代码与 DSH 源码，
> 就地修正了错锚、错数与两处过度断言（工作树 73→**75**、`AgentGateway`「六个方法」→**8 成员**、
> 「模式层运行期零消费方」→**有一个读取点但因三档同集而无差异化效力**、X-04 **撤回**、
> DS-01 包数 **62 条目/56 分组/435 叶包**、DSH `tier` 语义、`goal/change` 与 `goal/changed` 已查清），
> 并新增 §4.0（按用户五问各答一句）与 §7.1（必修未修清单）。**结论方向未改、范围未扩**。
> **编号规则**：EV-xx 本仓现状取证 / DS-xx DSH 侧实况 / CMP-xx 核心对照 / GAP-xx 缺口 / NXT-xx 候选批次 /
> Q-x 需用户先拍板项 / X-xx 文档与代码冲突。编号一经发出不再改义，新增项只追加。
> **未拍板一律标注**：1092 Q-03（插件 id 与计数收缩）、1091 Q-01/Q-02/Q-03/Q-05/Q-07、1090 I-08a-2/I-08b
> 的界面与执行面口径——本文不替用户拍板，只给落点与判据。

---

## 0. 结论

五层链路「模式 → 智能体 → 技能 → 工具 → ComfyUI 工作流」作为**依赖方向与归属划分**站得住：
秩是硬约束（`scripts/check-package-boundaries.mjs:45` 的 `LAYER_RANKS` 与 `:55` 的 `ALLOWED_LAYER_EDGES`，
判据 7 实测复算通过），每一环都能指出唯一的词表属主包与唯一的执行点，且「隔离即权限」是代码事实
（执行面只经封闭的 `packages/harness-agent/src/preset.ts:392` `AgentGateway` 取宿主能力；
该接口共 8 个成员——`:393` `currentUser`、`:403` `completeText`、`:409` `invokeSkill`、`:421` `readArtifact`、
`:423` `persistRun`、`:424` `persistStep`、`:426` `onStep`、`:427` `audit`——八个都在执行器里被实际调用，
其中真正的「宿主能力出口」是 6 个：`completeText` / `invokeSkill` / `readArtifact` / `persistRun` / `persistStep` / `audit`）。
但作为**运行期语义**，它目前只在后三环闭合：技能→工具→工作流有单源绑定表与逐调用校验点，
而第一环「模式 → 智能体」在执行链上只有一个消费点（`resolveLlmSlot` 读 `mode.agentIds`，见 EV-02 修正），
既不约束取哪套计划、也不约束可选智能体，「模式」的实际作用因此接近设置页的一张标签表。
与 DSH 的实质偏离不是「有没有自主智能体」这一条，而是**规划数据的载体**：DSH 把 plan / goal / todo 全落进
会话日志事件并折叠成投影（可 resume / fork / 重放），本仓把计划落在编译期常量 `stepsByMode` 里、
把「选了哪一档」落在首条用户消息的内嵌字段里、把「这一跑按哪档执行」落在运行入参里——
**同一个语义有三个载体，且第三个不受锁定值约束**（已登记为 1090 I-08a-2，未开工）。
最该先还的账按代价排序见下。

**五层站得住处（可复算）**

- **秩与归属**：`harness-mode` 零出边（`node scripts/check-package-boundaries.mjs` 判据 7，EXIT 0）；
  工具 id 词表在 `packages/harness-tool/src/tool-ids.ts:12` `IMAGE_TOOL_IDS`、技能声明与技能↔工具映射在
  `packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS` 与 `:72` `skillToolId`、
  编译入口唯一在 `packages/harness-workflow/src/workflows.ts:697` `prepareWorkflow`——协议包不再充当全局词表桶。
- **单源绑定**：第五环取键由 `packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES`
  驱动，`:121` `resolveWorkflowTemplate` 未登记即抛；这是 1090 I-05 的成果，本轮复核仍然成立。
- **执行点收口**：`packages/harness-agent/src/executor.ts:565` `agentCallable`、`:571` `skillScope`、
  `:577-591` `declaredTools`（声明即 fail closed）三道断言都在步骤边界，不依赖各骨架自觉。
- **计划固定是刻意的**：`packages/harness-agent/src/executor.ts:569` 的注释原文即「步骤顺序与数量仍由计划固定」。
- **门禁可复算**：8 条分层判据（含扫描 `apps/desktop/src/renderer`，`scripts/check-package-boundaries.mjs:32`
  `RENDERER_DIR` 与 `:443-444` 的 `walk(RENDERER_DIR, checkTemplateIsolation)`）、
  3 个 `check:ai` 包内入口（`scripts/check-ai-constraints.mjs:25-29` 的 `CHECKS` 三条，实跑末行文案一致）、MCP 契约双 sha256。

**与 DSH 范式的实质偏离（不是同一层的差别）**

- DSH 的智能体是**运行期循环 + 模型选工具**：`packages/core/tool-registry-native/src/index.ts:1`
  的文件头写明「Agents call every tool their scope offers directly」，工具面还会随状态动态增删
  （`packages/core/tools/src/agent-tools.ts:1` 「Tools that a provider adds to individual Agents as their state changes」）。
  本仓的智能体是**编译期固定计划的声明式预设**，LLM 只产文本内容，既不决定步骤也不选工具。
- DSH 的「档位」不是产品概念，是**每次调用的不透明推理预算**：`packages/llm/llm/src/types.ts:415`
  注释「Opaque stable value accepted by `GenerateOptions.reasoningEffort`」，且由 llm 层把请求值解析成生效值
  （`packages/llm/llm/src/index.ts:915` 的 `const requested = defaulted.reasoningEffort`）。
  本仓把它升格成了会话级产品档位 `packages/harness-mode/src/product-mode.ts:24` `ProductModeId`。
- DSH 的确认门在**工具管道**里（policy → approval → guard → exec wrapper，
  `packages/core/tools/src/pipeline.ts:26` 与 `:572` 取 approval、`:594` `allowed-once` 放行的一次性授权）；
  本仓的确认门在**计划的 `gate` 步**上（`packages/harness-agent/src/executor.ts:380` `if (step.kind === 'gate')`）。
  位置不同导致 1090 G-07 那条「计划门 + 原生逐次确认」的叠加问题在本仓无法靠改工具层消掉。

**最该先还的账（按代价升序）**

1. **模式层空转（复核后改述）**：常量 `MODE_AGENT_IDS` 本身在生产源码里没有直接读取方（除
   `packages/harness-mode/src/product-mode.ts:118` `agentIds: MODE_AGENT_IDS.analyze` 这类自引用外，全部命中在
   `apps/desktop/tests/**`、`packages/harness-agent/test/run-tier.test.ts:33` 与注释里），
   但**它的数据面确实被执行链读了一次**：`PRODUCT_MODES[].agentIds` 是同一数组引用（`:62` 注释「不是副本」），
   被 `packages/harness-mode/src/product-mode.ts:158` `if (agent && !mode.agentIds.includes(agent)) return null`
   在 `resolveLlmSlot` 内读取，调用点是 `packages/harness-agent/src/executor.ts:719`
   `slot: resolveLlmSlot(tier, preset.descriptor.presetId) ?? undefined`。
   空转的真实原因是**三档取值完全相同**（`:101` `:102` `:103` 三行都指向 `:77` `BUILTIN_AGENT_PRESET_IDS`，8 个 id），
   于是这个读取点只能区分「预设在不在集合内」（越界 → 槽位回落 `undefined`，见 `executor.ts:708-709` 注释），
   永远无法区分档位，也不参与取哪套计划。要么让三档真的不同并把它变成判据、要么承认第一环是展示层。
2. **锁定档位不进执行面**：`packages/harness-agent/src/executor.ts:717` `const tier = resolveRunTier(input)`
   取的是运行入参；`packages/harness-domain/src/session-lock.ts:85` `deriveSessionTier` 只是读路径与写门禁。
   已登记为 1090 实施方案 I-08a-2（`docs/02-需求/1090-五层链路重构与会话锁定/1090-五层链路重构与会话锁定-实施方案.md:189`
   的 `| I-08a-2 |` 行），本轮复核其「现状实测」仍然成立，并补一条它未覆盖的失效面（见 GAP-02）。
3. **文档漂移**：X-01…X-09 九条里 **8 条成立**（独立复核撤回 X-04——其文档锚不存在且断言范围被误读，见 EV-13 行内改判）；
   对应的可销账欠账已逐条定位在 §7.1（M-01…M-13，含两条代码注释）。其中
   `docs/DESIGN-AGENTS-SKILLS.md:91` 「`toolWhitelist` 恒为空数组」是**方向性错误**——
   现事实是 `packages/harness-agent/src/preset-kit.ts:20` `VISUAL_TOOL_WHITELIST` 两元素且是执行期断言的输入。
   本仓 AGENTS.md 把文档列为事实源，漂移对 AI 代理的伤害大于对人。
4. **IPC 面计数失真**：`docs/ARCHITECTURE.md:34` 与 `:115` 都写「66 handler」，
   而 `packages/harness-protocol/src/desktop-ipc.ts:456` `export const IPC = {` 下有 **86** 枚通道常量、
   `host/src` 内 `handle(IPC.` 注册点 **82** 处（66 处无形参 + 16 处 `handle<T>(IPC.`）、
   4 枚纯推送通道。66 这个数是按某一种写法数出来的，不是事实源。
5. **运行态不跨重启**（1090 G-04 原样未处置）：`packages/harness-agent/src/executor.ts:31`
   `AGENT_QUEUE_LIMIT = 3` 与 `packages/harness-workflow/src/generation.ts:4` `MAX_CONCURRENT_RUNS = 2`
   都是进程内计数，重启即在途归零——「断点续跑」名不副实这条仍然成立。

---

## 1. 范围、基线、编号与取证方法

### 1.1 基线

| 项 | 值 | 复算命令 |
| --- | --- | --- |
| HEAD | `09b7f8c` | `git rev-parse --short HEAD` |
| 工作树脏项 | **75**（`git status --porcelain \| grep -v "^.. docs/" \| wc -l` = **0**，即**全部在 `docs/` 下**，非 docs 零脏项；分解 = 73 条 `docs/test-evidence/**` 未跟踪 + 本文未跟踪 + `docs/README.md` 修改） | `git status --porcelain \| wc -l` |
| 暂存区 | 空（0 行 diff） | `git diff --cached \| wc -l` |
| 未推提交 | 7 | `git log --oneline origin/main..HEAD \| wc -l` |
| DSH 本地 checkout | `D:\code\github\deepseek-harness\deepseek-harness-master`，`@deepseek-ai/dsh-root` `0.2.3-alpha.4`，`packages/` 下 **62 个条目 = 56 个「分组目录」 + 6 个非目录条目**（`AGENTS.md`/`CLAUDE.md`/三份 `README*`/`tsdown.worker.ts`）；分组再往下一层才是包：`packages/<组>/<包>/package.json` 共 **435** 个 | `sed -n '1,6p' package.json`；`ls packages \| wc -l`（条目）；`ls -d packages/*/ \| wc -l`（分组）；`find packages -mindepth 3 -maxdepth 3 -name package.json -not -path "*/node_modules/*" \| wc -l`（叶包） |

### 1.2 本轮跑过的命令（全部只读，未跑任何构建/测试/写盘命令）

| # | 命令 | 退出码 | 读数 |
| --- | --- | --- | --- |
| 1 | `node scripts/check-package-boundaries.mjs` | 0 | 8 条判据全过（写盘前后各跑一次） |
| 2 | `npm run check:docs` | 0 | 24 个需求目录 × 5 件套；扫描 **12 份文档**（1089 与 1091 五件套 + 1091 取证台账 + 2026-12-04 变更说明）；2918 条引用；强 1858 / 弱 825 = 30.7%；235 项豁免分布在 38 行。**本文件与 `docs/README.md` 均不在扫描集内**，故本文的行锚是自查而非闸门保证——自查方式为 §8 附录命令逐条复跑 |
| 3 | `git rev-parse --short HEAD` / `git status --porcelain \| wc -l` / `git diff --cached \| wc -l` / `git log --oneline origin/main..HEAD \| wc -l` | 0 | 见 §1.1 |
| 4 | `node -e` 脚本数 `HARNESS_PLUGIN_IDS` / `BUILTIN_SKILL_SPECS` / `IMAGE_TOOLS` / `AGENT_PRESET_MANIFEST` / `IPC` 通道数 | 0 | 30 / 3 / 4 / 8 / 86 |
| 5 | `grep -rno "handle(IPC\." host/src \| wc -l` 与 `grep -rnoE "handle<[^(]*>\(IPC\." host/src \| wc -l` | 0 | 66 与 16（合计 82 个注册点） |
| 6 | `grep -rn "MODE_AGENT_IDS" --include=*.ts --include=*.tsx packages host apps \| grep -vE "/tests?/"` | 0 | 常量读取方仅 `packages/harness-mode/src/product-mode.ts:118/:126/:134` 自引用 + 注释（`packages/harness-agent/src/presets/index.ts:23/:90`、`apps/desktop/src/renderer/src/components/settings/SettingsModesPanel.tsx:34/:35`）；数据面 `mode.agentIds` 另有两处真读：`product-mode.ts:158`（执行链）与 `SettingsModesPanel.tsx:190`（回显） |
| 7 | `grep -rn "RESOLVED_TIER" --include=*.ts --include=*.tsx packages host apps core` | 1 | 代码 **0** 命中（仅历史文档提及）→ X-06 |
| 8 | DSH 根下 `sed -n` / `grep -rn` / `ls` / `diff` 系列（见 §3 各行复算命令与 §8 附录） | 0/1 | 1 仅出现在「模式串确实在该文件不存在」的反向取证 |
| 9 | `node scripts/check-ai-constraints.mjs`（独立复核轮） | 0 | 末行「AI 约束检查通过：**3 个包内检查入口**」，并逐档打印步数 `agent-*(analyze:6,create:6,minimal:1)`×7 + `agent-furniture(analyze:7,create:7,minimal:1)`——与 EV-05 的 `kind:` 复算一致；同时证伪 1090 台账的「11 个包内入口」（见 §7.1 M-09） |
| 10 | `node scripts/contract-snapshot.mjs --check`（独立复核轮，未用 `--write`） | 0 | 快照与源码一致，EV-10 的 `toolsSha256` / `skillsList.sha256` 两值可复算 |

> 未跑且本轮禁止跑：`npm test`、`npm run typecheck`、`npm run build`、`npm run smoke:desktop`、
> `node scripts/contract-snapshot.mjs --write`。这些项的结论一律进 §7 未取证。

### 1.3 引用纪律

- 仓内引用写成 `路径:行 符号名`，同一行内出现的符号在该区间内可 grep 到（AGENTS.md §4）。
- DSH 引用写成「仓外绝对路径 + 包内相对路径:行 符号名」+ 一条在 DSH 根下可直接粘贴的复算命令。
  正文表格内为省版面只写包内相对路径；**判别规则**：本仓 `packages/` 下只有 10 个 `harness-*` 目录，
  故本文凡 `packages/core/…`、`packages/plan/…`、`packages/goal/…`、`packages/todo/…`、`packages/skill/…`、
  `packages/subagent/…`、`packages/team/…`、`packages/preset/…`、`packages/llm/…` 开头的路径**一律指 DSH**
  （本仓的客户端核心是根级 `core/`，不带 `packages/` 前缀，不会相撞）；
  根级 `AGENTS.md:39` / `:54` 两处（DS-05）属 DSH，因为该句已明写「根 `AGENTS.md` 的目录职责表」且整段在 §3 的仓外根声明之下。
- 所有计数自己复算；无法复算的写「未取证」；未拍板的写「未拍板」并给出处。

---

## 2. 本仓现状取证（EV-01 … EV-14）

### EV-01 五层包与依赖秩

`packages/` 下 **10** 个包（`ls packages | wc -l` 实测），五层能力包各占一环：
`harness-mode`(秩 1) / `harness-domain`(2) / `harness-tool`(3) / `harness-skill`(4) / `harness-workflow`(5) /
`harness-agent`(6) / `harness-runtime`(7)，另有 `harness-core` / `harness-protocol` / `harness-llm` 三个 infra 包。
秩表在 `scripts/check-package-boundaries.mjs:45` 的 `LAYER_RANKS`，
合法边须 `rank(from) > rank(to)`（判据 7 = 同脚本 `:347-385` 的 `checkLayerGraph`，含 `LAYER_RANKS.get` 与
`ALLOWED_LAYER_EDGES.get` 两次比对）。`harness-mode` 零出边，
因此「档位词表」不可能反向引用任何执行面类型。复算：`node scripts/check-package-boundaries.mjs`（EXIT 0）。

### EV-02 模式层的真值：三条记录 + 一张恒等表

| 载体 | 真值 | 运行期消费方 |
| --- | --- | --- |
| `packages/harness-mode/src/product-mode.ts:24` `ProductModeId` | `'analyze' \| 'create' \| 'minimal'` | 类型层 |
| `packages/harness-mode/src/product-mode.ts:112` `PRODUCT_MODES` | 3 条目，每条 `labelKey: 'productModes.<id>.title'`，`llm.allow: ['user.active','config.fallback']` 三档同值，`agentIds` 见下 | 设置页渲染（`apps/desktop/src/renderer/src/components/settings/SettingsModesPanel.tsx:3` 导入 `PRODUCT_MODES`） |
| `packages/harness-mode/src/product-mode.ts:100` `MODE_AGENT_IDS` | 三档映射到**同一组 8 个 id**（`:77` `BUILTIN_AGENT_PRESET_IDS`，`:101/:102/:103` 三行同值） | **常量读取方 0 个**（仅 `:118/:126/:134` 自引用 + 注释 + `apps/desktop/tests/**` 与 `packages/harness-agent/test/run-tier.test.ts:33`）；其数据面见下一行的 `mode.agentIds` |
| `packages/harness-mode/src/product-mode.ts:154` `resolveLlmSlot` | 第二形参 `presetId` **被读**：`:158` `if (agent && !mode.agentIds.includes(agent)) return null`，越界即 `null`；执行器按 `preset.descriptor.presetId` 传入（`packages/harness-agent/src/executor.ts:719`），`null` 时槽位回落 `undefined` 而**不改用别档槽位**（同文件 `:708-709` 注释） | 执行器（三档 `agentIds` 同集合 ⇒ 只能区分「在不在集合」，不能区分档位；对内置 8 个恒返回 `mode.llm.default`） |

结论：**第一环目前是标签层，但不是「零消费」**。三档在「可用智能体集」「模型槽位策略」两个维度上取值完全相同，
唯一真正分叉的是计划内容（EV-05）。`packages/harness-mode/src/product-mode.ts:5` 的模块注释
「`MODE_AGENT_IDS` / `resolveLlmSlot` 到 I-06/I-08 才接线，**运行链路零影响**」已与实际不符：
执行器经 `packages/harness-agent/src/executor.ts:719` 调 `resolveLlmSlot`，后者在
`packages/harness-mode/src/product-mode.ts:158` 读 `mode.agentIds`，所以「被执行面读取」**已经发生**，
只是这一次读取在三档之间不可能产生差异（集合相同），也不决定计划——**空转的是「档位差异」，不是「读取」**。
同注释 `:6-7` 的「`ProductModeId` 只是类型面消费」仍然成立（那是另一件事）。

### EV-03 两条同名轴与唯一换算表

档位轴 `ProductModeId`（`packages/harness-mode/src/product-mode.ts:24`）与输入形态轴
`AgentInputFormId`（同文件 `:175`，四值含历史别名 `extract`）是**两条不同的轴**，换算只有一张表：
`packages/harness-mode/src/product-mode.ts:194` `INPUT_FORM_TIERS`（`extract → analyze`）与
`:202` `tierOfInputForm`。同一张表被宿主白名单 `host/src/main/bindings/ipc/agent-ipc.ts:6`
`VALID_MODES = new Set(['analyze', 'create', 'extract', 'minimal'])`（四值）、
协议联合 `packages/harness-protocol/src/index.ts:282` `AgentRunInputMode`（四值）、
四份 kit 的 `inputModes`（四值，见 EV-05）与渲染层 `apps/desktop/src/renderer/src/workspace/composerMode.ts:17`
`COMPOSER_INPUT_FORMS` 各抄一份——**平行声明四处**，且渲染层那份**刻意少一值**（三值 `['analyze','create','minimal']`，
不向用户暴露历史别名 `extract`），故「同源」不是「同集合」。横向比对只活在测试里
（`apps/desktop/tests/domain/agent-run-tier-wiring.test.ts:20` 列协议/宿主/描述符三面），**没有机械判据**（见 GAP-12）。

### EV-04 智能体层：一个智能体三套计划已成代码事实

`packages/harness-agent/src/preset.ts:122` `AgentStepsByMode = Record<ProductModeId, readonly AgentPlanStep[]>`、
`:178` `AgentPreset {descriptor, stepsByMode, steps}`、`:166` `planOf` 越界即抛
`AgentError('invalid_arguments', …)`、`:140` `DEFAULT_RUN_TIER`、`:154` `resolveRunTier`。
编译期清单 `packages/harness-agent/src/presets/index.ts:75` `AGENT_PRESET_MANIFEST` 共 **8** 条
（character / scene / monster / weapon / vehicle / ecommerce / food / furniture），
宿主内置表由它展开（`host/src/main/harness-agent-host.ts:286` `for (const { pluginId, preset } of AGENT_PRESET_MANIFEST)`）。

### EV-05 计划形状：三档里只有两档真的不同

`packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 把
`{analyze: longPlan, create: longPlan, minimal: minimalPlan}` 装进 `stepsByMode`——
**`analyze` 与 `create` 是同一份数组引用**，长任务差异只由 `input.mode` 与提示词注入决定，不由步骤决定。
`packages/harness-agent/src/preset.ts:267` `createMinimalPlan` 产「含且仅含一个 `kind: 'skill'` 步、0 个 `gate` 步」，
其技能位是运行期占位 `packages/harness-agent/src/preset.ts:245` `MINIMAL_TOOL_REF`（`'{{input.toolId}}'`），
在 `packages/harness-agent/src/executor.ts:556-560` 由 `usesToolRef` / `skillIdOfTool(toolId)` 解析回真实技能。
本轮按 `grep -o "kind: '[a-z]*'"` 逐份复算各档步数（长档 = kit 内步骤字面量，极简档 = `createMinimalPlan` 工厂产 1 步）：
`packages/harness-agent/src/preset-kit.ts` 骨架 6 步（1 `gate` + 2 `llm` + 1 `persist` + 2 `skill`，
被 character/scene/monster/weapon/vehicle 五个预设共用）、`commerce-preset-kit.ts` 6 步（1/1/1/3）、
`menu-preset-kit.ts` 6 步（1/1/1/3）、`furniture-preset-kit.ts` 7 步（1/1/1/4）；
**`gate` 步只存在于长档**（极简 1 步且 0 门，与 `DESIGN` 表格的 6/6/6/6/6/6/6/7 一致）。
技能作用域四份 kit 恒为 `['t2i','edit']`（不含 `archive`、不含 `custom-*`），但**不是 kit 手写的**：
由 `packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 调 `skillScopeOf`（同文件 `:312`）
从各档步骤派生并覆盖描述符，且 `:317` 把运行期占位 `{{input.toolId}}` 滤出静态作用域。
工具白名单两元素（`packages/harness-agent/src/preset-kit.ts:20` `VISUAL_TOOL_WHITELIST`，
其余三份同形态：`packages/harness-agent/src/commerce-preset-kit.ts:23` `COMMERCE_TOOL_WHITELIST`、
`packages/harness-agent/src/menu-preset-kit.ts:26` `MENU_TOOL_WHITELIST`、
`packages/harness-agent/src/furniture-preset-kit.ts:30` `FURNITURE_TOOL_WHITELIST`；
四处赋值点分别是 `:175` / `:247` / `:296` / `:382` 的 `toolWhitelist: [...*_TOOL_WHITELIST]`）。

### EV-06 执行器保证面：三道步骤边界断言 + 每调用定档

| 断言 | 位置 | 语义 |
| --- | --- | --- |
| 技能可被智能体调用 | `packages/harness-agent/src/executor.ts:565` `if (spec && !spec.agentCallable)` | 误写预设也失败（archive 走这条） |
| 技能 ∈ `skillScope` | `packages/harness-agent/src/executor.ts:571` `!preset.descriptor.skillScope.includes(skillId)` | 运行期占位不进静态作用域 |
| 工具 ∈ `toolWhitelist` | `packages/harness-agent/src/executor.ts:577` `if (usesToolRef && !declaredTools)` + `:580-591` | 声明即 fail closed；空数组=显式禁止 |
| 入参形态准入 | `packages/harness-agent/src/executor.ts:688` `const modes = preset.descriptor.inputModes ?? ['create']` | 描述符 `inputModes` 的**唯一生产消费方**（渲染层实测 0 处读它，见 EV-13 X-04 改判） |
| 极简必须选出图工具 | `packages/harness-agent/src/executor.ts:699` `if (isMinimalForm(input) && !String(input.toolId ?? '').trim())` | N-08 落地点 |
| 定档 | `packages/harness-agent/src/executor.ts:717` `const tier = resolveRunTier(input)` | **取运行入参，不取会话锁定值** |
| 排队与并发 | `packages/harness-agent/src/executor.ts:31` `AGENT_QUEUE_LIMIT = 3`；`packages/harness-workflow/src/generation.ts:4` `MAX_CONCURRENT_RUNS = 2` | 进程内计数，重启即失效（GAP-05） |

计划是固定的：全仓 `executor.ts` 内无任何运行期增删步骤的分支（本轮 grep `expand`/`fan-out`/`dynamic` 只命中
`:382` `const dynamicConfirm = step.confirmTextFrom` 与它的唯一使用点 `:385` `const confirmText = dynamicConfirm || step.confirmText`，
那是确认文案而非计划展开）。
**LLM 在执行链里只做一件事**：`packages/harness-agent/src/executor.ts:544` `await this.#gateway.completeText(...)`
产文本；步骤选择、工具选择、顺序都不经模型。唯一运行期工具选择来自**人在输入框点的那一下**
（`input.toolId`），不是模型决定。

### EV-07 技能层真值

`packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS` = 3 条（`t2i` / `edit` / `archive`），
`archive` 的 `maxCount: 3` 且 `agentCallable: false`。技能↔工具双向读同一张表：
`:72` `skillToolId` 与 `:87` `skillIdOfTool`。分派键单源由
`packages/harness-runtime/src/skills.ts:104` `HarnessSkillCatalog.prepare` 断言
`plan.toolId === skillToolId(skillId)`（分叉即 `invalid_arguments`）。

### EV-08 工具层真值：纯标签，无编译器

`packages/harness-tool/src/tools.ts:30` `IMAGE_TOOLS` 四条定义，字段只有 `id` / `name` / `description`
（本轮逐条读表确认：**没有** `prepare` / `template` / `inputSchema` 任何一项）。
「请求→工作流」的编译入口不在工具层，而在 `packages/harness-workflow/src/workflows.ts:697` `prepareWorkflow`，
runtime 按 `plan.toolId` 校验已登记后直接调用它。这条与 `docs/ARCHITECTURE.md:76-89` 的 1087 订正口径一致。

### EV-09 工作流层真值与 `image.custom` 的空档

`packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES: Record<ImageToolId, WorkflowTemplateId | null>`
四键中 `custom` 为 **`null`** → `:121` `resolveWorkflowTemplate` 对 `image.custom` 返回 null，
调用方必须自己处理「有工具标签、无模板」的组合。`singleStageTemplateOf`（同文件 `:142`）与
`buildCustomGraph`（`:506`，唯一调用点在 `prepareWorkflow` 内的 `:710`）存在，但 `variantKey` **不参与选表**
（代码自陈在同文件 `:111-113` 「本批一工具一份静态模板，变体不参与选表」；文档登记处经复核是
`docs/02-需求/1090-五层链路重构与会话锁定/1090-五层链路重构与会话锁定-前端对接文档.md:199`，
**不是**初稿所写的实施方案 P-33——P-33（实施方案 `:263`）是 I-05 的行锚位移映射，与变体无关）。

### EV-10 装配与传输面计数（全部自取，不引用文档值）

| 计数 | 值 | 取证 |
| --- | --- | --- |
| 编译期插件 id | **30** | `packages/harness-core/src/assembly.ts:8` `export const HARNESS_PLUGIN_IDS = [` |
| 实际捆绑 | desktop **24** / dev **25** / mcp-only **13** | `packages/harness-core/src/assembly.ts:95` `PROFILE_BUNDLES` 与 `host/src/main/harness-bundles.ts:9` `HARNESS_BUNDLES`（8 个 bundle，agents bundle 含 9 个 id）推导并抽样核对 |
| 永不捆绑的 id | **5**（`tool-llm-text`、`skill-provider-extension`、`policy-approval/quota/egress`） | 已声明未实现，`docs/ARCHITECTURE.md:50-51` 同口径 |
| MCP 方法名 | **10** | `packages/harness-protocol/src/index.ts:18` `HARNESS_METHODS` |
| MCP 工具 | **4**（`skills.list` / `skills.invoke` / `runs.get` / `runs.cancel`） | `packages/harness-runtime/src/mcp.ts:755` `name: 'skills.list'` 起的四条定义块（`:760` / `:805` / `:815` 同型）；`skills.list` 返回体 **11 字段**（`skillId`/`kind`/`name`/`description`/`acceptsReference`/`parameters`/`imageLabels`/`imageRatios`/`toolId`/`maxCount`/`agentCallable`）冻结在 `gates/mcp-tools.snapshot.json` 的 `skillsList.fields`，其 sha256 为 **`5e6eb34f8caa…`**；初稿写的 **`4bff6489…6673` 是同一快照的 `toolsSha256`**（四工具面），两者不是同一枚（复算：`node scripts/contract-snapshot.mjs --check`，本轮 EXIT 0 且原样打印这两条） |
| IPC 通道常量 | **86** | `packages/harness-protocol/src/desktop-ipc.ts:456` `export const IPC = {` |
| `handle(IPC.` 注册点 | **82**（66 无形参 + 16 `handle<T>(IPC.`） | §1.2 命令 5 |
| 推送通道 | **4**：`windowStateEvent` / `appCommand` / `agentStepEvent` / `engineEvent` | 例 `host/src/main/harness-agent-host.ts:304` `win.webContents.send(IPC.agentStepEvent, payload)` |
| 智能体 IPC 通道 | **9** | `host/src/main/bindings/ipc/agent-ipc.ts:18` `registerAgentIpc` 内 9 个 `handle(` |

### EV-11 客户端（core + apps/desktop）真值

- 双轴同控件：`apps/desktop/src/renderer/src/workspace/composerMode.ts:14` `ComposerInputForm` 与
  `:17` `COMPOSER_INPUT_FORMS` 一根下拉同时承载形态轴与档位轴，轴由会话推导；
  `:216` `resolveComposerDispatch` 是派发单点，`:132` `MINIMAL_SKILL_IDS = ['t2i', 'edit']` 是极简可用技能集。
- 锁定读路径单源：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:902`
  `productMode: deriveSessionTier(doc) ?? undefined`（同文件 `:90` 导入 `assertSessionLock` / `tierOfInputForm`）。
- 锁定写点：`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:1550`
  `productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current)`。
- 写门禁落库点：`host/src/main/workspace-db.ts:1147` `if (assertSessionLock({ messages: storedMessages }, doc))`。
  复核改判：`assertSessionLock` 的**生产消费方是三处**，不是初稿写的两处——
  ① 宿主落库 `workspace-db.ts:1147`；② 渲染层前置复检 `WorkspaceView.tsx:1193` `if (stored && assertSessionLock(stored, attempt))`；
  ③ **同步链路** `core/workspace/data/workspaceSync.ts:617` `if (existing && assertSessionLock(existing, remote))`
  （1090 I-07b：对端改档时不整篇采纳，转 `resolveConflict`；该模块经 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:18`
  的 `createWorkspaceSync` 进生产）。漏掉第 ③ 处会把「锁定只在桌面写路径生效」误当成实况。
- **band 不感知锁定**：本轮在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:418`
  `selectComposerMode` 实测——锁定会话内芯片照旧切换，`:441` `if (sessionId && presetId && !tierLocked)`
  只抑制「按会话记忆的偏好写入」；`WorkspaceComposer.tsx` 内 **0** 处 `productMode` 引用。
  同文件 `:437` 的注释自陈「本次调用的执行面形态仍随输入框（`resolveRunTier` 读入参，属 I-06/I-15）」。
- 生命周期归属：`apps/desktop/src/renderer/src/services/agent-run-bridge.ts:19` `POLL_INTERVAL_MS = 1200`、
  `:83` `startAgentRunBridge`、`:94` `stopAgentRunBridge`——桥常驻，不挂在组件 effect 上（与 ARCHITECTURE.md 一致）。

### EV-12 会话锁定真值

`packages/harness-domain/src/session-lock.ts:58` `sessionLockCarrier`（逐字段取首个合法值 + `inconsistent` 标记）、
`:85` `deriveSessionTier`、`:101` `assertSessionLock`（三条规则：新版本自不一致拒；已定格且新值不同拒；
未定格允许补齐，旧客户端不带字段按兼容放行）。权威载体是**首条用户消息的内嵌只增字段**，
因为 `host/src/main/workspace-db.ts` 的 `putSession` 只落白名单列、顶层 `mode` 不入列
（本文件头 `packages/harness-domain/src/session-lock.ts:5-8` 已写明并指到 `:1144-1157`）。
**列清单本身复核成立**：`workspace-db.ts:1150` `const columns = [` 共 13 项
（`id`/`user_id`/`workspace_id`/`skill`/`title`/`cover_json`/`image_count`/`messages_json`/`created_at`/`updated_at`/`revision`/`deleted_at`），
**无 `mode`**（`grep -n "'mode'" host/src/main/workspace-db.ts` 0 命中）；
但 `session-lock.ts:7` 写的 `实测 :1144-1157` 已随并行批次位移（现区间为 `:1150-1163`）——
那是既有源码注释里的锚，按本轮口径**不改**，登记进 §7.1 必修未修。

### EV-13 与既有文档措辞的冲突清单（X-01 … X-09）

| # | 文档位置与原文断言 | 代码实况 | 性质 |
| --- | --- | --- | --- |
| X-01 | `docs/DESIGN-AGENTS-SKILLS.md:91` 「不含任何工具调用，`toolWhitelist` 恒为空数组」 | `packages/harness-agent/src/preset-kit.ts:20` `VISUAL_TOOL_WHITELIST` = `[t2i, edit]`，且 `:175` `toolWhitelist: [...VISUAL_TOOL_WHITELIST]`，执行期在 `packages/harness-agent/src/executor.ts:580` `if (declaredTools)` 分支真的拒 | **方向性错误**（文档说空，代码非空且生效） |
| X-02 | `docs/DESIGN-AGENTS-SKILLS.md:92` 「输入形态只有 `analyze` / `create` 两种」 | 四份 kit 均声明四值，例 `packages/harness-agent/src/preset-kit.ts:176` `inputModes: ['extract', 'create', 'analyze', 'minimal']` | 陈旧（`minimal` 已于 1090 I-06 落库） |
| X-03 | `docs/DESIGN-AGENTS-SKILLS.md:85-86` 表格行（`agent-food` 6 步 / `agent-furniture` 7 步、`t2i`×2 或 ×3 + `edit`）与 `:77` 表头 `\| presetId \| 面向场景 \| 输入形态 \| 步骤 \| 用到的技能 \| 技能职责 \| 图片数 \| 默认比例 \|`（八列，**没有档位列**）——只给长档形状却没有档位列或限定语 | `packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 使每智能体有三套计划，极简档恒 1 步（本轮按 `kind:` 复算：6/6/6/7 与表格一致） | 半陈旧：表格未标「仅长档」，读者会当成全档 |
| X-04 | 初稿写「`docs/02-需求/1091-*/**` 的现状断言『描述符字段 `inputModes` 零消费方』」 | 复核不成立：`grep -rn "inputModes" docs/02-需求/1091-*/` **0 命中**（1091 五件套根本不谈该字段）。真有的近似断言在 `docs/02-需求/1089-极简模式与分析模式/1089-极简模式与分析模式-方案验收.md:447`，原文是「**渲染层** `inputModes` 零消费」，范围限定在渲染层；而 `grep -rn "inputModes" apps/desktop/src` 本轮实测仍 **0 命中** ⇒ 该断言**仍成立**，且执行器消费点早由同文件 `:532` 记为 `packages/harness-agent/src/executor.ts:688` | **撤回**（非冲突：锚点目录错 + 断言范围被误读为全仓） |
| X-05 | `docs/CONTRACTS.md:47` `AgentRunInput = { mode: 'analyze' \| 'create' \| 'extract', …}` | `packages/harness-protocol/src/index.ts:282` `export type AgentRunInputMode = 'analyze' \| 'create' \| 'extract' \| 'minimal'`，`:284` `interface AgentRunInput` 另含 `:297` `toolId?: string` | 陈旧（协议名册缺 `minimal` 与 `toolId`） |
| X-06 | `docs/CONTRACTS.md:49-50`「界面第三态『极简』只存在于渲染层……不进协议、不进领域、不进宿主，也不会发往 `agents:run`」 | 极简**进**协议（X-05 行）、**进**宿主白名单（`host/src/main/bindings/ipc/agent-ipc.ts:6` `VALID_MODES`）、**发往** `agents:run`；`RESOLVED_TIER` 全仓 0 命中 | 已被 N-08/Q-12=A 推翻但文字未改 |
| X-07 | `docs/ARCHITECTURE.md:34` 与 `:115` 「66 handler」 | 86 通道常量 / 82 个 `handle(IPC.` 注册点 / 4 个推送通道（EV-10） | 计数口径不完整（漏掉泛型写法与推送面） |
| X-08 | `docs/ARCHITECTURE-REVIEW-2026-12-04.md:307` 非阻断-3「（边界脚本）从不 walk `apps/`」 | `scripts/check-package-boundaries.mjs:32` `const RENDERER_DIR = join(ROOT, 'apps', 'desktop', 'src', 'renderer')`，`:443-444` `walk(RENDERER_DIR, checkTemplateIsolation)` | 已失效（1092 I-08 判据 8 补齐后该结论被推翻） |
| X-09 | `docs/02-需求/1090-*/1090-*-实施方案.md:260` 的 P-30 行复核「`ls packages/ \| wc -l` 仍 **13**」（同行还写 `HARNESS_PLUGIN_IDS` 仍 **30**、`smoke:desktop` 仍 25 插件，两条本轮复算均对得上） | 今日 `packages/` 只有 **10** 个目录：`git log --diff-filter=D --name-only --oneline -- 'packages/*/package.json'` 命中两条提交——`ca8f146`（2026-12-06）删 `harness-agent-{food,furniture,monster,vehicle}/package.json` 四枚，`1105daf` 删 `packages/react-ui/package.json`（迁出到 `ui/react-ui`，非能力收缩）；`git ls-tree -d --name-only ca8f146^:packages \| wc -l` = **14**（含 8 个 `harness-agent-<preset>` 分包），`git ls-tree -d --name-only ca8f146:packages \| wc -l` = **10** | 计数漂移（**本轮新增取证**，与 `docs/ARCHITECTURE.md:35` 的五层包清单一致，问题只在 1090 台账未加注） |

另有两处**索引与历史计数**问题：`docs/README.md:26` 与 1090 实施方案 P-30 记的「`check:ai` 包内入口 10 → 11」
在今日工作树读作 **3**（`scripts/check-ai-constraints.mjs:25-28` 的 `CHECKS`，
实际文件 `packages/harness-{agent,skill,domain}/scripts/check.mjs` 共 3 个），
现行 `docs/AI-CONSTRAINTS.md:174`「当前共 **3 个包内入口**」与 `docs/ARCHITECTURE.md:161` 已同步——
只有历史五件套的汇总单元格未加注。且 `docs/README.md` 的索引表**此前缺 2026-12-04 那行**（本轮只补 12-06 一行，未替它补 12-04；
补后实测：`docs/README.md:29` `ARCHITECTURE-REVIEW-2026-12-06.md`、`:30` `ARCHITECTURE-REVIEW-2026-12-03.md`、
`:31` `ARCHITECTURE-REVIEW-2026-12-02.md`，12-04 仍 0 命中）。

### EV-14 MCP 契约面与五层的耦合点

MCP 只暴露 4 工具、10 方法、`skills.list` 返回体 11 字段冻结；**档位轴不出现在 MCP 契约里**
（`AgentRunInput` 属桌面 IPC 面，不入快照）。因此外部客户端今天无法表达「按档执行」，
极简/分析/创作三档在 MCP 侧统一塌成 `skills.invoke` 的一条技能调用。这是刻意的冻结（1090 Q-05 口径），
但它是 §4 CMP-01 的一个真实代价项。

---

## 3. DSH 侧实况（DS-01 … DS-10）

> 仓外根：`D:\code\github\deepseek-harness\deepseek-harness-master`（下表 `packages/...` 均为**该仓仓根相对路径**，复算命令都在该根下执行）。
> 下列结论全部由本轮实际读到的文件头/符号支撑，**每条给一条可复算命令**。

### DS-01 仓库形态

**62 个条目 = 56 个分组目录 + 6 个非目录文件**；分组再往下一层才是包（`packages/<组>/<包>/package.json` 共 **435** 个）；`@deepseek-ai/dsh-root` 版本 `0.2.3-alpha.4`。
`packages/core/` 下 **12** 个子包目录：`agent` / `agent-default-model` / `agent-loop` / `agent-tool-presentation` / `scope` / `session` /
`session-data` / `session-store` / `system-prompt` / `tool-registry-native` / `tool-registry-ptc` / `tools`（`ls packages/core` 另返回 3 个 README 文件，故该命令读数 15 ≠ 12）。
复算（均在 DSH 仓根下）：`ls packages | wc -l` → 62；`ls -d packages/*/ | wc -l` → 56；`find packages -mindepth 3 -maxdepth 3 -name package.json | wc -l` → 435；`ls -d packages/core/*/ | wc -l` → 12。

### DS-02 「模式」与「档位」在 DSH 里是两回事

- **没有产品档位轴**。`ProductMode` 一名在 DSH 侧 **0 命中**；`tier` 一词确实存在（非测试代码 184 处），但都是别的轴：**live-share 访客访问档** 128 处（`packages/experimental/liveshare/src/host/source-access.ts:305` 注释「The layer is per Session while the tier is per share」）、**客户端输入 guard 档 / 预取阶段档** 56 处（`packages/client/ui-conversation/src/client/contract/input.ts:108` `guard: { readonly tier: 'plain' | 'claimed' | 'frozen' }`、`packages/client/modules/src/client/manifest.ts:194`「Stage-one prefetch tier」），没有一处是「运行档位」。
  复算：`grep -rnw "tier" packages --include=*.ts | grep -vE "/tests?/" | wc -l` → 184；`grep -rn "ProductMode" packages --include=*.ts | wc -l` → 0；`grep -rnw "tier" packages --include=*.ts | grep -vE "/tests?/" | grep -c "/experimental/liveshare/"` → 128。
- **plan mode 是会话状态，不是档位**：`packages/plan/plan-mode/src/index.ts:2-7` 文件头写明
  「while active, a deployment-owned guidance section is included in each model request, and `exit_plan_mode`
  presents the completed plan for user review……Sandbox mode and approval policy enforce restrictions
  independently and do not read or write plan state」；同文件头 `:9-12` 进一步写明「The `plan` projection folds the
  session log, so resume and fork restore the state……then appends `plan/mode` from `agent/pre-step`」。
- **模型侧的「预算旋钮」是每次调用的不透明值**：`packages/llm/llm/src/types.ts:415`
  注释「Opaque stable value accepted by `GenerateOptions.reasoningEffort`」，`packages/llm/llm/src/index.ts:915`
  把请求值解析成生效值。复算：`grep -n "reasoningEffort" packages/llm/llm/src/index.ts | head` → 915 起多行命中。

### DS-03 规划的权威载体 = 会话日志事件 + 投影

| 域 | 载体 | 关键符号（写入点 / 事件类型 / 折叠读 / 投影注册 四段齐全） |
| --- | --- | --- |
| plan | `plan/mode` 事件折成 `plan` 投影 | 写：`packages/plan/plan-mode/src/index.ts:497` 与 `:513` `session.append('plan/mode', { active })`；事件表 `:59` `'plan/mode': { active: boolean }`；折叠读 `:157` `if (event.type === 'plan/mode') {`；投影定义 `:140` `export const planProjectionDefinition = {`（`:141` `key: 'plan'`、`:142` `stateVersion: 5`、`:143` `stateSchema: planUnitStateSchema`，schema 起于 `:123`）；注册 `:230` `await ctx.sessionProjections.register(planProjectionDefinition)` |
| goal | `goal/change` 事件 + 折叠 | 事件形状：`packages/goal/goal/src/domain.ts:25` `readonly kind: 'goal/change'`（`:66` `'goal/change': GoalChangeMeta`）；折叠：`packages/goal/goal/src/fold.ts:137` `value['kind'] !== 'goal/change'` 过滤、`:315` `export function applyGoalEvent(state: GoalFoldState, event: SessionEvent): void`、`:341` `export function foldGoal(...)`；投影：`packages/goal/goal/src/index.ts:159` `export const goalProjectionDefinition = {`、`:258` `ctx.sessionProjections.register(goalProjectionDefinition)`；相位：`packages/goal/goal/src/types.ts:45` `export type GoalPhase =`（成员分行；单行可见枚举在 `fold.ts:26` `const PHASES: ReadonlySet<GoalPhase> = new Set(['active', 'paused', 'blocked', 'complete'])`）、`types.ts:72` `export type GoalActivation = 'armed' \| 'disarmed'`；文件头 `index.ts:2-3`「event-sourced state, compare-and-set mutations」 |
| todo | `todo/write` 快照，last-write-wins | 写：`packages/todo/tool-todo/src/index.ts:238` `exec.agent.session.append('todo/write', { todos })`；事件表：`packages/todo/tool-todo/src/types.ts:33` `'todo/write': { todos: TodoItem[] }`；折叠读：`index.ts:166` `if (event.type === 'todo/write') return event.data.todos`；文件头 `index.ts:2`「Each call appends a `todo/write` snapshot to the calling agent's session」 |

复算（DSH 仓根下）：`grep -n "append('plan/mode'" packages/plan/plan-mode/src/index.ts` → 2 处；`grep -n "planProjectionDefinition\|register(" packages/plan/plan-mode/src/index.ts`；`grep -n "applyGoalEvent\|foldGoal" packages/goal/goal/src/fold.ts`；`grep -n "goalProjectionDefinition" packages/goal/goal/src/index.ts`；`grep -n "append('todo/write'\|'todo/write'" packages/todo/tool-todo/src/index.ts`。

> 一条易踩的命名坑（本轮已取证）：`goal/change` 是**会话日志事件**（`packages/goal/goal/src/domain.ts:25`），
> `goal/changed` 是**Cordis 进程内事件**（同文件 `:105-116` 的 `interface Events` 声明，注释 `:108-109`
> 「The matching `goal/change` session event has already committed」；订阅方 `packages/goal/goal-round-driver/src/index.ts:302`）。
> 两者互补，不是不一致。复算：`grep -n "declare module\|goal/changed" packages/goal/goal/src/domain.ts`。

### DS-04 计划内容是模型产出的自由文本，经工具+评审问题退出

`packages/plan/plan-mode/src/index.ts:70` `export const EXIT_PLAN_MODE = 'exit_plan_mode'`；
`:312-318` `defineTool({ name: EXIT_PLAN_MODE, … parameters: { plan: { type: 'string', required: true, description:
'The complete plan, as markdown, starting with a # heading that names it.' } } })`——**计划正文就是一段自由 markdown**，
唯一结构校验在 `:343` `if (!/^#\s+\S/.test(args.plan.trim()))` → `:344` `ToolArgsError`；
`:319-326` 输出 schema 只有一个布尔 `approved`；`:79` `const REVIEW_ID = 'plan-review'` 与 `:82` `APPROVE_LABEL = 'Approve'`
/ `:85` `KEEP_PLANNING_LABEL = 'Keep planning'` 两个选项；`:87-89` `EXIT_DESCRIPTION`「Present your plan for the user's
review and, on approval, leave plan mode」；`:15` 注释「The exit tool is disclosed progressively」——工具面按计划态**渐进披露**。
另注：`plan` 投影本身**不含步骤**（`:134-136` `planProjectionSchema = { active, pending }`；`:123-131`
`planUnitStateSchema = { active, wanted, running, entered }`），结构化的步骤清单载体是 todo 域（DS-03 第三行）。
复算：`grep -n "EXIT_PLAN_MODE\|plan-review\|disclosed progressively\|planUnitStateSchema" packages/plan/plan-mode/src/index.ts`。

### DS-05 preset = Cordis 配置，不是「固定计划」

- **preset 的数据形状就是「一组 Cordis 插件行」**，不是「固定计划」：
  `packages/preset/agent-preset-registry/src/definition.ts:5-11` `export interface PresetDefinition { readonly id; name?;
  description?; order?; readonly plugins: readonly (Omit<EntryOptions, 'id' | 'disabled'> & …)[] }`，同文件 `:18`
  `export function entryListProblem(rows: unknown, …)` 的报错文案在 `:21`「the composition must be a top-level list of plugin rows」。能力面（哪些工具、哪些技能、
  哪个模型参数）由**该清单里出现了哪些插件行**决定，而不是由 preset 里的计划步骤决定。
- **内置四档 preset 是 YAML 数据**：`packages/bundle/web-app/presets/{standard,ptc,minimal,cordis}.patch.yml`
  （行数 136/138/78/139），每份首行注释「Agent preset …: one `@deepseek-ai/dsh-agent-preset` declaration inserted after the web patch」；
  内置键与展示文案在 `packages/preset/agent-preset-registry/src/display.ts:17-21` `const BUILT_IN_PRESET_KEYS = { standard, ptc, minimal, cordis }`。
- **standard 与 ptc 的实际差集只有两处**：`diff` 结果为 ①`workflow-ptc`（`:108` 起）与 `tool-workflow`（`:113` 起）两行加 `disabled: true`；
  ②`tool-cordis` / `@deepseek-ai/dsh-tool-cordis` 换成 `tool-registry-ptc` / `@deepseek-ai/dsh-tool-registry-ptc`。
  即「换工具注册表 + 关工作流工具」，其余 persona/tool-fs/tool-bash/skill-filesystem 行完全同源。
- 三包分工：`packages/preset/agent-preset/`（含 `skills/` 目录，preset 自带技能资源）、
  `packages/preset/agent-preset-registry/`（注册表与 YAML 校验、选中态）、`packages/preset/persona/`（人格文本）。
  根 `AGENTS.md` 的目录职责表把 `skill/` 写作技能加载、`preset/` 写作 agent composition（本轮复核行位：`AGENTS.md:39`、`AGENTS.md:54`）。
- 复算：`grep -n "plugin rows" packages/preset/agent-preset-registry/src/definition.ts`；`grep -n "standard:\|ptc:\|minimal:\|cordis:" packages/preset/agent-preset-registry/src/display.ts`；
  `diff packages/bundle/web-app/presets/standard.patch.yml packages/bundle/web-app/presets/ptc.patch.yml`；`grep -n "skill/\|preset/" AGENTS.md`
  （注意：`rg -n "^\| \`?(skill|preset)/" AGENTS.md` 在本轮实测**零命中**——该表的行首不是竖线，是两空格缩进的目录名 + 制表位说明列）。

### DS-06 subagent 与 team 的分派语义

- 委派是**模型可见的一个工具**，背后是一个 provider：`packages/subagent/tool-subagent/src/index.ts:2-5`
  「Model-facing delegation through one configured `ctx.subagents` provider. … Every delegation starts a
  managed activation and returns its child id」。深度约束由同文件 `:18` 导入的 `assertSubagentMaxDepth` 承担，
  调用点在 `:164` `if (config.maxDepth !== 'provider-managed') assertSubagentMaxDepth(config.maxDepth)`——
  即**上限是 provider 配置项**，`provider-managed` 时交给 provider 自己判。
- provider 有多种实现：`subagent-fork-in-process` / `subagent-spawn-in-process` / `subagent-acp` /
  `subagent-claude-code` / `subagent-codex` / `subagent-dsh-sdk`（`ls packages/subagent` 另有 `subagent` 运行时与
  `tool-subagent` / `tool-subagent-control` 两个工具包，共 9 个目录）。
- team = **子代理树根拥有的共享任务板 + journal + 投影**：`packages/team/agent-team/src/index.ts:1`
  「Shared task boards owned by subagent tree roots.」，同文件 `:11-13` 导入 `TeamJournal` /
  `teamProjectionDefinition` / `TeamTaskBoard`，`:57` `private journal!: TeamJournal`。
  复算：`rg -n "TeamJournal|teamProjectionDefinition|TeamTaskBoard" packages/team/agent-team/src/index.ts`。

### DS-07 技能是文件系统包，且模型可以自己加载

`packages/skill/skill-filesystem/src/index.ts:4-8`「This package is one implementation of the `ctx.skills`
provider registry. It discovers directory-bundle and flat Markdown skills from project, custom, and user roots,
parses YAML frontmatter, and loads bodies through `ctx.fs`」（同文件 `:15` `import { unwatchFile, watchFile, type Stats } from 'node:fs'`，
`:503` `watchFile(mode.nextPath, …)` 做热更新）。契约包是 `packages/skill/skill/src/index.ts:2`「Agent skill provider registry.」；
`packages/skill/tool-skill/src/index.ts:2`「Durable session skill catalog and model-facing `skill` loader tool」——技能目录以
catalog 形态进会话（同文件 `:38-39` `readonly kind: 'skill-catalog'` / `readonly form: 'catalog'`、`:44`「Exactly the entries this
message published, in catalog order」），同时可由模型调用加载。`packages/skill/` 下共 5 个包：`skill`（契约）、
`skill-filesystem` / `skill-office`（provider 实现，后者 `src/index.ts:1`「Bundled Office workflows and filesystem resources」）、
`tool-skill` / `tool-workspace-dependencies`（模型侧工具）。
复算：`grep -n "directory-bundle\|frontmatter" packages/skill/skill-filesystem/src/index.ts`；`grep -n "watchFile" packages/skill/skill-filesystem/src/index.ts`；`ls -d packages/skill/*/`。

### DS-08 工具体系：两种注册表模式 + 一道 approval 管道

- **native**：`packages/core/tool-registry-native/src/index.ts:1`「Native root registry: Agents call every tool
  their scope offers directly.」，`:9` `export const name = 'native-tool-registry'`。
- **ptc**：`packages/core/tool-registry-ptc/src/index.ts:1`「PTC registries: one program entry whose programs
  call the registry's bindings.」——模型写程序调工具，而不是逐个 function call。
- **工具由模型在运行期自己挑**：`packages/core/agent-loop/src/agent.ts:568-569`
  `const toolCalls = message.content.filter(block => block.type === 'tool-call')` /
  `if (toolCalls.length === 0) return { kind: 'completed' }`——宿主不预排步骤，一轮里没有 tool-call 就判完成。
  复算：`grep -n "block.type === 'tool-call'" packages/core/agent-loop/src/agent.ts`。
- **执行策略在管道里**：`packages/core/tools/src/pipeline.ts:1`「Shared tool invocation policy, cancellation,
  and result settlement」；`:26` 注释给出顺序「after `tools/pre-execute`, approval, guards, and …」；
  `ask` 决策的解析在 `:318` `const askResolution = gate.kind === 'ask'`，`:558-563` 注释说明该接缝
  「consumed opportunistically with `ctx.get('approval')`」并给出映射（`:572` `const approval = this.ctx.get('approval')`、
  `:594` `case 'allowed-once': return { decision: { kind: 'allow' }, … }`，三种非授权各自拒绝）；
  `:9` `import type {} from '@deepseek-ai/dsh-user-approval'`；`packages/core/tools/src/error-codes.ts:12`
  `export const APPROVAL_REJECTED = 'APPROVAL_REJECTED'`（`:15` `APPROVAL_CANCELLED`、`:18` `APPROVAL_UNAVAILABLE`）。
- **工具面随 Agent 状态变化**：`packages/core/tools/src/agent-tools.ts:1-10`「Tools that a provider adds to
  individual Agents as their state changes … Agents then inherit their added tools, so their restrictions still apply」。
- 权限作用域另有 `packages/core/scope`（`dsh-scope` 的 `ScopeKey` / `scopeTarget`，见 pipeline.ts `:3-4`）。
- guard 与 sandbox 是两个独立包（`packages/guard`、`packages/sandbox`），不互为替身。

### DS-09 会话与运行生命周期以事件日志为准

`packages/core/agent-loop/src/index.ts:2-3`「Concrete agent-loop plugin: creates scoped ReactLoopAgents,
publishes them through the agent/session registries, and owns their ordered teardown.」（同文件 `:35` `import { ReactLoopAgent } from './agent.ts'`）；
plan 投影与 goal 投影都从会话日志折叠（DS-03：`packages/plan/plan-mode/src/index.ts:157` 读 `plan/mode`、
`packages/goal/goal/src/fold.ts:315` `applyGoalEvent` 与 `:341` `foldGoal`，事件种类过滤在 `:137`），
因此 resume / fork 直接恢复状态，不需要进程内存活（plan-mode 文件头 `:9-10` 明文「so resume and fork restore the state」）。复算：
`grep -n "ordered teardown\|ReactLoopAgent" packages/core/agent-loop/src/index.ts`；`grep -n "export function applyGoalEvent\|export function foldGoal" packages/goal/goal/src/fold.ts`。

### DS-10 本机装配旁证（只读，不改任何东西）

`C:\Users\jsong\.dsh\profiles\desktop\cordis.patch.yml:39-43` 里
`- id: agent-preset-registry` / `name: "@deepseek-ai/dsh-agent-preset-registry"` / `config:` 下
`default: standard` 与 `selectedDefault: ptc`——本机 DSH 桌面档的**默认选中 preset 是 ptc**，而 ptc 相对 standard 的差集就是
DS-05 里那两处（换 `tool-registry-ptc`、关 `workflow-ptc` / `tool-workflow`）。这是**旁证**：说明 DS-08 的两模式与
DS-05 的 preset 机制不是纸面选项，而是本机在跑的配置。
复算：`grep -n "agent-preset-registry\|selectedDefault" "C:/Users/jsong/.dsh/profiles/desktop/cordis.patch.yml"` → 39/40/43 三行。
按口径**未读取** `C:\Users\jsong\.dsh\.credentials.yaml` 与任何会话正文（连目录列举都不需要）。

---

## 4. 核心对照（CMP-01 … CMP-07）

### 4.0 先按用户的五问各答一句（每条都可回 §2/§3 复核）

用户原问题是「对比本仓智能体模式与 DSH 智能体模式的作用、智能体/技能/工具的作用与规划」，
下表先把「**作用**」一句话定死，CMP-01…CMP-07 再展开差集与代价。

| 问 | 本仓的实际作用（一句话） | DSH 的实际作用（一句话） | 展开在 |
| --- | --- | --- | --- |
| 智能体模式（档位） | 只决定**取哪一套预写计划**与**取哪个模型槽位**：`packages/harness-agent/src/executor.ts:717` `resolveRunTier(input)` → `:718` `planOf(preset, tier)` / `:719` `resolveLlmSlot(tier, …)`；不改可选智能体（三档同集） | 没有档位这一层；只有会话态 plan mode（`packages/plan/plan-mode/src/index.ts:2-7`）与每次调用的不透明 `reasoningEffort`（`packages/llm/llm/src/types.ts:415`） | CMP-01 / EV-02 / DS-02 |
| 智能体 | 一组**编译期写死的计划骨架**：`packages/harness-agent/src/preset.ts:122` `AgentStepsByMode`，8 份由 `packages/harness-agent/src/presets/index.ts:75` `AGENT_PRESET_MANIFEST` 提供；运行期不自己决定步序 | 一个**运行期自主循环**：`packages/core/agent-loop/src/agent.ts:568-569` 按模型返回的 `tool-call` 块驱动，一轮无 tool-call 即 completed | CMP-02 / EV-04 / DS-08 |
| 技能 | 被计划步骤点名的**可调用单元 + 治理单元**：`packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS`（3 条），`packages/harness-agent/src/executor.ts:565` 在步骤边界判 `agentCallable` | 文件系统里的**能力包**：`packages/skill/skill-filesystem/src/index.ts:4-8`（目录包 / 扁平 Markdown + frontmatter），模型可用 `skill` 工具自己加载（`packages/skill/tool-skill/src/index.ts:2`） | CMP-03 / EV-07 / DS-07 |
| 工具 | **纯能力标签与白名单单元**：`packages/harness-tool/src/tools.ts:30` `IMAGE_TOOLS` 只有 id/name/description，无编译器；工作流模板另在 `packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES` | **模型可直接调用的能力**：两种注册面（`packages/core/tool-registry-native/src/index.ts:1` 直调 / `packages/core/tool-registry-ptc/src/index.ts:1` 写程序调），执行前过 `packages/core/tools/src/pipeline.ts:26` 的 policy→approval→guard | CMP-04 / EV-08 / DS-08 |
| 规划 | 规划=**代码常量**，会话侧只定格「选了哪档 + 哪个智能体」（`packages/harness-domain/src/session-lock.ts:58` `sessionLockCarrier`），无 goal/todo 等价物 | 规划=**会话内一等数据**：`plan/mode`、`goal/change`、`todo/write` 三类事件折成投影，可重放（DS-03 四段锚点） | CMP-05 / CMP-07 / EV-12 / DS-03 |

> 这五句只回答「作用」，不含价值判断；「这差是不是缺口」在 §4.1，「规划有没有唯一权威载体」在 §4.2。

| # | 概念 | DSH 怎么做 | 本仓怎么做 | 刻意选择 / 名实不符 | 代价 |
| --- | --- | --- | --- | --- | --- |
| CMP-01 | **模式 / 档位的作用** | 无产品档位。只有 plan-mode（会话态的只读规划态，DS-02/DS-04）与每次调用的不透明 `reasoningEffort`（`packages/llm/llm/src/types.ts:415`） | 会话级三档 `packages/harness-mode/src/product-mode.ts:24` `ProductModeId`，经 `:194` `INPUT_FORM_TIERS` 从形态轴换算，且被 `packages/harness-domain/src/session-lock.ts:101` `assertSessionLock` 锁死 | **刻意**（面向非工程用户的产品化旋钮） | 第一环无强制点（EV-02）；档位与形态两条轴在四处同源白名单里各抄一份（EV-03）；MCP 面完全不带档位（EV-14） |
| CMP-02 | **智能体的作用** | 运行期自主循环 + 模型选工具 + 子代理派生（`packages/core/agent-loop/src/index.ts:2-3`、`packages/subagent/tool-subagent/src/index.ts:2-5`） | 编译期固定计划 + 预设骨架（`packages/harness-agent/src/preset.ts:122` `AgentStepsByMode`，8 条 `packages/harness-agent/src/presets/index.ts:75` `AGENT_PRESET_MANIFEST`），LLM 只 `completeText` | **刻意为主**（可预期出图链路 + 隔离即权限），两处名实不符：① 对外叫「智能体」但不具备任何决定权；② 描述符里的 `capabilities` 仍被当授权读（G-02 未变） | 无法承接开放式任务（写代码/查资料类）；新增一个「智能体」= 改四份 kit 之一并重新发版，运行期不可扩展（`docs/ARCHITECTURE.md:102` 「插件表编译期常量，不做目录扫描」） |
| CMP-03 | **技能的作用** | 文件系统包（`SKILL.md` + frontmatter），可被模型自己加载、可热更新（`packages/skill/skill-filesystem/src/index.ts:4-8`、`:15` 的 `watchFile`） | 编译期声明 `packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS`（3 条）+ 运行期能力标签；`agentCallable` 决定能否进链（`packages/harness-agent/src/executor.ts:565`） | **一半刻意一半空档**：治理（作用域/白名单/审计）刻意；「用户自带技能」这条 DSH 核心能力本仓只有 `skill-provider-custom` 插件名与 IPC 面（`skillListCustom`），无 `SKILL.md` 装载语义 | 技能面扩展只能靠发版；`archive` 声明在册但被 `agentCallable: false` 挡在智能体外（GAP-10），文档又写它属于智能体产物链（X-03） |
| CMP-04 | **工具的作用** | 工具是**模型可直接调用的能力**，两种注册表面（native 直调 / PTC 写程序调），执行前过 policy→approval→guard（`packages/core/tools/src/pipeline.ts:26`、`:572` 取 approval、`:594` `allowed-once` 放行） | 工具是**能力标签 / 权限与观测单元**，`packages/harness-tool/src/tools.ts:30` `IMAGE_TOOLS` 只有 id/name/description，不持编译器 | **刻意**（1087 I-05 正名，`docs/ARCHITECTURE.md:76-89` 已订正） | 与 DSH 的「工具」不同名同实→跨仓沟通必踩坑；`image.custom` 有标签无模板（`packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES` 该键为 null）→「自定义工作流」当前不可用（GAP-09） |
| CMP-05 | **规划的作用** | 规划是**会话内的一等数据**：模型写 markdown 计划、`exit_plan_mode` 评审、`goal/change` 定续跑相位、`todo/write` 定清单，全部进日志可重放（DS-03/DS-04） | 规划是**代码内常量**：`packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 的三份步骤数组；会话侧只定格「选了哪档 + 哪个智能体」（`packages/harness-domain/src/session-lock.ts:58` `sessionLockCarrier`） | **刻意**（成本与合规可控），但**载体的分裂是名实不符**：同一个「跑什么」由三处决定（计划常量 / 消息内嵌档位 / 运行入参） | 无 goal/todo 等价物 → 没有「暂停/阻塞/续跑」的可重放语义；1090 N-06 把报告落成会话内一条终态消息，但没有阶段状态机（GAP-04）；崩溃即丢在途（GAP-05） |
| CMP-06 | **确认与权限门** | 门在**工具管道**上，逐次、可一次性放行（`packages/core/tools/src/pipeline.ts:572` 取 `ctx.get('approval')`、`:594` `allowed-once`） | 门在**计划的 `gate` 步**上（`packages/harness-agent/src/executor.ts:380` `if (step.kind === 'gate')`），裁决只有 `approve` / `reject`（1090 Q-13=A 已拍）；桌面客户端豁免原生确认、MCP 逐次弹（`docs/ARCHITECTURE.md:122-123`） | **刻意**（一次确认换整条计划） | 两套确认语义并存 → 1090 G-07「用户可能被弹两次」仍未收口（GAP-08）；无「本条放行/本次放行」粒度 |
| CMP-07 | **状态权威与可恢复性** | 会话日志事件是唯一权威，投影按需折叠，resume/fork/多进程读同一份（DS-03/DS-09） | SQLite 快照 + 消息内嵌锁定字段是权威（`packages/harness-domain/src/session-lock.ts:5-8` 说明为何载体只能是消息），运行态在内存 | **刻意**（本地单用户 + 云端整文档同步） | 运行态与计划态不可跨重启恢复；同步冲突要专门立法（1090 N-02 已拍本地优先，护栏两条仍待验） |

### 4.1 真问题 (a)：这个差是产品选择还是能力缺口？

**主体是产品选择，且是有代价清单的选择。** 三条证据说明它是刻意的而非能力不足：
① `packages/harness-agent/src/executor.ts:569` 的注释直接把「步骤顺序与数量由计划固定」写成规则；
② 隔离面是设计出来的——`packages/harness-agent/src/preset.ts:392` `export interface AgentGateway` 共 8 个成员，
其中宿主能力出口只有 6 个（§0 已列全：`currentUser` / `completeText` / `invokeSkill` / `readArtifact` / `persistRun` / `persistStep`，
另有 `onStep` / `audit` 两个回调面），执行面拿不到 llm / comfy / store / secrets 句柄（`docs/ARCHITECTURE.md:75` 记有单测断言）；
③ AGENTS.md §2 的「技能 / 工具 / 智能体三分」口径本来就禁止工具承担治理。
面向「章节→定妆图→场景图」这类**产出物形状可预期、成本与合规敏感**的美术流水线，
固定计划 + 计划门确实比自由循环更合适，这是本仓与 DSH 的**目标域不同**，不是同一目标上的落后。

**但有两处不该由这个选择带来的账，属名实不符：**

1. **模式层没有兑现它声称的作用**（EV-02）。如果「模式」只是给设置页显示三行标签，
   那它不该占五层链路的第一环、也不该有 `resolveLlmSlot` 这种看起来会改路由的函数。
2. **档位在执行面不受锁定约束**（EV-11 的 band 实测 + `packages/harness-agent/src/executor.ts:717`）。
   锁定宣称「一旦有首条用户消息即定格」，执行却仍跟输入框走——
   这不是声明式范式的必然结果，是 I-08a-2 未完成留下的窗口期。

**真正的能力缺口**只有一类：**运行期不可扩展**（不能加技能、不能改计划、不能派生子任务）。
要不要补，属产品决策，不在本评审里替用户拍板——本文只在 §6 给候选批次与判据。

### 4.2 真问题 (b)：规划有没有唯一权威载体？

**没有，现有三个。** 按「谁决定什么」列：

| 载体 | 位置 | 决定 | 生命周期 |
| --- | --- | --- | --- |
| 计划内容 | `packages/harness-agent/src/preset.ts:122` `AgentStepsByMode`（8 份由 `packages/harness-agent/src/presets/index.ts:75` `AGENT_PRESET_MANIFEST` 提供） | 跑哪些步、调哪些技能/工具、哪里有 `gate` | 编译期，随发版 |
| 会话锁定值 | `packages/harness-domain/src/session-lock.ts:58` `sessionLockCarrier` 读的首条用户消息内嵌 `productMode` / `agentPresetId` | 这个会话**身份上**属于哪档、哪个智能体 | 首条消息即定格，落库 |
| 运行入参 | `packages/harness-agent/src/executor.ts:717` `const tier = resolveRunTier(input)` → `packages/harness-agent/src/preset.ts:154-156` `resolveRunTier` 只做 `tierOfInputForm(input.mode)`；`input.mode` 来自 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:3374` `onRunAgent={(input) => void startAgentFromComposer(input.presetId, input.mode, input.text)}` → `:520-521` `startAgentRun(descriptor.presetId, { mode, … })` | **这一跑**实际按哪档取计划 | 每次调用 |

冲突面就发生在第 2 与第 3 行之间：锁定值不参与取计划。
补一条容易误读的点：`WorkspaceView.tsx:1550` 那行 `productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current)`
写的是**客户端会话记录**（列表展示与 `:534` 消息气泡的 `productMode` 字段），不是 `AgentRunInput`；
`packages/harness-protocol/src/desktop-ipc.ts` 与 `host/src/main/harness-agent-host.ts` 里 `productMode` 均 0 命中
（复算：`grep -c "productMode" packages/harness-protocol/src/desktop-ipc.ts host/src/main/harness-agent-host.ts` → 两文件各 `:0`，命令因无匹配返回 EXIT 1，属反向取证），
所以锁定值确实到不了执行面，而不是「到了执行面没被用」。
DSH 的解法是让三者都从同一份事件日志折叠（DS-03），本仓的解法应当是**让第 3 行读第 2 行**——
这正是 I-08a-2 的目标（`docs/02-需求/1090-五层链路重构与会话锁定/1090-五层链路重构与会话锁定-实施方案.md:189`
的 `| I-08a-2 |` 行已把靶行写成 `resolveRunPlan` 的 `:712-720` / `:717`，本轮复核一致）。

---

## 5. 缺口清单（GAP-01 … GAP-12）

| # | 现象 | 归属层 | 谁该保证 | 现在靠什么保证 | 与 `docs/DESIGN-AGENTS-SKILLS.md:315-322` 的 G 表 | 风险 |
| --- | --- | --- | --- | --- | --- | --- |
| GAP-01 | 第一环无**差异化**强制点：三档指向同一个 8 值数组引用（`packages/harness-mode/src/product-mode.ts:101/:102/:103` 三行都写 `BUILTIN_AGENT_PRESET_IDS`，声明点在 `:77`，成员 `:78-85`），且 `MODE_AGENT_IDS` 常量本身没有生产读点 | mode | `packages/harness-mode/src/product-mode.ts:100` `MODE_AGENT_IDS` | 数据面 `mode.agentIds` 只被 `packages/harness-mode/src/product-mode.ts:158` `if (agent && !mode.agentIds.includes(agent)) return null` 读一次（`resolveLlmSlot`，调用点 `packages/harness-agent/src/executor.ts:719`）；因三集恒等，该读点**永远不产生档位差异**。另有 `apps/desktop/tests/domain/product-mode.test.ts:118` 的等式断言（断言它等于宿主清单，不断言它约束任何东西） | 新发现（G-02 同类：仅展示易被误读为授权） | 中 |
| GAP-02 | 锁定档位不进执行面；且 band 在锁定会话内仍可切形态 | mode / agent / 渲染层 | `packages/harness-agent/src/executor.ts:712` `resolveRunPlan` | 注释自陈待 I-06/I-15（`apps/desktop/src/renderer/src/components/WorkspaceView.tsx:437`）；`WorkspaceComposer.tsx` 内 `productMode` 0 引用，AC-40「控件不存在」判据未落 | 对应 1090 I-08a-2（**未开工，未拍板**的子项边界） | 高 |
| GAP-03 | `analyze` 与 `create` 共用同一份数组引用 → 三档实际只有两档计划 | agent | `packages/harness-agent/src/preset.ts:216` `composeTieredPreset` | 现状即如此，无判据区分两档 | 新发现 | 中（1091 Q-01 未拍板） |
| GAP-04 | 无 goal / todo 等价物：没有可重放的阶段状态机，报告只是会话内一条消息 | agent / domain | 缺位 | 1090 N-06 已拍「报告落终态消息」，但未拍续跑语义 | 新发现（原 G 表未覆盖） | 中 |
| GAP-05 | 运行态不跨重启，`interrupted` 不可达；在途计数是进程内 | runtime / workflow | `packages/harness-agent/src/executor.ts:31` `AGENT_QUEUE_LIMIT` | 无 | **G-04 原样未处置** | 高 |
| GAP-06 | 配额/审批/出口三插件只有 id 没有实现；成本无上限 | runtime / policy | `packages/harness-core/src/assembly.ts:8` `HARNESS_PLUGIN_IDS` 的 `:39` `policy-approval`、`:40` `policy-quota`、`:41` `policy-egress`（本轮复算：`grep -rn "policy-egress\|policy-quota\|policy-approval" --include=*.ts host/src packages/harness-runtime/src \| grep -vE "/tests?/"` **0 命中**） | `AgentPolicy` 钩子（1090 计划项） | **G-03 原样未处置** | 中 |
| GAP-07 | 技能定义仍分两处（描述符 + 模板/默认值） | skill / workflow | `packages/harness-skill/src/skill-specs.ts:25` 与 `packages/harness-workflow/src/workflows.ts:103` | 工具绑定已单源，默认值未单源 | **G-06 原样未处置** | 低-中 |
| GAP-08 | 确认职责叠加：计划 `gate` + MCP 原生逐次确认 | agent / runtime / host | `packages/harness-agent/src/executor.ts:380` 与 `host/src/main/bindings/confirm-native.ts` | 靠 `client === 'desktop'` 豁免绕开 | **G-07 原样未处置**（1090 Q-13 只拍 approve/reject，未拍「计划门是否等同逐次确认」） | 中 |
| GAP-09 | `image.custom` 有标签无模板；PTC 类「模型写程序调工具」在本仓无对应物 | tool / workflow | `packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES` 的 `custom: null` | 调用方各自处理 null | 新发现 | 中 |
| GAP-10 | `archive` 归属三处口径分叉：技能表 `agentCallable: false`、执行链 0 引用、`DESIGN §5.10` 写它属于智能体产物链 | skill / 文档 | `packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS` | 执行器断言 `packages/harness-agent/src/executor.ts:565` 兜住不误用 | **G-05 部分处置**（文档侧未同步，即 X-03） | 低 |
| GAP-11 | 文档与代码漂移 **8 处成立**（X-01…X-09 中 X-04 本轮撤回，见 EV-13）+ 索引缺行 | 文档 | `docs/README.md:30` `ARCHITECTURE-REVIEW-2026-12-03.md` 起的评审文档索引（12-04 一份存在但**未进索引**：`ls docs/ARCHITECTURE-REVIEW-2026-12-0*.md` 4 份，`grep -c "ARCHITECTURE-REVIEW" docs/README.md` 4 行且其中一行是 1090 描述行）、`docs/DESIGN-AGENTS-SKILLS.md` | `npm run check:docs` 只管引用形式与编号闭环，**不管语义正确性** | 新发现 | 中（对 AI 代理偏高） |
| GAP-12 | 形态轴四处同源、无机械判据；描述符 `inputModes` 的**执行面有读点、渲染层没有**（不是「整体零消费方」） | protocol / host / agent / 渲染层 | `packages/harness-mode/src/product-mode.ts:194` `INPUT_FORM_TIERS` | 执行面读点 `packages/harness-agent/src/executor.ts:688` `const modes = preset.descriptor.inputModes ?? ['create']`；渲染层 0 读点（`grep -rn "inputModes" apps/desktop/src` 无匹配），该口径的原始出处是 `docs/02-需求/1089-极简模式与分析模式/1089-极简模式与分析模式-方案验收.md:447` 的「渲染层 `inputModes` 零消费」，**限定语在渲染层、结论仍成立**；靠 `apps/desktop/tests/domain/agent-run-tier-wiring.test.ts:46` 的横向比对补判据，不在 `check:docs` 里 | 新发现（X-04 撤回后的正确表述） | 中 |

**与 DSH 的相对差距**（只列能被上述编号解释的，不重复 §4）：
GAP-04/GAP-05 合起来等于「DSH 的事件溯源让规划天然可恢复，本仓的 SQLite 快照 + 内存运行态不行」；
GAP-09 等于「DSH 的工具面是可执行的两个注册表，本仓的是标签」；GAP-01/GAP-02 是本仓自己造出来的账，与 DSH 无关。

---

## 6. 候选批次（NXT-01 … NXT-07，不排期、不指定需求号）

> 每条给：目标一句话 / 落点层与包 / 净变化 / 机械判据 / 契约影响 / 回退面 / 是否需先拍板。
> 需要用户先拍板的项集中在 §6.8。

### NXT-01 模式层职责收口（要么变判据，要么降级）

- **目标**：让第一环要么真的限制东西，要么明确承认自己是展示层词表。
- **落点**：`packages/harness-mode`（词表）、`packages/harness-agent`（消费方）、`apps/desktop`（设置页文案）。
- **净变化**：A 案 = 保留 `MODE_AGENT_IDS` 但让执行器/设置页按档拒选（+1 处断言）；
  B 案 = 从 `packages/harness-mode/src/product-mode.ts:112` `PRODUCT_MODES` 摘掉 `agentIds` 字段、
  删除 `:100` `MODE_AGENT_IDS`，设置页第二块改为「全部内置智能体」。
- **机械判据**：A 案新增用例「档位外智能体在 `planOf` 之前就被拒」；
  B 案改 `apps/desktop/tests/domain/product-mode.test.ts:101` 的 describe 名与断言集，
  并要求 `grep -rn MODE_AGENT_IDS packages host apps --include=*.ts*` 的生产命中保持 0。
- **契约影响**：B 案动 `docs/ARCHITECTURE.md:24-25` 的判据 7（「五层依赖矩阵与秩：`harness-mode` 零出边」，引言在 `:15`「八条判据由 `node scripts/check-package-boundaries.mjs` 复算」）与设置页词条族（每语 -2 键）。
- **回退**：单提交可回；B 案回退需同时回退词条。
- **需先拍板**：**是**（Q-A）。

### NXT-02 档位执行面与锁定值一致（= 1090 I-08a-2，本评审只做前置取证）

- **目标**：这一跑实际按哪档执行，只由会话锁定值决定。
- **落点**：`packages/harness-agent/src/executor.ts:712` `resolveRunPlan`；
  传递面在 `apps/desktop/src/renderer/src/components/WorkspaceView.tsx:520-521` `startAgentRun(descriptor.presetId, { mode, … })`
  （`mode` 形参来自 `:3374` `onRunAgent={(input) => void startAgentFromComposer(input.presetId, input.mode, input.text)}`）
  与 `host/src/main/bindings/ipc/agent-ipc.ts:24` `handle(IPC.agentsRun`。
- **净变化**：`AgentRunInput` 增可选「会话档位」旁路，或执行器改由 `deriveSessionTier` 结果取档；
  运行入参 `mode` 退化为「首条消息定档来源」而非「每跑重定」。
- **机械判据**：`packages/harness-agent/test/run-tier.test.ts:33` 现有断言（三档都含八预设）之外，
  新增「锁定 create 的会话即便入参传 `minimal` 仍跑 create 计划」与反向一条；
  `apps/desktop/tests/renderer/session-lock-view.test.ts:97` 的读路径单源断言同步扩一条写路径。
- **契约影响**：桌面 IPC 面（不入 MCP 快照，1090 Q-05 口径）；`docs/CONTRACTS.md:47` 起那段顺带必须重写（X-05/X-06 一并销账）。
- **回退**：旁路开关式实现，关开关即回旧行为。
- **需先拍板**：**部分**——是否顺带把 `WorkspaceComposer` 的 band 在锁定会话内改成只读（AC-40 形状）属 I-08b，**未拍板**。

### NXT-03 analyze / create 计划分叉

- **目标**：让三档中至少两档有实质不同，或把「分析 vs 创作」的差异正式定义成「提示词与入参差异」而非「计划差异」。
- **落点**：`packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 与四份 kit 的 `longPlan`。
- **净变化**：二选一——拆 `analyzePlan` 独立（每智能体 +1 组步骤，8×N 步），或把文档与设置页措辞改为「两档同计划」。
- **机械判据**：前者要求 `agentIdsWithPlan('analyze')` 与 `('create')` 的差集用例；
  后者要求 `docs/DESIGN-AGENTS-SKILLS.md` 的表格加一行「analyze/create 共用同一份计划引用」（该文件本轮不动，属下一批授权）。
- **契约影响**：无协议变化；前者影响提示词注入面。
- **回退**：`composeTieredPreset` 单点。
- **需先拍板**：**是**（Q-B，与 1091 Q-01 的「可写形状」与 1090 I-15 的三套计划口径耦合）。

### NXT-04 在途运行对账与 `interrupted` 可达（还 G-04）

- **目标**：重启后在途运行要么恢复、要么显式转终态，不留死记录。
- **落点**：`packages/harness-agent/src/executor.ts`（运行注册表）、`host/src/main/workspace-db.ts` 的 runs 表、
  `packages/harness-runtime/src/runtime.ts` 的启动链。
- **净变化**：启动对账（把非终态快照标 `interrupted`）+ 可选 `resumeRun` 从首个未成功步骤续跑（现语义已在
  `docs/ARCHITECTURE.md:92-93` 写明，缺的是跨进程入口）。
- **机械判据**：新增用例「写一条 `running` 快照→重建内核→状态为 `interrupted` 且 `outputs` 保留」。
- **契约影响**：`AgentRunSnapshot` 状态枚举增一值（桌面面）；MCP `runs.get` 返回体不变。
- **回退**：对账逻辑独立函数可关。
- **需先拍板**：否（属明确还账）。

### NXT-05 文档同源化批次

- **目标**：把 X-01…X-09 里**成立的那 8 条**（X-04 本轮撤回，见 EV-13）一次性改到与代码一致，并把「按档分列」写进职责文档表格。
- **落点**：`docs/DESIGN-AGENTS-SKILLS.md:85-86`（步骤数未标档位）与 `:88-92`（共同点三条：`:90` 技能作用域、`:91` `toolWhitelist` 恒空、`:92` 输入形态两值）、`docs/CONTRACTS.md:47`（`AgentRunInput` 值域）与 `:49-50`（极简「不进协议」）、
  `docs/ARCHITECTURE.md:34` 与 `:115`（66 handler 改口径）、`docs/README.md:30` `ARCHITECTURE-REVIEW-2026-12-03.md` 相邻处补 12-04 行、
  `packages/harness-domain/src/session-lock.ts:7`（注释里的 `putSession` 列白名单行位 `实测 :1144-1157` 已漂到 `host/src/main/workspace-db.ts:1150`，属代码注释、需单独授权）、
  1090 五件套里 `RESOLVED_TIER`、「包内入口 10 → 11」、「`ls packages/` 仍 **13**」三处历史陈述（只加现状加注，不改历史结论）。
- **净变化**：只改文字与计数，改后重跑 `npm run check:docs`（含 `scripts/check-doc-refs.mjs` 的引用强度统计）。
- **机械判据**：8 条各附一条「改后命令 + 期望输出」，逐条销账（本文 §8 已把每条的当前读数与命令写好）。
- **契约影响**：无。
- **回退**：纯 docs 提交。
- **需先拍板**：**是**（Q-C：本轮口径明令不得改既有文档，故本批必须另开并授权）。

### NXT-06 `image.custom` 的接或摘

- **目标**：消除「有工具标签、无模板」的空档。
- **落点**：`packages/harness-workflow/src/workflows.ts:103` `TOOL_WORKFLOW_TEMPLATES` 与 `:506` `buildCustomGraph`、
  `apps/desktop/src/renderer/src/workspace/composerMode.ts:132` `MINIMAL_SKILL_IDS`（决定它能否进极简面）。
- **净变化**：A 案 = 注册 `custom` 模板并走 `buildCustomGraph`；B 案 = 把 `IMAGE_TOOL_IDS.custom`
  从用户可选面摘掉，仅保留 MCP/内部调用。
- **机械判据**：A 案要求 `resolveWorkflowTemplate('image.custom', null)` 返回非 null 且有一条端到端用例；
  B 案要求渲染层可选集里 `custom` 0 命中并附反模式 grep。
- **契约影响**：A 案触 `docs/CONTRACTS.md` 的技能表与模板名册（qwen-image-2.1 系列受判据 8 隔离）；B 案无。
- **回退**：绑定表一行。
- **需先拍板**：**是**（Q-D）。

### NXT-07 `archive` 归属收口（还 G-05 文档半边）

- **目标**：明确「归档」是工作台直连链路的技能，不是智能体步骤。
- **落点**：`packages/harness-skill/src/skill-specs.ts:25` `BUILTIN_SKILL_SPECS` 的 archive 条目注释、
  `docs/DESIGN-AGENTS-SKILLS.md` §5.10 与 `docs/CONTRACTS.md` 技能表。
- **净变化**：不改行为，只补一句「智能体不经此技能」并让执行器断言成为唯一拒点。
- **机械判据**：`packages/harness-agent/src/executor.ts:565` `agentCallable` 分支已存在，
  要求新增一条「预设误写 archive 步 → `invalid_arguments`」定向用例。
- **契约影响**：无。
- **回退**：纯文档 + 1 例测试。
- **需先拍板**：否。

### 6.8 需用户先拍板的项（按 AGENTS.md §6 摆选项、代价、默认值）

| # | 问题 | 选项 | 代价 | 本文默认（未拍板前不动手） |
| --- | --- | --- | --- | --- |
| Q-A | 模式层保留还是降级？ | A 变判据（按档限制智能体）/ B 承认标签（删表） | A 影响设置页与未来「按档裁人」；B 要改词条与 `docs/ARCHITECTURE.md` 判据 7 说明 | **不选**：现状先记为 GAP-01，等档位语义（Q-B）一起判 |
| Q-B | `analyze` / `create` 要不要分叉计划？ | A 分叉 / B 明写「同计划、只换入参与提示词」 | A = 8×N 步新数据与验收面；B = 只改文档措辞 | **B 更小**，但须与 1091 Q-01（**未拍板**，出处 `docs/02-需求/1091-*/1091-*-需求清单.md:126-132`）同批判 |
| Q-C | 是否授权改既有文档（NXT-05）？ | 授权 / 不授权（只允许新增） | 不授权则成立的那 8 条（X-01/X-02/X-03/X-05/X-06/X-07/X-08/X-09，X-04 已撤回）会持续误导后续批次判据 | **待授权**（本轮口径禁止，见 §7.1 必修未修清单） |
| Q-D | `image.custom` 接还是摘？ | A 接模板 / B 摘面 | A 触契约快照与模板隔离判据 8；B 让「自定义工作流」在界面上消失 | **B 更保守**，但它是可见能力收缩 |
| Q-E | 插件 id 与计数是否随 1090 I-10 收缩？ | A 冻结 / B 收缩 30→22、`active:25`→17 | B 要改 `smoke:desktop` 断言（`scripts/smoke-desktop.mjs:97` 的 `"active":25`）与多处文档计数 | **1092 Q-03 未拍板**，出处 `docs/02-需求/1092-*/1092-*-需求清单.md:120-124`；本轮不动 |
| Q-F | 确认门语义（计划门是否等同逐次确认） | A 计划门即授权 / B 计划门 + 每技能逐次 | A 省弹但责任重；B 即 1090 G-07 的「弹两次」原状 | **待拍板**（1090 Q-13 只拍了裁决取值 approve/reject，未拍此问） |

---

## 7. 未取证与局限

1. **写盘/耗时类门禁本轮一律未跑**：`npm test`、`npm run typecheck`、`npm run build`、
   `npm run smoke:desktop`、`node scripts/contract-snapshot.mjs --write` 均未执行。
   因此涉及测试数（历史口径 646→660→670→675，以及双段口径 671+68=739）、smoke 的 `active:25`、
   契约快照重算，本文只作**文献引用**，不作为本轮实测。
2. **DSH 侧结论不可被本仓门禁复算**：全部来自 `D:\code\github\deepseek-harness\deepseek-harness-master`
   的文件头与符号读取；DSH 的会话正文与 `C:\Users\jsong\.dsh\.credentials.yaml` 按口径**未读取**，
   `.dsh` 下只用到一个配置文件名（DS-10）。DSH 的 approval UI 实现、`dsh-scope` 的完整规则表、
   `tool-registry-ptc` 的 SDK 生成细节**未取证**。两条本轮已改判为「已取证」：
   ① `packages/plan/` 下只有 `plan-mode` 一个包（`ls -d packages/plan/*/` → 1）；
   ② `goal/changed` 与 `goal/change` **不是矛盾**——前者是 Cordis 进程内事件
   （`packages/goal/goal/src/domain.ts:105-116` `declare module '@deepseek-ai/cordis' { interface Events { 'goal/changed'(...) } }`，
   注释 `:108-109` 明文「The matching `goal/change` session event has already committed」），
   后者是会话日志事件（`domain.ts:25`），订阅方 `packages/goal/goal-round-driver/src/index.ts:302` `ctx.on('goal/changed', …)`。
   DS-03 的事件名只抽了 `plan/mode`、`goal/change`、`goal/changed`、`todo/write` 四类，其余事件族未穷举。
3. **行为半段未实跑**：GAP-02 的失效面是从代码与注释推得的，没有跑一次真实出图去观测
   「锁定 create 的会话用 minimal 形态提交」的实际档位；同理 `variantKey` 不参与选表（EV-09）只做了静态取证。
4. **1090 / 1091 / 1092 的未拍板项按文档记录引用**，未与用户逐项确认；
   引用的行锚为本轮实测（`docs/02-需求/1091-*/1091-*-需求清单.md:126-132` 与 `:470-473`、
   `docs/02-需求/1092-*/1092-*-需求清单.md:120-124`、
   `docs/02-需求/1090-*/1090-*-实施方案.md:189` 的 `| I-08a-2 |` 行）。
5. **工作树位移风险**：基线 HEAD=`09b7f8c` + **75** 项脏件（全在 `docs/` 下，见 §1.1）；并行编码批若在本轮之后写盘，
   §2 的行锚可能位移（1090 实施方案 P-29/P-33 已两次记录同类现象）。复算请先 `git rev-parse --short HEAD`，
   再按 §1.2 的命令逐条重取，不要只信行号。
6. **未做全量需求目录对表**：`docs/02-需求/` 下 24 个目录只抽查了 1089 / 1090 / 1091 / 1092 四套，
   其余 20 套与本评审结论的关系**未取证**。
7. 本文**不判过/不判败**任何批次，不新增需求号，不改动任何既有文档与代码。

### 7.1 必修未修（需用户授权，本轮一律未动手）

本轮口径是「只允许改 `docs/ARCHITECTURE-REVIEW-2026-12-06.md` 这一份」，所以下面这些**必须改既有文件才能销账**的项，
全部登记在此等授权，本文一律未动。每条给：位置 → 现在写的 → 本轮实测 → 该谁改。

| # | 位置 | 现在写的 | 本轮实测（可复算） | 归属 |
| --- | --- | --- | --- | --- |
| M-01 | `docs/DESIGN-AGENTS-SKILLS.md:91` | 「不含任何工具调用，`toolWhitelist` 恒为空数组」 | 四份 kit 全部非空：`packages/harness-agent/src/preset-kit.ts:175`、`commerce-preset-kit.ts:247`、`menu-preset-kit.ts:296`、`furniture-preset-kit.ts:382` 都是 `toolWhitelist: [...*_TOOL_WHITELIST]`，且执行期真拒（`packages/harness-agent/src/executor.ts:580`） | 文档负责人（X-01） |
| M-02 | `docs/DESIGN-AGENTS-SKILLS.md:92` | 「输入形态只有 `analyze` / `create` 两种」 | 四处声明均为四值 `['extract','create','analyze','minimal']`（同 M-01 的行号 +1 行） | 文档负责人（X-02） |
| M-03 | `docs/DESIGN-AGENTS-SKILLS.md:85-86`（表头在 `:77`，八列无档位列） | 步骤数 6 / 7 未标「仅长档」，也无档位列 | `packages/harness-agent/src/preset.ts:216` `composeTieredPreset` 每智能体三套计划，极简档恒 1 步；按 `kind:` 复算长档 6/6/6/7 与表一致 | 文档负责人（X-03） |
| M-04 | `docs/CONTRACTS.md:47` | `AgentRunInput = { mode: 'analyze' \| 'create' \| 'extract', … }` | `packages/harness-protocol/src/index.ts:282` 值域已含 `minimal`；`:284` `interface AgentRunInput` 另有 `:297` `toolId?: string` 未列 | 契约负责人（X-05） |
| M-05 | `docs/CONTRACTS.md:49-50` | 「界面第三态『极简』……不进协议、不进领域、不进宿主，也不会发往 `agents:run`」 | 极简**进**协议（M-04）、**进**宿主白名单（`host/src/main/bindings/ipc/agent-ipc.ts:6` `VALID_MODES`）、**发往** `agents:run`；`RESOLVED_TIER` 全仓 0 命中 | 契约负责人（X-06） |
| M-06 | `docs/ARCHITECTURE.md:34`、`:115` | 「`bindings/ipc/*`(66 handler)」/「66 个 handler」 | 86 个 IPC 通道常量 / **82** 个注册点（66 具名 `handle(IPC.` + 16 泛型 `handle<…>(IPC.`）/ 4 个推送通道 | 架构文档负责人（X-07） |
| M-07 | `docs/ARCHITECTURE-REVIEW-2026-12-04.md:307` | 非阻断-3「边界脚本从不 walk `apps/`」 | `scripts/check-package-boundaries.mjs:32` `RENDERER_DIR` 指向 `apps/desktop/src/renderer`，`:443-444` `walk(RENDERER_DIR, checkTemplateIsolation)` | 评审文档负责人（X-08；该文件本轮禁改） |
| M-08 | `docs/02-需求/1090-*/1090-*-实施方案.md:260`（P-30 行） | 「`ls packages/ \| wc -l` 仍 **13**」 | `ls packages` = **10**；`ca8f146` 删 4 枚智能体分包（前一棵树 14），`1105daf` 把 `packages/react-ui` 迁到 `ui/react-ui` | 1090 台账负责人（X-09，只加现状加注） |
| M-09 | `docs/02-需求/1090-*/1090-*-实施方案.md:213` 与 `:260` | 「`npm run check:ai` 实跑：EXIT 0，输出『**11 个包内检查入口**』」 | 本轮实跑 `node scripts/check-ai-constraints.mjs` → **EXIT 0**，末行「AI 约束检查通过：**3 个包内检查入口**（内置智能体清单与 8 份 AGENT.md + 内置技能 + 分辨率词表）」；`scripts/check-ai-constraints.mjs:25-29` 的 `CHECKS` 现为 **3 条**。`docs/AI-CONSTRAINTS.md:174/:178/:210` 已是 **3**（并行批次同步），故**只剩 1090 台账两处欠账** | 1090 台账负责人（同批还有 `RESOLVED_TIER`：`grep -rn "RESOLVED_TIER" --include=*.ts --include=*.tsx packages host apps core` → 0 命中） |
| M-10 | `docs/02-需求/1090-*/1090-*-前端对接文档.md:199` | 取键函数与 `AGENT.md` 路径仍带合包前锚点 | 现树：`resolveWorkflowTemplate` 在 `packages/harness-workflow/src/workflows.ts:103` 表旁，8 份 `AGENT.md` 在 `packages/harness-agent/agents/<id>/` | 1090 台账负责人 |
| M-11 | `packages/harness-domain/src/session-lock.ts:7` 注释 | 「`putSession` 只落白名单列……实测 `:1144-1157`」 | 该白名单现在 `host/src/main/workspace-db.ts:1150-1163`（列名 `:1151-1162`，无 `mode`） | **代码注释**，属改代码文件，需单独授权 |
| M-12 | `docs/README.md:29-31` 评审索引 | 有 12-06 / 12-03 / 12-02 三行 | `docs/ARCHITECTURE-REVIEW-2026-12-04.md` 存在但**未进索引**（`ls docs/ARCHITECTURE-REVIEW-2026-12-0*.md` → 4 份） | 文档索引负责人（GAP-11） |

| M-13 | `packages/harness-mode/src/product-mode.ts:5-6` 模块注释 | 「`MODE_AGENT_IDS` / `resolveLlmSlot` 到 I-06/I-08 才接线，运行链路零影响」 | I-06 已落库：`packages/harness-agent/src/executor.ts:719` 调 `resolveLlmSlot`，后者 `packages/harness-mode/src/product-mode.ts:158` 读 `mode.agentIds`——「零影响」这句已失效（详见 EV-02） | **代码注释**，需单独授权 |

> 以上 13 条**都不是本轮可以顺手改的**：M-01…M-10、M-12 属既有文档，M-11/M-13 属代码文件注释，均在禁改清单里。
> 与 §6 NXT-05 的区别是：NXT-05 是「建议的批次形状」，本节是「已定位、已给复算命令、等人授权」的欠账明细。

---

## 8. 复算命令附录

本轮（含独立复核轮）实跑过的只读命令，按「命令 → 期望读数」写，全部用 `grep -E`，不依赖 `rg`
（本会话里 `rg` 只是编辑器随附 alias，用户终端不一定有）。

```bash
# —— 本仓（基线 HEAD=09b7f8c + 工作树；以下均为只读）——
git rev-parse --short HEAD                                     # 09b7f8c
git status --porcelain | wc -l                                 # 75（全在 docs/ 下）
git status --porcelain -- . ':!docs' | wc -l                   # 0（非 docs 零脏项）
node scripts/check-package-boundaries.mjs ; echo EXIT=$?       # EXIT 0，8 条判据
node scripts/contract-snapshot.mjs --check ; echo EXIT=$?      # EXIT 0（禁 --write）
node scripts/check-ai-constraints.mjs ; echo EXIT=$?           # EXIT 0，末行「3 个包内检查入口」
npm run check:docs ; echo EXIT=$?                              # EXIT 0（本文件不在扫描集内）

grep -rno "handle(IPC\." host/src | wc -l                      # 66（具名）
grep -rnoE "handle<[^(]*>\(IPC\." host/src | wc -l             # 16（泛型）→ 合计 82 注册点
node -e "const t=require('fs').readFileSync('packages/harness-protocol/src/desktop-ipc.ts','utf8');const s=t.indexOf('export const IPC = {');const e=t.indexOf('} as const',s);console.log((t.slice(s,e).match(/^  [a-zA-Z]+:/gm)||[]).length)"   # 86 通道
node -e "const t=require('fs').readFileSync('packages/harness-core/src/assembly.ts','utf8');const s=t.indexOf('export const HARNESS_PLUGIN_IDS');const e=t.indexOf(']',s);console.log((t.slice(s,e).match(/^  '/gm)||[]).length)"   # 30 个插件 id
grep -c "^    skillId: '" packages/harness-skill/src/skill-specs.ts          # 3 条内置技能（:13 的类型联合不计）
grep -c "id: IMAGE_TOOL_IDS\." packages/harness-tool/src/tools.ts            # 4 个能力工具
grep -c "pluginId: 'agent-" packages/harness-agent/src/presets/index.ts      # 8 条预设清单

grep -rn "MODE_AGENT_IDS" --include=*.ts --include=*.tsx packages host apps | grep -vE "/tests?/"   # 常量读点仅 product-mode.ts 自引用(:101/:102/:103 三行同指 :77 的 8 值数组) + 注释
grep -rn "inputModes" --include=*.ts --include=*.tsx packages host apps core | grep -vE "/tests?/"  # 执行器读点 executor.ts:688；四处声明；协议 index.ts:235；渲染层 0
grep -rn "inputModes" apps/desktop/src ; echo EXIT=$?          # 无输出，EXIT 1（1089 方案验收:447 的「渲染层零消费」仍成立）
grep -rn "RESOLVED_TIER" --include=*.ts --include=*.tsx packages host apps core ; echo EXIT=$?      # 无输出，EXIT 1
grep -rn "deriveSessionTier" --include=*.ts --include=*.tsx apps/desktop/src   # 2 行：:90 import + :902 读点（生产读点恰 1 处）
grep -rn "assertSessionLock(" --include=*.ts --include=*.tsx apps core host packages | grep -vE "/tests?/"   # 4 行 = 3 个生产调用点 + 定义 session-lock.ts:101
grep -rn "productMode" packages/harness-protocol/src/desktop-ipc.ts host/src/main/harness-agent-host.ts ; echo EXIT=$?   # 各 :0，EXIT 1（锁定值到不了执行面）
git log --diff-filter=D --name-only --oneline -- 'packages/*/package.json'      # ca8f146（4 枚智能体分包）+ 1105daf（react-ui 迁出）
git ls-tree -d --name-only ca8f146^:packages | wc -l          # 14
git ls-tree -d --name-only ca8f146:packages | wc -l           # 10
ls packages | wc -l                                           # 10
```

```bash
# —— DSH 侧（先 cd 到仓外根，路径都是该根相对路径）——
cd "D:/code/github/deepseek-harness/deepseek-harness-master"
ls packages | wc -l                                            # 62 条目（56 分组目录 + 6 文件）
ls -d packages/*/ | wc -l                                      # 56
find packages -mindepth 3 -maxdepth 3 -name package.json | wc -l   # 435 个叶包
ls -d packages/core/*/ | wc -l                                 # 12
grep -m1 '"version"' package.json                              # 0.2.3-alpha.4

grep -rnw "tier" packages --include=*.ts | grep -vE "/tests?/" | wc -l              # 184（非运行档位）
grep -rnw "tier" packages --include=*.ts | grep -vE "/tests?/" | grep -c "/experimental/liveshare/"   # 128
grep -rn "ProductMode" packages --include=*.ts | wc -l         # 0

grep -n "append('plan/mode'\|planProjectionDefinition\|register(" packages/plan/plan-mode/src/index.ts   # 497/513 写、140 定义、230 注册
grep -n "export function applyGoalEvent\|export function foldGoal" packages/goal/goal/src/fold.ts        # 315 / 341
grep -n "goalProjectionDefinition" packages/goal/goal/src/index.ts                     # 159 / 258
grep -n "declare module\|goal/changed" packages/goal/goal/src/domain.ts                # 105 声明块 / 115 事件方法（:3 是文件头提及）
grep -n "append('todo/write'" packages/todo/tool-todo/src/index.ts                     # 238
grep -n "parameters: {" -A1 packages/plan/plan-mode/src/index.ts | head -3             # 317 plan 为自由 markdown
grep -n "block.type === 'tool-call'" packages/core/agent-loop/src/agent.ts             # 568
grep -n "allowed-once" packages/core/tools/src/pipeline.ts                             # 594（取 approval 在 :572）
grep -n "export interface PresetDefinition" packages/preset/agent-preset-registry/src/definition.ts    # 5
diff packages/bundle/web-app/presets/standard.patch.yml packages/bundle/web-app/presets/ptc.patch.yml  # 仅 disabled×2 + tool-cordis→tool-registry-ptc
grep -n "skill/\|preset/" AGENTS.md                                                    # 39 / 54
grep -n "agent-preset-registry\|selectedDefault" "C:/Users/jsong/.dsh/profiles/desktop/cordis.patch.yml"   # 39 / 40 / 43
```

> 两条会返回 **EXIT 1** 的命令（`grep` 无匹配）是**反向取证**，读数是「0 命中」本身，不是命令失败。

