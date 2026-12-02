# 架构合理性审查 · 第二轮（2026-12-03）

> **范围**：不重复第一轮 `ARCHITECTURE-REVIEW-2026-12-02.md` 的运行时/智能体执行链评审，
> 只审查其后四批增量结构——① 能力工具化与职责接线、② AI 约束文档化、
> ③ 分辨率阶梯词表、④ 全量约束覆盖与电商多平台——以及它们**自己是否站得住**。
>
> **本轮不改生产代码**，沿用第一轮「先读代码、再跑门禁、最后出文档」的做法。
> 所有结论都给出文件行号或可复算探针；未执行的验证在 §8 明确列出。
>
> 判断顺序按 `AGENTS.md` §1：层次归属 → 不变量保证者 → 边界与依赖 → 契约 → 证据收尾。

## 0. 结论

方向仍然成立：把「能力 / 治理 / 编排」拆成 tool / skill / agent 三层是对的，
`toolWhitelist` 强制落在执行器步骤边界、系统提示词逐字冻结、分辨率尺寸表独立复算，
这三处是**真不变量**，有判据或单测固定，应当保留。

但新增的两层出现了系统性的**「宣称 > 落地」落差**：声明了能力与约束，却没有唯一的保证者。
本轮 8 个发现（3 个 P1、4 个 P2、1 个 P3）共享同一个根因——

> **新抽象层被加在旧分派路径旁边，而不是替换它。**
> 旧路径（`request.mode` → `prepareWorkflow` 分支、骨架里的硬编码常量）仍是实际执行者，
> 新层（`toolId`、`IMAGE_TOOLS`、`BUILTIN_SKILL_SPECS`、`AGENT.md`）成了旁挂的标签与镜像，
> 于是同一事实出现 2–3 份，门禁只能保证「镜像没漂移」，不能保证「代码本身是对的」。

最需要处理的三件事：`skills.list` 对外泄漏了协议未声明字段且快照覆盖不到（A-03）、
「技能→工具绑定已单源」的结论不成立（A-02）、工具层并未持有能力知识（A-01）。

## 1. 层次归属复核

| 新增结构 | 声称所属层 | 实际落点 | 判定 |
| --- | --- | --- | --- |
| `IMAGE_TOOLS` 能力工具 | 工具层：拥有「能力怎么落地」的知识 | `runtime/tools.ts` 元数据表 + 4 个工具共用同一个 `prepare` 转发 | 名不副实（A-01） |
| 技能 → 工具绑定 | 编译期单一事实源 | 3 份映射并存 | 未达成（A-02） |
| `BUILTIN_SKILL_SPECS` | 契约单源（协议包） | 协议 1 份 + 运行时参数/参考图策略各自硬编码 | 部分（A-04） |
| `AGENT.md` / `SKILL.md` | 对 AI 具备约束能力的事实源 | 代码镜像 + 门禁逐项比对，运行时不读 MD | 镜像（A-08） |
| `RESOLUTION` 词表 | 领域词表（已定义未接线） | 生产代码零消费，只被门禁与测试消费 | 孤儿（A-07） |
| `check-ai-constraints.mjs` | 门禁（事实源的使用者） | 462 行中心校验器，import 7 个产品预设包 | 中心化（A-05） |
| `tool-ids` / `skill-specs` | 协议词表 | 协议包继续膨胀，且协议反向依赖领域包 | 方向倒置（A-06） |

层次的**名分**都定对了，问题在于每一层的实际执行者仍是旧代码，新层没有接管。

## 2. 发现清单（A-01 ~ A-08；与第一轮 R-xx 分开编号）

### A-01 · P1 · 工具层是标签层，且存在两条独立分派键

**现象**：`IMAGE_TOOLS` 的 4 个工具，`prepare` 全部指向同一个函数：

- `packages/harness-runtime/src/tools.ts:40`
  `const prepare = (request, customSkills) => prepareWorkflow(request, customSkills)`
- 4 个工具定义（`tools.ts:44–75`）都写 `prepare`，没有各自的实现。
- 真正的能力分支在 `packages/harness-domain/src/workflow/workflows.ts:604–640`：
  `prepareWorkflow` 用 `isBuiltinSkillId(request.mode)` 决定走 `buildGraph`（内置）
  还是 `buildCustomGraph`（自定义），`request.mode` 由 `skills.ts:245` 赋值为 `skillId`。
