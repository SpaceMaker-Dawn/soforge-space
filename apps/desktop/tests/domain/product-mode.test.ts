import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  MODE_AGENT_IDS,
  PRODUCT_MODES,
  resolveLlmSlot,
  type ProductModeId,
} from '@desktop/shared/workspace'

/**
 * 1090 I-02 门禁用例：档位表（PRODUCT_MODES / MODE_AGENT_IDS）与纯解析 resolveLlmSlot。
 *
 * 覆盖 AC-03（三档集合非空、恰好等于档位声明的集合）、AC-09（解析矩阵 + 越界 fail closed）、
 * AC-24（档位→模型槽位只存引用）、AC-31（表定义处唯一 + 表键是档位专有类型）。
 * 本批「只加数据与纯函数，不接 UI、不接执行」，所以 AC-03 的界面走查半段不在这里（属 I-08）。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const MODULE = 'packages/harness-mode/src/product-mode.ts'
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE'] as const
const TIERS: readonly ProductModeId[] = ['analyze', 'create', 'minimal']
/** 内置智能体的 8 条 id（I-03 起由 `packages/harness-agent/src/presets/index.ts` 的清单展开宿主表，Q-11=A） */
const HOST_AGENT_IDS = [
  'agent-character',
  'agent-scene',
  'agent-monster',
  'agent-weapon',
  'agent-vehicle',
  'agent-ecommerce',
  'agent-food',
  'agent-furniture',
] as const

function source(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8')
}

/** 剥掉块注释与行注释：判「代码里到底写了什么」时用，别把文档口径当成命中 */
function codeOnly(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite', 'test', 'tests'])

function tsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) tsFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

function rel(file: string): string {
  return file.slice(ROOT.length + 1).split(sep).join('/')
}

describe('1090 I-02 档位轴：三条档位与键类型声明', () => {
  test('PRODUCT_MODES 恰好三条，顺序为 analyze/create/minimal（Q-10=A）', () => {
    expect(PRODUCT_MODES.map((item) => item.id)).toEqual(['analyze', 'create', 'minimal'])
    expect(PRODUCT_MODES.map((item) => item.id)).toEqual(TIERS)
    for (const mode of PRODUCT_MODES) {
      expect(mode.index).toMatch(/^0[123]$/)
      expect(mode.labelKey).toBe(`productModes.${mode.id}.title`)
    }
  })

  test('档位轴不与输入形态轴混用：extract 不是档位，表键不用 string/AgentRunInputMode（B-19）', () => {
    expect(PRODUCT_MODES.some((item) => item.id === ('extract' as ProductModeId))).toBe(false)
    const code = codeOnly(source(MODULE))
    expect(code).toContain('export const MODE_AGENT_IDS: Record<ProductModeId, readonly string[]>')
    expect(code).not.toMatch(/MODE_AGENT_IDS:\s*Record<\s*(string|AgentRunInputMode)\s*,/)
    expect(code).not.toMatch(/Record<\s*AgentRunInputMode\s*,/)
    // 键轴声明：I-03 的 stepsByMode 必须以档位轴为键（数据面在 I-03、执行面在 I-06/I-14）
    expect(source(MODULE)).toContain('stepsByMode: Record<ProductModeId, readonly AgentPlanStep[]>')
  })

  test('labelKey 六语齐备：按 labelKey 点路径逐段下钻，任一节缺失或空即红（N-12 门禁）', () => {
    for (const locale of LOCALES) {
      const desktop = JSON.parse(source(`apps/desktop/src/renderer/src/locales/${locale}/desktop.json`))
      for (const mode of PRODUCT_MODES) {
        const node = mode.labelKey.split('.').reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined), desktop)
        expect(!mode.labelKey.startsWith('agents.form.') && typeof node === 'string' && (node as string).trim() !== '', `${locale} 的 ${mode.labelKey} 未逐段命中非空档位词条（取到 ${typeof node}）`).toBe(true)
      }
    }
  })

  test('icon 沿用输入框芯片既有 sprite，不新增图标资源', () => {
    const composer = source('apps/desktop/src/renderer/src/workspace/composerMode.ts')
    for (const mode of PRODUCT_MODES) {
      expect(mode.icon).toMatch(/^i-[a-z0-9-]+$/)
      expect(composer, `图标 ${mode.icon} 不在既有芯片表里`).toContain(mode.icon)
    }
    expect(new Set(PRODUCT_MODES.map((item) => item.icon)).size).toBe(PRODUCT_MODES.length)
  })
})

