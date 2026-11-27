import { comfyEndpointValue } from './config'

export interface ComfyImageRef {
  filename: string
  subfolder?: string
  type?: string
}

/** ComfyUI 产物的只读预览地址；生成执行已迁到 skills.invoke。 */
export function comfyViewUrl(image: ComfyImageRef): string {
  const params = new URLSearchParams({
    filename: image.filename,
    subfolder: image.subfolder ?? '',
    type: image.type ?? 'output',
    endpoint: comfyEndpointValue(),
  })
  return `sf-media://comfy/view?${params.toString()}`
}
