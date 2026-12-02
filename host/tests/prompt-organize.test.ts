import { describe, expect, test } from 'vitest'
import {
  LlmError,
  type LlmRequest,
  type LlmResult,
  type LlmService,
} from '@spaceforge/harness-llm'
import {
  cleanOrganizedPrompt,
  mergeNegativeTerms,
  organizePrompt,
  parseOrganizePayload,
  projectPromptIntent,
  splitPromptTerms,
} from '../src/main/prompt-organize'

function fakeLlm(handler: (request: LlmRequest) => Promise<LlmResult>) {
  const calls: LlmRequest[] = []
  const service: LlmService = {
    configured: true,
    model: 'deepseek-chat',
    complete: (request) => {
      calls.push(request)
      return handler(request)
    },
    testConnection: async () => ({ ok: true, latencyMs: 1, model: 'deepseek-chat' }),
  }
  return { service, calls }
}

const payload = {
  intent: {
    subject: '银发少女',
    appearance: '汉服',
    scene: '庭院',
    composition: '全身构图',
    lighting: '逆光',
    style: '国风插画',
    quality: '高细节',
  },
  positive: '银发少女, 汉服, 庭院逆光, 全身构图, 国风插画, 高细节',
  negative: '低质量, 模糊, 多余手指',
}

describe('1080 提示词整理输出清洗', () => {
  test('折叠换行与首尾空白', () => {
    expect(cleanOrganizedPrompt('  银发少女\n\n汉服\r\n庭院  ')).toBe('银发少女 汉服 庭院')
  })

  test('剥掉一层包裹引号或反引号', () => {
    expect(cleanOrganizedPrompt('"silver hair girl"')).toBe('silver hair girl')
    expect(cleanOrganizedPrompt('\u201c银发少女\u201d')).toBe('银发少女')
    expect(cleanOrganizedPrompt('`prompt text`')).toBe('prompt text')
  })

  test('不剥未成对或句中引号', () => {
    expect(cleanOrganizedPrompt('"开头引号')).toBe('"开头引号')
    expect(cleanOrganizedPrompt('描述 "特写" 构图')).toBe('描述 "特写" 构图')
  })

  test('空引号对整理为空文本，交由 invalid_response 拒绝', () => {
    expect(cleanOrganizedPrompt('""')).toBe('')
  })
})

describe('2026-12-02 意图分析与正/反向结构化输出', () => {
  test('解析标准 JSON：保留意图字段、正向与反向', () => {
    const parsed = parseOrganizePayload(JSON.stringify(payload))
    expect(parsed.prompt).toBe(payload.positive)
    expect(parsed.negative).toBe(payload.negative)
    expect(parsed.intent).toEqual(payload.intent)
  })

  test('允许 ```json 代码块包裹', () => {
    const parsed = parseOrganizePayload('```json\n' + JSON.stringify(payload) + '\n```')
    expect(parsed.prompt).toBe(payload.positive)
    expect(parsed.intent?.subject).toBe('银发少女')
  })

  test('允许 JSON 前后夹杂解释文字', () => {
    const parsed = parseOrganizePayload(`分析如下：\n${JSON.stringify(payload)}\n以上。`)
    expect(parsed.prompt).toBe(payload.positive)
    expect(parsed.negative).toBe(payload.negative)
  })

  test('容忍模型输出里的尾逗号', () => {
    const parsed = parseOrganizePayload(
      '{"intent":{"subject":"银发少女",},"positive":"p","negative":"n",}',
    )
    expect(parsed.prompt).toBe('p')
    expect(parsed.negative).toBe('n')
    expect(parsed.intent?.subject).toBe('银发少女')
  })

  test('兼容旧模型只返回正向提示词纯文本', () => {
    const parsed = parseOrganizePayload('  银发少女，汉服，庭院逆光  ')
    expect(parsed).toEqual({ prompt: '银发少女，汉服，庭院逆光', negative: '' })
  })

  test('形似 JSON 但解析失败按 invalid_response 拒绝，避免把 JSON 当提示词', () => {
    expect(() => parseOrganizePayload('{"positive": "银发少女",')).toThrowError(LlmError)
    try {
      parseOrganizePayload('{"positive": "银发少女",')
    } catch (error) {
      expect((error as LlmError).code).toBe('invalid_response')
    }
  })

  test('JSON 缺少正向提示词按 invalid_response 拒绝', () => {
    expect(() => parseOrganizePayload('{"negative":"低质量"}')).toThrowError(LlmError)
  })

  test('意图字段支持数组并折叠为单段，未知字段丢弃', () => {
    expect(
      projectPromptIntent({
        subject: ['银发少女', '红色眼瞳'],
        unknown: '忽略',
        scene: '   ',
      }),
    ).toEqual({ subject: '银发少女，红色眼瞳' })
    expect(projectPromptIntent(null)).toBeUndefined()
    expect(projectPromptIntent({})).toBeUndefined()
  })

  test('intent 为空对象时回落到 analysis', () => {
    const parsed = parseOrganizePayload(
      JSON.stringify({ intent: {}, analysis: { subject: '银发少女' }, positive: 'p' }),
    )
    expect(parsed.intent).toEqual({ subject: '银发少女' })
  })
})

