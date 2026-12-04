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
    expect(body).toMatch(/productMode: lock\.productMode \?\? composerModeRef\.current/)
    expect(body).toMatch(/agentPresetId: lock\.agentPresetId \?\? activeAgentIdRef\.current/)
    // 两个补登记的写入点：提交面把 presetId 传进去，首条用户消息落内嵌字段
    const composer = functionBody(source(VIEW), 'startAgentFromComposer')
    expect(composer).toMatch(/ensureActiveSession\(\{ mode: modeRef\.current, prompt: input \}, workspace\.id, \{ agentPresetId: descriptor\.presetId \}\)/)
    expect(composer).toMatch(/productMode: session\.productMode, agentPresetId: session\.agentPresetId/)
  })

  test('session-lock 落盘映射：doc.skill 仍是技能位，档位只经派生回填顶层缓存', () => {
    const fromDoc = functionBody(source(VIEW), 'sessionFromDoc')
    expect(fromDoc).toMatch(/mode: doc\.skill/)
    expect(fromDoc).toMatch(/productMode: deriveSessionTier\(doc\)/)
    // 顶层 mode 不得作为读侧权威出现在水合路径上
    expect(fromDoc).not.toMatch(/:\s*doc\.mode/)
    const toDoc = functionBody(source(VIEW), 'buildSessionDoc')
    expect(toDoc).toMatch(/skill: session\.mode/)
    expect(toDoc).toMatch(/mode: session\.productMode/)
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
