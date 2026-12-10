import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1093 I-06：会话锁迁到事件面后的渲染层形状断言（AC-41 / AC-23 / AC-30 ③）。
 *
 * 本仓渲染层没有挂载组件的用例面（Composer DOM 见 `composer-plan-toggle.test.ts`），
 * 这一层守住三件结构约束：
 * 1. 视图不再参与锁定判定（无 `tierLocked` / `deriveSessionTier` / `assertSessionLock` / 拒写归因分支）；
 * 2. 写失败沿用存储异常口径，修订号只在写成功后记账；
 * 3. `assertSessionLock(` 的生产命中恰为 2（定义 + 宿主唯一读点）。
 * 运行期行为证据在 `tests/domain/session-lock.test.ts` 与
 * `host/tests/main/workspace-db-session-lock.test.ts`。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const VIEW = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const LOCK_MODULE = 'packages/harness-domain/src/session-lock.ts'
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']
const SCAN_ROOTS = ['packages', 'host/src', 'core', 'ui', 'apps/desktop/src']
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite', 'test', 'tests'])

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
}

/** 去掉行注释与块注释正文，避免把取证注释算成代码 */
function codeOnly(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .join('\n')
}

/** 取渲染层处理器体（与 composer-dispatch 同一口径：顶层组件内函数固定 4 空格缩进） */
function functionBody(text: string, name: string): string {
  const start = text.search(new RegExp(`^ {4}(?:async )?function ${name}\\(`, 'm'))
  expect(start, `未找到函数 ${name}`).toBeGreaterThanOrEqual(0)
  const end = text.indexOf('\n    }', start)
  expect(end, `函数 ${name} 未闭合`).toBeGreaterThan(start)
  return text.slice(start, end)
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

describe('1093 I-06 渲染层：不再参与会话锁判定', () => {
  test('WorkspaceView 零锁定/档位符号，composer 选择只写按会话记忆', () => {
    const code = codeOnly(source(VIEW))
    for (const name of ['assertSessionLock', 'deriveSessionTier', 'sessionLockCarrier', 'tierLocked', 'reportSaveFailure', 'productMode']) {
      expect(code, `视图仍残留 ${name}`).not.toContain(name)
    }
    /**
     * 1094 帧 19 ②③／C-20 改判：本节原先钉 `setComposerMode('analyze')` + `mode: 'analyze',`，
     * 那是「导入章节文本硬编码落到分析形态、并就地写记忆行」的写法——两条都在本批的删列里
     * （目标形态属注册表，落账属唯一入口）。现在守的换成三件事：
     * ① 目标形态由 `composerImportMode('chapter')` 回答；② 落值只走 `switchComposerMode`；
     * ③ 写入仍带座位来源。点名形态的断言一并撤掉，加会话态时本节不必再改。
     */
    const view = source(VIEW)
    const chapter = functionBody(view, 'importChapter')
    expect(chapter).toContain("composerImportMode('chapter')")
    expect(chapter).toContain('switchComposerMode(target, { chapterLoaded: true })')
    expect(chapter, '导入路径又开始自己 setComposerMode').not.toMatch(/\bsetComposerMode\(/)
    expect(chapter).not.toMatch(/['"]analyze['"]/)
    // 已是目标形态时的补记仍走同一入口（不落第二条写路径）
    expect(chapter).toContain('rememberMode(target)')
    const remember = functionBody(view, 'rememberMode')
    expect(remember).toContain('writeAgentContext(sessionId, {')
    expect(remember).toContain('source: seatSourceRef.current')
    expect(code).not.toContain('selectComposerMode')
    // 手选座位同样写按会话记忆，且恒记 manual
    const select = functionBody(source(VIEW), 'selectAgent')
    expect(select).toContain("source: 'manual'")
    expect(select).toContain('setActiveAgentId(presetId)')
  })

  /**
   * 1094 帧 19 ③ / C-20 ① 的两轴正交源码锁。
   *
   * `WorkspaceView` 没有挂载用例面（见本文件头注），所以「改座位不改会话态」只能按
   * **调用面**守：座位轴的三个动作里不得出现形态轴的任何写入口；形态轴的写入集中在
   * `switchComposerMode` 一枚函数，交互入口（「+」子菜单 / 资料导入 / 撤销条）都接到它。
   * 存储侧的等价行为断言见 `agent-context-prefs.test.ts` 的 C-20 ② 节。
   */
  test('1094 C-20 ①：座位轴不写会话态轴，形态写入只有一枚入口', () => {
    // 剥注释后再取函数体：本批在座位动作里留了「原先还 setComposerMode(...) 自赋一次」这类
    // 说明文字，整串扫源码会把取证注释算成调用（帧 18 硬伤③口径）。
    const view = codeOnly(source(VIEW))
    for (const seat of ['selectAgent', 'pickSeat']) {
      const body = functionBody(view, seat)
      expect(body, `${seat} 又去写形态轴`).not.toMatch(
        /\bsetComposerMode\(|\bswitchComposerMode\(|\brememberMode\(|\bapplyComposerMode\(/,
      )
      // 归属记账只透传形态来源；写死 manual 等于座位顺手改态
      expect(body, `${seat} 把形态来源写死成 manual`).not.toMatch(/modeSource:\s*'manual'/)
      expect(body).toContain('modeSource')
    }
    const switcher = functionBody(view, 'switchComposerMode')
    expect(switcher).toContain('applyComposerMode(')
    expect(switcher).toContain('setComposerMode(plan.mode)')
    expect(switcher).toContain('rememberMode(plan.mode)')
    // 三个交互入口都接到同一枚写入口（第二处 setComposerMode 的用户面调用即分叉）
    expect(view).toContain('onModeSwitch={switchComposerMode}')
    expect(view).toContain('onModeUndo={undoComposerMode}')
    /**
     * 反向锁（用户口径「不要静默删」）：帧 11 判死的跨轴函数保留为契约，但生产调用点必须恒为零。
     * 判定对象是整棵渲染树里的**调用**（定义处除外），不是措辞。
     * 何时必须变：只有重新拍定「座位改态」这类跨轴设计，才允许在这里放行——须同批改帧 19。
     */
    const callers: string[] = []
    for (const file of sourceFiles(join(ROOT, 'apps/desktop/src/renderer'))) {
      const text = codeOnly(readFileSync(file, 'utf8'))
      if (/planComposerMode\(|agentModeAfterPick\(/.test(text) && !file.endsWith('composerMode.ts')) {
        callers.push(file.slice(ROOT.length + 1).split(sep).join('/'))
      }
    }
    expect(callers, '跨轴转移表被接回生产').toEqual([])
  })

  test('queueSave：写成功后才记修订号；失败带 cause 进存储异常出口', () => {
    const queue = functionBody(source(VIEW), 'queueSave')
    const putAt = queue.indexOf('await targetStore.put(doc)')
    const setAt = queue.indexOf('sessionRevisionsRef.current.set(sessionId, revision)')
    expect(putAt, '未找到写入调用').toBeGreaterThan(-1)
    expect(setAt, '未找到修订号记账').toBeGreaterThan(-1)
    expect(setAt, '被拒写入仍先递增修订号').toBeGreaterThan(putAt)
    expect(queue).toMatch(/catch \(cause\) \{[\s\S]*?warnStorageFailure\(cause\)[\s\S]*?\n\s+return/)
    expect(queue).toMatch(/\.catch\(\(cause\) => warnStorageFailure\(cause\)\)/)
    // 存储层不得再有「吞掉原因」的出口
    expect((codeOnly(source(VIEW)).match(/\.catch\(\(\) => warnStorageFailure\(\)\)/g) ?? []).length).toBe(0)
    const warn = functionBody(source(VIEW), 'warnStorageFailure')
    expect(warn).toMatch(/if \(cause\) console\.warn\('\[workspace-storage\]', cause\)/)
  })

  test('FE-15：投影锁值覆盖本机偏好；异值选择先弹确认面，渲染层仍不做锁判定', () => {
    const text = source(VIEW)
    // 锁值唯一读法是投影；`useLive` 让选择拦截能同步读 ref，不被旧闭包骗过
    expect(text).toContain("import { lockedAgentOf, useAgentLockGuard } from '@/workspace/agentLock'")
    expect(text).toContain('const [projection, setProjection, projectionRef] = useLive<SessionProjection | null>(null)')
    // 投影回来后照锁值显示并同步按会话记忆；选择异值先经拦截
    expect(text).toContain('syncLockedAgent(sessionId, next)')
    expect(text).toContain('if (agentLock.intercept(presetId)) return')
    // 确认 = 既有 newSession() 后落目标 preset；旧会话的 agent/select 不动
    expect(text).toContain('if (newSession()) selectAgent(presetId)')
    expect(text).toContain('<AgentLockModal')
    expect(codeOnly(text)).not.toContain('assertSessionLock')
  })

  test('AC-41：assertSessionLock( 生产命中恰为 2（定义 + 宿主唯一读点）', () => {
    const hits: string[] = []
    for (const dir of SCAN_ROOTS) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        const code = codeOnly(readFileSync(file, 'utf8'))
        const count = (code.match(/assertSessionLock\(/g) ?? []).length
        if (count > 0) hits.push(`${file.slice(ROOT.length + 1).split(sep).join('/')} ×${count}`)
      }
    }
    expect(hits.sort()).toEqual([
      'host/src/main/workspace-db.ts ×1',
      'packages/harness-domain/src/session-lock.ts ×1',
    ])
    expect((codeOnly(source(LOCK_MODULE)).match(/export function assertSessionLock\(/g) ?? []).length).toBe(1)
  })
})

describe('1090 I-07b 覆盖可见：冲突计数 → 提示 → 列表刷新（AC-30 ③ 界面链路）', () => {
  test('两条出口都接上同一个出口判定，后台轮不再静默、手动轮不叠第二条', () => {
    const text = source(VIEW)
    const report = functionBody(text, 'reportSync')
    const engine = text.slice(text.indexOf('createWorkspaceSync({'), text.indexOf('function reportSync'))
    // 判定唯一来源是 syncNotice（纯函数，行为用例见 sync-notice.test.ts），视图只做出口认领
    expect(text).toContain("import { resolveSyncConflictNotice } from '@/workspace/syncNotice'")
    expect(report).toMatch(/resolveSyncConflictNotice\(summary, manualSyncRef\.current \? 'manual' : 'auto'\)/)
    expect(report).toMatch(/if \(conflictNotice\?\.exit === 'report'\) \{\s*showToast\(t\(conflictNotice\.key, conflictNotice\.params\)\)/)
    expect(engine).toMatch(/resolveSyncConflictNotice\(summary, manualSyncRef\.current \? 'manual' : 'auto'\)/)
    expect(engine).toMatch(/if \(conflict\?\.exit === 'complete'\) \{\s*showToast\(t\(conflict\.key, conflict\.params\)\)/)
    // 手动轮的提示必须排在错误早退之前，否则 skipped/notice 分支会把它吃掉
    expect(report.indexOf("resolveSyncConflictNotice(summary")).toBeLessThan(report.indexOf("if (reason === 'generating')"))
    expect((codeOnly(report).match(/summary\.conflicts > 0/g) ?? []).length).toBe(0)
    // 列表刷新仍由 onComplete 触发（副本要能在历史里打开）
    expect(engine).toMatch(/void refreshAfterSync\(\)/)
    expect(text).toMatch(/manualSyncRef\.current = manual/)
    expect((codeOnly(text).match(/workspace\.toasts\.syncConflict/g) ?? []).length).toBe(0)
  })

  test('六语 syncConflict 词条同时说明「本机保留」与「对端另存副本」，且只改值不改键名', () => {
    for (const locale of LOCALES) {
      const path = `apps/desktop/src/renderer/src/locales/${locale}/workspace.json`
      const json = JSON.parse(source(path)) as { toasts: Record<string, string> }
      expect(json.toasts, `${path} 缺少 toasts 段`).toBeTruthy()
      const text = json.toasts.syncConflict
      expect(text, `${path} 缺少 toasts.syncConflict`).toBeTruthy()
      expect(text).toContain('{count}')
      // 语义两半都要说清，缺一半就是误导：① 本机版本被保留 ② 对端改动另存为副本（点明来源是另一台设备）
      const value = text.toLowerCase()
      expect(value, `${path} 未说明本机保留`).toMatch(/本机|本機|local|この端末|이 기기|lokal/)
      expect(value, `${path} 未说明另存为副本`).toMatch(/副本|copies?\b|kopie|コピー|사본/)
      expect(value, `${path} 未点明改动来自另一台设备/对端`).toMatch(/对端|對端|other device|他の端末|다른 기기|anderen gerät/)
    }
  })
})