describe('2026-12-02 反向提示词合并', () => {
  test('按顶层逗号切分并保留括号内的采样权重', () => {
    expect(splitPromptTerms('(bad hands:1.2), low quality，模糊')).toEqual([
      '(bad hands:1.2)',
      'low quality',
      '模糊',
    ])
    expect(splitPromptTerms('(a,b), [c,d]')).toEqual(['(a,b)', '[c,d]'])
  })

  test('输入框已有负向在前，模型补全项在后，大小写不敏感去重', () => {
    expect(mergeNegativeTerms('Low Quality, 模糊', '模糊, blurry')).toBe('Low Quality，模糊，blurry')
  })

  test('一侧为空时原样返回另一侧', () => {
    expect(mergeNegativeTerms('', '低质量, 模糊')).toBe('低质量，模糊')
    expect(mergeNegativeTerms('低质量', '')).toBe('低质量')
    expect(mergeNegativeTerms('', '')).toBe('')
  })
})

describe('1080 提示词整理调用', () => {
  const input = { text: '  画一个银发少女，汉服，庭院逆光  ', mode: 't2i' as const }

  test('组装系统提示与用户文本，返回意图、正/反向提示词与模型名', async () => {
    const { service, calls } = fakeLlm(async () => ({
      text: JSON.stringify(payload),
      model: 'deepseek-chat',
      usage: { promptTokens: 120, completionTokens: 80 },
    }))
    const result = await organizePrompt(service, input)
    expect(result).toEqual({
      prompt: payload.positive,
      negative: '低质量，模糊，多余手指',
      intent: payload.intent,
      model: 'deepseek-chat',
      usage: { promptTokens: 120, completionTokens: 80 },
    })
    expect(calls).toHaveLength(1)
    const [system, user] = calls[0]!.messages
    expect(system?.role).toBe('system')
    expect(system?.content).toContain('提示词策划器')
    expect(system?.content).toContain('深度理解用户意图')
    expect(system?.content).toContain('"positive"')
    expect(user).toEqual({
      role: 'user',
      content:
        '当前工作流：文生图（单段）。正向提示词写入正向编码开关，反向提示词追加到负向编码器；不要输出参数名或节点名。\n\n用户创作要求：\n画一个银发少女，汉服，庭院逆光',
    })
    expect(calls[0]!.temperature).toBe(0.35)
    expect(calls[0]!.maxTokens).toBe(1600)
  })

  test('输入框已有反向提示词随请求发送并与模型结果合并', async () => {
    const { service, calls } = fakeLlm(async () => ({
      text: JSON.stringify({ ...payload, negative: '模糊, 低质量' }),
      model: 'm',
    }))
    const result = await organizePrompt(service, {
      text: '银发少女',
      mode: 't2i',
      negative: '畸形手',
    })
    expect(calls[0]!.messages[1]!.content).toContain('用户已填写的反向提示词：畸形手')
    expect(result.negative).toBe('畸形手，模糊，低质量')
  })

  test('参考图编辑带上编辑口径提示', async () => {
    const { service, calls } = fakeLlm(async () => ({
      text: JSON.stringify(payload),
      model: 'm',
    }))
    await organizePrompt(service, { text: '把外套改成皮衣', mode: 'edit' })
    expect(calls[0]!.messages[1]!.content).toContain('参考图编辑')
    expect(calls[0]!.messages[1]!.content).toContain('把外套改成皮衣')
  })

  test('角色档案带上三段一致性口径', async () => {
    const { service, calls } = fakeLlm(async () => ({
      text: JSON.stringify(payload),
      model: 'm',
    }))
    await organizePrompt(service, { text: '青霞仙子', mode: 'archive' })
    expect(calls[0]!.messages[1]!.content).toContain('角色档案')
    expect(calls[0]!.messages[1]!.content).toContain('保持角色一致性')
  })

  test('旧模型纯文本输出仍可直接使用', async () => {
    const { service } = fakeLlm(async () => ({ text: '银发少女, 汉服, 庭院逆光', model: 'm' }))
    const result = await organizePrompt(service, input)
    expect(result).toEqual({ prompt: '银发少女, 汉服, 庭院逆光', model: 'm' })
  })

  test('模型返回空文本按 invalid_response 失败', async () => {
    const { service } = fakeLlm(async () => ({ text: '  \n  ', model: 'm' }))
    await expect(organizePrompt(service, input)).rejects.toMatchObject({
      name: 'LlmError',
      code: 'invalid_response',
    })
  })

  test('服务端 LlmError（如未配置）原样透传', async () => {
    const { service } = fakeLlm(async () => {
      throw new LlmError('not_configured', '模型未配置')
    })
    try {
      await organizePrompt(service, input)
      expect.unreachable('应当抛出 LlmError')
    } catch (error) {
      expect(error).toBeInstanceOf(LlmError)
      expect((error as LlmError).code).toBe('not_configured')
    }
  })

  test('空输入、超长输入、超长反向在调用模型前拒绝', async () => {
    const { service, calls } = fakeLlm(async () => ({ text: 'p', model: 'm' }))
    await expect(organizePrompt(service, { text: '   ', mode: 't2i' })).rejects.toThrow('1–100000')
    await expect(organizePrompt(service, { text: 'x'.repeat(100_001), mode: 't2i' })).rejects.toThrow(
      '1–100000',
    )
    await expect(
      organizePrompt(service, { text: 'ok', mode: 't2i', negative: 'x'.repeat(100_001) }),
    ).rejects.toThrow('negative')
    expect(calls).toHaveLength(0)
  })

  test('透传中止信号', async () => {
    const controller = new AbortController()
    const { service, calls } = fakeLlm(async () => ({ text: 'p', model: 'm' }))
    await organizePrompt(service, input, controller.signal)
    expect(calls[0]!.signal).toBe(controller.signal)
  })
})