describe('1090 I-02 AC-03/AC-31：MODE_AGENT_IDS 唯一且三档非空', () => {
  test('表定义处 = 1（packages 内只有 product-mode.ts 导出该表）', () => {
    const definitions: string[] = []
    for (const file of tsFiles(join(ROOT, 'packages'))) {
      if (/export const MODE_AGENT_IDS\b/.test(codeOnly(readFileSync(file, 'utf8')))) definitions.push(rel(file))
    }
    expect(definitions).toEqual([MODULE])
  })

  test('三档取值都非空（N-04 修正 Q-01=A 的「极简 = 空集」）', () => {
    for (const tier of TIERS) {
      expect(MODE_AGENT_IDS[tier].length, `${tier} 档智能体集为空`).toBeGreaterThan(0)
    }
  })

  test('三档集合恰好等于宿主预设表的 8 条，且电商智能体三档都可见（Q-14=A）', () => {
    for (const tier of TIERS) {
      expect([...MODE_AGENT_IDS[tier]].sort()).toEqual([...HOST_AGENT_IDS].sort())
      expect(MODE_AGENT_IDS[tier]).toContain('agent-ecommerce')
    }
    // ProductMode.agentIds 取同一份引用：档位表里不存在第二份智能体清单
    for (const mode of PRODUCT_MODES) expect(mode.agentIds).toBe(MODE_AGENT_IDS[mode.id])
  })
})

describe('1090 I-02 AC-09/AC-24：resolveLlmSlot 纯函数矩阵', () => {
  test('resolveLlmSlot 三档 × 无 presetId：取该档默认槽位', () => {
    for (const tier of TIERS) {
      expect(resolveLlmSlot(tier), `${tier} 档缺省解析失败`).toBe('user.active')
      expect(resolveLlmSlot(tier, null)).toBe('user.active')
      expect(resolveLlmSlot(tier, '   ')).toBe('user.active')
    }
  })

  test('resolveLlmSlot 三档 × 允许集内 presetId：仍由档位定值，不因智能体换模型', () => {
    for (const tier of TIERS) {
      for (const presetId of MODE_AGENT_IDS[tier]) {
        expect(resolveLlmSlot(tier, presetId), `${tier}/${presetId} 解析失败`).toBe('user.active')
      }
    }
  })

  test('resolveLlmSlot 越界一律 fail closed：未知档位与不在档的智能体返回 null', () => {
    // 真实风险形状：把输入形态轴的 'extract' 当档位传进来（B-19）
    expect(resolveLlmSlot('extract' as ProductModeId, 'agent-character')).toBeNull()
    expect(resolveLlmSlot('' as ProductModeId)).toBeNull()
    expect(resolveLlmSlot('ANALYZE' as ProductModeId)).toBeNull()
    // 智能体不在该档可用集：不放行，也不静默改用别的槽位
    expect(resolveLlmSlot('minimal', 'agent-not-exist')).toBeNull()
    expect(resolveLlmSlot('analyze', '  agent-not-exist  ')).toBeNull()
  })

  test('档位→模型只存引用：default ∈ allow，且不含密钥/端点形状；none 不是槽位（D-06）', () => {
    for (const mode of PRODUCT_MODES) {
      expect(mode.llm.allow.length).toBeGreaterThan(0)
      expect(mode.llm.allow, `${mode.id} 档 default 不在 allow 内`).toContain(mode.llm.default)
      expect(mode.llm.allow).not.toContain('none')
      for (const slot of [...mode.llm.allow, mode.llm.default]) {
        expect(slot).toMatch(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)?$/)
        expect(slot.toLowerCase()).not.toMatch(/(\/\/|key|token|secret|passwd|password|url|endpoint|host|port)/)
      }
    }
  })

  test('模块可执行文本不含密钥面字样与端点字面量', () => {
    const code = codeOnly(source(MODULE))
    expect(code).not.toMatch(/apiKey|baseUrl|access[_-]?token|sk-[A-Za-z0-9]{6,}|https?:\/\//i)
  })
})

