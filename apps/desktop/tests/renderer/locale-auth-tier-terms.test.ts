import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  AUTH_TIER_TABLE,
  BUILTIN_DEFAULT_TIER,
  selectableAuthTiers,
  type AuthTierDescriptor,
} from '@/workspace/authTier'

/**
 * 1097 授权档位 L1-8 的词条门禁（形制对齐 `locale-mode-terms.test.ts`）。
 *
 * 三条判据直接来自设计预览 §4 的文案表与 §8 L1-8 的验收列：
 * ① 六语种键集一致，且**键数随注册表**（加一行表 = 这里自动多要三枚词条，不是硬编码 3）；
 * ② zh-CN 母本的三行 `desc` 逐句等于定稿句（第 7 轮 F1 后以本文件为唯一落点：预览 §4 的旧句
 *    曾把「执行命令（引擎进程）/Workspace 外落盘」写进承诺，而判定核只吃 harness 工具 ⇒ 已删）；
 * ③ `authTier.*.desc` 里「网络 / 终端」命中 0——本仓无通用终端执行工具，网络面治理属 §8 L2-①，
 *    该项未落码 ⇒ 文案不得承诺网络面治理（Q-11 已于 2026-12-09 按推荐值签署：分两类、档位只辖智能体发起出网，签的是口径不是实现），
 *    写进文案就是假承诺；同一口径要求 ask / full 两档的四枚句子**逐语带「尚未纳入档位治理」的待接线说明**
 *    （第 12 轮 P2-2：原先写成仓内文档锚点 `§8 L2-①`，真机六语渲染态实拍到 p512/p513 ⇒ 内部编号不得直出用户），
 *    并把「引擎 / 进程 / Workspace 外」这类未落地执行面的字样一并清零（对齐注册表 `descKey` 的自陈：只写本仓真有的执行面）。
 *
 * 第 12 轮另两条：P2-1 `auto-approve.desc` 曾承诺「图像生成/编辑/归档、技能装载」会问，而
 * `packages/harness-tool/src/tools.ts` 的 archive 声明 `policy:'allow'`、默认档 `policy:null` 不注入覆盖
 * ⇒ 归档与技能装载都不经档位问 ⇒ 收窄到 `policy:'ask'` 的三枚工具；P2-3 行内确认钮原写「确认放开 /
 * 放行」与档位名「完全访问」不是一套说法 ⇒ 改成本语种档位名 + 与之同族的授予动词（六语对照见工单回复）。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const LOCALE_DIR = join(ROOT, 'apps/desktop/src/renderer/src/locales')
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'de-DE', 'ko-KR'] as const
const table = AUTH_TIER_TABLE as AuthTierDescriptor[]

/** §4 定稿文案表右列（zh-CN 母本，第 7 轮 F1 修订、第 12 轮 P2-1/P2-2 再修、第 18a 轮补外部链免应答句）——文案与规格同址，改动必须回到工单那一节 */
const ZH_FINAL_COPY: Record<string, string> = {
  'ask-every-time.desc': '工具调用一律先询问（含自声明免确认的工具）；命令与落盘类操作尚未纳入档位治理',
  'auto-approve.desc': '仅在工具自身声明需确认时询问（文生图、参考图编辑、自定义工作流）',
  'full-access.desc': '不再询问工具调用授权；外部 AI 技能调用同样免应答；凭据、数据迁移与 commit/push、部署红线不受影响；命令类操作尚未纳入档位治理',
}

/** 与表无关的固定词条（弹层壳、行内确认、在途说明、设置镜像） */
const GROUPS: Record<string, Record<string, string>> = Object.fromEntries(
  LOCALES.map((locale) => [locale, loadAuthTier(locale)]),
)

/** 与表无关的固定词条（弹层壳、行内确认、在途说明、设置镜像） */
const SHELL_KEYS = [
  'chip.aria',
  'menu.aria',
  'menu.title',
  'menu.unstored',
  'menu.stale',
  'runScopedHint',
  'confirmInline.title',
  'confirmInline.cancel',
  'confirmInline.ok',
  'settings.title',
  'settings.desc',
  'settings.scope',
  'settings.effective',
  'settings.effectiveSource',
  'settings.builtin',
  'settings.reset',
]

