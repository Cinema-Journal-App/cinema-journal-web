import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUpDown, CalendarDays, ImageDown, ListFilter, Pencil, Search, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { filterRecords, initialFilters, posterRows, resolveVisits, searchCinemas, shortDate, type Filters, type History, type OpenDetail } from '@/lib/library'
import { ChainMark } from '@/components/BrandMarks'
import { getPosterCache, subscribePosters } from '@/lib/tmdb'
import { cinemaLabels, cinemaSites } from '@/lib/viewingMap'
import { formatCategory, listRegions, rankedValues, viewingYear, type MovieRecord } from '@/types/movie'
import { sortRecords, type SortKey } from '@/lib/records'
import PosterWall from './PosterWall'
import RecordsTable from './RecordsTable'
import Screening from './Screening'
import JournalGrid, { type GridPosition } from './JournalGrid'
import Featured from './Featured'
import { HomePickupBanner } from './PickupDialog'
import { useToday } from '@/hooks/useToday'
import type { PickupReady } from '@/lib/pickupCodes'

interface Props {
  tab: string
  focus?: MovieRecord
  records: MovieRecord[]
  films: Map<string, History>
  photoIds: Set<string>
  pickups?: PickupReady[]
  onOpenPickup?: (item: PickupReady) => void
  filters: Filters
  onChange: (filters: Filters) => void
  onOpen: OpenDetail
  onCinema: (key: string) => void
  onNeedSettings: () => void
  onEdit: (record: MovieRecord) => void
  onShare: (record: MovieRecord) => void
  onDelete: (record: MovieRecord) => void
  onDeleteMany: (list: MovieRecord[]) => boolean
  onSetRegion: (ids: string[], region: string) => boolean
}

const sortOptions = [
  ['date-desc', '最新观影'], ['date-asc', '最早观影'], ['price-desc', '票价从高到低'],
  ['price-asc', '票价从低到高'], ['title-asc', '片名 A–Z'], ['title-desc', '片名 Z–A'],
]

function Choice({ label, value, values, onChange, labels, prefix, suffix = '' }: {
  label: string; value: string; values: string[]; labels?: Map<string, string>; onChange: (value: string) => void; prefix?: React.ReactNode; suffix?: string
}) {
  return <Select value={value || '__all__'} onValueChange={v => onChange(v === '__all__' ? '' : v)}>
    <SelectTrigger aria-label={label} className="w-full min-w-0 gap-1.5 bg-card px-2.5 [&>span]:truncate">
      {prefix}<SelectValue />
    </SelectTrigger>
    <SelectContent className="max-h-72 max-w-[90vw]">
      <SelectItem value="__all__">全部{label}</SelectItem>
      {values.map(v => <SelectItem key={v} value={v}>{labels?.get(v) ?? v}{suffix}</SelectItem>)}
    </SelectContent>
  </Select>
}

