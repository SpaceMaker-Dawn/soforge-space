# 智能体与技能职责设计

> 本文件定义 SoForge Harness 中「智能体（agent）」与「技能（skill）」的职责边界、判定规则与缺口清单。
> 与代码冲突时以代码为准，并同批修正本文件；字段与契约的事实源仍是
> [CONTRACTS.md](CONTRACTS.md) 与 `packages/harness-protocol`。
> 架构层面的三轮评审（`ARCHITECTURE-REVIEW-2026-12-02` / `-12-03` / `-12-06`，下称「评审」）已清理出仓，
> 按 `git log --oneline -- 'docs/ARCHITECTURE-REVIEW-*'` 回溯；本文引用的 `R-` / `A-` 编号是其发现清单，
> 结论已并入本文与 [REQUIREMENTS.md](REQUIREMENTS.md)。

## 1. 目的与效力

本仓的「谁负责什么」散落在注释、五件套与 AGENTS.md 的判据里，缺一份可被人和新代理同时读懂的职责表。
本文补的就是这一层，具体回答四个问题：

1. 一个智能体能做什么、不能做什么，八个内置智能体各自负责到哪一步；
2. 一个技能负责哪一段，`t2i`/`edit`/`archive`/自定义技能与 `comfy.*` 工具的分界；
3. 权限、确认、重试、取消、持久化、审计这些横切职责落在谁身上；
4. 新增智能体/技能/工具时按什么规则决定落到哪一层。

本文是**职责定义**，不是需求文档；不引入新能力，也不改变任何线上契约。

## 2. 术语消歧：三个「skill」与两个「agent」

同一份仓库里，「agent」和「skill」各有两种含义，混用会直接导致改错层：

| 术语 | 指什么 | 落位 | 变更门槛 |
| --- | --- | --- | --- |
| 产品智能体（agent preset） | 运行期自主循环 + 能力面/配置声明，如 `agent-ecommerce` | `packages/harness-agent`（`presets/` + `agents/<short>/AGENT.md`）+ `host/src/main/harness-agent-host.ts` | 新增插件 id、更新本文件与 bundle |
| 仓库 AI 代理（AGENTS.md 的「你」） | 在本仓写代码的 AI 的协作约定 | `AGENTS.md`、`.agents/skills/` | 维护者评审 |
| 产品技能（skill） | 单次生成能力：`t2i`/`edit`/`archive`/`custom-*` | `packages/harness-skill`（声明词表）+ `packages/harness-runtime/src/skills.ts`（目录/执行） | 契约影响，需快照 |
| 仓库 AI 技能（`.agents/skills/*`） | 给 AI 代理的流程规范，如五件套工作流 | `.agents/skills/` | 需与当前 checkout 一致（见评审 R-10） |
| 工具（tool） | 可被模型直接调用的能力单元：`image.*` 四个能力工具（`comfy.*` 是宿主侧原语） | `packages/harness-tool`（目录）+ `harness-runtime`（管道） | 不进 MCP，需评审 |

**本文以下「智能体」只指产品智能体，「技能」只指产品技能**；仓库 AI 技能（`.agents/skills/`）是写给维护者代理的流程规范，不参与本文的职责划分。

## 3. 职责分层总表

| 层 | 负责 | 不负责 | 落位 | 失效表现 |
| --- | --- | --- | --- | --- |
| 内核 | 插件生命周期、服务容器、依赖注入、装配计算 | 业务语义、权限、内容 | `packages/harness-core` | 插件 `PENDING` / `degraded` |
| 协议 | 方法、事件、DTO、错误码、校验器；桌面 IPC 投影类型（2026-12-03 起不再承载能力/工作区词表） | 传输实现、能力词表 | `packages/harness-protocol` | 契约漂移、双份定义 |
| 领域 | 生成请求 → ComfyUI 工作流映射、模板、比例、采样默认；能力工具 id 与内置技能声明词表 | 鉴权、IO、编排 | `packages/harness-workflow`（编译/模板/比例/采样默认）、`packages/harness-tool`（工具 id）、`packages/harness-skill`（技能声明）；`harness-domain` 保留工作区类型、提示词预设与会话锁等剩余词表 | 出图错、参数错 |
| 工具 | 模型可直接调用的能力单元：能力标识、名称与描述、入参 schema、策略与可用性 | 工作流编译、确认裁决、限额、审计、编排 | `packages/harness-tool/src/tools.ts` 与 `tool-ids.ts`；执行在 `packages/harness-runtime/src/tool-pipeline.ts` | 能力缺失、绑定错位、`TOOL_UNKNOWN` |
| 运行时 | 技能目录、调用计划、确认、限额、提交与轮询、产物、取消 | 智能体编排、UI | `packages/harness-runtime` | 运行卡住、取消不掉 |
| 智能体 | 预设契约、注册表、执行器、四套骨架 | 生成实现、宿主系统能力 | `packages/harness-agent`（内置 8 份预设） | 步骤越界、队列阻塞 |
| 宿主 | 系统能力实现、内核装配、IPC/MCP 投影、持久化 | 编排、提示词 | `host/src/main` | 启动失败、通道缺失 |
| 客户端核心 | 领域、端口、应用服务、BFF、协议数据层 | 直接调模型/引擎/库 | `core/` | 多端语义漂移 |
| 客户端形态 | 交互、词条、视觉、降级 | 业务规则 | `apps/desktop` | 无桥/未登录白屏 |

