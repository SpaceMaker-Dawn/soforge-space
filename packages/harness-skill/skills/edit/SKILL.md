---
kind: skill
id: edit
name: 参考图编辑
tool: image.edit
acceptsReference: true
maxCount: 4
agentCallable: true
---

# 参考图编辑技能约束

> 技能是**调用契约与治理面**，不是实现：参数校验、确认、限额、审计、运行快照都在这一层；
> 真正的执行由工具 `image.edit` 承担。结构化字段由 `scripts/check-ai-constraints.mjs` 与运行时声明比对。

## 1. 能力

以 1–4 张参考图为基础，按提示词重绘、改造或做局部强化。它不做纯文生图。

## 2. 调用契约

- 必填 `prompt` 与至少 1 张参考图；参考图仅支持 PNG/JPEG/WebP，单张 ≤50MB，最多 4 张。
- `reference` 与 `references` 互斥；每个参考图都要通过 mime 与文件头双重校验。
- 可选 `count`（1–4）、`ratio`、`seed`、`steps`、`cfg`；参数语义同文生图。

## 3. 边界（明确拒绝）

- 没有参考图。
- 同时传 `reference` 与 `references`。
- 参考图超过 4 张、非图片格式、或内容与 mime 不符。

## 4. 失败与错误码

- 同文生图；参考图校验失败统一为 `invalid_arguments`。
- 参考图上传失败归入 `execution_failed`。

## 5. 不变量

- 绑定工具 `image.edit`。
- 参考图只在本技能可用；文生图不得接收参考图。
- 产物张数不超过 `count`。
- 单次最多产出 4 张图。
- 智能体可以调用本技能。

## 6. 不在本文件定义

- 工作流模板与采样默认值：`packages/harness-domain/src/workflow`。
- 能力实现（请求 → 工作流）：`packages/harness-runtime/src/tools.ts`。
- 逐次确认的原生弹窗文案：`host/src/main/bindings/confirm-native.ts` 与六语词条。
- 分辨率档位（1K/2K/4K/8K）与横竖屏尺寸：`packages/harness-domain/RESOLUTION.md`（词表已定义、出图未接线）。
