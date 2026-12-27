import { useMemo, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ChevronRight, MapPin, Pencil, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { ChainMark, FormatMark } from '@/components/BrandMarks'
import PosterArt from '@/components/PosterArt'
import VisitList from '@/components/VisitList'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { nativePreferences, savePreferences } from '@/lib/backup'
import { type History, shortDate, type OpenDetail } from '@/lib/library'
import { comparableName, foldSearch } from '@/lib/brands'
import { cinemaSuggestions, type Catalog, type Change, type Suggestion } from '@/lib/organize'
import { titleSuggestions } from '@/lib/titleSuggestions'
import { spendByCurrency } from '@/lib/stats'
import { findPoster, getPosterEntries, getTmdbKey, subscribePosters } from '@/lib/tmdb'
import { cinemaKey, cinemaSites, type Site } from '@/lib/viewingMap'
import { formatPrice, isUnknownCinema, type MovieRecord } from '@/types/movie'
import ChangeDialog, { type EditGroup } from './ChangeDialog'
import RematchDialog from './RematchDialog'

interface Props {
  mode: Catalog
  initialSite?: string
  records: MovieRecord[]
  films: Map<string, History>
  onOpen: OpenDetail
  onEdit: (r: MovieRecord) => void
  onChange: (change: Change) => boolean
  onMap: (site: Site) => void
  onNeedSettings: () => void
  onClose: () => void
}

const pageSize = 60
const ignoredKey = (item: Suggestion) => item.city !== undefined ? 'ignoredCinemaMerges'
  : item.match ? 'ignoredMatchReviews' : 'ignoredTitleFixes'

export default function CatalogDialog({ mode, initialSite, records, films, onOpen, onEdit, onChange, onMap, onNeedSettings, onClose }: Props) {
  const titles = mode === 'titles'
  const [query, setQuery] = useState('')
  const [city, setCity] = useState('')
  const [chain, setChain] = useState('')
  const [order, setOrder] = useState('visits')
  const [selection, setSelection] = useState(initialSite ?? '')
  const [pending, setPending] = useState<EditGroup>()
  const [ignored, setIgnored] = useState(nativePreferences)
  const [review, setReview] = useState(false)
  const [limit, setLimit] = useState(pageSize)
  const [rematch, setRematch] = useState('')
  const posters = useSyncExternalStore(subscribePosters, getPosterEntries)
  const sites = useMemo(() => titles ? [] : cinemaSites(records), [records, titles])
  const missing = useMemo(() => titles || city || query || chain ? [] : records.filter(r => isUnknownCinema(r.cinema)),
    [records, titles, city, query, chain])
  const proposals = useMemo(() => titles ? titleSuggestions(films, posters) : cinemaSuggestions(sites),
    [sites, titles, films, posters])
  const visible = proposals.filter(s => !ignored[ignoredKey(s)]?.includes(s.id))
  const hidden = titles ? (ignored.ignoredTitleFixes?.length ?? 0) + (ignored.ignoredMatchReviews?.length ?? 0)
    : ignored.ignoredCinemaMerges?.length ?? 0
  const selected = sites.find(s => s.key === selection)
  const regions = [...new Set(sites.map(s => s.city).filter(Boolean))]
  const inCity = city ? sites.filter(s => (s.city || '未填城市') === city) : sites
  const chains = [...new Set(inCity.map(s => s.chain))].filter(Boolean)
  const tokens = foldSearch(query.trim()).split(/\s+/)
  const matches = (text: string) => tokens.every(t => foldSearch(text).includes(t))
  const list = inCity.filter(s => (!chain || s.chain === chain) && matches([s.city, s.name, s.chain].join(' ')))
  if (order === 'recent') list.sort((a, b) => b.records[0].date.localeCompare(a.records[0].date))
  if (order === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  const term = comparableName(foldSearch(query))
  const library = useMemo(() => titles ? [...films].filter(([name]) => !term || comparableName(foldSearch(name)).includes(term))
    .sort(([, a], [, b]) => b.visits.at(-1)!.date.localeCompare(a.visits.at(-1)!.date)) : [], [films, titles, term])
  const total = review ? visible.length : titles ? library.length : list.length + missing.length
  const editSite = (s: Site) => setPending({ rows: s.records, target: s.name, city: s.city })
  const heading = selected ? selected.name : titles ? '片名纠错' : '影院总览'

  function saveIgnored(patch: Parameters<typeof savePreferences>[0]) {
    savePreferences(patch)
    setIgnored({ ...ignored, ...patch })
  }

  function apply(change: Change) {
    if (!onChange(change)) return
    if ('region' in change.patch && change.patch.cinema) {
      setSelection(cinemaKey(change.patch.region, change.patch.cinema))
      if (city && city !== change.patch.region) setCity('')
      setChain('')
      setQuery('')
      setReview(false)
    }
    setPending(undefined)
    toast.success(`已更新 ${change.ids.length} 场观影`)
  }

  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()}
      className="flex h-[100dvh] max-w-full flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-[min(84dvh,800px)] sm:max-w-2xl sm:rounded-2xl">
      <div className="flex min-h-14 shrink-0 items-center gap-2 border-b px-4 pr-12">
        {selected && <Button variant="ghost" size="icon" aria-label="返回影院总览" onClick={() => setSelection('')}><ArrowLeft /></Button>}
        <DialogTitle className="truncate text-lg">{heading}</DialogTitle>
        {!selected && <span className="ml-auto text-xs text-muted-foreground">{titles ? films.size + ' 部影片'
          : `${sites.length} 家影院 · ${regions.length} 座城市 · ${new Set(sites.map(s => s.chain)).size} 个院线`}</span>}
      </div>
      {selected ? <CinemaDetail key={selected.key} site={selected} onOpen={onOpen} onMap={() => onMap(selected)} onEdit={() => editSite(selected)} />
        : <>
          <div className="flex flex-col gap-3 border-b p-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input aria-label={titles ? '搜索片名' : '搜索影院或城市'} placeholder={titles ? '搜索片名以改名或合并' : '搜索影院或城市'}
                  className="pl-9 pr-8" value={query} onChange={e => { setQuery(e.target.value); setReview(false); setLimit(pageSize) }} />
                {query && <button className="absolute right-0 top-0 p-2" aria-label="清空搜索" onClick={() => { setQuery(''); setLimit(pageSize) }}><X size={16} /></button>}
              </div>
              {!titles && <select aria-label="影院排序" className="rounded-lg border bg-background px-2 text-sm" value={order} onChange={e => setOrder(e.target.value)}>
                <option value="visits">到访最多</option><option value="recent">最近去过</option><option value="name">影院名称</option>
              </select>}
            </div>
            {!titles && <div className="flex items-center gap-2">
              <select aria-label="选择城市" className="h-8 max-w-32 shrink-0 rounded-lg border bg-background px-1 text-sm" value={city}
                onChange={e => {
                  const name = e.target.value
                  setCity(name)
                  setLimit(pageSize)
                  if (!sites.some(s => (!name || (s.city || '未填城市') === name) && s.chain === chain)) setChain('')
                  setReview(false)
                }}>
                <option value="">全部城市</option>{regions.map(c => <option key={c}>{c}</option>)}
                {sites.some(s => !s.city) && <option>未填城市</option>}
              </select>
              <div className="flex gap-1 overflow-x-auto p-0.5">
                {chains.map(c => <button className="h-7 shrink-0 rounded-full border px-3 text-xs hover:border-amber-500 aria-pressed:border-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-stone-950"
                  key={c} aria-pressed={c === chain} onClick={() => { setChain(chain === c ? '' : c); setReview(false); setLimit(pageSize) }}>{c}</button>)}
              </div>
            </div>}
            {(!!visible.length || !!hidden) && <button className="flex items-center justify-between rounded-lg bg-amber-500/10 px-3 py-2 text-left text-sm text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
              aria-expanded={review} onClick={() => { setReview(!review); setLimit(pageSize) }}>
              {review ? '返回全部' : titles ? '核对片名与海报' : '影院合并与纠错'}
              <span className="flex items-center gap-1 text-xs">{visible.length} 组建议 <ChevronRight size={14} /></span>
            </button>}
          </div>
          <div key={review ? 'review' : query + city + chain + order} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:px-5"
            onScroll={({ currentTarget: el }) => {
              if (limit < total && el.scrollHeight - el.scrollTop - el.clientHeight < 320) setLimit(limit + pageSize)
            }}>
            {review ? <div className="space-y-3">
              {visible.slice(0, limit).map(item => {
                const key = ignoredKey(item)
                const rows = records.filter(r => titles ? item.names.includes(r.title) : r.region === item.city && item.names.includes(r.cinema))
                return <div key={item.id} className="space-y-2 rounded-xl border p-4">
                  <div className="text-xs text-muted-foreground">{item.typo ? '可能有错别字' : item.match ? (item.related ? '核对片名与副标题' : '海报匹配的片名不同') : titles ? '片名写法相近' : (item.city || '未填城市') + ' · 影院名相近'} · {rows.length} 场</div>
                  {item.names.map(n => <p key={n} className="break-words text-sm font-semibold">{n}</p>)}
                  {item.typo && <p className="break-words text-sm">建议使用《{item.target}》</p>}
                  {item.match && <p className="break-words text-sm">匹配到《{item.match.title}》{item.match.year}</p>}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Button size="sm" onClick={() => setPending({ rows, target: item.target, city: item.city })}>
                      {item.match ? '采用匹配片名' : item.typo ? '核对改名' : '选择保留名称'}</Button>
                    {item.match && <Button variant="outline" size="sm" onClick={() => getTmdbKey() ? setRematch(item.names[0]) : onNeedSettings()}>换海报</Button>}
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => saveIgnored({ [key]: [...(ignored[key] ?? []), item.id] })}>
                      {titles ? '忽略' : '不是同一家'}</Button>
                  </div>
                </div>
              })}
              {!visible.length && <Empty label="没有待核对的建议" />}
              {!!hidden && <Button className="w-full" variant="outline" onClick={() => saveIgnored(titles
                ? { ignoredTitleFixes: [], ignoredMatchReviews: [] } : { ignoredCinemaMerges: [] })}>恢复已忽略的建议（{hidden}）</Button>}
            </div> : titles ? <div className="divide-y">
              {!library.length && <Empty label="没有找到影片" />}
              {library.slice(0, limit).map(([name, { visits, firstYear }]) => {
                const r = visits[visits.length - 1]
                return <div key={name} className="flex items-center gap-2 py-1.5">
                  <button className="flex min-w-0 flex-1 items-center gap-3 rounded p-1 text-left hover:bg-muted"
                    onClick={() => onOpen(r, [...visits].reverse())}>
                    <span className="relative aspect-[2/3] w-9 shrink-0 rounded"><PosterArt record={r} size="w154" match={findPoster(posters, name, firstYear)?.match} /></span>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{name}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{visits.length} 场 · {shortDate(r.date)}</span></span>
                  </button>
                  <Button size="sm" variant="outline" onClick={() => setPending({ rows: visits, target: name })}>改名</Button>
                </div>
              })}
            </div> : <div className="divide-y">
              {!list.length && <Empty label="没有匹配的影院" />}
              {list.slice(0, limit).map(site => <button key={site.key} onClick={() => setSelection(site.key)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted">
                <ChainMark name={site.name} date={site.records[0].date} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{site.name}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{site.city || '未填城市'} · 最近 {shortDate(site.records[0].date)}</span>
                </span>
                <span className="text-sm tabular-nums">{site.records.length} 场</span><ChevronRight size={16} className="text-muted-foreground" />
              </button>)}
              {limit > list.length && !!missing.length && <div className="space-y-2 pt-3">
                <h3 className="px-2 text-sm font-medium">没填影院 · {missing.length} 场</h3>
                {missing.slice(0, limit - list.length).map(r => <button className="flex w-full items-center justify-between rounded-lg bg-muted/60 p-3 text-left text-sm"
                  key={r.id} onClick={() => onEdit(r)}>
                  <span className="line-clamp-1">{r.title} · {shortDate(r.date)}</span><Pencil size={14} />
                </button>)}
              </div>}
            </div>}
            {limit < total && <Button className="w-full" variant="ghost" onClick={() => setLimit(limit + pageSize)}>
              显示更多（{limit} / {total}）</Button>}
          </div>
        </>}
      {pending && <ChangeDialog records={records} group={pending} onApply={apply} onClose={() => setPending(undefined)} />}
      {rematch && <RematchDialog title={rematch} year={films.get(rematch)!.firstYear} onClose={() => setRematch('')} onNeedSettings={onNeedSettings} />}
    </DialogContent>
  </Dialog>
}

function Empty({ label }: { label: string }) {
  return <p className="p-5 text-center text-sm text-muted-foreground">{label}</p>
}

function CinemaDetail({ site, onEdit, onOpen, onMap }: { site: Site; onEdit: () => void; onOpen: OpenDetail; onMap: () => void }) {
  const rows = site.records
  const spend = spendByCurrency(rows).map(s => formatPrice(s.spend, s.currency))
  return <div className="space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
    <div className="flex flex-wrap items-center gap-2">
      <ChainMark name={site.name} size={36} date={rows[0].date} />
      <div className="mr-auto">
        <div className="font-medium">{site.city || '未填城市'} · {rows.length} 场{spend.length > 0 && ' · ' + spend.join(' / ')}</div>
        <div className="text-xs tabular-nums text-muted-foreground">{shortDate(rows[rows.length - 1].date)} — {shortDate(rows[0].date)}</div>
      </div>
      {site.city && <Button variant="outline" size="sm" onClick={onMap}><MapPin />位置</Button>}
      <Button variant="outline" size="sm" onClick={onEdit}><Pencil />修改影院</Button>
    </div>
    <div className="space-y-2 rounded-xl bg-muted/50 p-3">
      {(['special', 'format', 'hall'] as const).map(key => {
        const counts = new Map<string, number>()
        for (const r of rows) {
          const name = r[key]
          if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
        }
        return !!counts.size && <div key={key} className="flex items-start gap-2 text-xs">
          <span className="w-10 shrink-0 pt-1.5 text-muted-foreground">{{ special: '特效厅', format: '制式', hall: '影厅' }[key]}</span>
          <div className="flex min-w-0 flex-wrap gap-1.5">{[...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) =>
            <span key={name} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-card px-2 py-1">
              {key === 'hall' ? name : key === 'special' ? <FormatMark special={name} /> : <FormatMark format={name} />}
              <b className="shrink-0 tabular-nums text-muted-foreground">× {count}</b>
            </span>)}</div>
        </div>
      })}
    </div>
    <VisitList records={rows} showHall onOpen={onOpen} />
  </div>
}