一句话记法：**内核装插件，运行时跑技能，智能体编步骤，宿主给能力，客户端只消费协议。**

## 4. 智能体域的七个角色

| 角色 | 类/文件 | 负责 | 明确不负责 | 失效模式 |
| --- | --- | --- | --- | --- |
| 注册表 | `AgentRegistry` | 聚合预设来源、按 id 去重、解析描述符 | 权限、执行、持久化 | 重名时静默保留先注册者 |
| 执行器 | `AgentExecutor` | 状态机、队列与并发槽、重试/超时、轮次驱动、步骤事件、运行审计 | 生成内容、持有宿主句柄、判许可 | 见评审 R-01/R-07 |
| 策略 | `AgentPolicy` | 运行前校验工作台许可与智能体启停 | 生成、持久化 | 配额/策略钩子悬空（G-03） |
| 网关 | `AgentGateway` | 把 9 类能力收敛为受控方法：当前用户、文本补全、技能调用、读产物、写运行、写步骤、可选步骤回调 `onStep`、审计、受控工具调用 `callTool` | 业务判断、提示词改写（仅做技能参数剥离） | 方法膨胀成「第二个内核」 |
| 预设 | `AgentPreset` | 编译期声明：输入形态、字段词表、步骤、技能、比例、门文案 | 运行时分支、宿主调用 | 路径写错 → 运行期空提示词 |
| 骨架 | `createVisualPreset` / `createCommercePreset` / `createMenuPreset` / `createFurniturePreset` | 一组预设共用的控制流、JSON 契约、重试/超时默认值 | 具体内容词表（由 spec 注入） | 四份重复常量（评审 R-05） |
| 传输 | `agent-ipc.ts`、`mcp.ts` | IPC 投影 9 个通道；MCP **不注册** `agents.*` | 业务逻辑 | 新增通道漏 preload/服务层 |

### 4.1 执行器的职责边界（最容易写歪的一层）

**它负责**：把「计划」解释成状态迁移；保证同一账号同一时刻只有一个执行槽；把取消、超时、重试这些
**与内容无关的可靠性语义**做对；驱动 `runAgentLoop` 自主循环（能力面在循环入口由 `capabilitySurfaceOf` 限定）。

**它不负责**：判断某个提示词好不好、决定用哪个技能、决定生成几张图、决定比例是否合规——
这些由预设能力面/词表限定，运行期由模型在能力面内决定。执行器里出现按 `presetId` 分支的步骤逻辑仍是分层错误；
但**按 preset 声明能力面与提示词**是正确形状（1093 `I-04`：智能体 = 运行期循环 + preset，
preset = 一组能力面与配置的声明）。

**它不能拿到**：`ctx.llm`、`ctx.comfy`、`ctx.store`、`ctx.secrets`。这是本仓最硬的一条红线，
靠 `AgentStepContext` 类型与网关闭包双重保证，新增能力时不得以「方便」为由把句柄透传进步骤上下文。

## 5. 内置智能体职责矩阵

### 5.1 总表

| presetId | 面向场景 | 输入书写面 | 建议调用序列 | 用到的技能 | 技能职责 | 图片数 | 默认比例 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `agent-character` | 角色概念设定 | `analyze`（章节）/ `create`（从零） | 6 步 | `t2i` + `edit` | 主视觉 + 细节 | 1–2 | 3:4 |
| `agent-scene` | 场景概念设定 | `analyze`（章节）/ `create`（从零） | 6 步 | `t2i` + `edit` | 主视觉 + 细节 | 1–2 | 16:9 |
| `agent-monster` | 怪物/生物设定 | `analyze`（章节）/ `create`（从零） | 6 步 | `t2i` + `edit` | 主视觉 + 细节 | 1–2 | 3:4 |
| `agent-weapon` | 武器/道具设定 | `analyze`（章节）/ `create`（从零） | 6 步 | `t2i` + `edit` | 主视觉 + 细节 | 1–2 | 4:3 |
| `agent-vehicle` | 载具/机甲设定 | `analyze`（章节）/ `create`（从零） | 6 步 | `t2i` + `edit` | 主视觉 + 细节 | 1–2 | 16:9 |
| `agent-ecommerce` | 商品详情页配图 | `analyze`（商品资料）/ `create`（需求） | 6 步 | `t2i`×2 + `edit` | 主视觉 + 场景 + 卖点 | 1–3 | 1:1 / 3:4 / 1:1（运行期白名单） |
| `agent-food` | 点餐系统配图 | `analyze`（菜单文本）/ `create`（需求） | 6 步 | `t2i`×2 + `edit` | 主视觉 + 细节 + 场景 | 1–3 | 1:1 / 1:1 / 16:9 |
| `agent-furniture` | 家具商品配图 | `analyze`（家具资料）/ `create`（需求） | 7 步 | `t2i`×3 + `edit` | 主视觉 + 场景 + 细节 + 变体 | 2–4 | 1:1 / 4:3 / 1:1 / 1:1 |

