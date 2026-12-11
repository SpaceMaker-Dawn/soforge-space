# AI 约束规范

> 本规范定义：产品里的**智能体**与**内置技能**，如何用 Markdown 写出「模型与人共同遵守的约束」，
> 以及这些文档如何被门禁校验、与代码保持一致。
> 适用对象：`packages/harness-agent/agents/*/AGENT.md`、`packages/harness-skill/skills/*/SKILL.md`、
> 共享词表 `packages/harness-domain/RESOLUTION.md`。
> 不适用于仓库里给编码代理用的 `.agents/skills/*`（那是另一套东西，见 §8）。
>
> **定位（2026-12-03，1087 I-09）：这些 Markdown 是代码的镜像，不是事实源。**
> 运行时 prompt 仍从代码构建（代码里的 `system` 才是模型实际收到的文本），门禁只保证镜像不漂移；
> 改 Markdown 不会改变 AI 行为，要改行为必须改代码。第二轮评审 A-08 已登记，本批只登记定位，
> 不做「从 Markdown 构建 prompt」的改造。

## 1. 为什么用 Markdown 做约束

代码里的常量能保证「执行什么」，但保证不了「模型被要求什么」。约束文档补的是后者：

| 读者 | 从文档里拿到什么 |
| --- | --- |
| 产品内的 LLM | 角色、目标、必须遵守的硬规则、明确禁止的行为 |
| 维护者 | 这个智能体/技能负责到哪一步、不负责什么、失败时算什么 |
| 门禁脚本 | frontmatter 的结构化声明，与代码逐项比对，漂移即失败 |
| 未来的编码代理 | 改这个能力之前必须先读的边界，避免「顺手加一个步骤」 |

关键原则：**文档不是代码的注释，代码不是文档的实现**。两者是同一份契约的两个投影，
不一致就是缺陷——门禁负责发现，维护者负责修其中一侧。

## 2. 文件位置与命名

| 对象 | 路径 | 命名 |
| --- | --- | --- |
| 智能体 | `packages/harness-agent/agents/{name}/AGENT.md` | 目录名与 `presetId` 的 `agent-` 后缀对应 |
| 内置技能 | `packages/harness-skill/skills/{skillId}/SKILL.md` | 目录名即 `skillId` |
| 共享词表 | `packages/harness-domain/{NAME}.md` | 目前只有 `RESOLUTION.md`（分辨率阶梯） |

约束与实现同包存放：改能力的人一定在同一目录里看到约束，不用去别处找。
新增智能体预设若不提供 `agents/{short}/AGENT.md`，门禁直接失败（`AGENT_PRESET_MANIFEST` 与 `agents/` 目录逐项配对）。

## 3. 文件结构

一份约束文档只允许三段结构，顺序固定：

```md
---
（YAML frontmatter：结构化声明，门禁逐项比对）
---

# {名称}约束

> 一段引用块：说明这是约束不是需求文档，冲突时以代码为准。

## 1. 角色与目标
## 2. 职责
## 3. 边界
### 必须
### 禁止
## 4. 输入
## 5. 执行计划
## 6. 领域词表与比例
## 7. 产出与失败
## 8. 系统提示词        （智能体专有；模型实际收到的 system 文本）
## 9. 不变量
## 10. 不在本文件定义
```

技能的章节少一些，但同样固定：

```md
## 1. 能力
## 2. 调用契约
## 3. 边界（明确拒绝）
## 4. 失败与错误码
## 5. 不变量
## 6. 不在本文件定义
```

章节标题必须带序号且文字完全一致（门禁按标题查找）。第 6 节按领域展开：
所有智能体都要有 `6.1 比例与可跳过`；电商另加 `6.2 平台适配` 与 `6.3 类目范式`，
食品加 `6.2 点餐渠道`，家具加 `6.2 发布渠道`。这些表由代码词表生成，门禁逐格比对。
正文总行数上限 220 行；
超了说明在写实现细节，应该挪到「不在本文件定义」指向的代码里。

## 4. frontmatter 字段

### 4.1 智能体（`kind: agent`）

| 字段 | 类型 | 必填 | 含义 | 门禁比对对象 |
| --- | --- | --- | --- | --- |
| `kind` | string | 是 | 固定 `agent` | — |
| `id` | string | 是 | 预设 id，如 `agent-character` | `descriptor.presetId` |
| `name` | string | 是 | 显示名 | `descriptor.name` |
| `package` | string | 是 | 包名 `@soforge/harness-agent` | 文档路径与包名 |
| `plugin` | string | 是 | Cordis 插件 id | `descriptor.presetId` |
| `version` | string | 是 | 预设版本 | `descriptor.version` |
| `inputModes` | ~~string[]~~ | **否——1095 A1（方案 ②）已退场** | 8 份 `AGENT.md` 与描述符都不得再带该键（出现即按未知键判失败）；形态一律由全局声明表判定，`extract` 仍是 `analyze` 的只读历史别名 | `packages/harness-agent/src/run-modes.ts:37` 声明表（由协议元组 `AGENT_RUN_MODES` 派生） |
| `skills` | string[] | 是 | 可调用的技能 | `descriptor.skillScope` |
| `tools` | string[] | 是 | 可使用的工具 | `descriptor.toolWhitelist` |
| `responsibilities` | string[] | 是 | 技能职责集合 | `skillBindings[].responsibilities` 去重排序 |
| `steps` | object[] | 是 | 步骤序列 `{key,kind,skill?,responsibility?,optional?}` | `preset.steps` |