- 运行时分派则是另一条键：`runtime.ts:303` `imageTool(record.toolId)` →
  `runtime.ts:331` `tool.prepare(plan.request, plan.customSkills)`。

**影响**：`toolId` 与 `request.mode` 是两条互不校验的分派键。新增一个工具 ≠ 新增一种能力，
改能力仍需改 `prepareWorkflow` 的分支；`tools.ts` 头注释、`DESIGN-AGENTS-SKILLS.md` §7.1、
变更说明里「工具拥有能力知识」「t2i 与 edit 的差别在工具里」的措辞**不成立**。
若两条键不一致（例如自定义技能 `toolId=image.custom` 而 `mode=custom-xxx`），
执行仍以 `mode` 为准，白名单却以 `toolId` 为准，二者可以静默错位。

**建议（二选一，推荐 a）**：

- **(a) 正名**：承认工具是「能力标签 / 权限与观测单元」，把 `prepare` 从工具移除，
  runtime 直接调 `prepareWorkflow`，文档改为「工具声明能力边界与绑定关系，不编译工作流」。
  成本最低且诚实，不改协议形状。
- **(b) 真搬能力**：每个工具持有自己的 `buildGraph` 变体，`prepare(request)` 不再看 `mode`。
  需改 `harness-domain`，属契约级改造，应单独立项。

### A-02 · P1 · 「技能→工具绑定已单源」不成立，实际 3 份

第一轮 §11 与 `docs/变更说明-2026-12-02-能力工具化与职责接线.md` 都写了
「技能→工具绑定已单源」，本轮复算**修正该结论**：

| # | 映射位置 | 性质 |
| --- | --- | --- |
| 1 | `packages/harness-agent/src/preset.ts:131–136` `skillToolId()` 硬编码 4 个 `if` | 生产；智能体 `skillBindings` / `toolWhitelist` 的依据 |
| 2 | `packages/harness-protocol/src/skill-specs.ts` 每项的 `toolId` | 生产；运行时 `plan.toolId` 的依据 |
| 3 | `packages/harness-runtime/src/tools.ts:80–90` `BY_SKILL` / `imageToolOfSkill()` | **仅测试使用**（`grep` 全仓只有 `harness-agent-tool-binding.test.ts` 引用） |

`tools.ts:86` 的注释「技能目录与执行器都经此解析，避免各层各自维护一份 skill→tool 映射」
与实测不符：`imageToolOfSkill` 生产零调用。

**影响**：新增内置技能要改 3 处；更关键的是 #1 与 #2 一旦分叉，
**白名单校验依据（#1）与运行时真实分派依据（#2）会错位**——这是隔离不变量，不是文档问题。

**建议**：把 `skillToolId` 收敛到协议词表，智能体包从协议导入；
`imageToolOfSkill` 要么成为生产唯一入口（让技能目录也走它），要么删除。
加一条单测断言 #1 == #2 == #3（本批可写，属验证不改行为）。

### A-03 · P1 · `skills.list` 泄漏内部字段，且契约快照有盲区

**可复算探针**（临时 vitest 用例，已删除）：以 `BuiltinSkillSource({listSkills: () => []})`
调 `listSkills('probe')`，输出

```
KEYS=kind,skillId,name,description,toolId,acceptsReference,maxCount,agentCallable,parameters
EXTRA=maxCount,agentCallable
```

`HarnessSkillDescriptor`（`protocol/src/index.ts:450–460`）只声明
`skillId/kind/name/description/acceptsReference/parameters/imageLabels/imageRatios/toolId`，
**没有** `maxCount`、`agentCallable`。来源：`skills.ts:133` 直接
`{ kind, ...BUILTIN_SKILLS[skillId], ... }` 把 spec 全量展开进对外描述符；
对象字面量展开不触发 TS excess property check，因此类型检查放行。

`packages/harness-runtime/src/mcp.ts:418` 又直接透传：
`structured = { skills: await this.api.listSkills(context) }`，无字段挑选。
`scripts/contract-snapshot.mjs` 只从 `toolDefinitions()` 提取
`name/description/inputSchema`，**完全不覆盖 `skills.list` 的返回体**——
所以本批加字段后快照 sha `4bff648958c6…` 仍然不变，门禁显示「一致」并不代表返回体没变。

