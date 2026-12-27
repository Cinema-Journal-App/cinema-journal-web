import { formatPrice, viewingYear, type MovieRecord } from '@/types/movie'
import { sortRecords } from './records'
import { overallStats, spendByCurrency, byFormat, byMonth, topCinemas, topRewatched, dayCounts, yoyCompare } from './stats'
import { findPoster, posterUrl, type PosterCache } from './tmdb'
import { FONT, paper, type Paper, paperTint, chainImage, drawChain, dashedHLine, drawBarcode, drawLetterSpaced, loadImage, drawCoverImage, ellipsis, roundedRect, png } from './canvasKit'

const width = 1200
const left = 72
const right = width - left
const inner = right - left

async function covers(list: MovieRecord[], posters: PosterCache) {
  const seen = new Set<string>()
  const urls: string[] = []
  for (const r of list) {
    if (seen.has(r.title)) continue
    seen.add(r.title)
    const url = posterUrl(findPoster(posters, r.title, r.year)?.poster ?? null)
    if (url) urls.push(url)
    if (urls.length === 8) break
  }
  return (await Promise.all(urls.map(loadImage))).filter(img => img !== null)
}

/** 与统计页共用场次、花费和日历口径。每种币种分别显示金额和有票价的场数。 */
export async function renderReviewCard(records: MovieRecord[], year: number, posters: PosterCache, tone: Paper) {
  const list = sortRecords(records.filter(r => viewingYear(r) === year), 'date', true)
  if (!list.length) throw new Error('这一年没有记录')
  const stats = overallStats(list)
  const spending = spendByCurrency(list)
  const heat = dayCounts(list, year)
  const yoy = yoyCompare(records, year)
  const months = byMonth(list)
  const formats = byFormat(list)
  const cinemas = topCinemas(list, 5)
  const rewatches = topRewatched(list, 5)
  const [imgs, logos] = await Promise.all([
    covers(list, posters),
    Promise.all(cinemas.map(c => chainImage(c.full, c.latestDate))),
  ])
  const { bg, fg, muted, accent, surface } = paper[tone]
  const hasYoy = yoy && yoy.prevCount > 0
  const extraSpend = (Math.max(1, Math.ceil(spending.length / 2)) - 2) * 124
  const monthY = 1090 + extraSpend - (hasYoy ? 0 : 86)
  const formatY = monthY + 482
  const calendarY = formatY + 144 + formats.length * 70
  const rankY = calendarY + 625
  const rankRows = Math.max(rewatches.length, cinemas.length)
  const postersY = rankY + (rankRows ? 155 + 68 * rankRows : 0)
  const footer = postersY - 15 + Math.ceil(imgs.length / 4) * 543
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = footer + 209
  const ctx = canvas.getContext('2d')!
  function text(s: string, x: number, y: number, size: number, color = fg, weight = 500, w = inner, align: CanvasTextAlign = 'left') {
    ctx.font = `${weight} ${size}px ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(ellipsis(ctx, s, w), x, y)
    ctx.textAlign = 'left'
  }
  function box(x: number, y: number, w: number, h: number, color: string, radius: number) {
    ctx.fillStyle = color
    roundedRect(ctx, x, y, w, h, radius)
    ctx.fill()
  }
  function heading(title: string, y: number, caption: string) {
    text(title, left, y, 43, fg, 700)
    text(caption, right, y - 3, 28, muted, 500, 700, 'right')
  }

  box(0, 0, width, canvas.height, bg, 0)
  box(0, 0, width, 14, accent, 0)
  ctx.font = `650 34px ${FONT}`
  ctx.fillStyle = accent
  drawLetterSpaced(ctx, '影见   CINEMA JOURNAL', left, 110, 5)
  text('YEAR IN REVIEW', right, 110, 28, muted, 600, 410, 'right')
  text(String(year), left - 6, 282, 152, fg, 750)
  text('观影报告', right, 275, 68, fg, 700, 500, 'right')
  dashedHLine(ctx, left, 332, right)
  const metrics = [['场观影', stats.total], ['部影片', stats.films], ['家影院', stats.cinemas], ['座城市', stats.regions]] as const
  metrics.forEach(([label, value], i) => {
    const x = left + (inner / 4) * i
    text(String(value), x, 440, 76, i ? fg : accent, 700)
    text(label, x + 2, 494, 30, muted)
  })

  heading('观影花费', 612, spending.length ? '按票价币种分别统计' : '本年未记录票价')
  box(left, 654, inner, 284 + extraSpend, surface, 28)
  spending.forEach((s, i) => {
    const x = left + 40 + (i % 2) * 520
    const y = 732 + Math.floor(i / 2) * 124
    text(formatPrice(s.spend, s.currency), x, y, 44, fg, 700, 452)
    text(`${s.count} 场  ·  均价 ${formatPrice(s.avg, s.currency)}`, x, y + 44, 27, muted, 500, 450)
  })
  if (!spending.length) text('—', left + 40, 746, 45, muted)
  if (hasYoy) {
    const diff = (v: number, pct: number | null) => (v > 0 ? '+' : '') + v + (pct === null ? '' : `（${pct > 0 ? '+' : ''}${pct}%）`)
    text(`较 ${year - 1} 年同期   场次 ${diff(yoy.countDelta, yoy.countPercent)}     人民币花费 ${diff(yoy.spendDelta, yoy.spendPercent)}`,
      left, 994 + extraSpend, 29, muted)
  }

  heading('逐月观影', monthY, '场次')
  const highest = Math.max(1, ...months.map(m => m.场次))
  months.forEach((m, i) => {
    const x = left + (i + 0.5) * (inner / 12)
    const h = 230 * m.场次 / highest
    const y = monthY + 324
    box(x - 26, y - Math.max(h, 5), 52, Math.max(h, 5), m.场次 ? accent : surface, 9)
    if (m.场次) text(String(m.场次), x, y - h - 18, 30, fg, 600, 82, 'center')
    text(m.month, x, y + 50, 26, muted, 500, 80, 'center')
  })

  heading('制式分布', formatY, '场次  /  占比')
  const max = formats[0].value
  formats.forEach((f, i) => {
    const y = formatY + 83 + i * 70
    text(f.name, left, y, 30, fg, 550, 290)
    box(386, y - 23, 535, 24, surface, 6)
    box(386, y - 23, Math.max(8, f.value / max * 535), 24, paperTint(f.name, tone), 6)
    text(`${f.value}   /   ${Math.round(f.share * 100)}%`, right, y, 28, fg, 600, 192, 'right')
  })

  heading('观影日历', calendarY, `${heat.size} 个观影日`)
  for (let month = 1; month <= 12; month++) {
    const y = calendarY + 60 + (month - 1) * 38
    text(String(month) + '月', left, y + 24, 25, muted)
    for (let day = 1; day <= new Date(year, month, 0).getDate(); day++) {
      const count = heat.get(`${month}-${day}`) ?? 0
      const x = left + 75 + (day - 1) * 31.8
      box(x, y, 26, 27, count ? accent : surface, 5)
      if (count > 1) text(String(count), x + 13, y + 21, 20, bg, 700, 25, 'center')
    }
  }

  function rank(title: string, rows: { name: string; value: number }[], x: number, w: number, marks?: (HTMLImageElement | null)[]) {
    if (!rows.length) return
    text(title, x, rankY, 43, fg, 700)
    rows.forEach((r, i) => {
      const y = rankY + 84 + i * 68
      const logo = marks?.[i]
      if (logo) drawChain(ctx, logo, x, y - 33, 44)
      const offset = logo ? 56 : 0
      text(r.name, x + offset, y, 30, fg, 500, w - 96 - offset)
      text(r.value + ' 场', x + w, y, 29, accent, 650, 93, 'right')
    })
  }
  const half = (inner - 64) / 2
  rank('常去影院', cinemas, left, rewatches.length ? half : inner, logos)
  rank('重看影片', rewatches, cinemas.length ? right - half : left, cinemas.length ? half : inner)
  if (imgs.length) {
    heading('银幕记忆', postersY, '')
    imgs.forEach((img, i) => drawCoverImage(ctx, img, left + (i % 4) * 270, postersY + 54 + Math.floor(i / 4) * 450, 246, 369, 15))
  }
  dashedHLine(ctx, left, footer, right)
  ctx.fillStyle = fg
  drawBarcode(ctx, year, left, footer + 58, 340, 70)
  text(`影见  /  ${year}`, right, footer + 106, 32, muted, 600, 500, 'right')
  return png(canvas)
}
