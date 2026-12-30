import { isUnknownCinema, type MovieRecord } from '@/types/movie'
import { sortRecords, titleOrder, type CinemaCorrection } from './records'
import { cinemaChain } from './brands'

export type Place = NonNullable<CinemaCorrection['location']>
export type Point = Pick<Place, 'latitude' | 'longitude'>
export interface Site { key: string; name: string; city: string; chain: string; records: MovieRecord[] }

export function cinemaKey(city: string, name: string) {
  return city.trim() + '\n' + name.trim()
}

/** 同名的异地分店各自统计。已知影院即使没填城市也可以在总览补全。 */
export function cinemaSites(records: MovieRecord[]) {
  const sites = new Map<string, Site>()
  for (const record of sortRecords(records, 'date', true)) {
    const city = record.region.trim()
    const name = record.cinema.trim()
    if (isUnknownCinema(name)) continue
    const key = cinemaKey(city, name)
    const site = sites.get(key) ?? { key, city, name, chain: cinemaChain(name), records: [] as MovieRecord[] }
    site.records.push(record)
    sites.set(key, site)
  }
  return [...sites.values()].sort((a, b) => b.records.length - a.records.length ||
    b.records[0].date.localeCompare(a.records[0].date) || titleOrder.compare(a.name, b.name) || titleOrder.compare(a.city, b.city))
}

export function cinemaLabels(sites: Site[], displayName = (name: string) => name) {
  const counts = new Map<string, number>()
  for (const site of sites) counts.set(site.name, (counts.get(site.name) ?? 0) + 1)
  return new Map(sites.map(({ key, city, name }) =>
    [key, (counts.get(name)! > 1 ? (city || '未填城市') + ' · ' : '') + displayName(name)]))
}

export function viewingCities(records: MovieRecord[]) {
  const cities = new Map<string, Site[]>()
  for (const site of cinemaSites(records)) {
    if (!site.city) continue
    const sites = cities.get(site.city) ?? []
    sites.push(site)
    cities.set(site.city, sites)
  }
  return [...cities].map(([name, cinemas]) => ({
    name, cinemas, visits: cinemas.reduce((n, site) => n + site.records.length, 0),
  })).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'zh'))
}

interface Feature {
  properties: { name?: string; country?: string; state?: string; city?: string; street?: string; housenumber?: string; type?: string }
  geometry: { coordinates: [number, number] }
}

export async function searchPlaces(query: string, signal: AbortSignal, center?: Point, citiesOnly = false): Promise<Place[]> {
  const params = new URLSearchParams({ q: query, limit: '8' })
  if (center) {
    params.set('lat', String(center.latitude))
    params.set('lon', String(center.longitude))
  }
  const response = await fetch('https://photon.komoot.io/api/?' + params, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
  if (!response.ok) throw new Error('地点查询失败')
  const { features }: { features: Feature[] } = await response.json()
  return features.flatMap(({ properties: p, geometry }) => {
    if (!p.name || (citiesOnly && !['city', 'district', 'county', 'state', 'locality'].includes(p.type ?? ''))) return []
    const [longitude, latitude] = geometry.coordinates
    const address = [...new Set([p.country, p.state, p.city, p.street, p.housenumber].filter(Boolean))].join(' ')
    return [{ name: p.name, address, latitude, longitude }]
  })
}