function flatten(node: Record<string, unknown>, prefix = '', out: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out[path] = value
    else flatten(value as Record<string, unknown>, path, out)
  }
  return out
}

function loadAuthTier(locale: string): Record<string, string> {
  const json = JSON.parse(
    readFileSync(join(LOCALE_DIR, locale, 'workspace.json'), 'utf8'),
  ) as Record<string, Record<string, unknown>>
  expect(json.authTier, `${locale} 缺 authTier 组`).toBeDefined()
  return flatten(json.authTier)
}

/** 键集比对用：取扁平化后的完整键路径（与注册表里的 labelKey / descKey 同形） */
function flatKeys(group: Record<string, string>): string[] {
  return Object.keys(group)
}

describe('1097 L1-8 · 六语种键集随注册表', () => {
  
  test('每一档的 label / desc / announce 六语齐备', () => {
    for (const row of selectableAuthTiers()) {
      for (const suffix of ['label', 'desc', 'announce'] as const) {
        const key = `${row.id}.${suffix}`
        for (const locale of LOCALES) {
          const value = GROUPS[locale][key]
          expect(value, `${locale} 缺词条 ${key}`).toBeTruthy()
          expect(value.trim().length, `${locale} 的 ${key} 是空串`).toBeGreaterThan(1)
        }
      }
    }
  })

  test('壳词条六语齐备', () => {
    for (const key of SHELL_KEYS) {
      for (const locale of LOCALES) {
        expect(GROUPS[locale][key], `${locale} 缺词条 ${key}`).toBeTruthy()
      }
    }
  })

  test('六语种的键集逐字相同（漏一门语言当场红，不靠肉眼比对）', () => {
    const reference = flatKeys(GROUPS['zh-CN']).sort()
    for (const locale of LOCALES) {
      expect(flatKeys(GROUPS[locale]).sort(), locale).toEqual(reference)
    }
    expect(reference).toHaveLength(table.length * 3 + SHELL_KEYS.length)
  })

  test('内置默认档的词条必须存在（默认档缺词条 = 芯片第一次渲染就露裸键名）', () => {
    for (const locale of LOCALES) {
      expect(GROUPS[locale][`${BUILTIN_DEFAULT_TIER}.label`], locale).toBeTruthy()
    }
  })
})

