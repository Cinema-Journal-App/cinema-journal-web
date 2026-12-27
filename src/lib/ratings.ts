import { mediaRequest } from './mediaStore'
import { getTmdbKey } from './tmdb'

export const OMDB_KEY_STORAGE = 'movie-db-omdb-key'

export async function checkTmdb(key: string, signal: AbortSignal) {
  const res = await fetch('https://api.tmdb.org/3/configuration?api_key=' + encodeURIComponent(key), { signal })
  if (res.status === 401) throw new Error(key.startsWith('eyJ') ? '这里需要 32 位 v3 API Key，请勿使用 v4 读取令牌' : 'TMDB API Key 无效')
  if (!res.ok) throw new Error(`TMDB 请求失败（HTTP ${res.status}）`)
}

export async function omdbRatings(key: string, id: string, signal: AbortSignal) {
  const params = new URLSearchParams({ apikey: key, i: id })
  const res = await fetch('https://www.omdbapi.com/?' + params, { signal })
  const data = await res.json()
  if (/limit/i.test(data.Error)) throw new Error('OMDb 请求额度已用完')
  if (res.status === 401 || /invalid api key/i.test(data.Error)) throw new Error('OMDb Key 无效，新申请的 Key 请先通过邮件激活')
  if (!res.ok || data.Response === 'False') throw new Error('OMDb 暂时无法提供评分')
  const values = new Map<string, string>()
  for (const { Source, Value } of data.Ratings ?? []) if (Value && Value !== 'N/A') values.set(Source, Value)
  if (data.imdbRating && data.imdbRating !== 'N/A') values.set('Internet Movie Database', data.imdbRating + '/10')
  if (data.Metascore && data.Metascore !== 'N/A') values.set('Metacritic', data.Metascore + '/100')
  const labels: Record<string, string> = { 'Internet Movie Database': 'IMDb', 'Rotten Tomatoes': '烂番茄', Metacritic: 'Metacritic' }
  const ratings = Object.entries(labels).flatMap(([source, label]) => values.has(source) ? [label + ' ' + values.get(source)] : [])
  const imdbVotes = Number(data.imdbVotes?.replaceAll(',', '')) || undefined
  return { ratings, imdbVotes }
}

interface MovieInfo {
  original_title?: string
  release_date?: string
  runtime?: number
  overview?: string
  tagline?: string
  production_countries?: { iso_3166_1: string; name?: string }[]
  genres?: { name: string }[]
  credits?: { cast?: { name: string; order?: number }[]; crew?: { name: string; job: string }[] }
  vote_count?: number
  vote_average?: number
  imdb_id?: string
}

async function details(id: number, signal: AbortSignal) {
  const query = new URLSearchParams({ api_key: getTmdbKey(), language: 'zh-CN', append_to_response: 'credits' })
  const res = await fetch(`https://api.tmdb.org/3/movie/${id}?${query}`, { signal })
  if (!res.ok) throw new Error('影片资料暂时无法加载')
  const data: MovieInfo = await res.json()
  const region = new Intl.DisplayNames('zh-CN', { type: 'region' })
  const ratings = (data.vote_count ?? 0) >= 10 && data.vote_average != null ? [`TMDB ${data.vote_average.toFixed(1)}/10`] : []
  return {
    ratings, votes: data.vote_count, originalTitle: data.original_title, release: data.release_date, runtime: data.runtime,
    imdb: data.imdb_id?.startsWith('tt') ? data.imdb_id : undefined, tagline: data.tagline?.trim(),
    countries: data.production_countries?.map(c => c.iso_3166_1 ? region.of(c.iso_3166_1) : c.name).filter(Boolean).join(' / '),
    overview: data.overview?.trim(), genres: data.genres?.map(g => g.name).join(' / '),
    directors: [...new Set(data.credits?.crew?.filter(c => c.job === 'Director').map(c => c.name))].join('、'),
    cast: data.credits?.cast?.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
      .map(c => c.name).filter(Boolean).slice(0, 5).join('、'),
  }
}

type FilmInfo = Awaited<ReturnType<typeof details>> & { imdbVotes?: number; ratingsError?: string }
type CacheEntry<T> = { data: T; updatedAt: number }

async function cached<T>(store: 'films' | 'ratings', key: string | number, days: number, signal: AbortSignal,
  load: (() => Promise<T>) | undefined, display: (value: T) => void) {
  const saved: CacheEntry<T> | undefined = await mediaRequest(store, 'readonly', s => s.get(key)).catch(() => undefined)
  signal.throwIfAborted()
  if (saved) {
    display(saved.data)
    if (Date.now() - saved.updatedAt < days * 86_400_000) return saved.data
  }
  if (!load) return saved?.data
  const data = await load().catch(error => {
    if (!saved) throw error
    return undefined
  })
  signal.throwIfAborted()
  if (!data) return saved?.data
  display(data)
  void mediaRequest(store, 'readwrite', s => s.put({ updatedAt: Date.now(), data }, key)).catch(() => {})
  return data
}

/** 影片资料和评分分开过期，离线时沿用本机内容。 */
export async function filmInfo(id: number, signal: AbortSignal, display: (value: FilmInfo) => void) {
  const info = await cached('films', id, 14, signal, getTmdbKey() ? () => details(id, signal) : undefined, display)
  const key = localStorage.getItem(OMDB_KEY_STORAGE)
  const imdb = info?.imdb
  if (!imdb) return
  await cached('ratings', imdb, 3, signal, key ? () => omdbRatings(key, imdb, signal) : undefined, extra => {
    display({ ...info, imdbVotes: extra.imdbVotes, ratings: [...info.ratings, ...extra.ratings] })
  }).catch(error => {
    if (!signal.aborted) display({ ...info, ratingsError: error instanceof TypeError ? 'OMDb 暂时无法连接' : error.message })
  })
}

export type { FilmInfo }
