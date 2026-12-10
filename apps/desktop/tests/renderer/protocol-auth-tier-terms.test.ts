import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { AUTH_TIER_TABLE, type AuthTierDescriptor } from '@/workspace/authTier'

/**
 * 1097 L2-② 的串锁（形制对齐 `locale-auth-tier-terms.test.ts`：不靠人眼，靠读源码）。
 *
 * 协议加字段最容易越界的地方不是字段本身，而是**词表泄漏**：一旦有人图省事把档位名写进
 * `packages/harness-protocol`（或宿主）去当判定输入，档位语义就分裂成两处，注册表不再是唯一事实源。
 * 所以这里钉三条：
 * ① 协议包与宿主侧源码里，注册表的 id / wireTier / 中文标签**一个都不许出现**；
 * ② 新增面只有 `AgentRunParams` 的两枚**可选**字段，且策略值集仍等于既有 `ToolPolicy` 三值（不抬枚举）；
 * ③ 既有三枚字段（`presetId` / `input` / `requestId`）逐字仍在原位——append-only 的可查证据。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const PROTOCOL_DIR = join(ROOT, 'packages/harness-protocol/src')
const HOST_IPC = join(ROOT, 'host/src/main/bindings/ipc/agent-ipc.ts')
const HOST_GATEWAY = join(ROOT, 'host/src/main/harness-agent-host.ts')
const table = AUTH_TIER_TABLE as AuthTierDescriptor[]

function tsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...tsFiles(path))
    else if (entry.name.endsWith('.ts')) out.push(path)
  }
  return out
}

const protocolFiles = tsFiles(PROTOCOL_DIR)
const protocolSource = protocolFiles.map((file) => readFileSync(file, 'utf8')).join('\n')
const indexSource = readFileSync(join(PROTOCOL_DIR, 'index.ts'), 'utf8')
/** zh-CN 母本的档名（词条读源码，测试里不手抄文案） */
const labels = JSON.parse(
  readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/locales/zh-CN/workspace.json'), 'utf8'),
) as { authTier: Record<string, { label?: string }> }

describe('1097 L2-② · 协议包零档位词表', () => {
  test('协议包与宿主接线点里没有任何档位标识或中文档名', () => {
    const needles: string[] = []
    for (const row of table) needles.push(row.id, row.wireTier)
    for (const row of Object.values(labels.authTier)) {
      if (row?.label) needles.push(row.label)
    }
    const scanned = [...protocolFiles, HOST_IPC, HOST_GATEWAY]
    for (const file of scanned) {
      const code = readFileSync(file, 'utf8')
      for (const needle of [...new Set(needles)]) {
        expect(code, `${file.replace(ROOT, '')} 出现了档位词 ${needle}`).not.toContain(needle)
      }
    }
    expect(protocolFiles.length).toBeGreaterThan(3)
  })

  test('载荷字段只增两枚可选面，值集仍等于既有 `ToolPolicy` 三值（不抬闭集枚举）', () => {
    const blocks = indexSource.match(/export interface AgentRunParams \{[\s\S]*?\n\}/g) ?? []
    // 第二次同名声明（declaration merging）：锚位纪律把新增面开在文件末尾，形状仍等价于写在 :341
    expect(blocks).toHaveLength(2)
    const growth = blocks[1] ?? ''
    const toolPolicy = readFileSync(join(PROTOCOL_DIR, 'desktop-ipc.ts'), 'utf8').match(
      /export type ToolPolicy = ([^\n;]+)/,
    )?.[1]
    expect(toolPolicy?.replace(/\s/g, '')).toBe("'allow'|'ask'|'deny'")
    expect(growth.replace(/\s/g, '')).toContain("'allow'|'ask'|'deny'")
    expect(growth).toContain('policyReason?: string')
    expect(growth, '增补面出现必填成员 = 破坏既有调用方').not.toMatch(/^\s{2}\w+:/m)
  })

  test('`AgentRunParams` 既有三枚字段逐字仍在（append-only，没改语义）', () => {
    const first = (indexSource.match(/export interface AgentRunParams \{([\s\S]*?)\n\}/g) ?? [])[0] ?? ''
    for (const line of ['  presetId: string', '  input: Readonly<Record<string, unknown>>', '  requestId: string']) {
      expect(first, `既有字段被改动: ${line}`).toContain(line)
    }
  })
})
