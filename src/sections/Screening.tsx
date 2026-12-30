import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronLeft, ChevronRight, FlipHorizontal2, Pause, Play, Projector, Shuffle } from 'lucide-react'
import PosterArt from '@/components/PosterArt'
import { ChainMark, FormatMark } from '@/components/BrandMarks'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { filmInfo } from '@/lib/ratings'
import { posterColors } from '@/lib/canvasKit'
import { shuffle } from '@/lib/featured'
import { useToday } from '@/hooks/useToday'
import { sequence, fullDate, upcomingLabel } from '@/lib/library'
import { ensurePosters, findPoster, getPosterCache, subscribePosters } from '@/lib/tmdb'
import { formatPrice, type MovieRecord } from '@/types/movie'

interface Props {
  records: MovieRecord[]
  all: MovieRecord[]
  initial?: number
  onOpenChange?: (open: boolean) => void
  children?: React.ReactElement
}

export default function Screening(props: Props) {
  return <Dialog onOpenChange={props.onOpenChange}>
    <DialogTrigger asChild>
      {props.children ?? <Button size="sm" variant="outline" disabled={!props.records.length}><Projector className="hidden min-[365px]:block" />放映</Button>}
    </DialogTrigger>
    <DialogContent aria-describedby={undefined} className="flex h-[100dvh] max-w-full flex-col items-center justify-center overflow-clip rounded-none border-0 bg-stone-950 p-0 text-white sm:max-w-full">
      <DialogTitle className="sr-only">放映模式</DialogTitle>
      {!!props.records.length && <Flow {...props} />}
    </DialogContent>
  </Dialog>
}

function subscribeVisibility(update: () => void) {
  document.addEventListener('visibilitychange', update)
  return () => document.removeEventListener('visibilitychange', update)
}

const inForeground = () => !document.hidden

