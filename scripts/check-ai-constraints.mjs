#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'
import { characterPreset } from '@spaceforge/harness-agent-character'
import { scenePreset } from '@spaceforge/harness-agent-scene'
import { monsterPreset } from '@spaceforge/harness-agent-monster'
import { weaponPreset } from '@spaceforge/harness-agent-weapon'
import { vehiclePreset } from '@spaceforge/harness-agent-vehicle'
import { ecommercePreset } from '@spaceforge/harness-agent-ecommerce'
import { foodPreset } from '@spaceforge/harness-agent-food'
import { furniturePreset } from '@spaceforge/harness-agent-furniture'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS } from '@spaceforge/harness-protocol'
import { ECOMMERCE_CATEGORIES, ECOMMERCE_PLATFORMS } from '@spaceforge/harness-agent-ecommerce'
import { FOOD_CHANNELS } from '@spaceforge/harness-agent-food'
import { FURNITURE_CHANNELS } from '@spaceforge/harness-agent-furniture'

/**
 * AI 约束门禁（docs/AI-CONSTRAINTS.md）。
 *
 * 检查两件事，缺一不可：
 * 1. 结构：Markdown 的 frontmatter 与固定章节齐备，符合约束规范；
 * 2. 一致：frontmatter 声明的 id/步骤/技能/工具/职责/参数，必须与代码常量逐项相等；
 *    系统提示词段落必须与步骤里的 `system` 逐字相等。
 * 这样 Markdown 才是「能约束 AI 的规范」，而不是一份会过期的说明。
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const AGENTS = [
  { pkg: 'harness-agent-character', preset: characterPreset },
  { pkg: 'harness-agent-scene', preset: scenePreset },
  { pkg: 'harness-agent-monster', preset: monsterPreset },
  { pkg: 'harness-agent-weapon', preset: weaponPreset },
  { pkg: 'harness-agent-vehicle', preset: vehiclePreset },
  { pkg: 'harness-agent-ecommerce', preset: ecommercePreset },
  { pkg: 'harness-agent-food', preset: foodPreset },
  { pkg: 'harness-agent-furniture', preset: furniturePreset },
]

const AGENT_SECTIONS = [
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
const SKILL_SECTIONS = ['能力', '调用契约', '边界（明确拒绝）', '失败与错误码', '不变量', '不在本文件定义']
const REFERENCE_SECTIONS = ['定义', '尺寸表（横竖屏）', '设备映射', '与生成链路的关系', '不变量（可判定）', '不在本文件定义']
const VAGUE_WORDS = ['尽量', '酌情', '视情况', '适当']
const MAX_LINES = 220

const problems = []

function fail(file, message) {
  problems.push(`${file}: ${message}`)
}

function readDoc(file) {
  if (!existsSync(file)) {
    fail(file, '文件不存在')
    return null
  }
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) {
    fail(file, '缺少 YAML frontmatter（首行必须是 ---）')
    return null
  }
  let data
  try {
    data = parseYaml(match[1])
  } catch (error) {
    fail(file, `frontmatter 不是合法 YAML：${error.message}`)
    return null
  }
  return { data, body: text.slice(match[0].length), text }
}

function sectionsOf(body) {
  return [...body.matchAll(/^##\s+\d+\.\s+(.+)$/gm)].map((item) => item[1].trim())
}

function requireSections(file, body, expected) {
  const actual = sectionsOf(body)
  for (const title of expected) {
    if (!actual.includes(title)) fail(file, `缺少章节「## N. ${title}」`)
  }
  const lines = body.split('\n').length
  if (lines > MAX_LINES) fail(file, `正文 ${lines} 行，超过上限 ${MAX_LINES} 行（约束应精炼）`)
  const boundary = body.split(/^##\s+\d+\.\s+边界/m)[1]?.split(/^##\s/m)[0] ?? ''
  for (const word of VAGUE_WORDS) {
    if (boundary.includes(word)) fail(file, `边界里出现不可判定的措辞「${word}」，请改成可验证的规则`)
  }
}

function requireKeys(file, data, keys) {
  for (const [key, type] of Object.entries(keys)) {
    const value = data[key]
    if (value === undefined) {
      fail(file, `frontmatter 缺少 ${key}`)
      continue
    }
    if (type === 'array' && !Array.isArray(value)) fail(file, `${key} 必须是数组`)
    if (type === 'string' && typeof value !== 'string') fail(file, `${key} 必须是字符串`)
    if (type === 'number' && typeof value !== 'number') fail(file, `${key} 必须是数字`)
    if (type === 'boolean' && typeof value !== 'boolean') fail(file, `${key} 必须是布尔值`)
  }
}

/** 取 `### 标题` 下的正文块（到下一个 #/##/### 为止） */
function subsection(body, title) {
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
function tableRows(block) {
  if (!block) return []
  const rows = block.split('\n').filter((line) => line.trim().startsWith('|'))
  return rows.slice(2).map((line) =>
    line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim().replace(/^`|`$/g, '')),
  )
}