共同点（八个都一样，不再逐条重复）：

- 技能作用域固定为 `['t2i','edit']`，不含 `archive` 与 `custom-*`；
- 不含直接工具调用步骤；描述符 `toolWhitelist` 由 `toolWhitelistOf(steps)` 从建议调用序列派生
  （八个都是 `image.t2i` + `image.edit`，构成本次运行的能力面），**不构成授权**，
  实际权限由运行期 `policy → approval → guard → exec` 管道裁决（1093 I-02/I-04/I-06）；
- 输入**书写面**只有 `analyze` / `create` 两种，`analyze` 必须提供文本（电商/食品/家具是「资料」而不是「章节」）；
  `extract` 仅为只读历史别名（宿主入口归一），`minimal` 已随档位轴退役（1093 I-06）；
- 「建议调用序列」是 6/7 步的提示词建议，**不是固定执行步数**：运行期由自主循环按模型决策推进，
  条件、可选、跳过与重试使实际调用次数可变（Z-05/Z-18；上限 `MAX_LOOP_TURNS = 24`）；
- 运行产出统一为 `{ images, structured, input }`，`structured` 优先取某一步的 `info` 子对象；
- 失败语义只有三档：必做步骤失败 → 运行 `failed`；可选步骤失败 → 运行 `partial`；条件不满足 → 步骤 `skipped`；
- 每个技能步骤都声明 `responsibility`，并在描述符 `skillBindings` 里汇总为「技能 → 工具 → 职责」。

### 5.2 角色智能体（`agent-character`）

- **目标**：从小说章节或创作指令产出一份角色设定 + 一张角色主图，需要时补一张局部细节图。
- **计划**：`extract`（llm 步骤 key，仅 analyze 形态命中）→ `create`（llm，JSON）→ `confirm`（gate）→
  `generate`（`t2i`，3:4）→ `detail`（`edit`，参考主图，无 `detailPrompt` 时跳过）→ `archive`。
- **产出**：`info{name,type,appearance,clothing,weapons,abilities,background,worldview}` +
  `mainPrompt`/`detailPrompt`/`negativePrompt`。
- **明确不做**：三视图、解构图、武器独立设定图（这三项是工作台 `archive` 技能的职责，见 §7.3）；
  不做角色一致性跨运行保持（没有角色库）；不做真人肖像。

### 5.3 场景智能体（`agent-scene`）

- **目标**：场景概念设定与主图；比例 16:9，适配环境概念图的横向构图。
- **字段**：`name/type/environment/features/background/worldview/designNotes`。
- **明确不做**：不做多机位场景组图；不做平面图/白模；不负责把场景拆成可建模的图层。

### 5.4 怪物智能体（`agent-monster`）

- **目标**：生物/怪物设定与主图；比例 3:4。
- **字段**：`name/type/appearance/features/abilities/background/worldview`。
- **明确不做**：不做动作分解与战斗分镜；不做数值/技能平衡（那是策划文档的事）。

### 5.5 武器智能体（`agent-weapon`）

- **目标**：武器/道具设定与主图；比例 4:3，四分之三视角为主。
- **字段**：`name/type/appearance/features/abilities/background/designNotes`。
- **明确不做**：不做手持状态与角色合影；不做拆解爆炸图（细节图只做局部强化）。

### 5.6 载具智能体（`agent-vehicle`）

- **目标**：载具/机甲设定与主图；比例 16:9。
- **字段**：`name/type/appearance/features/abilities/background/designNotes`。
- **明确不做**：不做内饰与人机交互界面；不做工程三视图；不做运动模糊的动态镜头（除非提示词显式要求）。

### 5.7 电商智能体（`agent-ecommerce`）

- **目标**：按平台规范与类目范式出「商品详情页无字底图」：主图 + 场景图 + 卖点图。
- **计划**：`analyze`（llm，识别平台/类目/比例，JSON）→ `confirm`（gate，文案取 `steps.analyze.summary`）→
  `hero`（`t2i`，必做）→ `scene`（`t2i`，可选）→ `feature`（`edit`，参考主图，可选）→ `archive`。
