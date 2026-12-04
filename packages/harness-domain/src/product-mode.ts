/**
 * 1090 I-02（因 N-05 修订，2026-12-05 细化轮）：产品档位（模式）词表与纯解析。
 *
 * 五环链路「档位 → 智能体 → 技能 → 工具 → 工作流」的第一环在这里落**数据面**。
 * 本模块只有编译期常量与纯函数：**不接 UI、不接执行、没有消费方**——回退等于单提交退且退后零影响。
 * 临时落点：I-09 会把本文件 `git mv` 到 `packages/harness-mode/`。
 *
 * **键义（必须与仓内另一条同名轴分开读）**：`ProductModeId` 是**档位**轴，取值
 * `analyze` / `create` / `minimal`（Q-10=A，沿用现有用户用词）。另有一条已经存在、也叫 mode 的轴
 * `AgentRunInputMode = 'analyze' | 'create' | 'extract'`（`packages/harness-protocol/src/index.ts:282`，
 * 描述符字段 `inputModes?` 在 `packages/harness-protocol/src/index.ts:235`），它描述的是**输入框提交形态**，
 * 与档位字面量重叠 `analyze`/`create` 两个值但语义不同（需求清单 B-19）。所以：
 * - 本模块的类型与表键一律用 `ProductModeId`，**禁止**退化成 `string`，也**禁止**借用 `AgentRunInputMode`；
 * - I-03 的智能体步骤计划表以本轴为键，形状写作
 *   `stepsByMode: Record<ProductModeId, readonly AgentPlanStep[]>`（数据面在 I-03、执行面在 I-06/I-14）。
 *   `AgentPlanStep` 属 `harness-agent`，domain 不反向依赖它，故本批**只声明键轴**、不出该字段——
 *   下面 `MODE_AGENT_IDS` 的 `Record<ProductModeId, …>` 就是这条轴在可执行代码里的形状证明。
 */

/** 档位标识：五环链第一环的键（与输入形态轴 `AgentRunInputMode` 同名不同义，见文件头 B-19） */
export type ProductModeId = 'analyze' | 'create' | 'minimal'

/**
 * 模型槽位的**引用名**，不是值（方案评估 D-06 / §5.5）：档位表只写逻辑槽位，
 * 永不内联 baseUrl / model / apiKey——密钥只留在被 gitignore 的 `config/config.local.yaml`。
 * 取值域对齐宿主侧唯一生效链（`host/src/main/model-connection-service.ts:63-84`，
 * `user active → config fallback → none`，源枚举 `ModelEffectiveSource` 在
 * `packages/harness-protocol/src/desktop-models.ts:43`）：
 * - `user.active`：账号当前激活的模型连接（具体连接 id 属账号数据，档位表只引用这个逻辑槽位）
 * - `config.fallback`：`config.local.yaml` 的 `llm` 兜底三元组
 *
 * `none` 不是槽位：它是「一个都没有」的运行态终态，由 I-06 在宿主侧判定，不进 `allow`。
 */
export type ModelSlot = string

/** 档位→模型槽位的允许集与默认值（只存引用，见 `ModelSlot`） */
export interface ProductModeLlm {
  allow: readonly ModelSlot[]
  default: ModelSlot
}

/**
 * 档位声明（方案评估 D-06 形状）。
 *
 * `skills` 与 `defaults` 两个可选字段本批**全部留空**：技能白名单的单源在
 * `./skill-specs.ts`（内置技能）与渲染层极简集 `MINIMAL_SKILL_IDS`
 * （`apps/desktop/src/renderer/src/workspace/composerMode.ts:132`），出图默认值的单源在
 * `./workflow/config.ts` 的 `SkillGenerationDefaults`（`skillDefaultsOf()`）。
 * 在档位表里重抄一遍会造出第二处真值，接线时（I-06/I-08）再按需要收窄。
 */
export interface ProductMode {
  id: ProductModeId
  /** 界面序号，沿用技能位表的 '01'/'02'/'03' 风格 */
  index: string
  /** 既有 sprite 图标名，不新增图标资源（与输入框形态芯片同源） */
  icon: string
  /** 六语词条键；指向现有「分析模式/创作模式/极简模式」词条（拆分与否由 I-08 定） */
  labelKey: string
  /** 该档可用智能体集，取自 `MODE_AGENT_IDS`（不是副本） */
  agentIds: readonly string[]
  /** 可选：档位直连技能白名单，本批不填（见接口注释） */
  skills?: readonly string[]
  llm: ProductModeLlm
  /** 可选：档位级出图默认值，本批不填（见接口注释） */
  defaults?: { ratio?: string; count?: number }
}

