import type { ReadResult } from 'zxing-wasm/reader'
import type { MovieRecord } from '@/types/movie'
import { upcomingLabel } from './library'

export interface PickupBox {
  left: number
  top: number
  right: number
  bottom: number
  twoD: boolean
  displayText?: string
}

export interface PickupReady {
  record: MovieRecord
  codes: PickupBox[]
}

/** 本机取票码识别结果缓存键；不参与 WebDAV 同步，也不进入 JSON/CSV/完整备份导出。 */
export const PICKUP_CACHE_STORAGE = 'movie-db-pickup-codes-v1'

interface PickupCacheEntry {
  size: number
  type: string
  codes: PickupBox[]
}

type PickupCacheMap = Record<string, PickupCacheEntry>

const TWO_D_FORMATS = new Set([
  'QRCode', 'QRCodeModel1', 'QRCodeModel2', 'MicroQRCode', 'RMQRCode',
  'Aztec', 'AztecCode', 'AztecRune',
  'DataMatrix',
  'PDF417', 'CompactPDF417', 'MicroPDF417',
])

const ONE_D_FORMATS = new Set([
  'Code128', 'Code39', 'Code39Std', 'Code39Ext', 'Code93',
  'Codabar', 'ITF', 'ITF14',
  'EAN13', 'EAN8', 'UPCA', 'UPCE',
])

export function isUpcomingRecord(date: string, today: string): boolean {
  return Boolean(upcomingLabel(date, today))
}

/** 仅在解码内容像人类可读的纯取票码时回显文字，避免把长链接或加密载荷直接印出来。 */
export function readablePickupText(raw: string | null | undefined): string | undefined {
  const trimmed = (raw ?? '').trim()
  if (trimmed.length < 4 || trimmed.length > 24) return undefined
  if (trimmed.includes('://') || /^http/i.test(trimmed)) return undefined
  if (!/^[\p{L}\p{N}\- ]+$/u.test(trimmed)) return undefined
  return trimmed
}

function boxArea(box: PickupBox): number {
  return Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top)
}

export function rankPickupCodes(candidates: PickupBox[], imageWidth: number, imageHeight: number): PickupBox[] {
  if (imageWidth <= 0 || imageHeight <= 0) return []
  const minSide = Math.max(12, Math.min(32, Math.floor(Math.min(imageWidth, imageHeight) / 8)))
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.round(value)))
  const valid: PickupBox[] = []
  for (const box of candidates) {
    const left = clamp(box.left, imageWidth)
    const top = clamp(box.top, imageHeight)
    const right = clamp(box.right, imageWidth)
    const bottom = clamp(box.bottom, imageHeight)
    if (right - left >= minSide && bottom - top >= minSide) {
      valid.push({
        left,
        top,
        right,
        bottom,
        twoD: box.twoD,
        ...(box.displayText ? { displayText: box.displayText } : {}),
      })
    }
  }
  if (!valid.length) return []
  // 优先展示二维码等二维取票码；同类型下把尺寸更大的主取票码排在最前（过滤页脚极小推广码时也能保持主码优先）。
  const twoD = valid.filter(box => box.twoD)
  const primary = twoD.length ? twoD : valid
  const biggest = primary.reduce((max, box) => Math.max(max, boxArea(box)), 0)
  const kept = primary.filter(box => boxArea(box) * 5 >= biggest)
  return kept.sort((a, b) => boxArea(b) - boxArea(a) || a.top - b.top || a.left - b.left)
}

type BarcodeLike = Pick<ReadResult, 'format' | 'position' | 'text'>

export function barcodesToPickupBoxes(
  results: readonly BarcodeLike[],
  imageWidth: number,
  imageHeight: number,
  scale = 1,
): PickupBox[] {
  const inv = scale > 0 ? 1 / scale : 1
  const candidates: PickupBox[] = []
  for (const item of results) {
    const isTwoD = TWO_D_FORMATS.has(item.format)
    if (!isTwoD && !ONE_D_FORMATS.has(item.format)) continue
    const { topLeft, topRight, bottomLeft, bottomRight } = item.position
    const xs = [topLeft.x, topRight.x, bottomLeft.x, bottomRight.x]
    const ys = [topLeft.y, topRight.y, bottomLeft.y, bottomRight.y]
    const displayText = readablePickupText(item.text)
    candidates.push({
      left: Math.min(...xs) * inv,
      top: Math.min(...ys) * inv,
      right: Math.max(...xs) * inv,
      bottom: Math.max(...ys) * inv,
      twoD: isTwoD,
      ...(displayText ? { displayText } : {}),
    })
  }
  return rankPickupCodes(candidates, imageWidth, imageHeight)
}

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

async function decodeBlob(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    }
  }
  const img = new Image()
  const url = URL.createObjectURL(blob)
  img.src = url
  try {
    await img.decode()
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('图片读取失败')
  }
  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    close: () => URL.revokeObjectURL(url),
  }
}

const MAX_SCAN_PIXELS = 6_000_000

export async function detectPickupCodesFromBlob(blob: Blob): Promise<PickupBox[]> {
  const decoded = await decodeBlob(blob)
  try {
    const { source, width, height } = decoded
    if (width <= 0 || height <= 0) return []
    const pixels = width * height
    const scale = pixels > MAX_SCAN_PIXELS ? Math.sqrt(MAX_SCAN_PIXELS / pixels) : 1
    const scanWidth = Math.max(1, Math.round(width * scale))
    const scanHeight = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = scanWidth
    canvas.height = scanHeight
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return []
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, scanWidth, scanHeight)
    ctx.drawImage(source, 0, 0, scanWidth, scanHeight)
    const imageData = ctx.getImageData(0, 0, scanWidth, scanHeight)
    const { readImageBarcodes } = await import('./maskCodes')
    const found = await readImageBarcodes(imageData)
    return barcodesToPickupBoxes(found, width, height, scanWidth / width)
  } finally {
    decoded.close()
  }
}