- **组合来源**：12 个一级类目范式 × 10 个平台档案，编译期词表；比例经 `ratioFrom` 在**白名单内**运行期解析，
  越界回退静态比例。LLM 只做识别与填充，不决定步骤。
- **产出定位**：三张都是**无字底图**；价格、促销、角标、logo 由设计后期添加，画面只预留文案位。
- **明确不做**：不写字、不排版详情页、不做白底像素级校验（RGB 纯度与主体占比需后期）；
  不做视频与主图视频封面；不做 SKU 变体批量（一次运行一个商品）。

### 5.8 食品智能体（`agent-food`）

- **目标**：点餐系统配图：菜品主图 + 质感特写 + 套餐场景。
- **计划**：`analyze` → `confirm` → `hero`（`t2i`，必做）→ `texture`（`edit`，参考主图，可选）→
  `combo`（`t2i`，可选）→ `archive`。
- **分类模型**：正交矩阵——形态 14（器皿/视角/质感事件/禁忌）× 风味 11（只注入点缀与色调）×
  点餐渠道 5（三图比例/底色/构图/文案位），另挂器皿/食材/烹饪/口味/上桌温度/份型六个属性轴。
- **硬约束**：提示词只能出现菜品卡声明的食材，未声明配料一律不画（过敏原与图文不符）。
- **明确不做**：不做营养计算与过敏原判定（只按声明执行「不画」）；不做菜单排版与价格；不做后厨流程。

### 5.9 家具智能体（`agent-furniture`）

- **目标**：家具商品配图：白底主图 + 空间场景 + 材质细节 + 成套系列。
- **计划**：`analyze` → `confirm` → `hero`（`t2i`，必做）→ `scene`（`t2i`，**必做**）→
  `detail`（`edit`，参考主图，可选）→ `set`（`t2i`，可选）→ `archive`。
- **分类模型**：形态 14（结构聚类：拍法 + 结构核对项）× 空间 11（硬装/光位/尺度参照）×
  风格 12 × 材质 14 × 发布渠道 6，另挂尺寸/组合度/安装形态/人群/色系/五金六个属性轴。
- **硬约束**：结构清单是白名单（腿数/门数/抽屉数/格数/扶手/五金不得增删）；尺度锚（门高 2.1m、
  层高 2.8m、坐高 42cm）；材质不得替换（布艺不画皮革、白橡不画胡桃）。
- **失败语义**：场景图失败即整跑失败（没有场景的商品图不可用）；细节与成套失败按 `partial`。
- **明确不做**：不做尺寸标注与价签；不做 3D 模型与爆炸图；不做结构改造（只能按声明结构画）。

### 5.10 与「工作台技能」的边界

`archive`（角色档案：主视觉 + 三视图 + 解构图）**不属于任何智能体**，它只在工作台直连链路可用。
1079 已把角色档案从智能体作用域移除，保留为工作台的历史生成模式；两条边界不要混：
智能体做「设定 + 主图 + 可选细节」，工作台 `archive` 做「三阶段角色档案」。

## 6. 智能体的通用职责与禁止项

**必须做**：

1. 只在 preset 里声明建议调用序列与能力面；新增内容一律通过新骨架或新预设，不改执行器/循环。
2. 技能可达性由预设能力面决定（`toolWhitelist` → `capabilitySurfaceOf`），`skillScope` 仅随描述符展示；
   建议调用序列编译期声明，但执行由运行期自主循环按模型决策推进，不得按索引假定实际步数（1093 Z-05/Z-18）。
3. LLM 步骤声明输出形态（`expect: 'json'`）与超时/重试；提示词模板只引用 `input.*` 与 `steps.*`。
4. 可选步骤标 `optional: true`，并在 `plan` 摘要里同步标 `optional`（两个事实要一致，单测已锁）。
5. 失败留痕：运行终态写 `outputs`，步骤写 `error`，审计写 `settled`。

**禁止**：

1. 在预设里 `import` 宿主能力或 electron（包边界判据会拦住第一类，第二类靠评审）。
2. 把业务规则（平台合规、结构清单、食材白名单）写进执行器——它们属于预设词表与提示词。
3. 用 `capabilities` 做授权判断——它是展示与审计字符串（见 G-02）。
4. 把描述符 `toolWhitelist` 当权限闸——它由建议调用序列派生并构成能力面（`capabilitySurfaceOf`），不构成授权；实际放行在运行期 `policy` 管道（G-01/1093 I-02）。
5. 假设运行态跨重启存在（G-04）。

## 7. 技能域的五个角色