### 4.2 技能（`kind: skill`）

| 字段 | 类型 | 必填 | 含义 | 门禁比对对象 |
| --- | --- | --- | --- | --- |
| `kind` | string | 是 | 固定 `skill` | — |
| `id` | string | 是 | 技能 id | `BuiltinSkillSpec.skillId` |
| `name` | string | 是 | 显示名 | `.name` |
| `tool` | string | 是 | 绑定的能力工具 | `.toolId` |
| `acceptsReference` | boolean | 是 | 是否接受参考图 | `.acceptsReference` |
| `maxCount` | number | 是 | 单次最多产出张数 | `.maxCount` |
| `agentCallable` | boolean | 是 | 智能体能否调用 | `.agentCallable` |

新增字段的规则：先改代码与门禁，再改文档；不允许只写在 Markdown 里。

> 2026-12-03（1087 I-06）起 `BUILTIN_SKILL_SPECS` / `BuiltinSkillSpec` 由协议包迁入
> `packages/harness-skill/src/skill-specs.ts`，1092 I-08 保持；`tool` 字段的取值来自
> `packages/harness-tool/src/tool-ids.ts` 的 `IMAGE_TOOL_IDS`（技能→工具唯一映射 `skillToolId`
> 同在 `harness-skill`）。

### 4.3 共享词表（`kind: reference`）

用于跨技能复用的**词表类**约束（目前只有分辨率）。它不绑定某一个技能，也不参与 prompt；
它的表格由门禁独立复算，并由领域测试与 `resolutionFor()` 逐格比对。

| 字段 | 类型 | 必填 | 含义 |
| --- | --- | --- | --- |
| `kind` | string | 是 | 固定 `reference` |
| `id` | string | 是 | 词表 id（如 `resolution`） |
| `name` | string | 是 | 展示名 |
| `status` | string | 是 | `experimental`（已定义未接线）/ `wired`；experimental 时正文必须写明现状 |
| `tiers` | object[] | 是 | 档位 `{id,label,shortEdge,devices,note}`，短边严格递增 |
| `ratios` | string[] | 是 | 覆盖的比例，必须含 `9:16`、`16:9`、`1:1` |

固定章节：`定义` / `尺寸表（横竖屏）` / `设备映射` / `与生成链路的关系` / `不变量（可判定）` / `不在本文件定义`。

门禁的额外要求：

- 尺寸表按「短边定级 + 长边 8 对齐」独立复算，逐格与表格比对；
- 同一档位下 9:16 与 16:9 必须互为转置；
- 设备映射每个档位至少一行、至少一类设备；
- `status: experimental` 时，正文必须出现「未接线」与「1 MP」——防止文档悄悄变成「已生效」；
  状态为 `experimental` 表示词表已定义、生成链路未接线，接线另立需求（1087 I-07）。

## 5. 正文写作规则

1. **可判定**：每条约束都要能被验证（字段名、数量、比例、错误码、产物形状）。
   禁止使用「尽量」「酌情」「视情况」「适当」——门禁会扫「边界」小节。