describe('1097 L1-8 · 第 7 轮 F1 修订后的文案红线', () => {
  const zh = loadAuthTier('zh-CN')

  /** 需要带待接线说明的四枚（`auto-approve` 两句只述本档已属实的询问面，不参与限定句比对） */
  const REWRITTEN = ['ask-every-time.desc', 'ask-every-time.announce', 'full-access.desc', 'full-access.announce']
  /** 判定核从未治理过的执行面字样：出现在文案里就是假承诺（L2-① 未落码） */
  const UNGOVERNED = /引擎|进程|行程|engine process|Engine-Prozess|エンジンプロセス|엔진 프로세스|Workspace 外|外への|외부|outside the Workspace|außerhalb des Workspace/i

  /** 第 12 轮 P2-2：待接线说明改成本地可读说法，逐语种钉各自的定稿短语（原先钉的是 `§8 L2-①` 内部锚点） */
  const PENDING_MARK: Record<string, string> = {
    'zh-CN': '尚未纳入档位治理',
    'zh-TW': '尚未納入層級治理',
    'en-US': 'not governed by tiers yet',
    'ja-JP': 'この段階の対象外',
    'ko-KR': '아직 단계 적용 대상이 아닙니다',
    'de-DE': 'von den Stufen noch nicht erfasst',
  }
  /** 仓内文档锚点 / 编号不得直出用户（真机 p512/p513 实拍到 `§8 L2-①`） */
  const INTERNAL_ANCHOR = /§|L2-①|L1-\d|Q-\d\d/

  test('zh-CN 三行 desc 逐句等于定稿句（第 12 轮 P2-1 收窄、P2-2 改可读说法）', () => {
    for (const [key, copy] of Object.entries(ZH_FINAL_COPY)) {
      expect(zh[key]).toBe(copy)
    }
  })

  test('F1 改写的四枚六语逐枚带「尚未纳入档位治理」待接线说明，且全表零「引擎 / 进程 / Workspace 外」措辞', () => {
    for (const locale of LOCALES) {
      for (const key of REWRITTEN) {
        expect(GROUPS[locale][key], `${locale} 的 ${key} 缺待接线限定句`).toContain(PENDING_MARK[locale])
      }
      for (const row of table) {
        for (const suffix of ['desc', 'announce'] as const) {
          const value = GROUPS[locale][`${row.id}.${suffix}`] ?? ''
          expect(value, `${locale} 的 ${row.id}.${suffix} 仍在承诺未落地的执行面`).not.toMatch(UNGOVERNED)
        }
      }
    }
  })

  test('authTier 全组零仓内文档锚点与需求编号（P2-2：内部标记不得直出用户）', () => {
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(GROUPS[locale])) {
        expect(value, `${locale}.authTier.${key} 含仓内锚点/编号`).not.toMatch(INTERNAL_ANCHOR)
      }
    }
  })

  /**
   * P2-3 术语一致：高危档行内确认的说法必须跟本语种档位名同源。
   * 旧文案用的是「确认放开 / 解除 / ausschalten」这一族动词，与档位名「完全访问」不是一套说法（p514）。
   */
  test('行内确认标题逐语含本语种 full-access 档位名，确认钮不再出现旧的「放开 / 解除」说法', () => {
    const retired = /放开|放開|確認解除|解除する|해제할|Drop every|ausschalten/i
    for (const locale of LOCALES) {
      const label = GROUPS[locale]['full-access.label']
      const title = GROUPS[locale]['confirmInline.title']
      expect(label, `${locale} 缺 full-access.label`).toBeTruthy()
      expect(title, `${locale} 的 confirmInline.title 未点名档位`).toMatch(
        new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      )
      for (const key of ['confirmInline.title', 'confirmInline.ok']) {
        expect(GROUPS[locale][key], `${locale} 的 ${key} 仍是旧说法`).not.toMatch(retired)
      }
    }
  })

  test('六语种全部 desc / announce 里零「网络 / 终端」措辞（§8 L2-① 未落码 ⇒ 文案不得承诺网络面治理；本仓无通用终端）', () => {
    const banned =
      /网络|终端|網際網路|網路|終端|network|internet|terminal|netzwerk|termin|ネットワーク|ターミナル|네트워크|터미널/i
    for (const locale of LOCALES) {
      for (const row of table) {
        for (const suffix of ['desc', 'announce'] as const) {
          const value = GROUPS[locale][`${row.id}.${suffix}`] ?? ''
          expect(value, `${locale} 的 ${row.id}.${suffix} 含被禁措辞`).not.toMatch(banned)
        }
      }
    }
  })

  test('词条里不出现绝对路径与凭据形状（红线：路径/凭据不进界面与文案）', () => {
    const shapes = /[A-Za-z]:[\\/]|\/(?:home|Users|usr|var)\/|\b(?:sk|pat)-[A-Za-z0-9]{8,}|token\s*[:=]/
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(GROUPS[locale])) {
        expect(value, `${locale}.authTier.${key} 像路径或凭据`).not.toMatch(shapes)
      }
    }
  })
})