| 角色 | 类/文件 | 负责 | 不负责 |
| --- | --- | --- | --- |
| 目录 | `HarnessSkillCatalog` | 聚合来源、登录 + 许可鉴权、把 `skillId` 路由到来源 | 解释参数、执行生成 |
| 来源 | `BuiltinSkillSource` / `CustomSkillSource` | 描述符、参数校验、默认值合并、参考图解码、生成计划 | 提交、轮询、取消 |
| 运行时 | `HarnessRuntime` | 逐次确认、并发限额（2）、按 `toolId` 分派能力、提交 ComfyUI、轮询历史、产物、取消、审计 | 理解技能语义（不知道 `t2i` 与 `edit` 的差别） |
| 能力工具 | `IMAGE_TOOLS`（`packages/harness-tool/src/tools.ts`；id 词表在 `packages/harness-tool/src/tool-ids.ts`、技能声明在 `packages/harness-skill`） | 能力标识、名称、描述；声明能力边界与绑定关系 | 工作流编译（唯一入口是 `harness-workflow` 的 `prepareWorkflow`）、鉴权、确认、限额、审计、编排 |
| 传输工具 | `ToolRegistry` + `tool-comfy-image` | 原语：`comfy.probe/upload/queue/history/stop` | 鉴权、确认、审计（只给受信调用方） |
| 工作流域 | `packages/harness-workflow` | 生成请求 → workflow 纯函数映射、模板、比例 | 鉴权、IO、状态 |

### 7.1 能力工具（2026-12-02 落地）

| 工具 id | 能力 | 参考图 | 绑定技能 | 产出 |
| --- | --- | --- | --- | --- |
| `image.t2i` | 文生图工作流（提示词 → 采样 → 出图） | 否（拒绝） | `t2i` | 1–4 张图 |
| `image.edit` | 参考图编辑工作流（1–4 张参考图 → 重绘） | 是（1–4 张） | `edit` | 1–4 张图 |
| `image.archive` | 三阶段档案工作流（主视觉 / 三视图 / 解构图） | 否 | `archive` | 3 张图（9:16） |
| `image.custom` | 自定义工作流（参数由自定义技能声明） | 可选单图 | `custom-*` | 由 `params.batch_size` 决定（1–4） |

三条规则：

1. **工具不做治理**：确认、限额、审计、运行快照都在技能与 runtime。工具是模型可直接调用的能力，
   但唯一入口是 `ToolExecutionPipeline`；绕过 `policy → approval → guard → exec` 管道直接执行才是违规。
   工具不注册进 MCP、不暴露 IPC（新能力只走桌面 IPC，D-09 第九轮）。
2. **工具不拥有能力知识**（2026-12-03 定案 1087 I-05，1093 I-02 扩为可调用能力）：工具声明
   入参 schema、`policy` 与 `available`，**不编译工作流**；「请求 → ComfyUI 工作流」的唯一编译入口是
   `harness-workflow` 的 `prepareWorkflow`，由 runtime 管道在 guard 段按 `plan.toolId` 调用。
   技能→工具映射单源为 `harness-skill` 的 `skillToolId`；`HarnessSkillCatalog.prepare`
   （`packages/harness-runtime/src/skills.ts`）允许多来源同键多对一，描述符与计划必须指向同一工具，
   未登记工具以 `TOOL_UNKNOWN` 拒绝（1093 I-03；`packages/harness-skill/src/skills.ts` 不存在）。
   见评审第二轮 A-01（`ARCHITECTURE-REVIEW-2026-12-03.md`，已清理，`git log --oneline -- 'docs/ARCHITECTURE-REVIEW-2026-12-03.md'`）。
3. **技能与工具是多对一，不是一一对应**：技能是治理面（谁可以调、要什么参数、怎么确认、限额与审计），
   工具是能力面（入参 schema、策略、可用性）；多个技能可共享 `image.t2i`/`image.edit`。
   实际执行 = 管道 guard 段工作流编译 + runtime 提交 ComfyUI。新增一种基础能力 = 扩展领域工作流 +
   新增一个工具注册项 + 绑定它的技能，而不是在 runtime 里加 `if` 分支。

## 8. 技能职责矩阵