export default function Library({ tab, focus, records, films, filters: f, photoIds, pickups, onOpenPickup, onOpen, onCinema, onChange, onNeedSettings, ...actions }: Props) {
  const posters = useSyncExternalStore(subscribePosters, getPosterCache)
  const filtered = useMemo(() => filterRecords(records, f, posters, photoIds), [records, f, posters, photoIds])
  const [byFilm, setByFilm] = useState(() => localStorage.getItem('movie-db-wall-by-film') === 'true')
  const playlist = useMemo(() => tab === 'wall' && byFilm ? posterRows(filtered, true).map(r => r.record) : filtered,
    [filtered, tab, byFilm])
  const matches = useMemo(() => searchCinemas(records, f), [records, f])
  const regions = useMemo(() => listRegions(records), [records])
  const years = useMemo(() => [...new Set(records.map(viewingYear))].sort((a, b) => b - a).map(String), [records])
  const categories = useMemo(() => rankedValues(sortRecords(records, 'date', true).map(formatCategory)), [records])
  const sites = useMemo(() => cinemaSites(records), [records])
  const cinemas = useMemo(() => cinemaLabels(sites.filter(s => !f.region || s.city === f.region)), [sites, f.region])
  useEffect(() => {
    if (f.cinemaKey && !cinemas.has(f.cinemaKey)) onChange({ ...f, cinemaKey: '' })
  }, [cinemas, f, onChange])
  const count = [f.region, f.cinemaKey, f.month, f.category, f.photos].filter(Boolean).length
  const active = !!(count || f.year || f.q.trim())
  const [expanded, setExpanded] = useState(!!count)
  const [menu, setMenu] = useState<{ id: string; ids: string[] }>()
  const menuRows = useMemo(() => resolveVisits(records, menu?.ids), [records, menu])
  const selected = menuRows.find(r => r.id === menu?.id)
  const [pageReset, resetPage] = useState(0)
  const today = useToday()
  const positionRef = useRef<GridPosition>(null)
  function change(patch: Partial<Filters>) {
    positionRef.current = null
    onChange({ ...f, ...patch })
    resetPage(p => p + 1)
  }
  const clear = () => change(initialFilters)
  const feed = { all: records, records: filtered, films, photoIds, onOpen, positionRef, focus, today,
    onMenu: (record: MovieRecord, rows: MovieRecord[]) => setMenu({ id: record.id, ids: rows.map(r => r.id) }), groupByYear: f.sort === 'date' }
  return <div className="space-y-4">
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:min-w-[12rem] sm:flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input id="records-search" value={f.q} onChange={e => change({ q: e.target.value })}
            aria-label="搜索片库" placeholder="搜索片名、影院、座位或随笔…" className="bg-card pl-9 pr-9" />
          {f.q ? <button aria-label="清空关键词" className="absolute right-0 top-0 p-2.5" onClick={() => change({ q: '' })}><X size={16} /></button>
            : <kbd className="absolute right-2.5 top-2 hidden rounded border px-1.5 text-xs text-muted-foreground sm:block">/</kbd>}
        </div>
        <div className="min-w-0 flex-1 sm:flex-none">
          <Choice label="年份" value={f.year} values={years} onChange={year => change({ year })} suffix=" 年" prefix={<CalendarDays className="hidden sm:block" />} />
        </div>
        <Select value={f.sort + (f.desc ? '-desc' : '-asc')} onValueChange={v => change({ sort: v.split('-')[0] as SortKey, desc: v.endsWith('-desc') })}>
          <SelectTrigger aria-label="排序" className="gap-1.5 bg-card px-2.5 max-sm:[&>svg:last-child]:hidden">
            <ArrowUpDown /><span className="hidden sm:inline"><SelectValue /></span>
          </SelectTrigger>
          <SelectContent>{sortOptions.map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant={expanded ? 'secondary' : 'outline'} className="gap-1.5 px-2.5" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          <ListFilter className="hidden min-[365px]:block" />筛选{count > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[11px] text-stone-900">{count}</span>}
        </Button>
        <Screening records={playlist} all={records} />
      </div>
      {expanded && <div className="grid grid-cols-2 items-center gap-2 rounded-xl border bg-muted/30 p-3 md:grid-cols-[1fr_1fr_1.2fr_2fr_auto]">
        <Choice label="月份" value={f.month} values={Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))}
          suffix=" 月" onChange={month => change({ month })} />
        <Choice label="地区" value={f.region} values={regions} onChange={region => {
          const selected = sites.find(site => site.key === f.cinemaKey)
          change({ region, cinemaKey: selected?.city === region ? selected.key : '' })
        }} />
        <Choice label="制式" value={f.category} values={categories} onChange={category => change({ category })} />
        <Choice label="影院" value={f.cinemaKey} values={[...cinemas.keys()]} labels={cinemas} onChange={cinemaKey => change({ cinemaKey })} />
        <label className="col-span-2 flex cursor-pointer items-center gap-2 py-1 text-sm md:col-span-1 md:px-2">
          <Checkbox checked={f.photos} onCheckedChange={v => change({ photos: !!v })} />仅有原图
        </label>
      </div>}
      {active && <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        <span>找到 {filtered.length} 场 · {new Set(filtered.map(r => r.title)).size} 部影片</span>
        {!expanded && <span className="max-w-full truncate">{[f.month && f.month + ' 月', f.region, f.category, cinemas.get(f.cinemaKey), f.photos && '有原图'].filter(Boolean).join(' · ')}</span>}
        {f.q && (count > 0 || f.year) && <button className="py-1 text-amber-700 hover:underline dark:text-amber-400"
          onClick={() => change({ ...initialFilters, q: f.q, sort: f.sort, desc: f.desc })}>仅保留关键词</button>}
        <button className="inline-flex items-center gap-1 py-1 text-amber-700 dark:text-amber-400" onClick={clear}>
          <X size={13} />{f.q ? '清空搜索与筛选' : '清除筛选'}
        </button>
      </div>}
    </div>
    {!!matches.length && <section aria-label="匹配的影院" className="flex gap-2 overflow-x-auto pb-1">
      {matches.map(site => <button key={site.key} onClick={() => onCinema(site.key)}
        className="flex max-w-[86%] shrink-0 items-center gap-2.5 rounded-xl border bg-card px-3 py-2 text-left hover:border-amber-500/60">
        <ChainMark name={site.name} date={site.records[0].date} size={26} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{site.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{site.city || '未填城市'} · {site.records.length} 场</span>
        </span>
      </button>)}
    </section>}
    {!active && tab !== 'records' && pickups && pickups.length > 0 && onOpenPickup && (
      <HomePickupBanner pickups={pickups} today={today} onOpenPickup={onOpenPickup} />
    )}
    {!active && tab !== 'records' && records.length > 1 && <Featured key={today} today={today} records={records} onOpen={onOpen} />}
    {filtered.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
      <p>没有匹配的记录</p><Button className="mt-3" onClick={clear} variant="outline">查看全部记录</Button>
    </div> : tab === 'records' ? <RecordsTable key={pageReset} records={records} filtered={filtered} films={films} photoIds={photoIds} onOpen={onOpen}
      regions={regions} sortKey={f.sort} sortDesc={f.desc} onSort={sort => change({ sort, desc: f.sort === sort ? !f.desc : sort !== 'title' })} {...actions} />
      : tab === 'wall' ? <PosterWall {...feed} byFilm={byFilm} onByFilm={value => {
        setByFilm(value)
        localStorage.setItem('movie-db-wall-by-film', String(value))
      }} onNeedSettings={onNeedSettings} />
      : <JournalGrid {...feed} />}
    {selected && <Dialog open onOpenChange={open => !open && setMenu(undefined)}>
      <DialogContent aria-describedby={undefined} className="gap-2 p-5 sm:max-w-sm">
        <DialogTitle className="break-words pr-6 text-left">{selected.title}</DialogTitle>
        <p className="text-sm text-muted-foreground">{[shortDate(selected.date), selected.cinema].filter(Boolean).join(' · ')}</p>
        <div className="mt-2 grid grid-cols-2 gap-2 [&_button]:h-11">
          <Button variant="outline" onClick={() => { setMenu(undefined); actions.onEdit(selected) }}><Pencil />编辑记录</Button>
          <Screening records={menuRows} all={records} initial={menuRows.indexOf(selected)} />
          <Button variant="outline" onClick={() => { setMenu(undefined); actions.onShare(selected) }}><ImageDown />分享票根</Button>
          <Button variant="outline" className="text-rose-600" onClick={() => { setMenu(undefined); actions.onDelete(selected) }}><Trash2 />删除记录</Button>
        </div>
      </DialogContent>
    </Dialog>}
  </div>
}