/** 表格逐格比对，只报第一处差异，避免把整张表打进日志 */
function sameTable(file, label, actual, expected) {
  if (actual.length !== expected.length) {
    fail(file, `${label} 行数不一致：文档 ${actual.length} 行，代码 ${expected.length} 行`)
    return
  }
  for (let row = 0; row < expected.length; row += 1) {
    const docRow = actual[row] ?? []
    const codeRow = expected[row] ?? []
    if (docRow.length !== codeRow.length) {
      fail(file, `${label} 第 ${row + 1} 行列数不一致：文档 ${docRow.length} 列，代码 ${codeRow.length} 列`)
      return
    }
    for (let col = 0; col < codeRow.length; col += 1) {
      if (docRow[col] !== codeRow[col]) {
        fail(file, `${label} 第 ${row + 1} 行（${codeRow[0]}）第 ${col + 1} 列：文档「${docRow[col]}」/ 代码「${codeRow[col]}」`)
        return
      }
    }
  }
}

function same(file, label, actual, expected) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a !== b) fail(file, `${label} 与代码不一致：文档=${a} 代码=${b}`)
}

function checkAgents() {
  const pluginIds = new Set(AGENTS.map((item) => item.preset.descriptor.presetId))
  const dirs = readdirSync(join(root, 'packages'))
    .filter((name) => name.startsWith('harness-agent-') && name !== 'harness-agent')
  for (const dir of dirs) {
    if (!AGENTS.some((item) => item.pkg === dir)) fail(`packages/${dir}`, '智能体包未登记到 check-ai-constraints（新增智能体必须补约束文档与校验）')
  }

  for (const { pkg, preset } of AGENTS) {
    const file = join(root, 'packages', pkg, 'AGENT.md')
    const doc = readDoc(file)
    if (!doc) continue
    const rel = `packages/${pkg}/AGENT.md`
    const { data, body } = doc
    requireKeys(rel, data, {
      kind: 'string',
      id: 'string',
      name: 'string',
      package: 'string',
      plugin: 'string',
      version: 'string',
      inputModes: 'array',
      skills: 'array',
      tools: 'array',
      responsibilities: 'array',
      steps: 'array',
    })
    if (data.kind !== 'agent') fail(rel, 'kind 必须是 agent')
    requireSections(rel, body, AGENT_SECTIONS)

    const descriptor = preset.descriptor
    same(rel, 'id', data.id, descriptor.presetId)
    same(rel, 'name', data.name, descriptor.name)
    same(rel, 'package', data.package, '@spaceforge/' + pkg)
    same(rel, 'plugin', data.plugin, descriptor.presetId)
    same(rel, 'version', data.version, descriptor.version)
    same(rel, 'inputModes', data.inputModes, descriptor.inputModes)
    same(rel, 'skills', data.skills, descriptor.skillScope)
    same(rel, 'tools', data.tools, descriptor.toolWhitelist)

    const bindings = descriptor.skillBindings ?? []
    const roles = [...new Set(bindings.flatMap((item) => item.responsibilities))].sort()
    same(rel, 'responsibilities', [...data.responsibilities].sort(), roles)

    const codeSteps = preset.steps.map((step) => ({
      key: step.key,
      kind: step.kind,
      ...('skillId' in step ? { skill: step.skillId } : {}),
      ...('responsibility' in step && step.responsibility ? { responsibility: step.responsibility } : {}),
      ...('optional' in step && step.optional ? { optional: true } : {}),
    }))
    same(rel, 'steps', data.steps, codeSteps)

    // 技能与工具必须来自已知词表
    const knownSkills = new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId))
    for (const skill of data.skills) {
      if (!knownSkills.has(skill)) fail(rel, `技能 ${skill} 不在内置技能词表里`)
    }
    const knownTools = new Set(Object.values(IMAGE_TOOL_IDS))
    for (const tool of data.tools) {
      if (!knownTools.has(tool)) fail(rel, `工具 ${tool} 不在 IMAGE_TOOL_IDS 里`)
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
        fail(rel, `缺少步骤 ${step.key} 的系统提示词代码块（\`\`\`text ${step.key}）`)
        continue
      }
      if (declared.trim() !== step.system.trim()) {
        fail(rel, `步骤 ${step.key} 的系统提示词与代码不一致（文档改了但代码没改，或反之）`)
      }
    }
    if (systemSteps.length && blocks.size !== systemSteps.length) {
      fail(rel, `系统提示词块 ${blocks.size} 个，代码里有 ${systemSteps.length} 个带 system 的步骤`)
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
    sameTable(rel, '比例表', skillRows, expectedRows)
    checkDomainTables(rel, preset, body)
  }
  return pluginIds
}

