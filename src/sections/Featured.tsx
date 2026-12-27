import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Pause, Play, RefreshCw } from 'lucide-react'
import { isUnknownCinema, viewingYear, type MovieRecord } from '@/types/movie'
import { featured } from '@/lib/featured'
import { sortRecords } from '@/lib/records'
import { ensurePosters, findPoster, getPosterCache, posterUrl, subscribePosters } from '@/lib/tmdb'
import PosterArt from '@/components/PosterArt'
import { FormatMark } from '@/components/BrandMarks'
import { posterColors } from '@/lib/canvasKit'
import { fullDate, sequence, upcomingLabel, type OpenDetail } from '@/lib/library'

function headline(record: MovieRecord, label: string, today: string) {
  const year = viewingYear(record)
  const ago = Number(today.slice(0, 4)) - year
  switch (label) {
    case '今日场次': return label
    case '下一场':
    case '待看': return label + ' · ' + upcomingLabel(record.date, today)
    case '历史上的今天': return `历史上的今天 · ${ago} 年前`
    case '往年这周': return `${ago} 年前的这周`
    case '往年本月': return `${ago} 年前的 ${Number(record.date.slice(5, 7))} 月`
    default: return `${label} · ${year} 年`
  }
}

export default function Featured({ records, all = records, today, onOpen }: { records: MovieRecord[]; all?: MovieRecord[]; today: string; onOpen: OpenDetail }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [batch, setBatch] = useState(0)
  const [touching, setTouching] = useState(false)
  const drag = useRef({ x: 0, y: 0, swiped: false })
  const sorted = useMemo(() => sortRecords(records, 'date', true), [records])
  const slides = useMemo(() => featured(sorted, today.replaceAll('-', '.'), batch), [sorted, today, batch])
  const cache = useSyncExternalStore(subscribePosters, getPosterCache)
  const current = index % slides.length
  const { record, label } = slides[current]
  const { ordinal } = sequence(all, record)
  const firstYear = all.reduce((year, r) => r.title === record.title ? Math.min(year, r.year) : year, record.year)
  const match = findPoster(cache, record.title, firstYear)
  const image = posterUrl(match?.poster ?? null)
  const { top, bottom } = posterColors(record.title)
  useEffect(() => {
    ensurePosters([{ title: record.title, year: firstYear }])
  }, [record.title, firstYear])

  return <div data-featured={record.id} className="relative isolate overflow-hidden rounded-2xl bg-stone-900 text-white"
    onPointerDown={() => setTouching(true)} onPointerLeave={() => setTouching(false)}
    onPointerUp={() => setTouching(false)} onPointerCancel={() => setTouching(false)}>
    <div aria-hidden="true" className="absolute inset-0 -z-20" style={{ background: `linear-gradient(110deg, ${bottom} 10%, ${top} 85%, #ffd596 145%)` }}>
      <div className="absolute right-[14%] top-[12%] aspect-square h-[88%] rounded-full opacity-70"
        style={{ background: 'linear-gradient(165deg, #ffdaa1, transparent 80%)' }} />
      <div className="absolute inset-0 opacity-70" style={{ background: bottom, clipPath: 'polygon(0 50%, 47% 79%, 64% 44%, 73% 64%, 92% 31%, 100% 57%, 100% 100%, 0 100%)' }} />
    </div>
    {image && <img key={image} alt="" src={image} className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-70 blur-xl"
      onError={e => { e.currentTarget.hidden = true }} />}
      <button onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        drag.current = { x: e.clientX, y: e.clientY, swiped: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerUp={e => {
        if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const dx = e.clientX - drag.current.x
        if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(e.clientY - drag.current.y)) {
          drag.current.swiped = true
          setIndex((current + slides.length + (dx > 0 ? -1 : 1)) % slides.length)
        }
      }} onClick={e => { if (!e.detail || !drag.current.swiped) onOpen(record, sorted, 'featured') }}
        className="flex min-h-44 w-full touch-pan-y select-none items-center gap-3.5 bg-gradient-to-r from-black/65 via-black/55 to-black/35 p-3 pb-10 text-left sm:min-h-52 sm:gap-6 sm:p-5 sm:to-transparent">
        <span className="relative h-[120px] w-20 shrink-0 rounded-lg shadow-xl ring-1 ring-white/10 sm:h-[168px] sm:w-28">
          <PosterArt record={record} match={match} />
        </span>
        <span className="min-w-0 flex-1 sm:pr-36">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-amber-300 sm:text-sm">{headline(record, label === '银幕起点' && ordinal !== 1 ? '随机回顾' : label, today)}</span>
            <span className="shrink-0 text-[10px] tabular-nums text-white/70 max-[360px]:hidden sm:hidden">第 {ordinal} 场</span>
          </span>
          <strong className="my-1.5 line-clamp-2 break-words text-xl leading-tight sm:text-3xl">{record.title}</strong>
          {match?.title && match.title !== record.title && <span className="mb-1 hidden truncate text-sm text-white/65 sm:block">{match.title}{match.year && ' · ' + match.year}</span>}
          <span className="block truncate text-xs text-stone-200 sm:text-sm">
            {[fullDate(record.date), !isUnknownCinema(record.cinema) && record.cinema].filter(Boolean).join(' · ')}
            {record.hall && <span className="hidden sm:inline"> · {record.hall}</span>}
          </span>
          {label === '观影随笔' && record.note && <span className="mt-1 block truncate text-xs text-white/75 sm:text-sm">“{record.note}”</span>}
          {(record.format || record.special) && <span className="mt-2 flex max-sm:[&_.format-marks]:text-[10px]">
            <FormatMark format={record.format} special={record.special} date={record.date} outline />
          </span>}
        </span>
        <span className="absolute right-7 top-6 hidden items-baseline gap-1.5 text-xs text-white/70 sm:flex">
          第 <span className="font-serif text-5xl font-semibold tabular-nums text-white">{ordinal}</span> 场
        </span>
      </button>
    {slides.length > 1 && <div className="absolute bottom-2 right-3 flex items-center rounded-full bg-black/40 px-2 sm:bottom-4 sm:right-5">
      {slides.map(({ record }, i) => <button key={record.id} aria-label={`第 ${i + 1} 张`} aria-current={i === current} onClick={() => setIndex(i)} className="p-1.5">
        {i === current ? <span className="block h-1.5 w-7 overflow-hidden rounded-full bg-white/30">
          <span key={batch} className={`block size-full rounded-full bg-amber-400 ${paused || touching ? '' : 'featured-timer'}`}
            onAnimationIteration={() => { if (!document.hidden) setIndex(i + 1) }} />
        </span> : <span className="block size-1.5 rounded-full bg-white/60" />}
      </button>)}
      <button className="p-2" aria-label={paused ? '继续轮播' : '暂停轮播'} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
      {slides.some(s => ['随机回顾', '观影随笔', '银幕起点', '往年本月'].includes(s.label)) &&
        <button className="p-2" aria-label="换一批回顾" onClick={() => { setBatch(b => b + 1); setIndex(0) }}><RefreshCw size={14} /></button>}
    </div>}
  </div>
}