/** 按 6% 留白裁剪取票码并绘制到纯白画布，输出无损 PNG DataURL 以保证扫码清晰度。 */
export async function cropPickupCodeToDataUrl(blob: Blob, box: PickupBox): Promise<string> {
  const decoded = await decodeBlob(blob)
  try {
    const { source, width, height } = decoded
    if (width <= 0 || height <= 0) throw new Error('图片尺寸无效')
    const boxW = Math.max(1, box.right - box.left)
    const boxH = Math.max(1, box.bottom - box.top)
    const pad = Math.max(4, Math.ceil(Math.max(boxW, boxH) * 0.06))
    const left = Math.max(0, Math.min(width - 1, Math.floor(box.left - pad)))
    const top = Math.max(0, Math.min(height - 1, Math.floor(box.top - pad)))
    const right = Math.max(left + 1, Math.min(width, Math.ceil(box.right + pad)))
    const bottom = Math.max(top + 1, Math.min(height, Math.ceil(box.bottom + pad)))
    const cw = right - left
    const ch = bottom - top

    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布上下文')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, cw, ch)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(source, left, top, cw, ch, 0, 0, cw, ch)
    return canvas.toDataURL('image/png')
  } finally {
    decoded.close()
  }
}

function readCacheMap(): PickupCacheMap {
  try {
    const raw = globalThis.localStorage?.getItem(PICKUP_CACHE_STORAGE)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as PickupCacheMap : {}
  } catch {
    return {}
  }
}

function writeCacheMap(map: PickupCacheMap) {
  try {
    globalThis.localStorage?.setItem(PICKUP_CACHE_STORAGE, JSON.stringify(map))
  } catch {
    // 忽略隐私模式或配额不足导致的缓存写入失败
  }
}

function validCachedBox(raw: unknown): PickupBox | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (
    typeof o.left !== 'number' || typeof o.top !== 'number' ||
    typeof o.right !== 'number' || typeof o.bottom !== 'number' ||
    !Number.isFinite(o.left) || !Number.isFinite(o.top) ||
    !Number.isFinite(o.right) || !Number.isFinite(o.bottom)
  ) return null
  const displayText = typeof o.displayText === 'string' && o.displayText ? o.displayText : undefined
  return {
    left: o.left,
    top: o.top,
    right: o.right,
    bottom: o.bottom,
    twoD: o.twoD !== false,
    ...(displayText ? { displayText } : {}),
  }
}

export function readCachedPickupCodes(recordId: string, blob: Pick<Blob, 'size' | 'type'>): PickupBox[] | undefined {
  if (!recordId) return undefined
  const entry = readCacheMap()[recordId]
  if (!entry || entry.size !== blob.size || entry.type !== blob.type || !Array.isArray(entry.codes)) {
    return undefined
  }
  const codes: PickupBox[] = []
  for (const item of entry.codes) {
    const box = validCachedBox(item)
    if (!box) return undefined
    codes.push(box)
  }
  return codes
}

export function writeCachedPickupCodes(recordId: string, blob: Pick<Blob, 'size' | 'type'>, codes: PickupBox[]) {
  if (!recordId) return
  const map = readCacheMap()
  map[recordId] = { size: blob.size, type: blob.type, codes }
  writeCacheMap(map)
}

export function invalidatePickupCache(recordId: string) {
  if (!recordId) return
  const map = readCacheMap()
  if (!(recordId in map)) return
  delete map[recordId]
  writeCacheMap(map)
}

export function prunePickupCache(liveIds: Iterable<string>) {
  const keep = new Set(liveIds)
  const map = readCacheMap()
  let changed = false
  for (const id of Object.keys(map)) {
    if (!keep.has(id)) {
      delete map[id]
      changed = true
    }
  }
  if (changed) writeCacheMap(map)
}

export async function getPickupCodesForRecord(
  recordId: string,
  blob: Blob,
  detect: (blob: Blob) => Promise<PickupBox[]> = detectPickupCodesFromBlob,
): Promise<PickupBox[]> {
  const cached = readCachedPickupCodes(recordId, blob)
  if (cached !== undefined) return cached
  let detected: PickupBox[]
  try {
    detected = await detect(blob)
  } catch {
    detected = []
  }
  writeCachedPickupCodes(recordId, blob, detected)
  return detected
}

/** 仅保留待看且本机有原图留档的场次，按观影日期由近到远排序。 */
export function upcomingRecordsWithPhotos(records: MovieRecord[], photoIds: Set<string>, today: string): MovieRecord[] {
  return records
    .filter(r => photoIds.has(r.id) && isUpcomingRecord(r.date, today))
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'zh-CN') || a.id.localeCompare(b.id))
}

export async function scanUpcomingPickups(
  records: MovieRecord[],
  photoIds: Set<string>,
  today: string,
  readPhoto: (id: string) => Promise<Blob | undefined>,
  detect: (blob: Blob) => Promise<PickupBox[]> = detectPickupCodesFromBlob,
): Promise<PickupReady[]> {
  const upcoming = upcomingRecordsWithPhotos(records, photoIds, today)
  if (!upcoming.length) return []
  const ready: PickupReady[] = []
  for (const record of upcoming) {
    let blob: Blob | undefined
    try {
      blob = await readPhoto(record.id)
    } catch {
      continue
    }
    if (!blob) continue
    const codes = await getPickupCodesForRecord(record.id, blob, detect)
    if (codes.length) ready.push({ record, codes })
  }
  return ready
}
