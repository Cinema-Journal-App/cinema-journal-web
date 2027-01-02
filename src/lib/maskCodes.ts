import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url'

prepareZXingModule({ overrides: { locateFile: () => wasm } })

export function readImageBarcodes(imageData: ImageData) {
  return readBarcodes(imageData)
}

export async function maskTicketCodes(ctx: CanvasRenderingContext2D, cloud: boolean) {
  const { width, height } = ctx.canvas
  const codes = await readBarcodes(ctx.getImageData(0, 0, width, height))
  ctx.fillStyle = cloud ? '#000' : '#fff'
  for (const { position } of codes) {
    const points = [position.topLeft, position.topRight, position.bottomLeft, position.bottomRight]
    const xs = points.map(p => p.x)
    const ys = points.map(p => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const w = Math.max(...xs) - left
    const h = Math.max(...ys) - top
    const pad = cloud ? Math.ceil(Math.max(w, h) * 0.08) : 6
    ctx.fillRect(left - pad, top - pad, w + 2 * pad, h + 2 * pad)
  }
}
