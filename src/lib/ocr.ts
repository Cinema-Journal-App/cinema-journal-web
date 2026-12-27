import { visionConfigured } from './vision'
import { parseTicketText, supplementAligned, ticketTextRows, type OcrLine } from './ticketText'
import type { TicketRead } from './ticketDraft'

export const OCR_MODE_STORAGE = 'movie-db-ocr-mode'
export type OcrMode = 'ai' | 'local'

export function getOcrMode(): OcrMode {
  const saved = localStorage.getItem(OCR_MODE_STORAGE)
  if (saved === 'ai' || saved === 'local') return saved
  return visionConfigured() ? 'ai' : 'local'
}

export { parseTicketText } from './ticketText'

interface OcrBlock {
  paragraphs?: { lines?: { text: string; bbox: OcrLine['bbox'] }[] }[]
}

/**
 * OCR 资源的绝对根路径（以 / 结尾）。
 * 依页面地址解析，避免 worker 把相对路径当作自己的脚本目录。
 */
const ASSET_ROOT = typeof document !== 'undefined' ? new URL(import.meta.env.BASE_URL, document.baseURI).href : '/'

const OCR_TIMEOUT = 180_000

/** 本地 OCR：在浏览器内识别图片文字，再按票面规则解析字段 */
export async function ocrExtract(
  image: HTMLCanvasElement,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
  regions: string[] = []
): Promise<TicketRead> {
  const { createWorker } = await import('tesseract.js')
  signal?.throwIfAborted()
  // 减少大字号造成的错分行，保留长截图的纵向分辨率。
  let input = image
  if (image.width > 940) {
    input = document.createElement('canvas')
    input.width = 940
    input.height = image.height * 940 / image.width
    const ctx = input.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, input.width, input.height)
  }
  const upright = straighten(input)
  const passes = upright === input ? 1 : 2
  let pass = 0
  // worker 脚本 / WASM 核心 / 语言包全部自托管（public/tess、public/tessdata），不依赖 CDN
  const worker = await withTimeout(
    createWorker(['chi_sim', 'eng'], 1, {
      workerPath: `${ASSET_ROOT}tess/worker.min.js`,
      corePath: `${ASSET_ROOT}tess/core`,
      langPath: `${ASSET_ROOT}tessdata`,
      gzip: false,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') onProgress?.(Math.round((pass + m.progress) * 100 / passes))
      },
    }),
    'OCR 引擎加载超时，首次使用需下载约 10 MB 识别资源，请检查网络后重试'
  )
  if (signal?.aborted) { await worker.terminate(); signal.throwIfAborted() }
  const stop = () => { void worker.terminate() }
  signal?.addEventListener('abort', stop)
  async function recognize(canvas: HTMLCanvasElement) {
    const { data } = await withTimeout(
      worker.recognize(canvas, {}, { text: true, blocks: true }),
      '识别超时，请换一张更小的截图重试'
    )
    const lines: OcrLine[] = ((data.blocks ?? []) as OcrBlock[])
      .flatMap(b => b.paragraphs ?? [])
      .flatMap(p => p.lines ?? [])
      .map(l => ({ text: l.text.trim(), bbox: l.bbox }))
      .filter(l => l.text.length > 0)
    return { lines, text: ticketTextRows(lines) || data.text }
  }
  try {
    const original = await recognize(input)
    if (upright !== input) {
      pass++
      signal?.throwIfAborted()
      const aligned = await recognize(upright).catch(error => {
        if (signal?.aborted || !original.text.trim()) throw error
      })
      if (aligned?.text.trim()) {
        return supplementAligned(parseTicketText(aligned.text, aligned.lines, regions), original.text)
      }
    }
    return parseTicketText(original.text, original.lines, regions)
  } finally {
    signal?.removeEventListener('abort', stop)
    if (!signal?.aborted) await worker.terminate()
  }
}

/** 在缩略图上找文字上下边缘最集中的角度，再旋转识别副本。 */
function straighten(input: HTMLCanvasElement) {
  const small = document.createElement('canvas')
  const scale = Math.min(1, 600 / Math.max(input.width, input.height))
  const width = small.width = Math.round(input.width * scale)
  const height = small.height = Math.round(input.height * scale)
  const ctx = small.getContext('2d')!
  ctx.drawImage(input, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  const edges: number[] = []
  for (let y = 1; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4 + 1
      if (Math.abs(pixels[i] - pixels[i - 4 * width]) > 60) edges.push(x, y)
    }
  }
  const rows = new Uint16Array(width + height + 2)
  let angle = 0, best = 0
  function measure(degrees: number) {
    const slope = Math.tan(degrees * Math.PI / 180)
    rows.fill(0)
    let pairs = 0
    for (let i = 0; i < edges.length; i += 2) {
      const row = Math.round(edges[i + 1] - slope * edges[i] + width / 2)
      pairs += rows[row]++
    }
    if (pairs > best) { best = pairs; angle = degrees }
  }
  measure(0)
  for (let d = 1; d <= 24; d++) { measure(d); measure(-d) }
  if (Math.abs(angle) < 3) return input
  const coarse = angle
  for (let i = -4; i <= 4; i++) measure(coarse + i / 5)

  const radians = -angle * Math.PI / 180
  const c = Math.cos(radians), s = Math.abs(Math.sin(radians))
  const result = document.createElement('canvas')
  result.width = Math.ceil(input.width * c + input.height * s)
  result.height = Math.ceil(input.height * c + input.width * s)
  const out = result.getContext('2d')!
  out.fillStyle = 'white'
  out.fillRect(0, 0, result.width, result.height)
  out.translate(result.width / 2, result.height / 2)
  out.rotate(radians)
  out.imageSmoothingQuality = 'high'
  out.drawImage(input, -input.width / 2, -input.height / 2)
  return result
}

function withTimeout<T>(p: Promise<T>, msg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg)), OCR_TIMEOUT)
    p.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}
