import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { normalizeAgentSkillArguments } from '@host/main/harness-agent-host'

/**
 * 1078 / D-03：智能体技能步骤只携带最小参数；宿主按技能类型归一。
 * - t2i/edit 接受 count 与 ratio；
 * - archive 固定三阶段（拒绝 count/ratio）；
 * - custom 的生成参数走 params（拒绝 count/ratio）。
 */
describe('智能体技能调用参数归一', () => {
  const reference = { name: 'ref.png', mimeType: 'image/png', dataBase64: 'AA==' }

  it('t2i/edit 保留 count 与 ratio', () => {
    for (const skillId of ['t2i', 'edit']) {
      const normalized = normalizeAgentSkillArguments({
        skillId,
        prompt: 'portrait',
        negativePrompt: 'lowres',
        count: 1,
        ratio: '3:4',
        reference,
      })
      expect(normalized).toMatchObject({ skillId, count: 1, ratio: '3:4', prompt: 'portrait', negativePrompt: 'lowres' })
      expect(normalized.reference?.name).toBe('ref.png')
    }
  })

  it('archive 剥离 count/ratio 与参考图，保留 prompt 与负向提示词', () => {
    const normalized = normalizeAgentSkillArguments({
      skillId: 'archive',
      prompt: 'character sheet',
      negativePrompt: 'blur',
      count: 1,
      ratio: '9:16',
      reference,
    })
    expect(normalized).not.toHaveProperty('count')
    expect(normalized).not.toHaveProperty('ratio')
    expect(normalized).not.toHaveProperty('reference')
    expect(normalized).toEqual({
      skillId: 'archive',
      prompt: 'character sheet',
      negativePrompt: 'blur',
    })
  })

  it('custom/未知技能剥离生成参数，只保留最小调用面', () => {
    const normalized = normalizeAgentSkillArguments({
      skillId: 'custom-1',
      prompt: 'custom workflow',
      negativePrompt: 'blur',
      count: 1,
      ratio: '1:1',
      reference,
    })
    expect(normalized).not.toHaveProperty('count')
    expect(normalized).not.toHaveProperty('ratio')
    expect(normalized).toEqual({
      skillId: 'custom-1',
      prompt: 'custom workflow',
      negativePrompt: 'blur',
      reference,
    })
  })
})
