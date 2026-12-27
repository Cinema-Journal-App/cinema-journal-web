/** 分享卡片共用的 canvas 绘制工具与视觉常量（票根卡片 / 年度报告） */
import { brandColor } from '@/types/movie'
import { chainLogo, logoUrl } from './brands'

export const paper = {
  light: { bg: '#f8f3e6', fg: '#241f1c', muted: '#746556', accent: '#a34218', surface: '#eee5d3' },
  dark: { bg: '#191a1e', fg: '#faf7ef', muted: '#b1ada8', accent: '#ffc05c', surface: '#27292f' },
}
export type Paper = keyof typeof paper
export const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export function dashedVLine(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number) {
  ctx.save()
  ctx.strokeStyle = 'rgba(168,162,158,0.45)'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 10])
  ctx.beginPath()
  ctx.moveTo(x, y0)
  ctx.lineTo(x, y1)
  ctx.stroke()
  ctx.restore()
}

export function dashedHLine(ctx: CanvasRenderingContext2D, x0: number, y: number, x1: number) {
  ctx.save()
  ctx.strokeStyle = 'rgba(168,162,158,0.3)'
  ctx.lineWidth = 1.5
  ctx.setLineDash([6, 8])
  ctx.beginPath()
  ctx.moveTo(x0, y)
  ctx.lineTo(x1, y)
  ctx.stroke()
  ctx.restore()
}

export function ellipsis(ctx: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (ctx.measureText(s).width <= maxW) return s
  const chars = [...s]
  let lo = 0, hi = chars.length
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1
    if (ctx.measureText(chars.slice(0, mid).join('') + '…').width <= maxW) lo = mid
    else hi = mid
  }
  return chars.slice(0, lo).join('') + '…'
}

export function paperTint(category: string, tone: Paper) {
  const color = brandColor(category)
  if (tone === 'dark') return color
  return color.replace(/[a-f\d]{2}/gi, channel => Math.round(parseInt(channel, 16) * 0.66).toString(16).padStart(2, '0'))
}

export function chainImage(name: string, date: string) {
  const logo = chainLogo(name, date)
  return logo ? loadImage(logoUrl(logo)) : null
}

export function drawChain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number) {
  ctx.fillStyle = '#fff'
  roundedRect(ctx, x, y, size, size, size * 0.2)
  ctx.fill()
  const scale = size * 0.85 / Math.max(img.width, img.height)
  const w = img.width * scale, h = img.height * scale
  ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h)
}

/** 把记录 id（UUID 字符串）散列成稳定的 8 位票号，用作条码种子与卡片编号 */
export function ticketNumber(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % 100000000
}

/** 文字海报和放映背景沿用片库的片名色相。 */
export function posterColors(title: string) {
  const hue = ticketNumber(title) % 360
  function color(saturation: number, brightness: number) {
    const channel = (phase: number) => {
      const k = (phase + hue / 60) % 6
      const value = brightness * (1 - saturation * Math.max(0, Math.min(1, k, 4 - k)))
      return Math.round(value * 255).toString(16).padStart(2, '0')
    }
    return '#' + channel(5) + channel(3) + channel(1)
  }
  return { top: color(0.36, 0.44), bottom: color(0.46, 0.16) }
}

/** 由种子生成伪随机条码（视觉装饰，不可扫） */
export function drawBarcode(ctx: CanvasRenderingContext2D, seed: number, x: number, y: number, w: number, h: number) {
  let s = seed * 2654435761 >>> 0
  const rand = () => {
    s = (s * 1103515245 + 12345) >>> 0
    return s / 0xffffffff
  }
  let cx = x
  while (cx < x + w) {
    const bw = 2 + Math.floor(rand() * 5)
    if (rand() > 0.45) ctx.fillRect(cx, y, bw, h)
    cx += bw + 2
  }
}

export function drawLetterSpaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x
  for (const ch of text) {
    ctx.fillText(ch, cx, y)
    cx += ctx.measureText(ch).width + spacing
  }
}

export function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous' // image.tmdb.org 带 CORS 头，不会污染 canvas
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/** cover 模式绘制图片到圆角矩形区域 */
export function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, r: number) {
  ctx.save()
  roundedRect(ctx, x, y, w, h, r)
  ctx.clip()
  const scale = Math.max(w / img.width, h / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  ctx.restore()
}


export function textLines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = ''
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line)
        line = ''
      }
      line += char
    }
    lines.push(line)
  }
  return lines
}

export function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error('无法生成 PNG')), 'image/png'))
}
