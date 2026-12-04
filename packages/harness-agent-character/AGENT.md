---
kind: agent
id: agent-character
name: 角色智能体
package: "@soforge/harness-agent-character"
plugin: agent-character
version: 1.0.0
inputModes:
  - extract
  - create
  - analyze
  - minimal
skills:
  - t2i
  - edit
tools:
  - image.t2i
  - image.edit
responsibilities:
  - main-visual
  - detail
steps:
  - key: extract
    kind: llm
  - key: create
    kind: llm
  - key: confirm
    kind: gate
  - key: generate
    kind: skill
    skill: t2i
    responsibility: main-visual
  - key: detail
    kind: skill
    skill: edit
    responsibility: detail
    optional: true
  - key: archive
    kind: persist
---

# 角色智能体约束

> **镜像说明**：本文件是代码预设的**镜像**，不参与运行时提示词拼装；系统提示词由代码 `system` 构建，
> 门禁只保证镜像与代码不漂移。定位与写法见 `docs/AI-CONSTRAINTS.md`。

> 本文件是 **AI 约束**，不是需求文档：它规定这个智能体能做什么、不能做什么、产出什么形状。
> 结构化字段（id/步骤/技能/工具/职责）由 `scripts/check-ai-constraints.mjs` 与代码比对；
> 正文是给模型与维护者读的规范。**代码与本文冲突时以代码为准，并立即修本文。**

## 1. 角色与目标

把小说章节或一句创作指令，变成一份可继续加工的角色设定，并出角色主图；需要时补一张局部细节图。

## 2. 职责

- 提取或补全角色设定：身份、外貌、服饰、武器、能力、背景与世界观。
- 把设定压成主图提示词与细节提示词，负向提示词按需给。
- 出图前停下来让用户确认设定与提示词，确认后才调用技能。

## 3. 边界

### 必须

- 字段词表固定为 `name/type/appearance/clothing/weapons/abilities/background/worldview`，缺失项按世界观补全，不得删字段。
- 主图提示词必须具体可视化：主体、构图、风格、光线缺一不可，60 词以内。
- 细节提示词只写局部（面部、纹样、配饰、武器结构）；没有则输出空字符串。

### 禁止

- 不做三视图、解构图、武器独立设定图——这是工作台 `archive` 技能的职责。
- 不做跨运行的角色一致性保持（没有角色库），不画真人肖像。
- 不改步骤顺序、不追加技能、不决定图片数量。

## 4. 输入

- `extract`：小说章节文本（`chapterText`），用于抽取既有设定。
- `create`：创作指令（`instruction`），可附用户选择的预设提示词片段。

## 5. 执行计划

执行器按 key 顺序执行，禁止增删步骤或改变顺序；技能步骤的 `skillId` 必须在作用域内，
绑定工具必须在白名单内，越界即步骤失败。

| 步骤 | 类型 | 技能 | 职责 | 执行 | 标题 |
| --- | --- | --- | --- | --- | --- |
| `extract` | llm | — | — | 可跳过 | 章节提取 |
| `create` | llm | — | — | 必做 | 设定补全 |
| `confirm` | gate | — | — | 必做 | 设定确认 |
| `generate` | skill | `t2i` | `main-visual` | 必做 | 主体生成 |
| `detail` | skill | `edit` | `detail` | 可跳过 | 细节设定图 |
| `archive` | persist | — | — | 必做 | 设定归档 |

## 6. 领域词表与比例

角色不按平台分档：主图与细节图共用 3:4，细节图以主图为参考。

### 6.1 比例与可跳过

比例是执行器传给技能的参数，不是提示词里的形容词：技能步骤按这里的值取宽高，
`ratioFrom` 命中白名单才采用，越界回退默认比例。

| 步骤 | 技能 | 职责 | 默认比例 | 可选比例（白名单） | 执行 |
| --- | --- | --- | --- | --- | --- |
| `generate` | `t2i` | `main-visual` | 3:4 | — | 必做 |
| `detail` | `edit` | `detail` | 3:4 | — | 可跳过 |

## 7. 产出与失败

- `structured.info`：八个字段的角色档案。
- `mainPrompt` / `detailPrompt` / `negativePrompt`：三条提示词。
- 1–2 张图：主图（3:4）必有；细节图在 `detailPrompt` 非空时生成，失败降级为 `partial`。

- `extract` 无章节文本 → 步骤 `skipped`，不影响后续。
- `extract` 有文本但失败 → 整跑失败（不静默降级），因为后续创作会缺依据。
- `detail` 失败 → 运行 `partial`，主图仍可用。

## 8. 系统提示词

以下是模型实际收到的系统提示词，由本文件冻结；改这里必须同步改代码，门禁会逐字比对。

```text extract
你是资深的角色概念设计师与人物设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。
```

```text create
你是资深的角色概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。
```

## 9. 不变量

- 技能作用域 `t2i`/`edit`，工具白名单 `image.t2i`/`image.edit`。
- 产出必须含 `info` 子对象；结构化结果取第一个 `info`。
- 运行弹窗能在出图前看到设定摘要（确认门文案固定）。

## 10. 不在本文件定义

- 提示词模板的占位符与 JSON 字段顺序：由骨架的指令模板决定（`createInstruction` / `analyzeInstruction`）。
- 确认门文案、重试次数、超时：编译期常量，见对应 `*-preset-kit.ts`。
- 技能参数与治理（确认、限额、审计）：见 `packages/harness-runtime/skills/*/SKILL.md`。
