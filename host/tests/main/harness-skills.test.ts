import { describe, expect, it } from 'vitest'
import { BuiltinSkillSource, CustomSkillSource, HarnessSkillCatalog } from '@spaceforge/harness-runtime'
import { HarnessToolError, type HarnessErrorCode } from '@spaceforge/harness-runtime'
import type { CustomSkillRecord, SkillConfig } from '@desktop/shared/workspace'

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1xkAAAAASUVORK5CYII='

function skillRow(skillId: string, patch: Partial<SkillConfig> = {}): SkillConfig {
  return {
    skillId,
    enabled: true,
    prompt: '',
    negativePrompt: '',
    updatedAt: 1,
    ...patch,
  }
}

function customSkill(patch: Partial<CustomSkillRecord> = {}): CustomSkillRecord {
  return {
    skillId: 'custom-portrait',
    name: '自定义立绘',
    description: '生成自定义立绘',
    icon: 'i-image',
    enabled: true,
    workflow: {},
    analysis: {
      nodeCount: 0,
      outputNodes: [],
      samplerNodes: [],
      slots: [],
      params: [
        { id: 'batch', nodeId: '1', inputKey: 'batch_size', kind: 'number', label: '数量', group: '采样', value: 2 },
        { id: 'detail', nodeId: '2', inputKey: 'detail', kind: 'text', label: '细节', group: '采样', value: '' },
      ],
      primaryPositiveSlotId: null,
      primaryNegativeSlotId: null,
      imageInputId: null,
      importedFileName: 'custom.json',
      importedAt: 1,
    },
    slotDefaults: {},
    paramDefaults: {},
    createdAt: 1,
    updatedAt: 1,
    ...patch,
  }
}

function setup(rows: SkillConfig[] = [], customs: CustomSkillRecord[] = []) {
  let userId: string | null = 'user-1'
  let access = true
  const db = {
    listSkills(ownerId: string) {
      if (ownerId !== userId) throw new Error('wrong owner')
      return rows
    },
    listCustomSkills(ownerId: string) {
      if (ownerId !== userId) throw new Error('wrong owner')
      return customs
    },
  }
  const catalog = new HarnessSkillCatalog({
    currentUserId: () => userId,
    requireAccess(ownerId) {
      if (!access || ownerId !== userId) throw new Error('access denied')
      return { userId: ownerId }
    },
  })
  catalog.registerSource(new BuiltinSkillSource(db))
  catalog.registerSource(new CustomSkillSource(db))
  return {
    catalog,
    setUser(value: string | null) { userId = value },
    setAccess(value: boolean) { access = value },
  }
}

function expectCode(operation: () => unknown, code: HarnessErrorCode): void {
  try {
    operation()
    throw new Error('Expected operation to fail')
  } catch (error) {
    expect(error).toBeInstanceOf(HarnessToolError)
    expect((error as HarnessToolError).code).toBe(code)
  }
}