| 技能 | 绑定工具 | 类别 | 必填 | 可选参数 | 明确拒绝 | 产出 | 不负责 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `t2i` 文生图 | `image.t2i` | 内置 | `prompt` | `negativePrompt`、`count` 1–4、`ratio`、`seed`、`steps`、`cfg`、`skillConfig` | 任何参考图（`reference`/`references`） | 1–4 张图 | 提示词扩写、参考图改造、多阶段 |
| `edit` 参考图编辑 | `image.edit` | 内置 | `prompt` + 1–4 张图（PNG/JPEG/WebP，≤50MB，mime 与内容校验） | `negativePrompt`、`count` 1–4、`ratio`、`seed`、`steps`、`cfg` | 无参考图；`reference` 与 `references` 同时传 | 1–4 张图 | 文生图、拼贴、模板换背景 |
| `archive` 角色档案 | `image.archive` | 内置 | `prompt` | `negativePrompt`、`seed`、`steps`、`cfg`、`stagePrompts`、`stageSampling` | `ratio`、`count ≠ 3`、参考图 | 3 张：主视觉/三视图/解构图（固定 9:16） | 被智能体调用（不在任何 `skillScope` 内） |
| `custom-*` 自定义 | `image.custom` | 自定义 | `prompt` + 按 `params` 声明 | 单张参考图（仅当声明了 `imageInputId`）、`params`（封闭字段） | `count`/`ratio`/`seed`/`steps`/`cfg`、多参考图、未声明参数 | 按 `params`（`batch_size` 1–4） | 覆盖内置参数、写内置工作流 |
| `comfy.*` | —（原语） | 传输工具 | 见各方法 | — | — | 原语结果（引用/历史/停止结果） | 鉴权、确认、审计、额度 |

补充规则：

1. **技能不做编排**：任何「先识别再出图」的多步逻辑都属于智能体；技能只接受已定稿的 `prompt`。
2. **智能体只用 `t2i`/`edit`**：这是当前预设能力面（`toolWhitelist`）的取值，不是执行器硬编码——能力面经
   `capabilitySurfaceOf` 暴露，换作用域是预设的事。若未来要放开 `custom-*`，先回答「自定义技能的参数如何映射到步骤」。
3. **技能启停是账号级的**：`skill_settings` 的 `enabled=false` 会让 `skills.list` 与 `invoke` 都拒绝；
   智能体运行前不检查技能启停，会在步骤执行时报 `skill_disabled`（按不可重试失败）。
4. **比例白名单属于预设**：`ratioOptions` 由预设声明，执行器只做「在表内则采用，否则回退」，
   不内置第二份比例表。

## 9. 跨域关注点责任表

● 负责　○ 参与　— 无关

| 关注点 | 内核 | 宿主 | 运行时 | 执行器 | 预设 | 客户端 |
| --- | --- | --- | --- | --- | --- | --- |
| 登录态 | — | ● `auth-store` / `auth-bridge` | ○ 调用前校验 | ○ `currentUser` | — | ○ 展示 |
| 工作台许可 | — | ● `workbench-license` | ○ `requireAccess` | ● 运行前 `assertCanRun` | — | ○ 降级提示 |
| 智能体启停 | — | ● 读 `agent_settings` | — | ● 策略校验 | — | ○ 设置页 |
| 智能体配额 | — | — | — | ○ 预留（`policy-quota` 未实现） | — | — |
| 技能启停 | — | ○ 存储 | ● 目录过滤 + 调用拒绝 | — | — | ○ 设置页 |
| 逐次确认 | — | ● 原生弹窗（非 desktop） | ● 发起确认 | ○ 计划确认门 | ○ 门文案 | ○ UI 内确认 |
| 重试 / 退避 | — | — | — | ● 步骤级 | ● 声明次数 | ○ 展示 |
| 单步超时 | — | — | ○ 运行级 30min | ● 步骤级 | ● 声明时长 | — |
| 取消 | — | ● IPC 请求信号 | ● ComfyUI stop | ● 运行/队列/门 | — | ● 按钮 |
| 运行持久化 | — | ● SQLite（只写 + 列表读） | — | ○ 触发写 | — | ○ 历史展示 |
| 步骤事件 | — | ● 广播 | — | ● 发射 | — | ○ 渲染 |
| 审计 | — | ● JSONL | ● 技能调用 | ● 智能体动作 | — | — |
| 错误码 | ● 定义（协议） | ○ 映射宿主异常 | ○ 抛 `HarnessToolError` | ○ 归一为 `AgentError` | — | ○ 展示 |
| 密钥 | — | ● safeStorage / 配置 | — | — | — | — |
| 六语词条 | — | ● 原生文案 | — | — | ● 预设中文文案 | ● 界面文案 |
| 比例白名单 | — | — | ● 校验 `ratio` 合法 | ● `ratioFrom` 解析 | ● 声明选项 | — |
| 技能 → 工具绑定 | — | — | ● 按 `toolId` 分派 | ○ 触发调用 | ● `skillBindings` | — |
| 工具白名单 | — | — | — | ● 能力面构造与调用边界过滤 | ● 声明 | — |

读法：一行里出现两个 ● 就是「双职责」，必须写清楚谁是最终裁决者。当前有两处需要明确：
**确认**（运行时发起 vs 预设门文案 vs 客户端按钮，见 G-07）与**错误码**（协议定义 vs 三层映射，见评审 R-02）。

## 10. 三条调用链与权限矩阵

