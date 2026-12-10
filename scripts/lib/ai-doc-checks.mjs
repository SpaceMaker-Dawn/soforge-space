/**
 * AI 约束文档的共享校验库（1087 I-08）。
 *
 * 仅供各包 `scripts/check.mjs` 使用：**根门禁不再 import 产品包**，
 * 由各包校验自己的 `AGENT.md` / `SKILL.md` / `RESOLUTION.md`，根脚本只做聚合与覆盖检查。
 * 本文件是纯文档校验（frontmatter / 章节 / 表格 / 系统提示词逐字比对），不 import 产品代码；
 * 「文档声明的值是否等于代码常量」由调用方把代码常量作为参数传入。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse as parseYaml } from 'yaml'

export const AGENT_SECTIONS = [
  '角色与目标',
  '职责',
  '边界',
  '输入',
  '执行计划',
  '领域词表与比例',
  '产出与失败',
  '不变量',
  '不在本文件定义',
]
export const SKILL_SECTIONS = ['能力', '调用契约', '边界（明确拒绝）', '失败与错误码', '不变量', '不在本文件定义']
export const REFERENCE_SECTIONS = ['定义', '尺寸表（横竖屏）', '设备映射', '与生成链路的关系', '不变量（可判定）', '不在本文件定义']
const VAGUE_WORDS = ['尽量', '酌情', '视情况', '适当']
const MAX_LINES = 220

/** 一个校验任务的问题收集器；`finish` 统一打印并返回退出码。 */
export function createChecker() {
  const problems = []
  return {
    problems,
    fail(file, message) {
      problems.push(`${file}: ${message}`)
    },
    finish(label) {
      if (problems.length) {
        console.error(`${label}检查失败（${problems.length} 项）：`)
        for (const problem of problems) console.error('  - ' + problem)
        return 1
      }
      console.log(`${label}检查通过。`)
      return 0
    },
  }
}

export function readDoc(checker, file) {
  if (!existsSync(file)) {
    checker.fail(file, '文件不存在')
    return null
  }
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) {
    checker.fail(file, '缺少 YAML frontmatter（首行必须是 ---）')
    return null
  }
  let data
  try {
    data = parseYaml(match[1])
  } catch (error) {
    checker.fail(file, `frontmatter 不是合法 YAML：${error.message}`)
    return null
  }
  return { data, body: text.slice(match[0].length), text }
}

export function sectionsOf(body) {
  return [...body.matchAll(/^##\s+\d+\.\s+(.+)$/gm)].map((item) => item[1].trim())
}

export function requireSections(checker, file, body, expected) {
  const actual = sectionsOf(body)
  for (const title of expected) {
    if (!actual.includes(title)) checker.fail(file, `缺少章节「## N. ${title}」`)
  }
  const lines = body.split('\n').length
  if (lines > MAX_LINES) checker.fail(file, `正文 ${lines} 行，超过上限 ${MAX_LINES} 行（约束应精炼）`)
  const boundary = body.split(/^##\s+\d+\.\s+边界/m)[1]?.split(/^##\s/m)[0] ?? ''
  for (const word of VAGUE_WORDS) {
    if (boundary.includes(word)) checker.fail(file, `边界里出现不可判定的措辞「${word}」，请改成可验证的规则`)
  }
}

export function requireKeys(checker, file, data, keys) {
  for (const [key, type] of Object.entries(keys)) {
    const value = data[key]
    if (value === undefined) {
      checker.fail(file, `frontmatter 缺少 ${key}`)
      continue
    }
    if (type === 'array' && !Array.isArray(value)) checker.fail(file, `${key} 必须是数组`)
    if (type === 'string' && typeof value !== 'string') checker.fail(file, `${key} 必须是字符串`)
    if (type === 'number' && typeof value !== 'number') checker.fail(file, `${key} 必须是数字`)
    if (type === 'boolean' && typeof value !== 'boolean') checker.fail(file, `${key} 必须是布尔值`)
  }
}

/** 取 `### 标题` 下的正文块（到下一个 #/##/### 为止） */
export function subsection(body, title) {
  const lines = body.split('\n')
  const start = lines.findIndex((line) => line.startsWith('### ') && line.includes(title))
  if (start < 0) return null
  const block = []
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{2,3} /.test(lines[i])) break
    block.push(lines[i])
  }
  return block.join('\n')
}

/** 解析 markdown 表格为二维数组（去掉表头与分隔行、单元格两端的反引号与空白） */
export function tableRows(block) {
  if (!block) return []
  const rows = block.split('\n').filter((line) => line.trim().startsWith('|'))
  return rows.slice(2).map((line) =>
    line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim().replace(/^`|`$/g, '')),
  )
}

