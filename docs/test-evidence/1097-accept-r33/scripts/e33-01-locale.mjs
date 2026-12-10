// 1097 第 33 轮 · 六语 authTier 落盘口径改写（行号不动，只换文案；键集零增删）
// 落点：workspace.json 的 493 / 519 / 520 / 522 四行 × 六语。用法：node e33-01-locale.mjs [--apply]
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const LOCALES = resolve(HERE, '../../../../apps/desktop/src/renderer/src/locales')
const APPLY = process.argv.includes('--apply')

// 键：k = 行号，值 = 新串（缩进与 JSON 形状由脚本按原行的键名重写）
const NEXT = {
  'zh-CN': {
    493: '本次选择已存本机，刷新与重启后仍生效；登出或换账号即回收',
    519: '本工作区内未单独选档的会话采用的档位（存本机）',
    520: '按工作区存本机（重启仍生效）',
    522: '来源：本机已存偏好（未配置时取内置默认，恢复键置灰）',
  },
  'zh-TW': {
    493: '本次選擇已存本機，重新整理與重新啟動後仍生效；登出或換帳號即回收',
    519: '本工作區內未單獨選層級的工作階段採用的層級（存本機）',
    520: '依工作區存本機（重新啟動仍生效）',
    522: '來源：本機已存偏好（未設定時取內建預設，復原鈕置灰）',
  },
  'en-US': {
    493: 'Saved on this machine — it survives reloads and restarts; signing out or switching accounts revokes it',
    519: 'The tier this workspace applies to any session without its own pick (saved locally)',
    520: 'Saved per workspace on this machine (survives restarts)',
    522: 'Source: this machine’s saved preference (falls back to the built-in default; reset disabled)',
  },
  'ja-JP': {
    493: 'この端末に保存されました。再読み込み・再起動後も有効で、ログアウトやアカウント切替で回収されます',
    519: 'このワークスペースで段階を個別に選んでいないセッションが使う段階（端末に保存）',
    520: 'ワークスペース単位で端末に保存（再起動後も有効）',
    522: '取得元：端末に保存した設定（未設定時は組み込み既定、リセットボタンは無効）',
  },
  'ko-KR': {
    493: '이 기기에 저장되었습니다. 새로 고침과 재시작 후에도 유지되며, 로그아웃이나 계정 전환 시 회수됩니다',
    519: '이 워크스페이스에서 단계를 따로 고르지 않은 세션이 사용하는 단계(이 기기에 저장)',
    520: '워크스페이스별로 이 기기에 저장(재시작 후에도 유지)',
    522: '출처: 이 기기에 저장한 설정(미설정 시 내장 기본값, 복원 버튼 비활성)',
  },
  'de-DE': {
    493: 'Auf diesem Gerät gespeichert – übersteigt Neuladen und Neustart; Abmelden oder Konto wechseln entzieht sie',
    519: 'Stufe, die in diesem Workspace jede Sitzung ohne eigene Wahl nutzt (lokal gespeichert)',
    520: 'Pro Workspace auf diesem Gerät gespeichert (übersteigt Neustarts)',
    522: 'Quelle: lokal gespeicherte Einstellung auf diesem Gerät (ohne Einstellung gilt der eingebaute Standard, Zurücksetzen deaktiviert)',
  },
}

const report = []
for (const [locale, rows] of Object.entries(NEXT)) {
  const file = join(LOCALES, locale, 'workspace.json')
  const raw = readFileSync(file, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split(/\r?\n/)
  for (const [lineNo, text] of Object.entries(rows)) {
    const idx = Number(lineNo) - 1
    const before = lines[idx]
    const keyMatch = before.match(/^(\s*)"([^"]+)":\s*"(?:[^"\\]|\\.)*"(,?)\s*$/)
    if (!keyMatch) {
      report.push(`${locale}:${lineNo} 形状不匹配 ⇒ 跳过：${before.slice(0, 60)}`)
      continue
    }
    const [, indent, key, comma] = keyMatch
    lines[idx] = `${indent}"${key}": ${JSON.stringify(text)}${comma}`
    report.push(`${locale}:${lineNo} ${key} -> ${text.slice(0, 42)}`)
  }
  if (APPLY) writeFileSync(file, lines.join(eol), 'utf8')
}
console.log(report.join('\n'))
console.log(APPLY ? 'APPLIED' : 'DRY（未落盘）')
