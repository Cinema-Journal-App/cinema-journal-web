import { isUnknownCinema, learnRegionMap, normalizeDate, type MovieDraft, type MovieRecord } from '@/types/movie'
import { cinemaBranch, cinemaChain, comparableName, likelyBranch, nameSkeleton } from './brands'
import type { Aliases } from './backup'
import { titleKey } from './titleName'
import { cinemaKey } from './viewingMap'

export type TicketRead = Partial<MovieDraft> & { uncertain?: (keyof MovieDraft)[] }

/** 预售可跨年。以今天往后 62 天为上限，取不晚于上限的最近一次月日。 */
export function inferTicketYear(month: number, day: number, today: Date) {
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 62)
  const year = cutoff.getFullYear()
  const candidate = new Date(year, month - 1, day)
  return candidate.getMonth() === month - 1 && candidate <= cutoff ? year : year - 1
}

export function draftFrom(record: MovieRecord): MovieDraft {
  const { title, date, format, cinema, hall, seat, price, currency = 'CNY', note, customFields, special, region } = record
  return { title, date, format, cinema, hall, seat, price, currency, note, customFields, special, region }
}

export function dateValue(s: string) {
  const date = normalizeDate(s)
  const match = /^(\d{4})\.(\d\d)\.(\d\d|\?)$/.exec(date)
  if (!match) return
  const [, y, m, d] = match
  const value = new Date(Number(y), Number(m) - 1, d === '?' ? 1 : Number(d))
  if (value.getMonth() === Number(m) - 1 && value.getFullYear() === Number(y)) return value
}

export function completionCandidate(records: MovieRecord[], title: string, date: string, region = '') {
  const day = normalizeDate(date)
  if (!title.trim() || !dateValue(day) || day.endsWith('?')) return
  const city = region.trim()
  const matches = records.filter(r => r.title.trim() === title.trim() &&
    (!city || !r.region.trim() || r.region.trim() === '未知' || r.region.trim() === city))
  return matches.find(r => normalizeDate(r.date) === day) ??
    matches.find(r => normalizeDate(r.date) === day.slice(0, 8) + '?')
}

/** 云端缺少关键栏才需要本地识别。票价、座位等细节留给用户核对。 */
export function ticketGaps(ticket: Partial<MovieDraft>) {
  return (['title', 'date', 'cinema'] as const).filter(key => {
    if (key === 'date') return !ticket.date || !dateValue(ticket.date)
    if (key === 'cinema') return isUnknownCinema(ticket.cinema || '')
    return !ticket.title?.trim()
  })
}