/** 表格逐格比对，只报第一处差异，避免把整张表打进日志 */
export function sameTable(checker, file, label, actual, expected) {
  if (actual.length !== expected.length) {
    checker.fail(file, `${label} 行数不一致：文档 ${actual.length} 行，代码 ${expected.length} 行`)
    return
  }
  for (let row = 0; row < expected.length; row += 1) {
    const docRow = actual[row] ?? []
    const codeRow = expected[row] ?? []
    if (docRow.length !== codeRow.length) {
      checker.fail(file, `${label} 第 ${row + 1} 行列数不一致：文档 ${docRow.length} 列，代码 ${codeRow.length} 列`)
      return
    }
    for (let col = 0; col < codeRow.length; col += 1) {
      if (docRow[col] !== codeRow[col]) {
        checker.fail(file, `${label} 第 ${row + 1} 行（${codeRow[0]}）第 ${col + 1} 列：文档「${docRow[col]}」/ 代码「${codeRow[col]}」`)
        return
      }
    }
  }
}

export function same(checker, file, label, actual, expected) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a !== b) checker.fail(file, `${label} 与代码不一致：文档=${a} 代码=${b}`)
}

/** 智能体职责词表（协议 `AgentSkillResponsibility` 的枚举值） */
const RESPONSIBILITIES = ['main-visual', 'detail', 'scene', 'variant', 'proof']
/**
 * 1095 A1（方案 ②，用户 2026-12-08 授权）：按预设的形态白名单整体退场——`descriptor.inputModes` 与
 * 8 份 `AGENT.md` frontmatter 的 `inputModes` 键都不再存在，形态的唯一事实源是声明表
 * `packages/harness-agent/src/run-modes.ts:37`（由协议元组 `AGENT_RUN_MODES` 派生）。
 */
const INPUT_MODES = ['extract', 'create', 'analyze']

/**
 * 校验单个智能体包的 `AGENT.md`。
 *
 * @param {object} options
 * @param {string} options.root 仓库根目录
 * @param {string} options.pkg 标签名（默认同时用于文档路径与 package 字段；1092 I-07 起可被覆盖）
 * @param {string} [options.docPath] 文档相对仓库根的路径（默认 `packages/<pkg>/AGENT.md`）
 * @param {string} [options.packageName] 文档 frontmatter 期望的 package 字段（默认 `@soforge/<pkg>`）
 * @param {object} options.preset 该包的预设对象（编译期常量）
 * @param {Set<string>} options.knownSkills 内置技能 id 词表
 * @param {Set<string>} options.knownTools 能力工具 id 词表
 * @param {ReadonlyArray<string>} [options.allowedRatios] 合法画面比例词表
 * @param {(skillId: string) => string | undefined} [options.toolIdOf] 技能→工具唯一映射
 * @param {Array<{title: string, rows: string[][]}>} [options.domainTables] 领域词表（平台/渠道等）
 */