/**
 * 1097 第 18c 轮 P1-2 / D-16-03：设置层口径与 ko 助词。
 *
 * P1-2 的真因不在文案措辞，而在**文案说了代码里没有的维度**：`SettingsAuthTierSection.tsx:28/36-39`
 * 全程 `resolveEffectiveTier(null)` + `writeRuntimeDefaultTier()`（第 33 轮改名 `writeWorkspaceDefaultTier()` 并按工作区落盘），而 `services/auth-tier-prefs.ts:30-32`
 * 是两枚进程级单变量——**本批根本没有工作区层**，旧句「新建会话进入本工作区时采用的档位」当场是假话；
 * 且这层不只给新建会话：任何未单独选档的**既有**会话都吃它（生效链 `:127` 会话层未命中即下探）。（此句到第 33 轮为止成立：那批落的是内存替身；落盘批之后工作区层真实存在，故本文件 :253/:270 的禁词随之改判为「必须点明工作区 + 已存本机」）
 * 徽章那行同理：`resolveEffectiveTier(null)` 取的是默认链，与用户正在聊的会话可能不同档
 * ⇒ 取「改文案声明默认层」而不是「改读 activeSessionId」，理由是设置页没有会话上下文、
 * 且「本会话生效档 + 来源层」已由芯片承担（`AuthTierChip.tsx:49`），两处各说一件事。
 *
 * D-16-03：ko 的 `레드라인` 以 ㄴ 收音收尾，主格助词只能接「은」；同文件 `full-access` 两句一直是对的，
 * 只有 `auto-approve.announce` 写成「레드라인는」，同一串里还有一处「자격 증명과의」并列助词黏连。
 * 闸写成**形状**（`(?!은)` 负向断言）而不是只钉这一枚名词，下次再漏同类助词误用当场红。
 */
describe('1097 第 18c 轮 P1-2 设置层口径与 D-16-03 ko 助词', () => {
  /** 「已存本机」的逐语定稿短语：第 33 轮起用户层落 prefs（`ws.<id>.defaultAuthTier`），不再是运行期内存 */
  const PERSIST_MARK: Record<string, string> = {
    'zh-CN': '存本机',
    'zh-TW': '存本機',
    'en-US': 'saved locally',
    'ja-JP': '端末に保存',
    'de-DE': 'lokal gespeichert',
    'ko-KR': '이 기기에 저장',
  }
  /** 「未单独选档」的逐语定稿短语（既有会话也吃这层 ⇒ 不写「新建」） */
  const UNPICKED_MARK: Record<string, string> = {
    'zh-CN': '未单独选档',
    'zh-TW': '未單獨選層級',
    'en-US': 'without its own pick',
    'ja-JP': '個別に選んでいない',
    'de-DE': 'ohne eigene Wahl',
    'ko-KR': '따로 고르지 않은',
  }
  /** 代码里不存在的维度与不成立的范围（P1-2 的两处假话） */
  const WORKSPACE_MENTION = /工作区|工作區|[Ww]orkspace|ワークスペース|워크스페이스/ // 第 33 轮改判：18c 的禁词前提（代码里没有工作区层）已随落盘消失
  const NEW_SESSION_BAN = /新建会话|新工作階段|a new session|neue Sitzung|新しいセッション|새 세션/i
  /** 「当前生效」原样六语写法：徽章取的是默认链，裸写等于宣称它就是本会话的档 */
  const BARE_EFFECTIVE = /^(当前生效|目前生效|Currently in effect|現在有効|Aktuell wirksam|현재 적용)$/
  const DEFAULT_MARK: Record<string, string> = {
    'zh-CN': '默认',
    'zh-TW': '預設',
    'en-US': 'Default',
    'ja-JP': '既定',
    'de-DE': 'Standard',
    'ko-KR': '기본',
  }

  test('settings.desc 六语点明「工作区 + 已存本机 + 未单独选档」三重限定，且仍零「新建会话」窄化措辞', () => {
    for (const locale of LOCALES) {
      const value = GROUPS[locale]['settings.desc']
      expect(value, `${locale} 缺 settings.desc`).toBeTruthy()
      expect(value, `${locale}.settings.desc 未点明第 33 轮起的工作区层`).toMatch(WORKSPACE_MENTION)
      expect(value, `${locale}.settings.desc 仍把范围窄化成只给新建会话`).not.toMatch(NEW_SESSION_BAN)
      expect(value, `${locale}.settings.desc 缺「已存本机」限定`).toContain(PERSIST_MARK[locale])
      expect(value, `${locale}.settings.desc 缺「未单独选档」限定`).toContain(UNPICKED_MARK[locale])
    }
  })

  test('settings.effective 六语点明是默认层，不再裸写「当前生效」', () => {
    for (const locale of LOCALES) {
      const value = GROUPS[locale]['settings.effective']
      expect(value, `${locale} 缺 settings.effective`).toBeTruthy()
      expect(value, `${locale}.settings.effective 未点明默认层`).toContain(DEFAULT_MARK[locale])
      expect(value, `${locale}.settings.effective 仍是无限定的「当前生效」`).not.toMatch(BARE_EFFECTIVE)
    }
  })

  test('ko-KR 助词形状：`레드라인` 只接「은」，且零「과 의」并列黏连', () => {
    for (const [key, value] of Object.entries(GROUPS['ko-KR'])) {
      expect(value, `ko-KR.authTier.${key}：레드라인 以 ㄴ 收音收尾，主格只能接 은`).not.toMatch(/레드라인(?!은)/)
      expect(value, `ko-KR.authTier.${key}：并列助词 과 后面多写了 의`).not.toMatch(/과\s의/)
    }
    // 正面证据：改后那枚句子确实带着正确形态
    expect(GROUPS['ko-KR']['auto-approve.announce']).toContain('자격 증명과 레드라인은')
  })
})