function frequent(items: string[]) {
  const counts = new Map<string, number>()
  for (const s of items) counts.set(s, (counts.get(s) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

function hallKey(hall: string) {
  return nameSkeleton(hall).replace(/影厅|厅|号/g, '')
}

function matchHall(hall: string, known: string[]) {
  const key = hallKey(hall)
  if (!key) return
  const exact = known.find(s => hallKey(s) === key)
  if (exact) return exact
  // 「激光 IMAX」和「IMAX 激光」可以互认，12 号厅和 21 号厅不能。
  const letters = [...key].sort().join('')
  const numbers = (s: string) => s.match(/\d+/g)?.join(',')
  return known.find(s => {
    const other = hallKey(s)
    return [...other].sort().join('') === letters && numbers(other) === numbers(key)
  })
}

function bigramSimilarity(a: string, b: string) {
  const pairs = (s: string) => s.length < 2 ? [s] : Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2))
  const left = pairs(a)
  const right = pairs(b)
  const total = left.length + right.length
  let shared = 0
  for (const pair of right) {
    const i = left.indexOf(pair)
    if (i >= 0) { left.splice(i, 1); shared++ }
  }
  return 2 * shared / total
}

export function groundTicket(raw: TicketRead, records: MovieRecord[], aliases?: Aliases) {
  const draft = { ...raw }
  const uncertain = new Set(raw.uncertain)
  let suggestedCinema = ''
  let inferredSpecial = false
  if (draft.date) draft.date = normalizeDate(draft.date)
  if (draft.title) {
    const title = titleKey(draft.title)
    const hit = aliases?.titles[comparableName(draft.title)] ??
      (title && frequent(records.map(r => r.title)).find(([name]) => titleKey(name) === title)?.[0])
    if (hit) { draft.title = hit; uncertain.delete('title') }
  }
  if (draft.cinema && !isUnknownCinema(draft.cinema)) {
    const cinema = draft.cinema
    const city = draft.region === '未知' ? '' : draft.region?.trim()
    const nearby = city ? records.filter(r => !r.region || r.region === city) : records
    const known = frequent(nearby.map(r => r.cinema).filter(s => !isUnknownCinema(s))).map(([s]) => s)
    const key = comparableName(cinema)
    let alias = city ? aliases?.cinemas[cinemaKey(city, key)] : undefined
    const previous = aliases?.cinemas[key]
    if (!alias && previous) {
      const regions = learnRegionMap(records)
      if (city ? regions.get(previous) === city : !known.includes(cinema) || regions.has(cinema)) alias = previous
    }
    const same = alias ??
      known.find(c => comparableName(c) === key) ?? known.find(c => nameSkeleton(c) === nameSkeleton(cinema))
    if (same) { draft.cinema = same; uncertain.delete('cinema') }
    else {
      const chain = cinemaChain(cinema)
      const branch = cinemaBranch(cinema)
      if (chain && branch.length >= 2) {
        const likely: string[] = []
        let best = 0
        for (const c of known) {
          if (cinemaChain(c) !== chain) continue
          const other = cinemaBranch(c)
          if (other.length < 2) continue
          const contained = branch.includes(other) || other.includes(branch)
          if (likelyBranch(branch, other)) likely.push(c)
          else {
            const score = contained ? 0.7 : bigramSimilarity(branch, other)
            if (score >= 0.6 && score > best) { best = score; suggestedCinema = c }
          }
        }
        if (likely.length === 1) { draft.cinema = likely[0]; suggestedCinema = '' }
        else if (likely.length) suggestedCinema = likely[0]
      }
    }
    const visits = records.filter(r => r.cinema.trim() === draft.cinema)
    const inferred = learnRegionMap(visits).get(draft.cinema)
    draft.region = city || inferred
    if (!draft.region && visits.some(r => r.region)) uncertain.add('region')
    if (draft.hall) {
      const region = draft.region || ''
      const local = visits.filter(r => r.hall && r.region.trim() === region)
      const halls = frequent(local.map(r => r.hall)).map(([s]) => s)
      const key = draft.cinema + '|' + comparableName(draft.hall)
      let alias = aliases?.halls[cinemaKey(region, key)]
      if (!alias && (region === inferred || !visits.length)) alias = aliases?.halls[key]
      if (aliases && !alias && !region && !visits.length) {
        const matches = Object.keys(aliases.halls).filter(k => k.endsWith('\n' + key))
        if (matches.length === 1) alias = aliases.halls[matches[0]]
      }
      draft.hall = alias ?? matchHall(draft.hall, halls) ?? draft.hall
      if (!draft.special) {
        const values = frequent(local.filter(r => r.hall === draft.hall).map(r => r.special || ''))
        const top = values[0]
        if (top?.[0] && top[1] > (values.find(([name]) => !name)?.[1] ?? 0)) {
          draft.special = top[0]
          inferredSpecial = true
          uncertain.add('special')
        }
      }
    }
  }
  if (uncertain.size || raw.uncertain) draft.uncertain = [...uncertain]
  return { draft, suggestedCinema, inferredSpecial }
}

/** 识票没读出的栏保持原样。补全旧场次时只填空栏和未确定的日期。 */
export function fillTicket(base: MovieDraft, ticket: TicketRead, onlyMissing: boolean) {
  const next = { ...base }
  for (const key of ['title', 'cinema', 'hall', 'seat', 'region', 'format', 'date', 'note', 'special'] as const) {
    const value = ticket[key]?.trim()
    if (!value) continue
    if (key === 'format' && value === '2D' && next.format && ticket.uncertain?.includes('format')) continue
    const current = next[key]?.trim()
    if (onlyMissing && current &&
      !(key === 'date' && current.endsWith('?')) &&
      !(key === 'cinema' && isUnknownCinema(current)) &&
      !(key === 'region' && current === '未知') &&
      !(key === 'format' && current === '2D')) continue
    next[key] = value
  }
  if (ticket.price != null && (!onlyMissing || next.price === null)) {
    next.price = ticket.price
    next.currency = ticket.currency ?? 'CNY'
  } else if (!onlyMissing && next.price === null && next.currency === 'CNY' && ticket.currency) {
    next.currency = ticket.currency
  }
  return next
}

/** 仅保存用户核对过的改名，影厅写法按影院区分。 */
export function learnTicketAliases(raw: Partial<MovieDraft>, saved: MovieDraft, previous?: Aliases): Aliases {
  const aliases = { titles: { ...previous?.titles }, cinemas: { ...previous?.cinemas }, halls: { ...previous?.halls } }
  function remember(table: Record<string, string>, source: string, value: string, prefix = '') {
    const normalized = comparableName(source)
    if (!normalized) return
    const key = prefix + normalized
    if (!value || comparableName(value) === normalized) delete table[key]
    else table[key] = value
  }
  const a = nameSkeleton(raw.title || '')
  const b = nameSkeleton(saved.title)
  const similar = a.includes(b) || b.includes(a) || bigramSimilarity(a, b) >= 0.5
  remember(aliases.titles, raw.title || '', similar ? saved.title : '')
  const city = raw.region?.trim() || ''
  if (!city || city === saved.region.trim()) {
    remember(aliases.cinemas, raw.cinema || '', saved.cinema, city ? city + '\n' : '')
  }
  if (saved.cinema) remember(aliases.halls, raw.hall || '', saved.hall, cinemaKey(saved.region, saved.cinema) + '|')
  return aliases
}
