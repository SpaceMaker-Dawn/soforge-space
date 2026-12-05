---
kind: skill
id: t2i
name: 文生图
tool: image.t2i
acceptsReference: false
maxCount: 4
agentCallable: true
---

# 文生图技能约束

> 技能是**调用契约与治理面**，不是实现：参数校验、确认、限额、审计、运行快照都在这一层；
> 真正的执行由工具 `image.t2i` 承担。结构化字段由 `scripts/check-ai-constraints.mjs` 与运行时声明比对。

## 1. 能力

从一条已定稿的提示词直接生成 1–4 张图。它不做提示词扩写，也不接受参考图。

## 2. 调用契约

- 必填 `prompt`（1–100000 字符）；可选 `negativePrompt`、`count`（1–4）、`ratio`、`seed`、`steps`、`cfg`、`skillConfig`。
- `ratio` 必须命中比例枚举；`seed` 必须是非负整数字符串；`steps` 1–150；`cfg` 0–30。
- 未显式传入的参数取账号技能设置里的默认值，再回落到模板默认值。

## 3. 边界（明确拒绝）

- 任何参考图（`reference` 或 `references`）。
- 绕过比例枚举的自定义比例。
- 空提示词或超长提示词。

## 4. 失败与错误码

- 未登录 → `not_authenticated`；无工作台许可 → `access_denied`；技能停用 → `skill_disabled`；参数非法 → `invalid_arguments`。
- 引擎离线 → `engine_offline`；并发超限 → `run_limit`；生成失败 → `execution_failed`。

## 5. 不变量

- 绑定工具 `image.t2i`。
- 产出 `RunSnapshot.images`，索引从 0 开始。
- 确认与审计由运行时负责，技能自身不写审计。
- 单次最多产出 4 张图。
- 智能体可以调用本技能。

## 6. 不在本文件定义

- 工作流模板与采样默认值：`packages/harness-domain/src/workflow`。
- 能力实现（请求 → 工作流）：`packages/harness-runtime/src/tools.ts`。
- 逐次确认的原生弹窗文案：`host/src/main/bindings/confirm-native.ts` 与六语词条。
- 分辨率档位（1K/2K/4K/8K）与横竖屏尺寸：`packages/harness-domain/RESOLUTION.md`（词表已定义、出图未接线）。