export function checkAgentPackage(options) {
  const { root, pkg, preset, knownSkills, knownTools, allowedRatios = [], toolIdOf, domainTables = [], docPath, packageName } = options
  const checker = createChecker()
  const rel = docPath ?? `packages/${pkg}/AGENT.md`
  const doc = readDoc(checker, join(root, rel))
  if (!doc) return checker.finish(`${pkg} `)
  const { data, body } = doc

  // --- 代码侧可判定事实（不依赖文档，用于发现「代码本身写错」） ---
  const descriptor = preset.descriptor
  if (!preset.steps.length) checker.fail(rel, '预设没有步骤（代码本身为空）')
  const ratioSet = new Set(allowedRatios)
  for (const step of preset.steps) {
    if (step.kind !== 'skill') continue
    if (!knownSkills.has(step.skillId)) checker.fail(rel, `步骤 ${step.key} 使用了未声明的技能 ${step.skillId}`)
    for (const ratio of [step.ratio, ...(step.ratioOptions ?? [])].filter(Boolean)) {
      if (!ratioSet.has(ratio)) checker.fail(rel, `步骤 ${step.key} 使用未声明比例 ${ratio}`)
    }
    if (step.responsibility && !RESPONSIBILITIES.includes(step.responsibility)) {
      checker.fail(rel, `步骤 ${step.key} 的职责 ${step.responsibility} 不在词表内`)
    }
    if (toolIdOf) {
      const toolId = toolIdOf(step.skillId)
      if (!toolId) checker.fail(rel, `步骤 ${step.key} 的技能 ${step.skillId} 无法映射到能力工具`)
      if (descriptor.toolWhitelist && toolId && !descriptor.toolWhitelist.includes(toolId)) {
        checker.fail(rel, `步骤 ${step.key} 的能力工具 ${toolId} 不在 toolWhitelist 内（白名单与分派分叉）`)
      }
    }
  }
  for (const binding of descriptor.skillBindings ?? []) {
    for (const role of binding.responsibilities) {
      if (!RESPONSIBILITIES.includes(role)) checker.fail(rel, `绑定 ${binding.skillId} 含未知职责 ${role}`)
    }
    if (toolIdOf) {
      const toolId = toolIdOf(binding.skillId)
      if (toolId && binding.toolId !== toolId) checker.fail(rel, `绑定 ${binding.skillId} 的 toolId 与唯一映射不一致`)
    }
  }
  for (const table of domainTables) {
    for (const row of table.rows) {
      for (const cell of row) {
        if (typeof cell === 'string' && /^\d+:\d+$/.test(cell) && !ratioSet.has(cell)) {
          checker.fail(rel, `${table.label ?? table.title} 含未声明比例 ${cell}`)
        }
      }
    }
  }

  requireKeys(checker, rel, data, {
    kind: 'string',
    id: 'string',
    name: 'string',
    package: 'string',
    plugin: 'string',
    version: 'string',
    // 1095 A1（方案 ②）：inputModes 已退场，不再列入必填键——出现即按未知键失败，见 :238
    skills: 'array',
    tools: 'array',
    responsibilities: 'array',
    steps: 'array',
  })
  if (data.kind !== 'agent') checker.fail(rel, 'kind 必须是 agent')
  requireSections(checker, rel, body, AGENT_SECTIONS)
  if ('inputModes' in data) {
    checker.fail(rel, `frontmatter 键 inputModes 不在闭集内（1095 A1 方案 ②：唯一事实源是 run-modes.ts 声明表，历史词表 ${INPUT_MODES.join('/')}）`)
  }

  same(checker, rel, 'id', data.id, descriptor.presetId)
  same(checker, rel, 'name', data.name, descriptor.name)
  same(checker, rel, 'package', data.package, packageName ?? '@soforge/' + pkg)
  same(checker, rel, 'plugin', data.plugin, descriptor.presetId)
  same(checker, rel, 'version', data.version, descriptor.version)
  if ('inputModes' in descriptor) checker.fail(rel, 'descriptor 不应再声明 inputModes（1095 A1 方案 ②：按预设的形态白名单已退场）')
  same(checker, rel, 'skills', data.skills, descriptor.skillScope)
  same(checker, rel, 'tools', data.tools, descriptor.toolWhitelist)

  const bindings = descriptor.skillBindings ?? []
  const roles = [...new Set(bindings.flatMap((item) => item.responsibilities))].sort()
  same(checker, rel, 'responsibilities', [...data.responsibilities].sort(), roles)

  const codeSteps = preset.steps.map((step) => ({
    key: step.key,
    kind: step.kind,
    ...('skillId' in step ? { skill: step.skillId } : {}),
    ...('responsibility' in step && step.responsibility ? { responsibility: step.responsibility } : {}),
    ...('optional' in step && step.optional ? { optional: true } : {}),
  }))
  same(checker, rel, 'steps', data.steps, codeSteps)

  for (const skill of data.skills) {
    if (!knownSkills.has(skill)) checker.fail(rel, `技能 ${skill} 不在内置技能词表里`)
  }
  for (const tool of data.tools) {
    if (!knownTools.has(tool)) checker.fail(rel, `工具 ${tool} 不在能力工具词表里`)
  }

  // 系统提示词逐字比对
  const blocks = new Map()
  for (const match of body.matchAll(/```text\s+(\S+)\n([\s\S]*?)```/g)) {
    blocks.set(match[1], match[2])
  }
  const systemSteps = preset.steps.filter((step) => 'system' in step && step.system)
  for (const step of systemSteps) {
    const declared = blocks.get(step.key)
    if (declared === undefined) {
      checker.fail(rel, `缺少步骤 ${step.key} 的系统提示词代码块（\`\`\`text ${step.key}）`)
      continue
    }
    if (declared.trim() !== step.system.trim()) {
      checker.fail(rel, `步骤 ${step.key} 的系统提示词与代码不一致（文档改了但代码没改，或反之）`)
    }
  }
  if (systemSteps.length && blocks.size !== systemSteps.length) {
    checker.fail(rel, `系统提示词块 ${blocks.size} 个，代码里有 ${systemSteps.length} 个带 system 的步骤`)
  }

  // 比例表：技能步骤的默认比例、白名单与可跳过口径必须与执行语义一致
  const skillRows = tableRows(subsection(body, '比例与可跳过'))
  const expectedRows = preset.steps
    .filter((step) => step.kind === 'skill')
    .map((step) => [
      step.key,
      step.skillId,
      step.responsibility ?? '—',
      step.ratio ?? '—',
      'ratioOptions' in step && step.ratioOptions ? step.ratioOptions.join(' / ') : '—',
      ('optional' in step && step.optional) || ('when' in step && step.when) ? '可跳过' : '必做',
    ])
  sameTable(checker, rel, '比例表', skillRows, expectedRows)

  for (const table of domainTables) {
    sameTable(checker, rel, table.label ?? `${table.title}表`, tableRows(subsection(body, table.title)), table.rows)
  }

  return checker.finish(`${pkg} `)
}

