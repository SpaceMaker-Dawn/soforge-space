import type { RatioOption, SkillGenerationDefaults, SkillId } from '@soforge/harness-domain'

/** 归一化用户填写的 ComfyUI 地址；空串表示恢复默认，非法地址返回 null。
 * 核心不依赖 DOM/Node 的 URL 实现，这里只接受 http(s) 的 origin + path。 */
export const DEFAULT_COMFY_ENDPOINT = 'http://127.0.0.1:8188'

export function normalizeComfyEndpoint(input: string): string | null {
  const value = input.trim()
  if (!value) return ''
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `http://${value}`
  const match = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)$/i.exec(withScheme)
  if (!match) return null
  const scheme = match[1]!.toLowerCase()
  let authority = match[2]!
  if (!authority || authority.includes('@')) return null
  if (scheme === 'http' && authority.endsWith(':80')) authority = authority.slice(0, -3)
  if (scheme === 'https' && authority.endsWith(':443')) authority = authority.slice(0, -4)
  if (!/^(\[[0-9a-f:]+\]|[a-z\d.-]+)(:\d+)?$/i.test(authority)) return null
  return `${scheme}://${authority}${match[3] ?? ''}`.replace(/\/+$/, '')
}

export function resolveComfyEndpoint(custom: string, fallback: string): string {
  return custom || fallback
}

// 对齐 ComfyUI ResolutionSelector（comfy_extras/nodes_resolution.py）：1 MP = 1024 × 1024，像素按 8 取整。
/** 比例 + 百万像素 → 实际像素；与 ResolutionSelector 同算法，供默认值与展示复用。 */
export function resolutionSize(ratio: string, megapixels = 1, multiple = 8) {
  const [width, height] = ratio.split(':').map(Number)
  const unit = width || 1
  const base = height || 1
  const scale = Math.sqrt((megapixels * 1024 * 1024) / (unit * base))
  const snap = (value: number) => Math.max(multiple, Math.round((value * scale) / multiple) * multiple)
  return { width: snap(unit), height: snap(base) }
}

function aspectResolution(ratio: string, megapixels = 1, multiple = 8) {
  const { width, height } = resolutionSize(ratio, megapixels, multiple)
  return `${width} × ${height}`
}

// 顺序与取字来自本地 ComfyUI 的 ResolutionSelector 下拉：不可增删或改写。
export const ratioOptions: RatioOption[] = [
  { ratio: '1:1', aspect: '1:1 (Square)', css: '1 / 1', res: aspectResolution('1:1') },
  { ratio: '2:3', aspect: '2:3 (Portrait Photo)', css: '2 / 3', res: aspectResolution('2:3') },
  { ratio: '3:2', aspect: '3:2 (Photo)', css: '3 / 2', res: aspectResolution('3:2') },
  { ratio: '3:4', aspect: '3:4 (Portrait Standard)', css: '3 / 4', res: aspectResolution('3:4') },
  { ratio: '4:3', aspect: '4:3 (Standard)', css: '4 / 3', res: aspectResolution('4:3') },
  { ratio: '9:16', aspect: '9:16 (Portrait Widescreen)', css: '9 / 16', res: aspectResolution('9:16') },
  { ratio: '16:9', aspect: '16:9 (Widescreen)', css: '16 / 9', res: aspectResolution('16:9') },
  { ratio: '21:9', aspect: '21:9 (Ultrawide)', css: '21 / 9', res: aspectResolution('21:9') },
]

export const archiveImageRatios = ['9 / 16', '16 / 9', '16 / 9']

export const workspaceModes: SkillGenerationDefaults[] = [
  {
    id: 't2i',
    index: '01',
    icon: 'i-image',
    defaultRatio: '3:4',
    defaultCount: 4,
    defaultSteps: '50',
    defaultCfg: '5',
  },
  {
    id: 'edit',
    index: '02',
    icon: 'i-ws-paperclip',
    defaultRatio: '16:9',
    defaultCount: 4,
    defaultSteps: '40',
    defaultCfg: '4',
  },
  {
    id: 'archive',
    index: '03',
    icon: 'i-layers',
    defaultRatio: '9:16',
    defaultCount: 3,
    defaultSteps: '40',
    defaultCfg: '5',
  },
]

export function skillDefaultsOf(mode: SkillId): SkillGenerationDefaults {
  return workspaceModes.find((item) => item.id === mode) ?? workspaceModes[0]!
}

export function ratioOptionOf(ratio: string): RatioOption {
  return ratioOptions.find((item) => item.ratio === ratio) ?? ratioOptions[0]!
}
