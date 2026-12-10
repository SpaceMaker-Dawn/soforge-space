// 1097 第 33 轮 · 词条闸改判（行号零位移：只重写 234/235-242/253/266/270/272 这些既有行）
// 改判理由：18c 那批禁「工作区」措辞，是因为**代码里没有工作区层**（`writeRuntimeDefaultTier` 写的是进程级
// 裸变量）；第 33 轮用户签字落盘后，用户层就是 `ws.<id>.defaultAuthTier`，禁词反过来成了假话的护身符。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../apps/desktop/tests/renderer/locale-auth-tier-terms.test.ts')
const raw = readFileSync(FILE, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(/\r?\n/)
const set = (no, text) => {
  const idx = no - 1
  if (lines[idx] === undefined) throw new Error(`越界行 ${no}`)
  lines[idx] = text
}

set(234, "  /** 「已存本机」的逐语定稿短语：第 33 轮起用户层落 prefs（`ws.<id>.defaultAuthTier`），不再是运行期内存 */")
set(235, "  const PERSIST_MARK: Record<string, string> = {")
set(236, "    'zh-CN': '存本机',")
set(237, "    'zh-TW': '存本機',")
set(238, "    'en-US': 'saved locally',")
set(239, "    'ja-JP': '端末に保存',")
set(240, "    'de-DE': 'lokal gespeichert',")
set(241, "    'ko-KR': '이 기기에 저장',")
set(242, "  }")
set(253, "  const WORKSPACE_MENTION = /工作区|工作區|[Ww]orkspace|ワークスペース|워크스페이스/ // 第 33 轮改判：18c 的禁词前提（代码里没有工作区层）已随落盘消失")
set(266, "  test('settings.desc 六语点明「工作区 + 已存本机 + 未单独选档」三重限定，且仍零「新建会话」窄化措辞', () => {")
set(270, "      expect(value, `${locale}.settings.desc 未点明第 33 轮起的工作区层`).toMatch(WORKSPACE_MENTION)")
set(272, "      expect(value, `${locale}.settings.desc 缺「已存本机」限定`).toContain(PERSIST_MARK[locale])")
writeFileSync(FILE, lines.join(eol), 'utf8')
console.log('lines', raw.split(/\r?\n/).length, '->', lines.length)
