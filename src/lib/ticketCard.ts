import { formatCategory, formatPrice, isUnknownCinema, type MovieRecord, type RecordCustomField } from '@/types/movie'
import { comparableName } from './brands'
import { sequence, fullDate } from './library'
import { posterUrl } from './tmdb'
import {
  FONT, paper, type Paper, dashedVLine, dashedHLine, paperTint, chainImage, drawChain, drawBarcode, ticketNumber,
  drawLetterSpaced, loadImage, drawCoverImage, ellipsis, png, roundedRect, textLines,
} from './canvasKit'

const width = 1200
const margin = 72
const right = width - margin
const inner = right - margin

export async function renderTicketCard(record: MovieRecord, records: MovieRecord[], posterPath: string | null,
  tone: Paper, vertical: boolean, fields: RecordCustomField[] = []) {
  const { bg, fg, muted, accent, surface } = paper[tone]
  const canvas = document.createElement('canvas')
  canvas.width = width
  const ctx = canvas.getContext('2d')!
  const path = posterUrl(posterPath, 'w500')
  const [poster, logo] = await Promise.all([path ? loadImage(path) : null, chainImage(record.cinema, record.date)])
  const { ordinal, year, yearOrdinal } = sequence(records, record)
  const no = ticketNumber(record.id)
  const number = 'NO. ' + String(no).padStart(8, '0')
  const date = fullDate(record.date)
  const cinema = [record.region, !isUnknownCinema(record.cinema) && record.cinema].filter(Boolean).join(' · ') || '影院未记'
  const price = formatPrice(record.price, record.currency)
  const visit = `累计第 ${ordinal} 场   ·   ${year} 年第 ${yearOrdinal} 场`
  const note = record.note?.trim() || ''
  const font = (size: number, weight = 500) => { ctx.font = `${weight} ${size}px ${FONT}` }
  function text(value: string, x: number, y: number, size: number, color = fg, weight = 500, maxWidth = inner, align: CanvasTextAlign = 'left') {
    font(size, weight)
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(ellipsis(ctx, value, maxWidth), x, y)
    ctx.textAlign = 'left'
  }
  function brand(x: number, y: number, size: number) {
    font(size, 650)
    ctx.fillStyle = accent
    drawLetterSpaced(ctx, '影见   CINEMA JOURNAL', x, y, size / 6)
  }
  function tags(x: number, y: number, size: number, limit: number) {
    font(size, 600)
    function pill(value: string, color: string) {
      const label = ellipsis(ctx, value, limit - x - 1.8 * size)
      const w = ctx.measureText(label).width + 1.8 * size
      roundedRect(ctx, x, y - 1.35 * size, w, size * 2, size)
      ctx.fillStyle = color + '22'
      ctx.fill()
      ctx.lineWidth = size * 0.07
      ctx.strokeStyle = color + '66'
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillText(label, x + 0.9 * size, y)
      x += w + 0.6 * size
    }
    const category = formatCategory(record)
    const special = record.special?.trim()
    pill(category, paperTint(category, tone))
    if (special && comparableName(special) !== comparableName(category)) pill(special, accent)
  }
  function background(height: number) {
    canvas.height = height
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = accent
    ctx.fillRect(0, 0, width, 14)
  }
  // 先按实际字体折行，给票尾条码留出固定的空间。
  const start = !vertical && poster ? 474 : margin
  const labelWidth = Math.floor((right - start) * 0.26)
  const valueX = start + labelWidth + (vertical ? 32 : 20)
  const labelSize = vertical ? 29 : 22
  const valueSize = vertical ? 36 : 25
  const lineHeight = vertical ? 52 : 36
  const rows = fields.map(field => {
    font(labelSize)
    const labels = textLines(ctx, field.name, labelWidth)
    font(valueSize, 600)
    const values = textLines(ctx, field.value, right - valueX)
    return { labels, values, height: lineHeight * Math.max(labels.length, values.length) + (vertical ? 24 : 12) }
  })
  const fieldHeight = rows.reduce((total, row) => total + row.height, 0)
  function drawFields(top: number) {
    for (const row of rows) {
      row.labels.forEach((line, i) => text(line, start, top + i * lineHeight, labelSize, muted, 500, labelWidth))
      row.values.forEach((line, i) => text(line, valueX, top + i * lineHeight, valueSize, fg, 600, right - valueX))
      top += row.height
    }
  }
  if (!vertical) {
    background(630 + fieldHeight)
    const x = start
    if (poster) {
      drawCoverImage(ctx, poster, 56, 75 + fieldHeight / 2, 320, 480, 16)
      dashedVLine(ctx, 425, 40, 590 + fieldHeight)
    }
    const room = right - x
    brand(x, 80, 21)
    text(number, right, 80, 21, muted, 600, 220, 'right')
    font(58, 750)
    const long = ctx.measureText(record.title).width > room
    font(long ? 44 : 58, 750)
    const lines = textLines(ctx, record.title, room)
    text(lines[0], x, long ? 145 : 165, long ? 44 : 58, fg, 750, room)
    if (long) text(lines.slice(1).join(''), x, 199, 44, fg, 750, room)
    tags(x, 250, 22, right)
    text(price, right, 315, 32, accent, 650, room * 0.4, 'right')
    text(date, x, 315, 34, fg, 650, room * 0.6)
    text(cinema, x, 365, 27, fg, 600, room)
    text([record.hall, record.seat].filter(Boolean).join('   ·   ') || '—', x, 407, 25, muted, 500, room)
    if (note) text(note.replace(/\s+/g, ' '), x, 465, 23, fg, 400, room)
    drawFields(note ? 512 : 460)
    dashedHLine(ctx, x, 500 + fieldHeight, right)
    ctx.fillStyle = fg
    drawBarcode(ctx, no, x, 535 + fieldHeight, 226, 46)
    text(visit, right, 567 + fieldHeight, 22, muted, 500, room - 245, 'right')
    return png(canvas)
  }

  font(36, 400)
  const notes = note ? textLines(ctx, note, inner - 80) : []
  font(64, 750)
  const title = textLines(ctx, record.title, inner)
  font(40, 600)
  const offset = logo ? 84 : 0
  const cinemas = textLines(ctx, cinema, inner - offset)
  const extra = (title.length - 1) * 80 + (cinemas.length - 1) * 56 + Math.max(0, notes.length - 3) * 58
  const height = 2238 + extra + fieldHeight
  background(height)
  brand(margin, 110, 34)
  text(number, right, 110, 32, muted, 550, 380, 'right')

  // 海报区以整幅画面作衬底，居中的海报保留完整画幅。
  ctx.save()
  roundedRect(ctx, margin, 168, inner, 800, 28)
  ctx.clip()
  if (poster) {
    ctx.filter = 'blur(28px)'
    drawCoverImage(ctx, poster, margin - 48, 120, inner + 96, 896, 0)
    ctx.filter = 'none'
    ctx.fillStyle = 'rgba(10,12,18,.48)'
    ctx.fillRect(margin, 168, inner, 800)
    drawCoverImage(ctx, poster, 350, 193, 500, 750, 10)
  } else {
    const sky = ctx.createLinearGradient(0, 168, inner, 968)
    sky.addColorStop(0, '#162839')
    sky.addColorStop(0.64, '#426a76')
    sky.addColorStop(1, '#edb079')
    ctx.fillStyle = sky
    ctx.fillRect(margin, 168, inner, 800)
    ctx.beginPath()
    ctx.arc(810, 470, 197, 0, Math.PI * 2)
    ctx.fillStyle = '#ffd19a'
    ctx.fill()
    for (const [x, y, shade] of [[1000, 416, '#2e525d'], [320, 544, '#213d4a'], [910, 676, '#182934']] as const) {
      ctx.beginPath()
      ctx.moveTo(x - 960, 1000)
      ctx.lineTo(x, y)
      ctx.lineTo(x + 1100, 1000)
      ctx.fillStyle = shade
      ctx.fill()
    }
    font(28, 600)
    ctx.fillStyle = '#f6d9ad'
    drawLetterSpaced(ctx, 'ADMIT ONE', 142, 272, 7)
    text(String(year), 135, 850, 176, '#fbecd2', 700)
    text('第 ' + yearOrdinal + ' 场', 1050, 848, 45, '#fbecd2', 600, 400, 'right')
  }
  ctx.restore()

  let y = 1078
  for (const part of title) {
    text(part, margin, y, 64, fg, 750)
    y += 80
  }
  tags(margin, y, 32, right - 335)
  text(price, right, y, 42, accent, 700, 320, 'right')
  dashedHLine(ctx, margin, y + 52, right)
  y += 127
  for (const [label, x] of [['观影日期', margin], ['影厅', 492], ['座位', 827]] as const) {
    text(label, x, y, 29, muted)
  }
  text(date, margin, y + 64, 44, fg, 650, 405)
  text(record.hall || '—', 492, y + 64, 40, fg, 600, 308)
  text(record.seat || '—', 827, y + 64, 40, fg, 600, 304)
  y += 144
  text('影院', margin, y, 29, muted)
  if (logo) drawChain(ctx, logo, margin, y + 10, 64)
  for (const part of cinemas) {
    y += 56
    text(part, margin + offset, y, 40, fg, 600, inner - offset)
  }
  y += 55
  drawFields(y + 20)
  y += fieldHeight
  ctx.fillStyle = surface
  roundedRect(ctx, margin, y, inner, height - 392 - y, 24)
  ctx.fill()
  text(note ? '观影随笔' : '观影足迹', margin + 40, y + 64, 29, muted)
  if (note) notes.forEach((line, i) => text(line, margin + 40, y + 137 + i * 58, 36, fg, 400, inner - 80))
  else {
    text(visit, margin + 40, y + 181, 44, fg, 650, inner - 80)
  }
  dashedHLine(ctx, margin, height - 336, right)
  text(note ? visit : '影见 · 电影票根', margin, height - 247, 34, muted)
  text('ADMIT ONE', right, height - 247, 32, accent, 650, 290, 'right')
  ctx.fillStyle = fg
  drawBarcode(ctx, no, margin, height - 180, inner, 100)
  return png(canvas)
}
