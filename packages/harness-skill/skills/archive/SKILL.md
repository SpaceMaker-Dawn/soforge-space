---
kind: skill
id: archive
name: 角色档案
tool: image.archive
acceptsReference: false
maxCount: 3
agentCallable: false
---

# 角色档案技能约束

> 技能是**调用契约与治理面**，不是实现：参数校验、确认、限额、审计、运行快照都在这一层；
> 真正的执行由工具 `image.archive` 承担。结构化字段由 `scripts/check-ai-constraints.mjs` 与运行时声明比对。

## 1. 能力

生成三阶段角色档案：主视觉、三视图、解构图，固定 3 张、固定 9:16。

## 2. 调用契约

- 必填 `prompt`；可选 `negativePrompt`、`seed`、`steps`、`cfg`、`stagePrompts`、`stageSampling`。
- `count` 只能为 3（或省略）；不接受 `ratio` 与参考图。
- 三阶段可分别覆盖提示词与采样参数（`main`/`turnaround`/`breakdown`）。

## 3. 边界（明确拒绝）

- `count` 不等于 3、任何 `ratio`、任何参考图。
- 试图把该技能放进智能体作用域（智能体只用 t2i/edit）。

## 4. 失败与错误码

- 参数非法 → `invalid_arguments`；引擎离线 → `engine_offline`；生成失败 → `execution_failed`。

## 5. 不变量

- 绑定工具 `image.archive`。
- 固定产出 3 张，阶段标签为 `main/turnaround/breakdown`。
- 只属于工作台直连链路，智能体不可调用。
- 单次最多产出 3 张图。
- 智能体不可以调用本技能。

## 6. 不在本文件定义

- 工作流模板与采样默认值：`packages/harness-domain/src/workflow`。
- 能力实现（请求 → 工作流）：`packages/harness-runtime/src/tools.ts`。
- 逐次确认的原生弹窗文案：`host/src/main/bindings/confirm-native.ts` 与六语词条。
- 分辨率档位（1K/2K/4K/8K）与横竖屏尺寸：`packages/harness-domain/RESOLUTION.md`（词表已定义、出图未接线）。