function checkSkills() {
  const dirs = readdirSync(join(root, 'packages', 'harness-runtime', 'skills'))
  const known = new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId))
  for (const dir of dirs) {
    if (!known.has(dir)) fail(`packages/harness-runtime/skills/${dir}`, '技能目录未登记到内置技能词表')
  }

  for (const spec of BUILTIN_SKILL_SPECS) {
    const rel = `packages/harness-runtime/skills/${spec.skillId}/SKILL.md`
    const doc = readDoc(join(root, rel))
    if (!doc) continue
    const { data, body } = doc
    requireKeys(rel, data, {
      kind: 'string',
      id: 'string',
      name: 'string',
      tool: 'string',
      acceptsReference: 'boolean',
      maxCount: 'number',
      agentCallable: 'boolean',
    })
    if (data.kind !== 'skill') fail(rel, 'kind 必须是 skill')
    requireSections(rel, body, SKILL_SECTIONS)
    same(rel, 'id', data.id, spec.skillId)
    same(rel, 'name', data.name, spec.name)
    same(rel, 'tool', data.tool, spec.toolId)
    same(rel, 'acceptsReference', data.acceptsReference, spec.acceptsReference)
    same(rel, 'maxCount', data.maxCount, spec.maxCount)
    same(rel, 'agentCallable', data.agentCallable, spec.agentCallable)
  }
}

