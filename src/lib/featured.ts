import { viewingYear, type MovieRecord } from '@/types/movie'
import { calendarDay } from './library'

// 与 iOS 和共享核心用相同的按日种子和 SplitMix64，换一批时按相同顺序抽片。
function dailyDraw(today: string, batch: number) {
  const [year, month, day] = today.split('.').map(Number)
  const step = 0x9e3779b97f4a7c15n
  const word = (n: bigint) => BigInt.asUintN(64, n)
  let state = (word(BigInt(year * 1000 + month * 32 + day) * 0x517cc1b727220a95n) ^ BigInt(batch)) || step
  return (count: number) => {
    state = word(state + step)
    let z = word((state ^ (state >> 30n)) * 0xbf58476d1ce4e5b9n)
    z = word((z ^ (z >> 27n)) * 0x94d049bb133111ebn)
    return Number(((z ^ (z >> 31n)) * BigInt(count)) >> 64n)
  }
}

export function shuffle(records: MovieRecord[], draw = (count: number) => Math.floor(Math.random() * count)) {
  for (let i = 0; i < records.length - 1; i++) {
    const j = i + draw(records.length - i)
    const item = records[i]
    records[i] = records[j]
    records[j] = item
  }
  return records
}

function dayOfYear(date: string) {
  const [, month, day] = date.split('.').map(Number)
  return (Date.UTC(2024, month - 1, day) - Date.UTC(2024, 0, 1)) / 86400000
}

/** 输入按观影日期倒序，日期采用本地 YYYY.MM.DD。 */
export function featured(records: MovieRecord[], today: string, batch = 0) {
  const draw = dailyDraw(today, batch)
  const slides: { record: MovieRecord; label: string }[] = []
  const used = new Set<string>()
  function add(record: MovieRecord, label: string) {
    if (slides.length === 5 || used.has(record.id)) return
    used.add(record.id)
    slides.push({ record, label })
  }

  const watched: MovieRecord[] = []
  const future: MovieRecord[] = []
  for (const r of records) {
    if (r.date === today) add(r, '今日场次')
    if (r.date > today && calendarDay(r.date)) future.push(r)
    else watched.push(r)
  }
  future.sort((a, b) => a.date.localeCompare(b.date))
  future.slice(0, 5).forEach((r, i) => add(r, i ? '待看' : '下一场'))
  if (slides.length === 5) return slides

  const past = watched.filter(r => viewingYear(r) < Number(today.slice(0, 4)))
  const sameDay = past.filter(r => r.date.slice(5) === today.slice(5))
  if (sameDay.length) {
    for (const r of sameDay.slice(0, 2)) add(r, '历史上的今天')
  } else {
    const todayIndex = dayOfYear(today)
    const nearby = past.map(record => {
      const delta = Math.abs(dayOfYear(record.date) - todayIndex)
      return { record, days: Math.min(delta, 366 - delta) }
    }).filter(r => r.days <= 3 && calendarDay(r.record.date)).sort((a, b) => a.days - b.days)
    if (nearby.length) add(nearby[0].record, '往年这周')
    else {
      const month = shuffle(past.filter(r => r.date.slice(5, 7) === today.slice(5, 7)), draw)
      if (month.length) add(month[0], '往年本月')
    }
  }

  const notes = shuffle(watched.slice(5).filter(r => !used.has(r.id) && r.note?.trim()), draw)
  if (notes.length) add(notes[0], '观影随笔')
  if (slides.length === 5) return slides
  const available = (r: MovieRecord) => !used.has(r.id)
  const pool = [...shuffle(watched.slice(6).filter(available), draw), ...shuffle(watched.slice(0, 6).filter(available), draw)]
  const years = new Set<number>()
  for (const unique of [true, false]) {
    for (const r of pool) {
      const year = viewingYear(r)
      if (unique && years.has(year)) continue
      years.add(year)
      add(r, records.length >= 10 && r === records.at(-1) ? '银幕起点' : '随机回顾')
      if (slides.length === 5) return slides
    }
  }
  return slides
}
