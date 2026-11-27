import qrcode from 'qrcode-generator'

/**
 * 把文本渲染为二维码 SVG 路径（模块坐标 1px，配合同尺寸 viewBox 使用）。
 * 与登录页二维码保持同一套渲染方式（qrcode-generator，纠错级别 M）。
 */
export function qrSvgPath(text: string): { path: string; size: number } {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()

  const size = qr.getModuleCount()
  const segments: string[] = []
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.isDark(row, col)) segments.push(`M${col} ${row}h1v1h-1z`)
    }
  }
  return { path: segments.join(''), size }
}