**影响**：冻结的 MCP 契约里多出两个未声明字段，且 `AGENTS.md` 的「字段只增不删、改契约要跑快照」
纪律对返回体**实际无门禁覆盖**。这是契约层缺口，不是数据错误。

**建议**：

1. 本批可修：`listSkills` / `builtinDescriptor` 显式挑选字段，不展开 spec（顺带解决 A-04 的一部分）；
2. 快照扩充：把 `skills.list` 返回体形状纳入基线（可用同一个探针生成），否则同类漂移仍会漏过；
3. 契约文档 `docs/CONTRACTS.md` 补一句「`skills.list` 返回体字段集冻结」。

### A-04 · P2 · 声明字段与运行时脱节：3 份事实源 + 1 个无保证者约束

`skills.ts:29` 注释声称「`maxCount` / `agentCallable` 同时被参数校验与门禁使用」，实测不成立：

| 字段 | 声明 | 实际使用 |
| --- | --- | --- |
| `maxCount` | `skill-specs.ts` | **仅门禁**比对 `SKILL.md`；运行时上限在 `skills.ts:372` `max: skillId === 'archive' ? 3 : 4` 硬编码，改 spec 不会改变出图上限 |
| `acceptsReference` | `skill-specs.ts` | `skills.ts:137/156` 用 `acceptsReference: skillId === 'edit'` **覆盖**展开值，spec 里改了也不生效 |
| `agentCallable` | `skill-specs.ts` | 全仓零执行点（只有定义与门禁比对）。`archive` 不可被智能体调用靠的是各骨架 `skillScope = [t2i, edit]`，与该字段无关 |

**影响**：违反 `AGENTS.md` §1「运行状态、隔离、授权必须落在内核服务或纯校验里，并能被测试或判据固定」——
`agentCallable` 是一条**没有保证者的约束**，读者会误以为它拦得住。
同时「单源」宣称让这三种漂移都不容易被发现，因为大家都以为只有一份。

**建议**：`builtinParameters` 读 `spec.maxCount`；`acceptsReference` 用展开值不再覆盖；
`agentCallable` 二选一——在 executor 步骤边界按 spec 强制并加单测，或直接删字段只保留 `skillScope`。
三个都是局部改动，不改协议形状。

### A-05 · P2 · 门禁中心化且「自己校验自己」

`scripts/check-ai-constraints.mjs` 462 行，顶部 import 了 7 个 `harness-agent-*` 预设包、
3 个领域词表、`harness-protocol`。两套校验策略并存：

- `AGENT.md` / 平台 / 类目 / 渠道表：**import 被校验的代码，再逐格比对**；
- `RESOLUTION.md`：**不 import 领域包，按规则独立复算** 32 格尺寸。

前者只能防「文档相对代码漂移」，防不住「代码本身写错」——若 `platforms.ts` 的比例填错，
文档跟着填错，门禁仍 EXIT 0。后者（独立复算）才是能发现代码错误的模式。

**影响**：每新增一个智能体 / 平台 / 渠道都要改这个中心脚本；门禁与被测对象共进程、共事实源；
脚本本身成了全仓最大的单文件校验器，且它 import 产品包，等于把「产品装配」拉进了根级门禁。

**建议**：把 §A-05 认定的好模式（分辨率的独立复算）推广到 `AGENT.md`：
可判定事实抽成纯数据常量 + 门禁独立计算；或把校验下沉到各包（每包自带 spec / check），
根脚本只做聚合与覆盖检查。属架构级调整，建议单列一批。

### A-06 · P2 · 协议包方向倒置，且继续充当「全局词表桶」

- `packages/harness-protocol/package.json` 依赖 `@spaceforge/harness-domain`；
  `desktop-ipc.ts:21`、`index.ts:435` 为 type-only import。
  `index.ts:433` 自己注明「属『领域词表即协议词表』的登记偏差（1068 B7）」。
- 本批又往协议里加了 `tool-ids.ts`(20 行) 与 `skill-specs.ts`(50 行)；
  协议 `src` 合计 1755 行，同时承担「客户端↔宿主协议」「桌面 IPC 类型」「全局词表」三种职责。