/**
 * 八个内置智能体预设 id，与宿主预设表 `host/src/main/harness-agent-host.ts:226-237` 同序同集
 * （Q-11=A 的 8 条）。只作模块内常量：预设的权威定义仍在 harness-agent，I-03 起本表改由
 * `AGENT_PRESET_MANIFEST` 按等式派生（见 `MODE_AGENT_IDS`）。
 */
const BUILTIN_AGENT_PRESET_IDS = [
  'agent-character',
  'agent-scene',
  'agent-monster',
  'agent-weapon',
  'agent-vehicle',
  'agent-ecommerce',
  'agent-food',
  'agent-furniture',
] as const

/**
 * 档位 → 可用智能体集（**全仓唯一定义处**，AC-31 的「表定义处 = 1」）。
 *
 * N-04 修正 Q-01=A 的「极简 = 空集」：**三档都非空**——极简档同样可以挂智能体出提示词，
 * 只是不出图；「集合为空则不出现智能体选择」自本批起只描述档位表配置错误的兜底态（R-02）。
 * Q-14=A：电商智能体 `agent-ecommerce` 在三档都可见，故三档取同一集合（含 7 个视觉/品类智能体）。
 * I-03 落 `AGENT_PRESET_MANIFEST` 后，本表改为按等式派生而非手写字面量：
 * `preset ∈ MODE_AGENT_IDS[tier] ⟺ 该 preset 声明了非空的 stepsByMode[tier]`。
 */
export const MODE_AGENT_IDS: Record<ProductModeId, readonly string[]> = {
  analyze: BUILTIN_AGENT_PRESET_IDS,
  create: BUILTIN_AGENT_PRESET_IDS,
  minimal: BUILTIN_AGENT_PRESET_IDS,
}

/**
 * 三条档位（Q-10=A，顺序即界面选择器顺序：分析 / 创作 / 极简）。
 *
 * 与技能位表 `workspaceModes`（`./workflow/config.ts:56`，键是 t2i/edit/archive）**不是同一张表**：
 * 那张是「技能槽位的生成默认值」，本张是「产品档位」。两者字面量无交集。
 */
export const PRODUCT_MODES: readonly ProductMode[] = [
  {
    id: 'analyze',
    index: '01',
    icon: 'i-eye',
    labelKey: 'agents.form.analyze',
    agentIds: MODE_AGENT_IDS.analyze,
    llm: { allow: ['user.active', 'config.fallback'], default: 'user.active' },
  },
  {
    id: 'create',
    index: '02',
    icon: 'i-sparkles',
    labelKey: 'agents.form.create',
    agentIds: MODE_AGENT_IDS.create,
    llm: { allow: ['user.active', 'config.fallback'], default: 'user.active' },
  },
  {
    id: 'minimal',
    index: '03',
    icon: 'i-ws-minus',
    labelKey: 'agents.form.minimal',
    agentIds: MODE_AGENT_IDS.minimal,
    llm: { allow: ['user.active', 'config.fallback'], default: 'user.active' },
  },
]

/**
 * 档位 → 生效模型槽位（D-06 的解析函数；纯函数、归模式层，AC-09/AC-24 的单元面）。
 *
 * 判定顺序与「不静默换模型」口径：
 * 1. 未知档位 id → `null`（编译期联合挡不住运行期脏值，最常见误传就是把输入形态轴的
 *    `'extract'` 当档位传进来——B-19）；
 * 2. 传了 `presetId` 但它不在该档 `agentIds` 内 → `null`（R-06：智能体只能在档位声明的集合里，
 *    越界不放行，也不回落到别的智能体/模型）；
 * 3. 档位表自洽检查：`default` 必须落在该档 `allow` 内，否则 `null`（表写错时宁可不出图）；
 * 4. 通过则返回该档 `llm.default`。
 *
 * 返回 `null` 的语义是 **fail closed**：调用方给「该模式的默认模型连接已不存在」这类就地提示，
 * 不得改用别的模型继续跑（方案评估 §5.5）。运行态的「用户把连接删了」判定不在此处——
 * 本函数看不到账号数据，那一层由 I-06 在宿主侧沿 `ModelEffective.source === 'none'` 收口。
 */
export function resolveLlmSlot(modeId: ProductModeId, presetId?: string | null): ModelSlot | null {
  const mode = PRODUCT_MODES.find((item) => item.id === modeId)
  if (!mode) return null
  const agent = typeof presetId === 'string' ? presetId.trim() : ''
  if (agent && !mode.agentIds.includes(agent)) return null
  if (!mode.llm.allow.includes(mode.llm.default)) return null
  return mode.llm.default
}