/**
 * 校验全部内置技能的 `SKILL.md`。
 * @param {object} options
 * @param {string} options.root 仓库根目录
 * @param {ReadonlyArray<object>} options.specs 内置技能声明（BUILTIN_SKILL_SPECS）
 * @param {ReadonlyArray<string>} [options.toolIds] 能力工具 id 词表
 * @param {ReadonlyArray<string>} [options.frontmatterKeys] `SKILL.md` frontmatter 闭集（1093 I-03；不传则只做类型校验）
 * @param {string} [options.skillsDir] 技能文档目录（相对仓库根；1092 I-03 起可传入，默认 `packages/harness-skill/skills`）
 */
export function checkSkillDocs(options) {
  const { root, specs, toolIds = [], frontmatterKeys = [], skillsDir: skillsDirOption } = options
  const checker = createChecker()
  const allowedKeys = new Set(frontmatterKeys)
  const skillsDirRel = skillsDirOption ?? 'packages/harness-skill/skills'
  const skillsDir = join(root, skillsDirRel)
  const dirs = readdirSync(skillsDir)
  const known = new Set(specs.map((spec) => spec.skillId))
  const knownTools = new Set(toolIds)
  for (const dir of dirs) {
    if (!known.has(dir)) checker.fail(`${skillsDirRel}/${dir}`, '技能目录未登记到内置技能词表')
  }
  // 代码侧可判定事实（不依赖文档）：产出上限范围、archive 固定 3、archive 不可被智能体调用、工具存在
  for (const spec of specs) {
    if (!Number.isInteger(spec.maxCount) || spec.maxCount < 1 || spec.maxCount > 4) {
      checker.fail(`BUILTIN_SKILL_SPECS.${spec.skillId}`, `maxCount=${spec.maxCount} 必须为 1–4 的整数`)
    }
    if (spec.skillId === 'archive' && spec.maxCount !== 3) {
      checker.fail('BUILTIN_SKILL_SPECS.archive', 'archive 的 maxCount 固定为 3（三阶段）')
    }
    if (spec.skillId === 'archive' && spec.agentCallable) {
      checker.fail('BUILTIN_SKILL_SPECS.archive', 'archive 只属于工作台直连链路，agentCallable 必须为 false')
    }
    if (!knownTools.has(spec.toolId)) {
      checker.fail(`BUILTIN_SKILL_SPECS.${spec.skillId}`, `toolId=${spec.toolId} 不在能力工具词表内`)
    }
  }
  for (const dir of dirs) {
    if (!known.has(dir)) checker.fail(`${skillsDirRel}/${dir}`, '技能目录未登记到内置技能词表')
  }
  for (const spec of specs) {
    const rel = `${skillsDirRel}/${spec.skillId}/SKILL.md`
    const doc = readDoc(checker, join(root, rel))
    if (!doc) continue
    const { data, body } = doc
    requireKeys(checker, rel, data, {
      kind: 'string',
      id: 'string',
      name: 'string',
      tool: 'string',
      acceptsReference: 'boolean',
      maxCount: 'number',
      agentCallable: 'boolean',
    })
    if (data.kind !== 'skill') checker.fail(rel, 'kind 必须是 skill')
    if (allowedKeys.size) {
      for (const key of Object.keys(data)) {
        if (!allowedKeys.has(key)) {
          checker.fail(rel, `frontmatter 键 ${key} 不在闭集内；允许：${[...allowedKeys].join(', ')}`)
        }
      }
    }
    requireSections(checker, rel, body, SKILL_SECTIONS)
    same(checker, rel, 'id', data.id, spec.skillId)
    same(checker, rel, 'name', data.name, spec.name)
    same(checker, rel, 'tool', data.tool, spec.toolId)
    same(checker, rel, 'acceptsReference', data.acceptsReference, spec.acceptsReference)
    same(checker, rel, 'maxCount', data.maxCount, spec.maxCount)
    same(checker, rel, 'agentCallable', data.agentCallable, spec.agentCallable)
  }
  return checker.finish('内置技能文档')
}