| 链路 | 入口 | `client` | 确认 | 并发/限额 | 可见技能 |
| --- | --- | --- | --- | --- | --- |
| 工作台直连 | `skill-ipc` → `ctx.harness.invoke` | `desktop` | 豁免原生弹窗（UI 内已确认） | 技能层 2 并发 | 全部已启用技能（含 `archive`、`custom-*`） |
| 智能体 | `agents:run` → 执行器 → 网关 → `ctx.harness` | `agent` | 计划确认门 + 原生确认（见 G-07） | 每账号 1 执行 + 3 排队；技能层 2 并发 | 能力面内（`toolWhitelist` 派生；当前 `image.t2i`/`image.edit`） |
| MCP | `transport-mcp` → 四工具 | `mcp` | 每次原生确认 | 技能层 2 并发 | `skills.list` 返回的已启用技能 |

三条链路共用同一套技能目录、同一套审计、同一套 ComfyUI 网关——这是「协议单源」的收益；
代价是**任何一条链路的限额或确认策略变更都会影响另外两条**，改之前必须同时看这张表。

## 11. 新增能力的判定规则

### 11.1 判定顺序

```
产出是一次生成（图片/文件）？
├─ 是 → 单步、参数封闭 → 技能（内置 or custom）；需要系统能力 → 工具 + 宿主端口
└─ 否 → 需要多步、需要 LLM 在步骤间产出内容？
        ├─ 是 → 智能体预设（新预设 or 复用现有骨架）
        └─ 否 → 纯计算/映射 → 领域纯函数（harness-workflow）
需要被多个预设复用？
├─ 是 → 抽骨架（kit），放 harness-agent
└─ 否 → 留在预设包
需要暴露给第三方客户端？
├─ 是 → 走既有 MCP 四工具（形状不变，冻结已解除）；本批不扩 MCP，新增工具须单独授权
└─ 否 → 桌面 IPC 投影
```

### 11.2 反例（写在这里是为了避免再犯）

| 反例 | 错在哪 | 正确落位 |
| --- | --- | --- |
| 把「三视图 + 解构图」做成智能体步骤 | 智能体做的是设定与主图，三阶段档案是工作台技能 | 工作台 `archive` |
| 把「亚马逊白底占比 85%」写进执行器 | 业务规则进了控制流 | 平台档案词表 + 提示词 |
| 为「食品智能体」新增一个 `food.*` 工具 | 工具是原语，出图只有 `comfy.*` | 复用 `t2i`/`edit` |
| 让预设静态代码按识别结果切分支 | 预设不是分支程序；可达技能由能力面决定 | 预设声明能力面与建议序列，选择交给运行期循环 |
| 在 UI 里直接判断「这个智能体能不能跑」 | 权限判断不能只在界面 | `AgentPolicy` + 后端返回错误码 |

## 12. 未落实的职责（缺口清单）

| ID | 缺口 | 影响 | 对应评审项 | 建议 |
| --- | --- | --- | --- | --- |
| G-01 | ~~`toolWhitelist` 无强制点~~ **已处置（2026-12-02；1093 I-04 改判）** | 能力面由 `capabilitySurfaceOf` 从 `toolWhitelist` 派生并在调用边界过滤；白名单不构成授权，放行归运行期 `policy` 管道 | R-03 | 见已清理的变更说明「能力工具化与职责接线」（2026-12-02，`git log --oneline -- 'docs/变更说明-2026-12-02-*'`） |
| G-02 | `capabilities` 仅展示 | 无实际危害，但易被误用为授权依据 | §4 不变量 11 | 在协议注释与本文件双处标注「仅展示/审计」 |
| G-03 | 配额/出口/审批三插件未实现 | 智能体运行次数与成本无上限 | R-01 关联 | 先在 `AgentPolicy` 留钩子，再做 `policy-quota` |
| G-04 | ~~运行态不跨重启，`interrupted` 不可达~~ **已处置（1093 I-04）** | 启动对账把本库在途运行标 `interrupted`（保留 `outputs`） | R-01 | 跨重启续跑不在本批范围 |
| G-05 | `archive` 的归属未写清 | 容易被读成「1079 没删干净」 | §6.3 | 本文件 §5.10 已定义；同步到 CONTRACTS 的技能表 |
| G-06 | 技能定义仍分散两处：描述符（`skills.ts`，字段已显式构造）与模板/默认值（`harness-workflow`） | 新增技能仍需改两处；工具绑定已单源（1087 I-04 处置，映射只在 `harness-skill` 的 `skillToolId`），剩余缺口是参数模板与默认值两处 | R-08 | 收敛为 `SkillDefinition` 单源（ADR-004） |
| G-07 | 确认职责叠加：计划门 + 原生逐次确认 | 用户可能被弹两次；或安全策略不清晰 | R-13 | 明确「计划门是否等同逐次确认」，二选一 |
| G-08 | `.agents/skills` 与 checkout 不一致 | 误导在本仓工作的 AI 代理 | R-10 | 标注适用仓库或移出 |