/**
 * 1097 第 18a 轮：外部链免应答改由**文案**承载。
 *
 * 这一轮把「外部技能链逐次确认」改成由档位驱动（判定在 `host/src/main/harness-plugins.ts` 的
 * `withExternalConfirmPolicy()`，落在工具管道之前），但**设置页不新增可改控件**——那会造出第二真相源。
 * 于是用户能读到的唯一事实源就是 `full-access` 的这两枚句子：行为已经免问，文案没说就是假承诺的反面
 * （沉默的免应答比假话更糟）。这里钉三件：
 * ① 六语 `full-access.desc` 与 `.announce` 各带一句「外部链同样免应答」（逐语取两句共享的片段，
 *    动词形状留给各语种自己）；② 该语义**不得外溢**到 `ask-every-time` / `auto-approve`——
 *    只有高危档静默外部原生框是已签 ②，写进另两档就是替未落码的行为承诺；③ 上面两条禁词正则
 *    （`UNGOVERNED` / `banned` / `INTERNAL_ANCHOR` / 路径凭据形状）一字未放宽，新串照样要过。
 */
describe('1097 第 18a 轮 · 外部链免应答的文案承载', () => {
  /** 逐语定稿片段：zh-CN 取工单原句「外部 AI 技能调用同样免应答」，其余取本语种自然说法 */
  const EXTERNAL_MARK: Record<string, string> = {
    'zh-CN': '外部 AI 技能调用同样免应答',
    'zh-TW': '外部 AI 技能呼叫同樣不詢問',
    'en-US': 'skill calls from external AI clients no longer',
    'ja-JP': '外部からの AI によるスキル呼び出しも確認',
    'ko-KR': '다른 AI 도구가 요청하는 스킬 호출도 확인하지 않습니다',
    'de-DE': 'Skill-Aufrufe externer KI-Clients fragen ebenfalls nicht mehr',
  }
  /** 外溢检查用的名词短语（只到名词为止：另两档若写了这个主语，无论动词怎么接都是假话） */
  const EXTERNAL_NOUN: Record<string, string> = {
    'zh-CN': '外部 AI',
    'zh-TW': '外部 AI',
    'en-US': 'external AI clients',
    'ja-JP': '外部からの AI',
    'ko-KR': '다른 AI 도구',
    'de-DE': 'externer KI-Clients',
  }

  test('full-access 两句六语各带外部链免应答句', () => {
    for (const locale of LOCALES) {
      for (const key of ['full-access.desc', 'full-access.announce'] as const) {
        const value = GROUPS[locale][key]
        expect(value, `${locale} 缺 authTier.${key}`).toBeTruthy()
        expect(value, `${locale}.authTier.${key} 未承载外部链免应答语义`).toContain(EXTERNAL_MARK[locale])
      }
    }
  })

  test('外部链主语只属高危档：另两档六语零外溢', () => {
    for (const locale of LOCALES) {
      for (const row of table) {
        if (row.id === 'full-access') continue
        for (const suffix of ['desc', 'announce'] as const) {
          const value = GROUPS[locale][`${row.id}.${suffix}`] ?? ''
          expect(value, `${locale}.authTier.${row.id}.${suffix} 把外部链免应答写进了未生效的档位`).not.toContain(
            EXTERNAL_NOUN[locale],
          )
        }
      }
    }
  })
})