function checkReferences() {
  const rel = 'packages/harness-domain/RESOLUTION.md'
  const doc = readDoc(join(root, rel))
  if (!doc) return
  const { data, body } = doc
  requireKeys(rel, data, {
    kind: 'string',
    id: 'string',
    name: 'string',
    status: 'string',
    tiers: 'array',
    ratios: 'array',
  })
  if (data.kind !== 'reference') fail(rel, 'kind 必须是 reference')
  same(rel, 'id', data.id, 'resolution')
  requireSections(rel, body, REFERENCE_SECTIONS)

  // 档位：短边严格递增、设备非空、id 固定四档
  const tiers = data.tiers ?? []
  same(rel, '档位 id', tiers.map((tier) => tier.id), ['1k', '2k', '4k', '8k'])
  const shortEdges = tiers.map((tier) => tier.shortEdge)
  same(rel, '短边', shortEdges, [1080, 1440, 2160, 4320])
  for (const tier of tiers) {
    if (!Array.isArray(tier.devices) || !tier.devices.length) fail(rel, `档位 ${tier.id} 缺少典型设备`)
    if (!Number.isInteger(tier.shortEdge) || tier.shortEdge % 8 !== 0) fail(rel, `档位 ${tier.id} 短边必须是 8 的倍数`)
  }

  // 比例：覆盖 8 个内置比例，且必须含 9:16 与 16:9
  const ratios = data.ratios ?? []
  if (ratios.length !== 8) fail(rel, `比例应覆盖 8 个内置比例，当前 ${ratios.length} 个`)
  for (const required of ['9:16', '16:9', '1:1']) {
    if (!ratios.includes(required)) fail(rel, `比例表缺少 ${required}`)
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
      fail(rel, `尺寸表缺少档位 ${tier.id} 的行`)
      continue
    }
    for (const ratio of ratios) {
      const expected = expectedSize(tier, ratio)
      if (!row.includes(expected)) fail(rel, `档位 ${tier.id} 的 ${ratio} 应为 ${expected}`)
    }
  }

  // 9:16 与 16:9 必须是转置关系（同一档位）
  for (const tier of tiers) {
    const row = rowOf(tier.id)
    const portrait = expectedSize(tier, '9:16')
    const landscape = expectedSize(tier, '16:9')
    if (portrait.split(' × ').reverse().join(' × ') !== landscape) {
      fail(rel, `档位 ${tier.id} 的 9:16 与 16:9 不是转置：${portrait} / ${landscape}`)
    }
    if (!row.includes(portrait) || !row.includes(landscape)) {
      fail(rel, `档位 ${tier.id} 的横竖屏尺寸缺失`)
    }
  }

  // 设备映射：每个档位一行，且带短边
  for (const tier of tiers) {
    const deviceRow = bodyLines.find((line) => line.startsWith(`| \`${tier.id}\` |`))
    if (!deviceRow) fail(rel, `设备映射缺少档位 ${tier.id}`)
    else if (!deviceRow.includes(String(tier.shortEdge))) fail(rel, `设备映射的 ${tier.id} 缺少短边 ${tier.shortEdge}`)
  }

  // 状态必须如实标注「已定义未接线」，避免文档悄悄变成「已上线」
  if (data.status !== 'defined-not-wired') fail(rel, 'status 必须是 defined-not-wired（接线后同步改文档与门禁）')
  if (!body.includes('未接线') || !/1\s?MP/.test(body)) {
    fail(rel, '正文必须写明「未接线」与当前 1 MP 基准，避免读者误以为档位已生效')
  }
}

function checkDomainTables(rel, preset, body) {
  const descriptor = preset.descriptor.presetId
  if (descriptor === 'agent-ecommerce') {
    sameTable(
      rel,
      '平台适配表',
      tableRows(subsection(body, '平台适配')),
      ECOMMERCE_PLATFORMS.map((platform) => [
        platform.name,
        platform.id,
        platform.heroRatio,
        platform.sceneRatio,
        platform.tone,
        platform.hardRules,
        platform.copySpace,
      ]),
    )
    sameTable(
      rel,
      '类目范式表',
      tableRows(subsection(body, '类目范式')),
      ECOMMERCE_CATEGORIES.map((category) => [
        category.name,
        category.id,
        category.archetype,
        category.subcategories.join('、'),
        category.guidance,
      ]),
    )
  }
  if (descriptor === 'agent-food') {
    sameTable(
      rel,
      '点餐渠道表',
      tableRows(subsection(body, '点餐渠道')),
      FOOD_CHANNELS.map((channel) => [
        channel.name,
        channel.id,
        channel.heroRatio,
        channel.textureRatio,
        channel.comboRatio,
        channel.background,
        channel.composition,
        channel.copySpace,
      ]),
    )
  }
  if (descriptor === 'agent-furniture') {
    sameTable(
      rel,
      '发布渠道表',
      tableRows(subsection(body, '发布渠道')),
      FURNITURE_CHANNELS.map((channel) => [
        channel.name,
        channel.id,
        channel.heroRatio,
        channel.sceneRatio,
        channel.detailRatio,
        channel.setRatio,
        channel.background,
        channel.composition,
        channel.copySpace,
      ]),
    )
  }
}

const agentPlugins = checkAgents()
checkSkills()
checkReferences()

if (problems.length) {
  console.error(`AI 约束检查失败（${problems.length} 项）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}
console.log(
  `AI 约束检查通过：${AGENTS.length} 个智能体（${[...agentPlugins].length} 个插件 id）、`
  + `${BUILTIN_SKILL_SPECS.length} 个内置技能、1 份分辨率词表；结构、步骤、技能/工具绑定、职责、`
  + '系统提示词、比例表、平台/类目/渠道词表与分辨率尺寸表均一致。',
)
