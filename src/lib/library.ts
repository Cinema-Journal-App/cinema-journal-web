import { formatCategory, viewingYear, type MovieRecord } from '@/types/movie'
import { sortRecords, type SortKey } from './records'
import { findPoster, type PosterCache } from './tmdb'
import { cinemaKey, cinemaSites } from './viewingMap'
import { foldSearch } from './brands'

export interface Filters {
  q: string
  year: string
  month: string
  region: string
  category: string
  cinemaKey: string
  photos: boolean
  sort: SortKey
  desc: boolean
}

export const initialFilters: Filters = {
  q: '', year: '', month: '', region: '', category: '', cinemaKey: '', photos: false, sort: 'date', desc: true,
}

export function searchCinemas(records: MovieRecord[], f: Filters) {
  if (!f.q.trim() || f.year || f.month || f.region || f.category || f.cinemaKey || f.photos) return []
  const tokens = foldSearch(f.q.trim()).split(/\s+/)
  return cinemaSites(records).filter(site => {
    const name = foldSearch(site.name + ' ' + site.city)
    return tokens.every(t => name.includes(t))
  }).slice(0, 6)
}

export function filterRecords(records: MovieRecord[], f: Filters, posters: PosterCache, photoIds: Set<string>) {
  const tokens = foldSearch(f.q).split(/\s+/).filter(Boolean)
  const matches = records.filter(r => {
    if (f.year && viewingYear(r) !== Number(f.year)) return false
    if (f.month && r.date.slice(5, 7) !== f.month) return false
    if (f.region && r.region !== f.region) return false
    if (f.category && formatCategory(r) !== f.category) return false
    if (f.cinemaKey && cinemaKey(r.region, r.cinema) !== f.cinemaKey) return false
    if (f.photos && !photoIds.has(r.id)) return false
    if (!tokens.length) return true
    const fields = foldSearch([
      r.title, r.date, r.cinema, r.hall, r.seat, r.region, r.format, r.special, formatCategory(r), r.note,
      ...(r.customFields ?? []).flatMap(field => [field.name, field.value]),
      findPoster(posters, r.title, r.year)?.title,
    ].join(' '))
    return tokens.every(t => fields.includes(t))
  })
  return sortRecords(matches, f.sort, f.desc)
}

export interface History {
  firstYear: number
  visits: MovieRecord[]
}

export function filmHistory(records: MovieRecord[]) {
  const films = new Map<string, History>()
  for (const r of sortRecords(records, 'date', false)) {
    const history = films.get(r.title) ?? { firstYear: r.year, visits: [] }
    history.firstYear = Math.min(history.firstYear, r.year)
    history.visits.push(r)
    films.set(r.title, history)
  }
  return films
}

/** 只在筛选结果内折叠重看，首张始终是当前排序下的第一场。 */
export function posterRows(records: MovieRecord[], byFilm: boolean) {
  if (!byFilm) return records.map(record => ({ record, count: 1 }))
  const films = new Map<string, { record: MovieRecord; count: number }>()
  for (const r of records) {
    const entry = films.get(r.title)
    if (entry) entry.count++
    else films.set(r.title, { record: r, count: 1 })
  }
  return [...films.values()]
}

export type PosterSource = 'grid' | 'featured'
export type OpenDetail = (record: MovieRecord, results: MovieRecord[], source?: PosterSource) => void

/** 用当前片库还原打开时的浏览顺序，跳过同步后已删除的场次。 */
export function resolveVisits(records: MovieRecord[], ids?: string[]) {
  if (!ids) return []
  const byId = new Map(records.map(r => [r.id, r]))
  return ids.flatMap(id => byId.get(id) ?? [])
}

export function shortDate(date: string) {
  return date.replace(/\.\?$/, '') || '日期未记'
}

export function calendarDay(date: string) {
  if (!/^\d{4}\.\d{2}\.\d{2}$/.test(date)) return
  const iso = date.replaceAll('.', '-')
  const day = new Date(iso)
  if (Number.isFinite(day.getTime()) && day.toISOString().startsWith(iso)) return day
}

export function fullDate(date: string) {
  const day = calendarDay(date)
  return day ? date + ' 周' + '日一二三四五六'[day.getUTCDay()] : date.replace('?', '？') || '日期未记'
}

/** 只记到月份的票不参与倒计时。分别以日历日计算，避免跨时区或夏令时导致差一天。 */
export function upcomingLabel(date: string, today: string) {
  const day = calendarDay(date)
  if (!day) return ''
  const days = (day.getTime() - Date.parse(today)) / 86400000
  if (days === 0) return '今天'
  if (days === 1) return '明天'
  return days > 1 ? `还有 ${days} 天` : ''
}

/** 全库与当年序号使用默认的日期倒序，不受临时检索和翻页范围影响。 */
const ordinals = new WeakMap<MovieRecord[], Map<string, { ordinal: number; year: number; yearOrdinal: number }>>()

export function sequence(records: MovieRecord[], record: MovieRecord) {
  let numbers = ordinals.get(records)
  if (!numbers) {
    numbers = new Map()
    const counts = new Map<number, number>()
    for (const r of sortRecords(records, 'date', true).reverse()) {
      const year = viewingYear(r)
      const yearOrdinal = (counts.get(year) ?? 0) + 1
      counts.set(year, yearOrdinal)
      numbers.set(r.id, { ordinal: numbers.size + 1, year, yearOrdinal })
    }
    ordinals.set(records, numbers)
  }
  return numbers.get(record.id)!
}
