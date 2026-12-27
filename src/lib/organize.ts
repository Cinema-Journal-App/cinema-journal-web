import { isUnknownCinema, type MovieRecord } from '@/types/movie'
import { cinemaCore, comparableName } from './brands'
import { filmHistory } from './library'
import { setCinemaCorrection, stampChanges, type Snapshot } from './records'
import { cacheKey, findPoster, type PosterCache, type PosterMatch } from './tmdb'
import { cinemaKey, type Site } from './viewingMap'

export type Catalog = 'cinemas' | 'titles'
export interface Change {
  ids: string[]
  patch: { title: string } | { cinema?: string; region: string }
}

export function previewChange(records: MovieRecord[], change: Change) {
  const ids = new Set(change.ids)
  const patch = change.patch
  const atTarget = (r: MovieRecord) => 'title' in patch ? r.title === patch.title
    : r.region === patch.region && (patch.cinema === undefined || r.cinema === patch.cinema)
  const affected = records.filter(r => ids.has(r.id) && !atTarget(r))
  const kept = records.filter(atTarget)
  return { affected, kept }
}

/** 只改预览选定的场次。部分场次移走时，仍有记录的原店保留自己的位置。 */
export function applyChange(snapshot: Snapshot, change: Change, now: number) {
  const ids = new Set(change.ids)
  const moves = new Map<string, string>()
  const records = snapshot.records.map(r => {
    if (!ids.has(r.id)) return r
    const next = { ...r, ...change.patch }
    if ('title' in change.patch) return r.title === next.title ? r : next
    const from = cinemaKey(r.region, r.cinema)
    const to = cinemaKey(next.region, next.cinema)
    if (from === to) return r
    if (snapshot.cinemaCorrections?.[from]?.location && next.region && !isUnknownCinema(next.cinema)) moves.set(from, to)
    return next
  })
  let result = stampChanges(snapshot, records, now)
  if (moves.size) {
    for (const r of records) moves.delete(cinemaKey(r.region, r.cinema))
    for (const [from, to] of moves) {
      if (!result.cinemaCorrections?.[to]?.location) {
        result = setCinemaCorrection(result, to, snapshot.cinemaCorrections?.[from]?.location, now)
      }
      result = setCinemaCorrection(result, from, undefined, now)
    }
  }
  return result
}

/** 保留目标已有的匹配，包括主动选择的文字封面。 */
export function relocatedPoster(affected: MovieRecord[], target: string, posters: PosterCache) {
  if (!affected.length || findPoster(posters, target, affected[0].year) !== undefined) return
  for (const [title, { firstYear }] of filmHistory(affected)) {
    const match = findPoster(posters, title, firstYear)
    if (match) return { [cacheKey(target, firstYear)]: match }
  }
}

export interface Suggestion {
  id: string
  names: string[]
  target: string
  city?: string
  match?: PosterMatch
  typo?: boolean
  related?: boolean
}

export function cinemaSuggestions(sites: Site[]) {
  const forms = new Map<string, Site[]>()
  const branches = new Map<string, { site: Site; core: string }[]>()
  const exact: Suggestion[] = [], similar: Suggestion[] = []
  function suggest(group: Site[], output: Suggestion[]) {
    const { city, name: target } = group[0]
    const names = group.map(s => s.name)
    const id = city + '\n' + [...names].sort().join('\u001f')
    output.push({ id, names, target, city })
  }
  const sorted = [...sites].sort((a, b) => b.records.length - a.records.length || (a.name < b.name ? -1 : 1))
  for (const site of sorted) {
    const key = cinemaKey(site.city, comparableName(site.name))
    const same = forms.get(key) ?? []
    same.push(site)
    forms.set(key, same)
    if (same.length > 1) continue
    const core = cinemaCore(site.name)
    if (core.length < 2) continue
    const chain = cinemaKey(site.city, site.chain)
    const others = branches.get(chain) ?? []
    for (const other of others) {
      if (core.includes(other.core) || other.core.includes(core)) suggest([other.site, site], similar)
    }
    others.push({ site, core })
    branches.set(chain, others)
  }
  for (const group of forms.values()) if (group.length > 1) suggest(group, exact)
  return [...exact, ...similar]
}