## 13. 变更纪律

### 13.1 新增智能体（checklist）

1. 在 `packages/harness-agent/src/presets/` 登记预设（单包，不新建包），只导出预设常量。
2. `presetId = agent-{name}`；加入 `HARNESS_PLUGIN_IDS`、`HARNESS_BUNDLES` 的 `agents` 组、
   `packages/harness-agent/src/presets/index.ts` 的 `AGENT_PRESET_MANIFEST` 三处（缺一处会静默不生效）。
3. 优先复用现有骨架；确需新骨架时，骨架放 `harness-agent` 并导出，内容词表留在本包。
4. 每个技能步骤声明 `responsibility`；描述符的 `skillScope` 由步骤派生，`skillBindings` 与 `toolWhitelist` 由骨架自动生成（不要手写第二份）。
5. 同批写 `packages/harness-agent/agents/{short}/AGENT.md`（frontmatter 与正文，规范见 [AI-CONSTRAINTS.md](AI-CONSTRAINTS.md)），
   并由统一入口 `packages/harness-agent/scripts/check.mjs` 校验（调用 `scripts/lib/ai-doc-checks.mjs`
   的 `checkAgentPackage`，按 `AGENT_PRESET_MANIFEST` 与目录逐项配对）；根脚本 `scripts/check-ai-constraints.mjs`
   只做聚合与覆盖检查，不 import 产品包。
6. 单测覆盖：描述符（名称/描述/`skillScope`/`skillBindings`/`toolWhitelist`/`inputHints`/`plan`）、
   建议调用序列条数与技能绑定、条件与 `optional` 一致性（描述符没有 `inputModes`，输入提示走 `inputHints`）。
7. 本文件 §5 增加一行与一个小节；`docs/README.md` 的需求台账同步；冒烟插件计数更新；`npm run check:ai` 通过。
8. 不在执行器里加任何与 `presetId` 相关的分支。

### 13.2 新增技能

1. 先判定：内置（改代码）还是自定义（走 `project`/`custom`/`user` 目录能力包；`custom_skills` 表自 1093 起只是只读 legacy）。
   能用参数表达的不要新增内置技能。
2. 绑定工具：在 `packages/harness-tool/src/tool-ids.ts` 的 `IMAGE_TOOL_IDS` 加工具 id、在
   `packages/harness-tool/src/tools.ts` 的 `IMAGE_TOOLS` 注册名称/描述，并补 `inputSchema`/`policy`/`available`；
   在 `packages/harness-skill/src/skill-specs.ts` 让技能 `toolId` 指向它；工作流编译实现放
   `packages/harness-workflow`（`prepareWorkflow`），不要用技能名硬编码分支。
3. 内置技能必须同时更新：`BUILTIN_SKILL_SPECS`（`harness-skill`，分派/参数/执行器/门禁都从它派生）、
   描述符与参数（runtime，显式字段）、默认值与模板（`harness-workflow`）、参考图策略、宿主参数剥离规则
   （若被智能体调用）、MCP 快照（若暴露），以及 `packages/harness-skill/skills/{id}/SKILL.md`；
   新增描述符字段先登记到 `HARNESS_SKILL_DESCRIPTOR_FIELDS` 再更新快照。
4. 技能不做编排、不读会话、不写库；产物只经运行时回传。
5. 确认与限额沿用运行时，不在技能内自带。

### 13.3 新增工具

1. 工具定义注册在 `packages/harness-tool` 的 `ToolRegistry`；执行只经 runtime 的 `ToolExecutionPipeline`，
   工作流编译只经 `harness-workflow`。`packages/*` 不新增绕过管道的执行路径。
2. 默认不进 MCP；1093 D-09 第九轮定案：新能力只走桌面 IPC，不新增 MCP 工具面。
3. 先定义「是否需要逐次确认与审计」，再写实现；权限由 `policy` 三值与审批面决定，不依赖调用方自觉。

## 14. 验收口径

本文的变更不产生运行时行为，验收以文档一致性为主：

```bash
node scripts/check-package-boundaries.mjs     # 新增预设包后仍需 EXIT 0
node scripts/contract-snapshot.mjs --check    # 职责变更不得改变 MCP 四工具
npm run typecheck
npm test -w @soforge/harness-agent         # 预设描述符/步骤断言
npx vitest run host/tests/main/harness-agent-tool-binding.test.ts   # 工具/技能/智能体接线
npm run check:ai                              # AGENT.md / SKILL.md 与代码一致
```

人工核对：本文件 §5 的 8 个智能体与 `AGENT_PRESET_MANIFEST` 一一对应；§8 的技能表与
`BUILTIN_SKILLS`、`SkillDefinition`（待建）一致；§9 的 ● 归属与代码调用点一致。