方向倒置是历史遗留（domain 不反向依赖 protocol，**没有环**），但新词表继续往里堆会把它固化。
**建议**：登记为已知债、本批不修；新词表优先放 domain 或独立 `harness-vocab`；
在 `CONTRACTS.md` 明确协议包的两类职责边界，避免下次再「顺手」塞常量。

### A-07 · P2 · 分辨率词表是孤儿代码

`grep resolutionFor|RESOLUTION_TIERS|RESOLUTION_RATIOS|baselineResolution|orientationOf`
排除测试与文档生成脚本后，**生产代码消费点为空**。`RESOLUTION.md` 的
`status: defined-not-wired` 是诚实的，但词表、门禁（32 格复算）、`core/tests/resolution-doc.test.ts`
已经把一份没有消费者的代码锁死：以后改 `ratioOptions` 要同步 4 处，其中 3 处不产生任何运行时价值。

**影响**：「为文档而写的代码」变成长期维护债；且它让新人误以为档位已生效。
**建议**：要么立项接线（技能参数 `resolution` → 工作流取 `resolutionFor()` → UI 档位选择，
会改 `skills.invoke` 的 `tools/list` 与 MCP 快照，属契约变更），
要么把词表标注为 `experimental` 并降低门禁强度。二者都需要明确决策，不宜长期悬置。

### A-08 · P3 · 约束文档是镜像，不是事实源（上轮已登记，本轮复核仍在）

门禁保证 `## 系统提示词` 与代码 `system` 逐字相等，但运行时仍从代码构建 prompt，
Markdown 不是 prompt 的构建源。这不是回归，是上一轮已写明的边界；
本轮复核确认仍在，登记为「约束文档目前是**镜像**」而非「事实源」，
避免后续把它当成「改 MD 就能改 AI 行为」。

## 3. 站得住的部分（不要顺手改掉）

| 项 | 证据 | 为什么对 |
| --- | --- | --- |
| `toolWhitelist` 强制 | `executor.ts:527–534`；`harness-agent-tool-binding.test.ts` 10 例（放行/越界/未绑定/未声明） | 隔离落在步骤边界、有单测，是本轮唯一新增的**真不变量** |
| 系统提示词冻结 | `check-ai-constraints.mjs` 与步骤 `system` 逐字比对 | 可复算，防提示词悄悄变化 |
| 分辨率尺寸表「独立复算 + 领域测试」双侧 | 门禁不 import domain 复算 32 格；`core/tests/resolution-doc.test.ts` 用 `resolutionFor()` 再验一遍 | 两套独立实现互证，是 A-05 应当推广的模式 |
| 平台/渠道词表进入提示词 | `platformLines()` 写入 `analyze` 指令 | 声明与执行一致，不是纯文档摆设 |
| 软约束标注 | 电商 AGENT.md「平台硬约束靠提示词与评审」 | 没有把像素级校验伪装成已强制，符合「不确定就暴露」 |
| MCP 四工具入参 schema | 快照 sha `4bff648958c6…` 未变 | 契约冻结面未被本批破坏（盲区见 A-03） |
| 包边界 | `check-package-boundaries` EXIT 0 | 0 处 `electron` 引用，新增文件未越界 |

## 4. 不变量 — 保证者（增量部分）

| 不变量 | 声明位置 | 实际保证者 | 可复算 | 判定 |
| --- | --- | --- | --- | --- |
| 智能体只能用白名单工具 | `toolWhitelist` / `skillBindings` | `executor.ts:527–534` | 单测 | ✅ 成立 |
| 技能与工具一一对应 | `tools.ts` 注释 / 变更说明 | 无（3 份映射） | 否 | ❌ A-02 |
| `skills.list` 返回体只含协议字段 | `HarnessSkillDescriptor` | 无（透传 spec） | 快照不覆盖 | ❌ A-03 |
| 内置技能产出上限 | `spec.maxCount` | `builtinParameters` 硬编码 | 否 | ❌ A-04 |
| `archive` 不可被智能体调用 | `spec.agentCallable` | 实际靠 `skillScope` | 否 | ❌ A-04 |
| 系统提示词与文档一致 | `AGENT.md` | 门禁逐字比对 | ✅ | ✅ 成立（镜像） |
| 分辨率尺寸符合规则 | `RESOLUTION.md` | 门禁独立复算 + 领域测试 | ✅ | ✅ 成立（但无生产消费者） |

## 5. 三批处置建议（按是否改契约分组）