2. **写边界，不写流程**：步骤顺序属于代码（执行器强制），文档只声明「不允许改顺序/不允许加步骤」。
3. **禁区要具体**：不写「不要做无关的事」，写「不做三视图、解构图——那是 `archive` 的职责」。
4. **不重复代码常量**：重试次数、超时、门文案不搬进正文，用「不在本文件定义」指向文件。
5. **系统提示词逐字冻结**：智能体的 `## 系统提示词` 下每个代码块标注步骤 key（```` ```text create ````），
   内容必须与代码里该步骤的 `system` 完全一致；改一处必须同批改另一处。
6. **第二人称可选，主语必须明确**：写「智能体必须…」「模型不得…」，不写「应该会…」。

## 6. 约束强度分级

| 级别 | 例子 | 谁保证 |
| --- | --- | --- |
| 硬约束（机器校验） | 步骤 key、技能作用域、工具白名单、职责集合、技能参数上限、系统提示词 | 各包 `scripts/check.mjs`；`npm run check:ai` 聚合 |
| 硬约束（运行时强制） | 技能越界即失败、工具不在白名单即失败、JSON 解析失败即步骤失败 | 执行器 / 运行时 |
| 软约束（人工评审） | 「主图必须写清光线」「不做数值平衡」 | 评审与抽查 |
| 指针（不在本文） | 模板、超时、门文案、词条 | 指向具体文件 |

写文档时先问：这条属于哪一级？如果既不能机器校验、也不是评审关注点，就别写。

## 7. 校验与流程

门禁采用「包内检查 + 根脚本聚合/覆盖」两层（2026-12-03，1087 I-08；第二轮评审 A-05）：

- 每个受约束的包自带 `scripts/check.mjs` 入口，校验自己的 `AGENT.md` / `SKILL.md` / `RESOLUTION.md`
  与同包代码常量一致；可复用的纯 JS 校验逻辑在 `scripts/lib/ai-doc-checks.mjs`；
- 根脚本 `scripts/check-ai-constraints.mjs`（`npm run check:ai`）**不 import 任何产品包、不做逐格比对**，
  只做入口存在性与 `MANIFEST_PATH` 断言并聚合执行各包入口，不再遍历 `packages/harness-agent-*` 目录；
- 当前共 **3 个包内入口**：`harness-agent`（内置智能体清单 `AGENT_PRESET_MANIFEST` + 8 份 `agents/*/AGENT.md`，
  1092 I-07 合并）、`harness-skill`（3 份 `SKILL.md`）、`harness-domain`（`RESOLUTION.md` 尺寸表独立复算）。

```bash
npm run check:ai                                          # 聚合 3 个包内入口
node packages/harness-agent/scripts/check.mjs             # 单独排障智能体清单与 8 份 AGENT.md
```

失败输出会给出文件与具体字段，例如：

```
packages/harness-agent/agents/character/AGENT.md: steps 与代码不一致：文档=[...] 代码=[...]
```

新增或修改能力时：

1. 改代码（预设/技能声明/工具）；
2. 改 `AGENT.md` 或 `SKILL.md`：frontmatter 与正文同批；
3. 跑 `npm run check:ai`、`node scripts/check-package-boundaries.mjs`、`node scripts/contract-snapshot.mjs --check`；
4. 若新增智能体预设，在 `packages/harness-agent/agents/{short}/AGENT.md` 建档并登记
   `AGENT_PRESET_MANIFEST`，由 `packages/harness-agent/scripts/check.mjs` 统一校验（清单与目录逐项配对，
   缺文档或多目录都会失败）；根脚本 `CHECKS` 只在新增受约束包时登记一行，根脚本只做聚合/覆盖。

## 8. 与 `.agents/skills` 的区别

| | 本规范的 AGENT.md / SKILL.md | 仓库 `.agents/skills/*/SKILL.md` |
| --- | --- | --- |
| 约束谁 | 产品里的 LLM（智能体/技能） | 在本仓写代码的 AI 代理 |
| 事实源 | `packages/harness-*` 代码常量 | 仓库工作流（五件套写作、`harness-agent-architecture` 架构标准） |
| 校验 | 根脚本 `npm run check:ai` 聚合各包 `scripts/check.mjs`；包内校验自己的约束文档 | 无自动校验；需人工保持与 checkout 一致 |

两者不要混用文件名，也不要把产品约束写进 `.agents/skills`。

## 9. 当前覆盖

门禁的表格比对规模：8 张比例表、10 × 6 平台字段、12 × 4 类目字段、5 × 7 食品渠道字段、
6 × 8 家具渠道字段、4 × 8 分辨率尺寸格。门禁形态：3 个包内 `scripts/check.mjs` 入口
（`harness-agent` 覆盖 8 份 AGENT.md + 内置智能体清单、`harness-skill` 覆盖 3 份内置技能文档、
`harness-domain` 覆盖分辨率词表），根脚本只做覆盖与聚合。

| 类型 | 数量 | 位置 |
| --- | --- | --- |
| 智能体约束 | 8 | `packages/harness-agent/agents/{character,scene,monster,weapon,vehicle,ecommerce,food,furniture}/AGENT.md`；每份含 `6.1 比例与可跳过`，电商另含 10 个平台 + 12 个类目表，食品 5 个渠道表，家具 6 个渠道表（均逐格校验） |
| 技能约束 | 3 | `packages/harness-skill/skills/{t2i,edit,archive}/SKILL.md` |
| 共享词表 | 1 | `packages/harness-domain/RESOLUTION.md`（4 档 × 8 比例 = 32 个尺寸 + 设备映射；`status: experimental`） |
| 能力工具 | 4 | id 词表在 `packages/harness-tool/src/tool-ids.ts`；`IMAGE_TOOLS` 目录（id、名称、描述）在 `packages/harness-tool/src/tools.ts`（未单独出 `TOOL.md`） |

工具是否也要 `TOOL.md`：暂不。工具没有对模型暴露的指令面，它的契约（绑定关系、参考图要求、
产出上限、智能体可调用性）在 `harness-skill` 的 `BUILTIN_SKILL_SPECS` 与技能文档里；`IMAGE_TOOLS`
只是能力标签目录。等出现「模型直接选工具」的 tool-loop 再补。
