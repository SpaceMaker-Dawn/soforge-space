import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

/**
 * 1090 I-07（AC-23 渲染层状态半段、AC-11 原地改写归零、AC-29 读路径单源）
 * 与 I-07b（AC-30 ③「覆盖可见」的界面链路）。
 *
 * `vitest` 跑在 `environment: 'node'`，本仓没有挂载 React 组件的用例面，因此这一层是
 * **源码形状断言**：它守的是「写入口只有一处、读路径只有一个、冲突出口有提示」这些结构约束，
 * 不冒充运行时行为证据。档位与智能体的运行期行为由
 * `tests/domain/session-lock.test.ts`（纯函数）与 `host/tests/main/workspace-db-session-lock.test.ts`
 * （真实存档 + IPC 写入口）承担。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const VIEW = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const LOCK_MODULE = 'packages/harness-domain/src/session-lock.ts'
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']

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

/** 生产代码（排除测试）里某个符号的出现文件与次数 */
function productionHits(pattern: RegExp): Array<{ path: string; count: number }> {
  const targets = [VIEW, LOCK_MODULE, 'apps/desktop/src/renderer/src/workspace/composerMode.ts', 'packages/harness-agent/src/preset.ts']
  const hits: Array<{ path: string; count: number }> = []
  for (const path of targets) {
    const count = (codeOnly(source(path)).match(pattern) ?? []).length
    if (count > 0) hits.push({ path, count })
  }
  return hits
}