function Flow(props: Props) {
  // 放映途中同步或补齐海报会改变搜索结果，本轮沿用打开时的片单和序号。
  const [{ records: original, all, initial = 0 }] = useState(props)
  const [shuffled, setShuffled] = useState<MovieRecord[]>()
  const records = shuffled ?? original
  const [index, setIndex] = useState(initial)
  const [flipped, setFlipped] = useState(false)
  const [playing, setPlaying] = useState(() => original.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [dragging, setDragging] = useState(false)
  const [dragPosition, setDragPosition] = useState<number>()
  const [hidden, setHidden] = useState(false)
  const foreground = useSyncExternalStore(subscribeVisibility, inForeground)
  const running = playing && !flipped && !dragging && foreground
  const drag = useRef<{ start: number; x: number; time: number; width: number; velocity: number } | null>(null)
  const swiped = useRef(false)
  const cache = useSyncExternalStore(subscribePosters, getPosterCache)
  const years = useMemo(() => {
    const first = new Map<string, number>()
    for (const r of all) first.set(r.title, Math.min(first.get(r.title) ?? r.year, r.year))
    return first
  }, [all])
  const count = records.length
  const position = dragPosition ?? index
  const current = Math.max(0, Math.min(count - 1, Math.round(position)))
  const record = records[current]
  const colors = posterColors(record.title)
  const { ordinal, year, yearOrdinal } = sequence(all, record)
  const upcoming = upcomingLabel(record.date, useToday())
  const from = Math.max(0, current - 2)
  const visible = useMemo(() => records.slice(from, current + 3), [records, from, current])

  useEffect(() => {
    ensurePosters(visible.map(r => ({ title: r.title, year: years.get(r.title) ?? r.year })))
  }, [visible, years])

  const move = useCallback((delta: number) => {
    setFlipped(false)
    setIndex(i => (i + delta + count) % count)
  }, [count])
  function flip() {
    setFlipped(f => !f)
  }
  function release() {
    drag.current = null
    setDragging(false)
    setDragPosition(undefined)
  }
  function toggleShuffle() {
    setFlipped(false)
    if (shuffled) {
      setIndex(Math.max(0, original.findIndex(r => r.id === record.id)))
      setShuffled(undefined)
    } else {
      setShuffled([record, ...shuffle(original.filter(r => r.id !== record.id))])
      setIndex(0)
    }
  }
  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => move(1), 6000)
    return () => clearTimeout(timer)
  }, [running, current, move])

  useEffect(() => {
    if (!running || !navigator.wakeLock) return
    let active = true
    let lock: WakeLockSentinel | undefined
    navigator.wakeLock.request('screen').then(token => {
      if (active) lock = token
      else void token.release()
    }).catch(() => { /* 省电模式下仍可放映 */ })
    return () => { active = false; void lock?.release() }
  }, [running])

  useEffect(() => {
    if (!running) return
    let timer = setTimeout(() => setHidden(true), 3500)
    function reveal() {
      setHidden(false)
      clearTimeout(timer)
      timer = setTimeout(() => setHidden(true), 3500)
    }
    window.addEventListener('pointermove', reveal)
    window.addEventListener('pointerdown', reveal)
    window.addEventListener('keydown', reveal)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', reveal)
      window.removeEventListener('pointerdown', reveal)
      window.removeEventListener('keydown', reveal)
    }
  }, [running])

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        move(e.key === 'ArrowLeft' ? -1 : 1)
      } else if (e.key === ' ' && count > 1) {
        e.preventDefault()
        if (!e.repeat) {
          setFlipped(false)
          setPlaying(p => !p || flipped)
        }
      } else if (e.key === 'Enter' && !(e.target as Element).closest('[data-controls], [data-slot="dialog-close"]')) {
        e.preventDefault()
        if (!e.repeat) flip()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [move, count, flipped])

  const conceal = hidden && running ? 'opacity-0' : ''
  return <>
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-70 transition-colors duration-500 motion-reduce:transition-none"
      style={{ backgroundColor: colors.top, backgroundImage: 'radial-gradient(ellipse at 50% 40%, transparent, #0c0a09e6 85%)' }} />
    <div className={`mt-10 text-xs tabular-nums tracking-widest text-stone-400 transition-opacity ${conceal}`}>{current + 1} / {count}</div>
    <div className="relative grid w-full touch-pan-y select-none place-items-center overflow-clip [perspective:1200px]"
      style={{ height: 'min(90vw, 60dvh, max(120px, 100dvh - 246px))' }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        const width = e.currentTarget.clientHeight * 2 / 3
        drag.current = { start: e.clientX, x: e.clientX, time: e.timeStamp, width, velocity: 0 }
        swiped.current = false
        setDragging(true)
      }}
      onPointerMove={e => {
        const d = drag.current
        if (!e.isPrimary || !d || count < 2 || (!swiped.current && Math.abs(e.clientX - d.start) < 7)) return
        if (!swiped.current) {
          e.currentTarget.setPointerCapture(e.pointerId)
          setFlipped(false)
          swiped.current = true
        }
        const elapsed = e.timeStamp - d.time
        if (elapsed > 0) {
          const speed = (d.x - e.clientX) * 1000 / (elapsed * d.width)
          d.velocity += (speed - d.velocity) * Math.min(1, elapsed / 50)
        }
        d.time = e.timeStamp
        d.x = e.clientX
        const next = index + (d.start - e.clientX) / d.width
        const edge = Math.max(0, Math.min(next, count - 1))
        setDragPosition(edge + (next - edge) * 0.25)
      }}
      onPointerCancel={release}
      onPointerLeave={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) release() }}
      onPointerUp={e => {
        const d = drag.current
        if (!d || !e.isPrimary) return
        if (swiped.current) {
          const pages = (d.start - e.clientX) / d.width
          const velocity = e.timeStamp - d.time < 90 ? d.velocity : 0
          const step = Math.round(pages + velocity * 0.18)
          setIndex(Math.max(0, Math.min(count - 1, index + Math.max(-4, Math.min(4, step)))))
        }
        release()
      }}>
      {visible.map((r, i) => {
        const offset = i + from - current
        const distance = i + from - position
        const turn = Math.max(-1, Math.min(1, distance))
        const match = findPoster(cache, r.title, years.get(r.title) ?? r.year)
        const back = flipped && !offset
        return <button key={r.id} aria-label={offset ? r.title : back ? '查看海报' : '查看票根'}
          tabIndex={offset ? -1 : 0}
          onClick={e => { if (!e.detail || !swiped.current) { if (offset) move(offset); else flip() } }}
          className={`absolute aspect-[2/3] h-full rounded-xl [transform-style:preserve-3d] motion-reduce:transition-none ${dragging ? '' : 'transition-transform duration-500 ease-out'}`}
          style={{
            zIndex: 3 - Math.abs(offset),
            transform: `translateX(${65 * turn + 32 * distance}%) translateZ(${-160 * Math.abs(turn)}px) rotateY(${back ? 180 : -48 * turn}deg)`,
          }}>
          <span style={{ filter: `brightness(${1 - Math.abs(distance) * 0.3})` }} className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-hidden rounded-xl border border-white/15 bg-stone-900 shadow-xl [backface-visibility:hidden]">
            <PosterArt record={r} match={match} size="w500" />
          </span>
          <span className="absolute inset-0 overflow-auto rounded-xl bg-amber-50 p-4 text-left text-sm text-stone-900 [--mark-ink:black] [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-5">
            <span className="block text-xs tracking-widest text-amber-800">{[fullDate(r.date), r.region].filter(Boolean).join(' · ')}</span>
            <strong className="my-4 block text-xl">{r.title}</strong>
            <span className="block border-y border-dashed border-stone-400 py-3 leading-7">
              {r.cinema && <span className="flex items-center gap-2"><ChainMark name={r.cinema} date={r.date} size={22} />{r.cinema}</span>}
              {[r.hall, r.seat, formatPrice(r.price, r.currency)].filter(Boolean).join(' · ')}
              {r.special && <span className="mt-2 flex flex-wrap items-center gap-1 text-xs"><span className="text-stone-500">特效厅</span><FormatMark special={r.special} date={r.date} /></span>}
              {r.format && <span className="mt-2 flex flex-wrap items-center gap-1 text-xs"><span className="text-stone-500">制式</span><FormatMark format={r.format} date={r.date} /></span>}
            </span>
            {back && match?.id && <Ratings key={match.id} id={match.id} />}
            <span className="mt-3 block whitespace-pre-wrap break-words">{r.note}</span>
            {r.customFields?.map((field, i) => <span className="mt-3 block whitespace-pre-wrap break-words" key={i}>
              <span className="block text-xs opacity-60">{field.name}</span>{field.value}
            </span>)}
          </span>
        </button>
      })}
    </div>
    <div className={`w-full max-w-lg px-5 text-center transition-opacity ${conceal}`} aria-live="polite">
      <p className="truncate font-semibold">{record.title}</p>
      <p className="truncate text-xs text-stone-400">{[fullDate(record.date), record.cinema].filter(Boolean).join(' · ')}</p>
      {(record.format || record.special) && <div className="mt-2 flex justify-center max-[365px]:[&_.format-marks]:text-[10px]">
        <FormatMark format={record.format} special={record.special} date={record.date} outline />
      </div>}
      <p className="mt-1 truncate text-xs text-amber-200">
        {upcoming && upcoming !== '今天' ? [upcoming, record.hall, record.seat].filter(Boolean).join(' · ') : `累计第 ${ordinal} 场 · ${year} 年第 ${yearOrdinal} 场`}
      </p>
      <input type="range" aria-label="放映进度" min={1} max={count} disabled={count < 2} value={current + 1}
        aria-valuetext={`第 ${current + 1} 场，共 ${count} 场`} className="mt-3 h-2 w-full cursor-pointer accent-amber-400"
        onPointerDown={() => setDragging(true)} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}
        onChange={e => { setFlipped(false); setIndex(Number(e.target.value) - 1) }} />
    </div>
    <div data-controls className={`${conceal} transition-opacity mb-5 flex shrink-0 gap-1 rounded-full border border-white/10 bg-white/10 p-1.5 [&_button]:rounded-full [&_button]:p-2.5 [&_button:hover]:bg-white/15 [&_button:disabled]:opacity-30 [&_svg]:size-5`}>
      <button disabled={count < 2} aria-label="上一场" onClick={() => move(-1)}><ChevronLeft /></button>
      <button disabled={count < 2} aria-label="随机放映" aria-pressed={!!shuffled} onClick={toggleShuffle}
        className="aria-pressed:bg-amber-400/20 aria-pressed:text-amber-300"><Shuffle /></button>
      <button disabled={count < 2} className="bg-amber-500 text-stone-950" aria-label={playing && !flipped ? '暂停' : '自动放映'}
        onClick={() => { setFlipped(false); setPlaying(!playing || flipped) }}>{playing && !flipped ? <Pause /> : <Play />}</button>
      <button aria-label="翻面" onClick={flip}><FlipHorizontal2 /></button>
      <button disabled={count < 2} aria-label="下一场" onClick={() => move(1)}><ChevronRight /></button>
    </div>
  </>
}

function Ratings({ id }: { id: number }) {
  const [ratings, setRatings] = useState<string[]>([])
  useEffect(() => {
    const controller = new AbortController()
    filmInfo(id, controller.signal, info => setRatings(info.ratings)).catch(() => {})
    return () => controller.abort()
  }, [id])
  return ratings.length ? <span className="mt-3 block text-xs leading-5 text-amber-900">{ratings.join(' · ')}</span> : null
}