**批 A · 同批可修，不改协议形状**（推荐立即做）

1. A-04：`builtinParameters` 读 `spec.maxCount`、`acceptsReference` 不再覆盖、`agentCallable` 强制或删除；
2. A-03(1)：`listSkills` 显式挑选字段，杜绝 spec 展开进对外描述符；
3. A-02：3 份映射收敛到 1 份，并加一条「三者相等」的单测；
4. A-01(a)：把工具正名为「能力标签 / 权限单元」，订正 `tools.ts` 头注释、
   `DESIGN-AGENTS-SKILLS.md` §7.1、变更说明里的措辞；
5. 订正第一轮 §11 的 R-08 结论与变更说明的「已单源」两处（本文件已列出位置）。

**批 B · 需立项（契约变更）**

6. A-03(2)：契约快照纳入 `skills.list` 返回体；`CONTRACTS.md` 补冻结说明；
7. A-07：分辨率档位接线（参数 → 工作流 → UI），同步 MCP 快照；
8. A-06：协议包职责拆分 / 反向依赖清理。

**批 C · 架构级**

9. A-05：门禁下沉或全面改为独立复算；
10. A-01(b)：若真要让工具持有能力，把 `buildGraph` 变体从 domain 搬进工具层。

第一轮 R-01/R-02/R-05/R-07/R-13 等未处置项仍然有效，不因本轮结论变化。

## 6. 证据与复算命令

| 命令 / 探针 | 结果 |
| --- | --- |
| `node scripts/check-ai-constraints.mjs` | EXIT 0 |
| `node scripts/check-package-boundaries.mjs` | EXIT 0 |
| `node scripts/contract-snapshot.mjs --check` | EXIT 0，`4bff648958c6…` 未变（盲区见 A-03） |
| `npm run typecheck` | EXIT 0，0 个 `error TS` |
| 临时 vitest 探针 `BuiltinSkillSource.listSkills('probe')` | `KEYS=…,maxCount,agentCallable` / `EXTRA=maxCount,agentCallable`（用例已删除） |
| 依赖方向枚举（各包 `package.json`） | `harness-protocol → harness-domain`；domain 不反向依赖 protocol，无环 |
| `grep -rn "imageToolOfSkill"` | 生产 0 处，仅 `harness-agent-tool-binding.test.ts` |
| `grep -rn "resolutionFor"` 等词表导出（排除测试/生成脚本） | 生产 0 处 |
| 裸 `node` 直接 import `skills.ts` | 失败 `ERR_MODULE_NOT_FOUND`（`harness-domain/src/index.ts` 的 re-export 未带 `.ts`）；门禁依赖 vitest/bundler resolver，与 A-05 相关 |

**本轮未改任何生产代码**，上述均为现状取证。

## 7. 与第一轮结论的订正

| 第一轮 / 变更说明原文 | 本轮修正 |
| --- | --- |
| §11：「R-08 部分处置：技能→工具绑定已单源（`IMAGE_TOOLS` + `skillId`）」 | 不成立，实际 3 份映射（A-02）。已同步订正该行 |
| 变更说明 §63、§151：「技能声明单源」「工具绑定已单源」 | 仅「描述符与绑定集中在 `skills.ts`」成立；参数上限、参考图策略、skill→tool 映射仍多份（A-02/A-04） |
| `DESIGN-AGENTS-SKILLS.md` §7.1「工具拥有能力知识」 | 工具层当前只是标签层，能力分支仍在 domain（A-01） |

## 8. 未执行 / 未覆盖

- `npm run build`、桌面冒烟 `smoke:desktop`、1320×860 与 1024×700 两视口实点、真实 LLM + ComfyUI 端到端出图：本轮均未执行。
- 全量测试沿用上一轮结果（53 文件 394 例，387 通过；7 例为 Node 22 `node:sqlite serialize` 缺失，AGENTS 要求 ≥24），本轮未重跑，因为未改代码。
- 运行时从 Markdown 构建 prompt、UI 展示 `skillBindings`/`responsibility`、`.agents/skills` 清理、R-13 确认语义叠加：仍是上轮登记的未覆盖项。
- 本轮发现均为**静态取证 + 探针**，A-03 的实际 MCP 客户端可见性未做真实 `tools/call` 采样；
  建议批 B 补一次 `skills.list` 前后快照 diff 作为契约证据。