describe('1090 I-07 session-lock 渲染层状态：原地改写已删净（AC-11 / AC-23）', () => {
  test('session-lock 赋值面：锚定式 session.mode = 计数为 0，仅剩取证注释', () => {
    const text = source(VIEW)
    const anchored = text.split('\n').filter((line) => /^[ ]*session\.mode = /.test(line))
    expect(anchored, `会话档位仍在被原地改写：${anchored.join(' | ')}`).toEqual([])
    // 不锚定行首的对照式必须恰为 1，且那一行是注释——注释被删或新增写点都算红
    const bare = (text.match(/session\.mode = /g) ?? []).length
    expect(bare).toBe(1)
    expect(codeOnly(text)).not.toMatch(/session\.mode = /)
    expect(text).toContain('原先这里就 `session.mode = request.mode`')
    // 档位缓存同样不得原地改写
    expect(codeOnly(text)).not.toMatch(/session\.productMode = /)
    expect(codeOnly(text)).not.toMatch(/session\.agentPresetId = /)
  })

  test('session-lock 写入点：ensureActiveSession 早退守锁定，会话字面量一次定格档位与智能体', () => {
    const body = functionBody(source(VIEW), 'ensureActiveSession')
    expect(body).toMatch(/if \(current\) return current/)
    expect(body).not.toMatch(/session\.(mode|productMode|agentPresetId) = /)
    expect(body).toMatch(/productMode: lock\.productMode \?\? tierOfInputForm\(composerModeRef\.current\)/)
    expect(body).toMatch(/agentPresetId: lock\.agentPresetId \?\? activeAgentIdRef\.current/)
    // 两个补登记的写入点：提交面把 presetId 传进去，首条用户消息落内嵌字段
    const composer = functionBody(source(VIEW), 'startAgentFromComposer')
    expect(composer).toMatch(/ensureActiveSession\(\{ mode: modeRef\.current, prompt: input \}, workspace\.id, \{ agentPresetId: descriptor\.presetId \}\)/)
    expect(composer).toMatch(/productMode: session\.productMode, agentPresetId: session\.agentPresetId/)
  })

  test('session-lock 落盘映射：doc.skill 仍是技能位，档位只写在消息内嵌值（I-07c M1 后无顶层缓存）', () => {
    const fromDoc = functionBody(source(VIEW), 'sessionFromDoc')
    expect(fromDoc).toMatch(/mode: doc\.skill/)
    expect(fromDoc).toMatch(/productMode: deriveSessionTier\(doc\)/)
    // 顶层 mode 不得作为读侧权威出现在水合路径上
    expect(fromDoc).not.toMatch(/:\s*doc\.mode/)
    const toDoc = functionBody(source(VIEW), 'buildSessionDoc')
    expect(toDoc).toMatch(/skill: session\.mode/)
    // I-07c（评审 M1）：会话级 `mode` 派生缓存删净——落盘映射不再写它，整份文档也不该再出现档位字段
    expect(toDoc).not.toMatch(/mode: session\.productMode/)
    expect(toDoc, '落盘映射又写回了会话级档位缓存').not.toMatch(/^\s+mode:/m)
    // 消息内嵌字段随两条映射往返（权威载体在消息面，AC-29）
    expect(functionBody(source(VIEW), 'toMessageDoc')).toMatch(/productMode: message\.productMode, agentPresetId: message\.agentPresetId/)
    expect(functionBody(source(VIEW), 'hydrateMessages')).toMatch(/productMode: doc\.productMode, agentPresetId: doc\.agentPresetId/)
  })

  test('session-lock 读路径单源：deriveSessionTier 生产调用点恰一处，定义只在 session-lock 模块', () => {
    const calls = productionHits(/deriveSessionTier\(/g)
    expect(calls, `派生读路径超出单源：${JSON.stringify(calls)}`).toEqual([
      { path: VIEW, count: 1 },
      { path: LOCK_MODULE, count: 1 },
    ])
    expect(functionBody(source(VIEW), 'sessionFromDoc').match(/deriveSessionTier\(/g) ?? []).toHaveLength(1)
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

/**
 * 1090 I-07c（评审 H2 / H3）：拒写的可见性，与「会话档位已定格」在记忆面上的口径。
 *
 * 同本文件既有口径——这一段是**源码形状断言**（渲染层没有挂载组件的用例面），
 * 行为证据在 `host/tests/main/workspace-db-session-lock.test.ts`（真实拒写 + revision 不变）与
 * `tests/workspace/workspace-sync-conflict.test.ts`（副本可写 + 游标推进）。
 */
describe('1090 I-07c 拒写可见性与记忆面口径（评审 H2 / H3）', () => {
  test('queueSave：修订号只在写成功后记账，拒绝路径带 cause 并进归因出口', () => {
    const queue = functionBody(source(VIEW), 'queueSave')
    const putAt = queue.indexOf('await targetStore.put(doc)')
    const setAt = queue.indexOf('sessionRevisionsRef.current.set(sessionId, revision)')
    expect(putAt, '未找到写入调用').toBeGreaterThan(-1)
    expect(setAt, '未找到修订号记账').toBeGreaterThan(-1)
    expect(setAt, '被拒写入仍先递增修订号').toBeGreaterThan(putAt)
    expect(queue.indexOf('sessionRevisionsRef.current.set(sessionId, revision)', putAt + 1), '记账仍在写入之前').toBe(setAt)
    expect(queue).toMatch(/catch \(cause\) \{[\s\S]*?void reportSaveFailure\(cause, doc, targetStore\)[\s\S]*?\n\s+return/)
    expect(queue).toMatch(/\.catch\(\(cause\) => warnStorageFailure\(cause\)\)/)
    // 存储层不得再有「吞掉原因」的出口
    expect((codeOnly(source(VIEW)).match(/\.catch\(\(\) => warnStorageFailure\(\)\)/g) ?? []).length).toBe(0)
  })

  test('reportSaveFailure：归因只用同一个判定入口，锁定拒绝走新词条、其余仍走存储异常', () => {
    const report = functionBody(source(VIEW), 'reportSaveFailure')
    expect(report).toMatch(/assertSessionLock\(stored, attempt\)/)
    expect(report).toMatch(/showToast\(t\('workspace\.toasts\.sessionLocked'\)\)/)
    expect(report).toMatch(/warnStorageFailure\(cause\)/)
    // 判定入口仍是 domain 的那一个：渲染层不复算规则、也不比对宿主文案
    expect(report).not.toMatch(/productMode !==|includes\('sessionLocked'\)|message ===/)
    expect((codeOnly(source(VIEW)).match(/assertSessionLock\(/g) ?? []).length).toBe(1)
    // warnStorageFailure 每次留原因，提示仍受 once 门约束
    const warn = functionBody(source(VIEW), 'warnStorageFailure')
    expect(warn).toMatch(/if \(cause\) console\.warn\('\[workspace-storage\]', cause\)/)
    expect(warn).toMatch(/if \(storageWarnedRef\.current\) return/)
  })

  test('六语 sessionLocked 词条与 syncConflict 同区就位：说清「未保存」与「换模式请新建会话」', () => {
    for (const locale of LOCALES) {
      const path = `apps/desktop/src/renderer/src/locales/${locale}/workspace.json`
      const json = JSON.parse(source(path)) as { toasts: Record<string, string> }
      const text = json.toasts?.sessionLocked
      expect(text, `${path} 缺少 toasts.sessionLocked`).toBeTruthy()
      expect(text).not.toContain('{count}')
      const value = text.toLowerCase()
      expect(value, `${path} 未说明本次改动没有保存`).toMatch(/未保存|未儲存|wasn’t saved|wasn.t saved|保存されませんでした|저장되지 않았습니다|nicht gespeichert/)
      expect(value, `${path} 未给出可执行下一步（新建会话）`).toMatch(/新建会话|建立新會話|new session|新しいセッション|새 세션|neue[nr]? sitzung/)
      // 与 syncConflict 同区（相邻键），提示才不会被当成「同步失败」的另一件事
      const keys = Object.keys(json.toasts)
      expect(keys.indexOf('sessionLocked'), `${path} 未与 syncConflict 相邻`).toBe(keys.indexOf('syncConflict') + 1)
    }
  })

  test('selectComposerMode：档位已定格的会话不再把中途形态写进按会话记忆（band 交互未改版）', () => {
    const pick = functionBody(source(VIEW), 'selectComposerMode')
    expect(pick).toMatch(/const tierLocked = sessionId/)
    expect(pick, '定格会话仍在写按会话记忆，重进后会出现文档里不存在的档位').toMatch(
      /if \(sessionId && presetId && !tierLocked\) writeAgentContext\(sessionId, \{ presetId, mode: plan\.mode \}\)/,
    )
    // 芯片本身照旧切换（不改 band 交互，属 I-08a）
    expect(pick).toMatch(/setComposerMode\(plan\.mode\)/)
  })
})
