import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Image as ImageIcon, Play } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ChainMark, FormatMark } from '@/components/BrandMarks'
import PosterArt, { PosterCaption } from '@/components/PosterArt'
import TimeScrubber, { type MonthMark } from '@/components/TimeScrubber'
import { ensurePosters, findPoster, getPosterCache, getTmdbKey, subscribePosters } from '@/lib/tmdb'
import { posterRows, sequence, shortDate, upcomingLabel, type History, type OpenDetail } from '@/lib/library'
import { formatPrice, isUnknownCinema, viewingYear, type MovieRecord } from '@/types/movie'
import { spendByCurrency } from '@/lib/stats'
import Screening from './Screening'

export interface GridPosition {
  record: MovieRecord
  inset: number
}

export interface GridProps {
  today: string
  all: MovieRecord[]
  records: MovieRecord[]
  films: Map<string, History>
  photoIds: Set<string>
  groupByYear: boolean
  onOpen: OpenDetail
  onMenu: (record: MovieRecord, rows: MovieRecord[]) => void
  positionRef: React.RefObject<GridPosition | null>
  focus?: MovieRecord
}

const toolbar = 58

/** 按整行留出高度。月份跳转和滚动使用同一套行坐标，视口外不创建海报节点。 */
export default function JournalGrid({ all, records, films, photoIds, groupByYear, onOpen, onMenu, positionRef, focus, today, byFilm = false, wallColumns }: GridProps & {
  byFilm?: boolean
  wallColumns?: number
}) {
  const cache = useSyncExternalStore(subscribePosters, getPosterCache)
  const key = getTmdbKey()
  const root = useRef<HTMLDivElement>(null)
  const press = useRef<ReturnType<typeof setTimeout>>(undefined)
  const openedMenu = useRef(false)
  const [monthMenu, setMonthMenu] = useState<number>()
  const [view, setView] = useState(() => ({ top: 0, height: innerHeight, width: Math.min(1112, innerWidth - 24) }))
  useLayoutEffect(() => {
    const el = root.current!
    function measure() {
      const rect = el.getBoundingClientRect()
      const top = Math.floor(-rect.top / 400) * 400
      setView(old => old.top === top && old.width === rect.width && old.height === innerHeight
        ? old : { top, width: rect.width, height: innerHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      clearTimeout(press.current)
      observer.disconnect()
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [])

  const columns = wallColumns ?? (view.width >= 728 ? 2 : 1)
  const gap = wallColumns && view.width < 600 ? 8 : 12
  const cardWidth = (view.width - gap * (columns - 1)) / columns
  const itemHeight = wallColumns ? cardWidth * 1.5 + 48 : cardWidth < 410 ? 166 : 180
  const stride = itemHeight + gap
  const { groups, marks, height } = useMemo(() => {
    const years = new Map<number, ReturnType<typeof posterRows>>()
    for (const entry of posterRows(records, byFilm)) {
      const year = groupByYear ? viewingYear(entry.record) : 0
      const items = years.get(year) ?? []
      items.push(entry)
      years.set(year, items)
    }
    const marks: MonthMark[] = []
    let height = 0
    const groups = [...years].map(([year, items]) => {
      const top = height
      const rows = items.map(e => e.record)
      const spend = !wallColumns && year ? spendByCurrency(rows).map(e => formatPrice(e.spend, e.currency)).join(' · ') : ''
      const stacked = !!spend && view.width < 150 + spend.length * 7
      const start = top + (year ? (stacked ? 58 : 42) : 0)
      const months: MonthMark[] = []
      if (year) rows.forEach((r, index) => {
        const label = r.date.slice(0, 7)
        if (!/^\d{4}\.\d{2}$/.test(label)) return
        const last = months.at(-1)
        if (last?.label === label) last.count++
        else months.push({ label, count: 1, offset: !index ? top : start + Math.floor(index / columns) * stride })
      })
      marks.push(...months)
      height = start + Math.ceil(items.length / columns) * stride - gap + 24
      return { year, items, rows, top, start, spend, stacked, months }
    })
    return { groups, marks, height }
  }, [records, groupByYear, byFilm, columns, stride, gap, wallColumns, view.width])

  const pages = useMemo(() => byFilm ? groups.flatMap(g => g.rows) : records, [byFilm, groups, records])

  // 只记场次和它离视口上沿的距离。折叠重看时，落在同片的代表场次上。
  useLayoutEffect(() => {
    const el = root.current!
    const target = focus ?? positionRef.current?.record
    if (target) {
      for (const group of groups) {
        const i = group.rows.findIndex(r => byFilm ? r.title === target.title : r.id === target.id)
        if (i < 0) continue
        const y = el.getBoundingClientRect().top + group.start + Math.floor(i / columns) * stride
        if (focus) {
          if (y + itemHeight <= toolbar || y >= innerHeight) window.scrollBy({ top: y - (innerHeight - itemHeight) / 2, behavior: 'instant' })
        } else {
          const inset = Math.min(positionRef.current!.inset, toolbar + stride)
          window.scrollBy({ top: y - inset, behavior: 'instant' })
        }
        break
      }
    }
    function remember() {
      const rect = el.getBoundingClientRect()
      if (rect.width !== view.width) return
      if (rect.top > toolbar) { positionRef.current = null; return }
      for (const group of groups) {
        const row = Math.max(0, Math.round((toolbar - rect.top - group.start) / stride))
        const record = group.rows[row * columns]
        if (!record) continue
        positionRef.current = { record, inset: rect.top + group.start + row * stride }
        break
      }
    }
    remember()
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [positionRef, groups, focus, stride, columns, view.width, itemHeight, byFilm])

  const visible = useMemo(() => groups.flatMap(group => {
    const first = Math.max(0, Math.floor((view.top - 800 - group.start) / stride))
    const end = Math.ceil((view.top + view.height + 1200 - group.start) / stride)
    if (end <= 0 || first * columns >= group.items.length) return []
    return [{ top: group.start + first * stride, year: group.year, rows: group.rows, items: group.items.slice(first * columns, end * columns) }]
  }), [view, groups, stride, columns])

  useEffect(() => {
    if (key) ensurePosters(visible.flatMap(g => g.items.map(({ record: r }) => ({ title: r.title, year: films.get(r.title)!.firstYear }))))
  }, [key, visible, films])

  function jump({ offset }: MonthMark) {
    const top = root.current!.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: top + offset - toolbar, behavior: 'instant' })
  }

  function cardActions(r: MovieRecord, rows: MovieRecord[]) {
    const cancel = () => clearTimeout(press.current)
    const show = () => {
      cancel()
      openedMenu.current = true
      onMenu(r, rows)
    }
    return {
      'data-record-id': r.id,
      onClick: (e: React.MouseEvent) => { if (!openedMenu.current || !e.detail) onOpen(r, pages, 'grid') },
      onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); show() },
      onPointerDown: (e: React.PointerEvent) => {
        cancel()
        openedMenu.current = false
        if (e.isPrimary && e.pointerType === 'touch') press.current = setTimeout(show, 500)
      },
      onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel,
    }
  }

  return <div ref={root} className="relative [overflow-anchor:none]" style={{ height }}>
    {groups.map(({ year, top, rows, spend, stacked, months }) => !!year && <h2 key={year} style={{ top }}
      className={`absolute inset-x-0 flex items-center gap-x-2 font-semibold tabular-nums ${stacked ? 'h-12 flex-wrap' : 'h-8'}`}>
      {months.length > 1 ? <Popover open={monthMenu === year} onOpenChange={open => setMonthMenu(open ? year : undefined)}>
        <PopoverTrigger asChild><button aria-label={`跳到 ${year} 年的月份`} className="inline-flex items-center gap-0.5 py-1 hover:text-amber-600">
          {year}<ChevronDown size={15} />
        </button></PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3" onCloseAutoFocus={e => e.preventDefault()}>
          <p className="mb-2 text-sm font-medium">{year} 年 · 跳到月份</p>
          <div className="grid grid-cols-4 gap-1">
            {months.map(mark => <button key={mark.label} onClick={() => { setMonthMenu(undefined); jump(mark) }}
              className="rounded-lg bg-muted/60 py-2 text-sm tabular-nums hover:bg-amber-400/25">
              {Number(mark.label.slice(5))} 月<span className="block text-xs text-muted-foreground">{mark.count} {byFilm ? '部' : '场'}</span>
            </button>)}
          </div>
        </PopoverContent>
      </Popover> : year}
      <span className="shrink-0 text-xs font-normal text-muted-foreground">{rows.length} {byFilm ? '部' : '场'}</span>
      <Screening all={all} records={rows}>
        <button className="shrink-0 rounded-full border p-1.5 text-muted-foreground hover:border-amber-500 hover:text-amber-600"
          aria-label={`放映 ${year} 年`}><Play size={12} fill="currentColor" /></button>
      </Screening>
      {!!spend && <span title={spend} className={`overflow-x-auto whitespace-nowrap text-xs font-normal text-muted-foreground ${stacked ? 'w-full' : 'ml-auto'}`}>{spend}</span>}
    </h2>)}
    {visible.map(({ year, top, items, rows }) => <div key={year} className="absolute inset-x-0 grid" style={{
      top, gap, gridAutoRows: itemHeight + 'px', gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`,
    }}>
      {items.map(({ record: r, count }) => {
        const history = films.get(r.title)!.visits
        const match = findPoster(cache, r.title, r.year)
        const upcoming = upcomingLabel(r.date, today)
        const pending = upcoming && upcoming !== '今天'
        const badges = (pending || photoIds.has(r.id) || count > 1) && <span className="absolute right-1.5 top-1.5 flex flex-col items-end gap-1">
          {pending && <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-stone-950" title={upcoming}>待看</span>}
          {count > 1 && <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-semibold text-stone-950">{count} 刷</span>}
          {photoIds.has(r.id) && <span className="rounded-md bg-black/60 p-1 text-white" title="已留档原图"><ImageIcon size={13} /></span>}
        </span>
        const label = `查看《${r.title}》${shortDate(r.date)} 场次详情${pending ? ' · 待看 ' + upcoming : ''}`
        const actions = cardActions(r, groupByYear ? rows : pages)
        return wallColumns ? <button key={r.id} {...actions}
          aria-label={label} title={`${r.title} · ${shortDate(r.date)}`}
          className="group relative min-w-0 select-none rounded-lg transition-transform [-webkit-touch-callout:none] hover:z-10 hover:-translate-y-1 focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transform-none">
          <span className="relative block aspect-[2/3] w-full rounded-lg shadow-sm ring-1 ring-black/10 group-hover:shadow-lg dark:ring-white/10">
            <PosterArt record={r} match={match} badges={badges} />
          </span>
          <PosterCaption record={r} monthOnly={groupByYear} />
        </button> : <button key={r.id}
          className="ticket group relative flex min-w-0 select-none items-stretch rounded-2xl border bg-card text-left shadow-sm transition-colors [-webkit-touch-callout:none] hover:border-amber-500/60 focus-visible:outline-amber-500"
          aria-label={label} {...actions}>
          <span className="relative m-2.5 aspect-[2/3] w-[22%] min-w-[4.5rem] shrink-0 self-center rounded-lg shadow-sm sm:m-3"
            style={{ maxWidth: (itemHeight - 26) / 1.5 }}>
            <PosterArt record={r} match={match} size="w185" ordinal={sequence(all, r).ordinal} badges={badges} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 py-2 pr-3 sm:pr-4">
            <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
              {shortDate(r.date)}
              {history.length > 1 && <span className="shrink-0 rounded bg-amber-400/15 px-1 font-medium text-amber-800 dark:text-amber-300">第 {history.indexOf(r) + 1} 刷</span>}
              <span className="ml-auto truncate text-sm font-semibold text-foreground">{formatPrice(r.price, r.currency)}</span>
            </span>
            <strong className="truncate text-base tracking-tight group-hover:text-amber-700 sm:text-lg dark:group-hover:text-amber-400">{r.title}</strong>
            <span className="flex min-w-0 items-center gap-1.5 text-xs">
              <ChainMark name={r.cinema} date={r.date} size={19} />
              <span className="truncate">{[r.region, isUnknownCinema(r.cinema) ? '' : r.cinema].filter(Boolean).join(' · ') || '影院未记'}</span>
            </span>
            {(r.hall || r.seat) && <span className="truncate text-xs text-muted-foreground">
              {[r.hall, r.seat].filter(Boolean).join(' · ')}
            </span>}
            {(r.format || r.special) && <span className="flex max-h-[3.5rem] overflow-hidden border-t border-dashed pt-1.5 max-[365px]:[&_.format-marks]:text-[10px]">
              <FormatMark format={r.format} special={r.special} date={r.date} compact />
            </span>}
          </span>
        </button>
      })}
    </div>)}
    {marks.length > 1 && height > view.height && <TimeScrubber marks={marks} origin={root} onJump={jump} />}
  </div>
}