describe('1090 I-02 边界：只作类型面消费、包已落位、未碰装配清单', () => {
  test('除本模块外，新符号只登记在档位声明面、I-06 执行面与已登记的模式页（模式页只读回显、运行期零取档）', () => {
    const NAMES = /\b(PRODUCT_MODES|MODE_AGENT_IDS|resolveLlmSlot|ProductModeId|ProductModeLlm|ModelSlot)\b/
    // I-03 把 `stepsByMode: Record<ProductModeId, readonly AgentPlanStep[]>` 落进计划契约，I-06 再把执行面接上档位：
    // 取档、取该档计划、按档解析模型槽位都发生在执行器，宿主只把槽位引用翻成 model 覆盖位（D-06 不内联密钥）。
    // 新增消费方必须在这里显式登记，否则本用例转红。I-07 追加的三个 domain 文件只作类型面消费（会话文档与锁定载体的字段形状），运行期取档仍为零。
    // 1091 I-04（2026-12-06 拍板 G-01=登记消费方）追加设置中心模式页：它只读消费档位声明表——回显 `id`/`index`/`icon`/`labelKey`/`agentIds`
    // 五个字段的常量值，不取档、不解析槽位。运行期面仍由下面的 runtimeHits 集合断言把住：界面一侧写出 `resolveLlmSlot` 或
    // `MODE_AGENT_IDS` 就会被 RUNTIME 命中并进 runtimeHits，直接把「渲染层零运行期取档」判红（故模式页浮层标题用字段路径 `mode.agentIds`）。
    const KNOWN_CONSUMERS = ['packages/harness-agent/src/preset.ts', 'packages/harness-agent/src/presets/index.ts', 'packages/harness-agent/src/executor.ts', 'packages/harness-agent/src/executor-deps.ts', 'packages/harness-agent/src/index.ts', 'host/src/main/harness-agent-host.ts', 'packages/harness-domain/src/types/workspace.ts', 'packages/harness-domain/src/workspace.ts', 'packages/harness-domain/src/session-lock.ts', 'apps/desktop/src/renderer/src/components/settings/SettingsModesPanel.tsx']
    const RUNTIME = /\b(resolveLlmSlot|MODE_AGENT_IDS)\b/
    const hits: string[] = []
    const runtimeHits: string[] = []
    for (const dir of ['packages', 'core', 'host/src', 'apps', 'ui']) {
      for (const file of tsFiles(join(ROOT, dir))) {
        const path = rel(file)
        if (path === MODULE) continue
        const code = codeOnly(readFileSync(file, 'utf8'))
        if (KNOWN_CONSUMERS.includes(path)) {
          if (RUNTIME.test(code)) runtimeHits.push(path)
          continue
        }
        if (NAMES.test(code)) hits.push(path)
      }
    }
    expect(hits).toEqual([])
    // 执行器依赖面集中在 executor-deps.ts；档位运行期消费仍只允许执行链两文件——已登记的模式页只作常量字段回显，
    // 出现在这条集合里即「界面开始取档」，判红；界面一侧新增消费点同样不被允许。
    expect(runtimeHits, `档位运行期消费面超出 I-06 范围：${runtimeHits.join(', ')}`).toEqual([
      'packages/harness-agent/src/executor-deps.ts',
      'packages/harness-agent/src/executor.ts',
    ])
    expect(runtimeHits.filter((path) => path.includes('renderer') || path.includes('apps/'))).toEqual([])
  })

  test('harness-mode 包已随 1092 I-02 落位，未把档位写进装配与 bundles 清单', () => {
    expect(readdirSync(join(ROOT, 'packages'))).toContain('harness-mode')
    expect(codeOnly(source('packages/harness-core/src/assembly.ts'))).not.toMatch(/product-mode|PRODUCT_MODES/)
    // 编译期插件表仍是基线 30 条（I-02 不加插件）
    const ids = /export const HARNESS_PLUGIN_IDS[^=]*=\s*\[([\s\S]*?)\]/.exec(source('packages/harness-core/src/assembly.ts'))
    expect((ids?.[1].match(/'[^']+'/g) ?? []).length).toBe(30)
    expect(codeOnly(source('host/src/main/harness-bundles.ts'))).not.toMatch(/product-mode|PRODUCT_MODES/)
  })
})