describe('HarnessSkillCatalog', () => {
  it('lists only enabled built-in and custom skills for the current account', () => {
    const enabled = customSkill()
    const disabled = customSkill({ skillId: 'custom-disabled', enabled: false })
    const { catalog } = setup([
      skillRow('t2i'),
      skillRow('edit', { enabled: false }),
      skillRow('archive'),
    ], [enabled, disabled])

    expect(catalog.listSkills().map((skill) => skill.skillId)).toEqual(['t2i', 'archive', 'custom-portrait'])
    expect(catalog.listSkills()[2]).toMatchObject({
      kind: 'custom',
      name: '自定义立绘',
      acceptsReference: false,
      parameters: [
        { id: 'batch', kind: 'number' },
        { id: 'detail', kind: 'text' },
      ],
    })
  })

  it('merges saved generation defaults with per-call overrides', () => {
    const { catalog } = setup([skillRow('t2i', {
      negativePrompt: 'saved negative',
      generation: { steps: 42, cfg: 6, seed: 9, width: 1024, height: 1024, sampler: 'dpmpp_2m' },
    })])
    const plan = catalog.prepare({
      skillId: 't2i',
      prompt: '  a hero  ',
      count: 2,
      ratio: '2:3',
      steps: 20,
    })

    expect(plan.request).toMatchObject({
      mode: 't2i',
      prompt: 'a hero',
      negative: 'saved negative',
      count: 2,
      ratio: { ratio: '2:3' },
      seed: '9',
      steps: '20',
      cfg: '6',
      skillConfig: { width: 1024, height: 1024, sampler: 'dpmpp_2m' },
    })
  })

  it('keeps archive count fixed and applies saved stage sampling', () => {
    const { catalog } = setup([skillRow('archive', {
      archive: {
        main: { steps: 22, cfg: 6, seed: 7 },
        turnaround: { steps: 18, cfg: 4, width: 1024, height: 768 },
        breakdown: { positive: 'sheet', negative: 'extra' },
      },
    })])
    const plan = catalog.prepare({ skillId: 'archive', prompt: 'hero', cfg: 5 })

    expect(plan.request.count).toBe(3)
    expect(plan.request.seed).toBe('7')
    expect(plan.request.stageSampling).toMatchObject({
      main: { steps: 22, cfg: 5 },
      turnaround: { steps: 18, cfg: 4, width: 1024, height: 768 },
      breakdown: { steps: 40, cfg: 4 },
    })
    expect(plan.request.stagePrompts?.breakdown).toEqual({ positive: 'sheet', negative: 'extra' })
    expectCode(() => catalog.prepare({ skillId: 'archive', prompt: 'hero', count: 2 }), 'invalid_arguments')
    expectCode(() => catalog.prepare({ skillId: 'archive', prompt: 'hero', ratio: '1:1' }), 'invalid_arguments')
  })

  it('requires and decodes a valid reference for edit', () => {
    const { catalog } = setup([skillRow('edit')])
    expectCode(() => catalog.prepare({ skillId: 'edit', prompt: 'repaint' }), 'invalid_arguments')
    expectCode(() => catalog.prepare({
      skillId: 'edit',
      prompt: 'repaint',
      reference: { name: 'fake.png', mimeType: 'image/png', dataBase64: 'bm90IGFuIGltYWdl' },
    }), 'invalid_arguments')

    const plan = catalog.prepare({
      skillId: 'edit',
      prompt: 'repaint',
      reference: { name: 'reference.png', mimeType: 'image/png', dataBase64: PNG_BASE64 },
    })
    expect(plan.references?.[0]?.bytes).toBeGreaterThan(0)
    expect(plan.references?.[0]?.source.type).toBe('image/png')
  })

  it('decodes up to four references for edit and rejects more', () => {
    const { catalog } = setup([skillRow('edit')])
    const references = ['one.png', 'two.png', 'three.png', 'four.png'].map((name) => ({
      name,
      mimeType: 'image/png',
      dataBase64: PNG_BASE64,
    }))
    const plan = catalog.prepare({
      skillId: 'edit',
      prompt: 'compose references',
      references,
    })
    expect(plan.references?.map((reference) => reference.source.name)).toEqual([
      'one.png', 'two.png', 'three.png', 'four.png',
    ])
    expectCode(() => catalog.prepare({
      skillId: 'edit',
      prompt: 'too many',
      references: [...references, { ...references[0]!, name: 'five.png' }],
    }), 'invalid_arguments')
    expectCode(() => catalog.prepare({
      skillId: 'edit',
      prompt: 'ambiguous',
      reference: references[0],
      references: [references[1]!],
    }), 'invalid_arguments')
  })

  it.each([
    { label: 'PNG', mimeType: 'image/png', extension: 'png', bytes: Buffer.from(PNG_BASE64, 'base64') },
    { label: 'JPEG', mimeType: 'image/jpeg', extension: 'jpg', bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]) },
    { label: 'WebP', mimeType: 'image/webp', extension: 'webp', bytes: Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ') },
  ])('accepts a valid $label reference and preserves its bytes', ({ mimeType, extension, bytes }) => {
    const { catalog } = setup([skillRow('edit')])
    const plan = catalog.prepare({
      skillId: 'edit',
      prompt: 'repaint',
      reference: { name: `reference.${extension}`, mimeType, dataBase64: bytes.toString('base64') },
    })

    expect(plan.references?.[0]?.bytes).toBe(bytes.byteLength)
    expect(plan.references?.[0]?.source.type).toBe(mimeType)
  })

  it('rejects mismatched reference signatures and images over 50 MB', () => {
    const { catalog } = setup([skillRow('edit')])
    expectCode(() => catalog.prepare({
      skillId: 'edit',
      prompt: 'repaint',
      reference: { name: 'fake.jpg', mimeType: 'image/jpeg', dataBase64: PNG_BASE64 },
    }), 'invalid_arguments')
    expectCode(() => catalog.prepare({
      skillId: 'edit',
      prompt: 'repaint',
      reference: {
        name: 'large.png',
        mimeType: 'image/png',
        dataBase64: Buffer.alloc(50 * 1024 * 1024 + 1).toString('base64'),
      },
    }), 'invalid_arguments')
  })

  it('rejects disabled skills, unknown custom parameters and unsupported custom fields', () => {
    const { catalog } = setup([skillRow('t2i', { enabled: false })], [customSkill()])
    expectCode(() => catalog.prepare({ skillId: 't2i', prompt: 'x' }), 'skill_disabled')
    expectCode(() => catalog.prepare({ skillId: 'custom-portrait', prompt: 'x', params: { missing: 1 } }), 'invalid_arguments')
    expectCode(() => catalog.prepare({ skillId: 'custom-portrait', prompt: 'x', count: 2 }), 'invalid_arguments')

    const plan = catalog.prepare({
      skillId: 'custom-portrait',
      prompt: 'x',
      params: { batch: 3, detail: 'fine' },
    })
    expect(plan.request.customParams).toEqual({ batch: 3, detail: 'fine' })
    expect(plan.request.count).toBe(3)
  })

  it('maps missing sessions and license failures to stable business errors', () => {
    const { catalog, setUser, setAccess } = setup()
    setUser(null)
    expectCode(() => catalog.listSkills(), 'not_authenticated')
    setUser('user-1')
    setAccess(false)
    expectCode(() => catalog.listSkills(), 'access_denied')
  })
})