/**
 * 校验 `RESOLUTION.md`：结构化字段与代码词表一致，尺寸表**独立复算**（不 import resolutionFor）。
 * @param {object} options
 * @param {string} options.root
 * @param {ReadonlyArray<{id: string, shortEdge: number}>} options.tiers
 * @param {ReadonlyArray<string>} options.ratios
 */
export function checkResolutionDoc(options) {
  const { root, tiers: codeTiers, ratios: codeRatios } = options
  const checker = createChecker()
  const rel = 'packages/harness-domain/RESOLUTION.md'
  const doc = readDoc(checker, join(root, rel))
  if (!doc) return checker.finish('分辨率词表')
  const { data, body } = doc

  requireKeys(checker, rel, data, {
    kind: 'string',
    id: 'string',
    name: 'string',
    status: 'string',
    tiers: 'array',
    ratios: 'array',
  })
  if (data.kind !== 'reference') checker.fail(rel, 'kind 必须是 reference')
  same(checker, rel, 'id', data.id, 'resolution')
  requireSections(checker, rel, body, REFERENCE_SECTIONS)

  // 档位：短边严格递增、设备非空、id 固定四档
  const tiers = data.tiers ?? []
  same(checker, rel, '档位 id', tiers.map((tier) => tier.id), ['1k', '2k', '4k', '8k'])
  const shortEdges = tiers.map((tier) => tier.shortEdge)
  same(checker, rel, '短边', shortEdges, [1080, 1440, 2160, 4320])
  for (const tier of tiers) {
    if (!Array.isArray(tier.devices) || !tier.devices.length) checker.fail(rel, `档位 ${tier.id} 缺少典型设备`)
    if (!Number.isInteger(tier.shortEdge) || tier.shortEdge % 8 !== 0) checker.fail(rel, `档位 ${tier.id} 短边必须是 8 的倍数`)
  }

  // 比例：覆盖 8 个内置比例，且必须含 9:16 与 16:9
  const ratios = data.ratios ?? []
  if (ratios.length !== 8) checker.fail(rel, `比例应覆盖 8 个内置比例，当前 ${ratios.length} 个`)
  for (const required of ['9:16', '16:9', '1:1']) {
    if (!ratios.includes(required)) checker.fail(rel, `比例表缺少 ${required}`)
  }

  // 尺寸表：按「短边定级 + 长边 8 对齐」独立复算，逐格比对
  const bodyLines = body.split('\n')
  const rowOf = (tierId) => bodyLines.find((line) => line.startsWith(`| \`${tierId}\``)) ?? ''
  const expectedSize = (tier, ratio) => {
    const [w, h] = ratio.split(':').map(Number)
    const short = Math.min(w, h)
    const long = Math.max(w, h)
    const aligned = Math.max(8, Math.round((tier.shortEdge * long) / short / 8) * 8)
    return w >= h ? `${aligned} × ${tier.shortEdge}` : `${tier.shortEdge} × ${aligned}`
  }
  for (const tier of tiers) {
    const row = rowOf(tier.id)
    if (!row) {
      checker.fail(rel, `尺寸表缺少档位 ${tier.id} 的行`)
      continue
    }
    for (const ratio of ratios) {
      const expected = expectedSize(tier, ratio)
      if (!row.includes(expected)) checker.fail(rel, `档位 ${tier.id} 的 ${ratio} 应为 ${expected}`)
    }
  }

  // 9:16 与 16:9 必须是转置关系（同一档位）
  for (const tier of tiers) {
    const row = rowOf(tier.id)
    const portrait = expectedSize(tier, '9:16')
    const landscape = expectedSize(tier, '16:9')
    if (portrait.split(' × ').reverse().join(' × ') !== landscape) {
      checker.fail(rel, `档位 ${tier.id} 的 9:16 与 16:9 不是转置：${portrait} / ${landscape}`)
    }
    if (!row.includes(portrait) || !row.includes(landscape)) {
      checker.fail(rel, `档位 ${tier.id} 的横竖屏尺寸缺失`)
    }
  }

  // 设备映射：每个档位一行，且带短边
  for (const tier of tiers) {
    const deviceRow = bodyLines.find((line) => line.startsWith(`| \`${tier.id}\` |`))
    if (!deviceRow) checker.fail(rel, `设备映射缺少档位 ${tier.id}`)
    else if (!deviceRow.includes(String(tier.shortEdge))) checker.fail(rel, `设备映射的 ${tier.id} 缺少短边 ${tier.shortEdge}`)
  }

  // 1087 I-07：状态为 experimental（已定义未接线，接线另立需求）；正文仍须写明基准与未接线
  if (data.status !== 'experimental') checker.fail(rel, 'status 必须是 experimental（接线后同批改文档与门禁）')
  if (!body.includes('未接线') || !/1\s?MP/.test(body)) {
    checker.fail(rel, '正文必须写明「未接线」与当前 1 MP 基准，避免读者误以为档位已生效')
  }

  // 档位/比例数据必须与代码词表一致（文档表格之外的字段）
  same(checker, rel, '代码档位 id', codeTiers.map((tier) => tier.id), tiers.map((tier) => tier.id))
  same(checker, rel, '代码档位短边', codeTiers.map((tier) => tier.shortEdge), shortEdges)
  same(checker, rel, '代码比例', [...codeRatios], ratios)

  return checker.finish('分辨率词表')
}
