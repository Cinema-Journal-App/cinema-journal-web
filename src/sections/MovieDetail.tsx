import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ExternalLink, ChevronLeft, ChevronRight, ImageDown, ImagePlus, Pencil, Repeat2, Trash2, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import PosterArt from '@/components/PosterArt'
import { ChainMark, FormatMark } from '@/components/BrandMarks'
import { TicketPhoto } from '@/components/TicketPhoto'
import { formatPrice, isUnknownCinema, type MovieRecord } from '@/types/movie'
import { ticketNumber } from '@/lib/canvasKit'
import { sequence, shortDate, fullDate, upcomingLabel, type History, type OpenDetail } from '@/lib/library'
import { useToday } from '@/hooks/useToday'
import { useRecordPickupCodes } from '@/hooks/usePickupCodes'
import { ensurePosters, findPoster, getPosterCache, getTmdbKey, posterUrl, subscribePosters } from '@/lib/tmdb'
import { filmInfo, type FilmInfo as Details } from '@/lib/ratings'
import Screening from './Screening'
import RematchDialog from './RematchDialog'
import { DetailPickupCard } from './PickupDialog'

interface Props {
  record: MovieRecord
  results: MovieRecord[]
  records: MovieRecord[]
  history: History
  photoIds: Set<string>
  onOpen: OpenDetail
  onClose: () => void
  onEdit: (record: MovieRecord) => void
  onDelete: (record: MovieRecord) => void
  onShare: (record: MovieRecord) => void
  onNeedSettings: () => void
}

export default function MovieDetail({ record: r, results, records, history, photoIds, onOpen, onClose, onEdit, onDelete, onShare, onNeedSettings }: Props) {
  const { ordinal, year, yearOrdinal } = sequence(records, r)
  const today = useToday()
  const countdown = upcomingLabel(r.date, today)
  const pickupCodes = useRecordPickupCodes(r, photoIds, today)
  const index = results.findIndex(item => item.id === r.id)
  const posters = useSyncExternalStore(subscribePosters, getPosterCache)
  const match = findPoster(posters, r.title, r.year)
  const backdrop = posterUrl(match?.poster ?? null)
  const key = getTmdbKey()
  const [rematch, setRematch] = useState(false)
  const touch = useRef<{ x: number; y: number; pull: boolean; time: number } | null>(null)
  const { firstYear, visits } = history
  useEffect(() => {
    if (key) ensurePosters([{ title: r.title, year: firstYear }])
  }, [key, r.title, firstYear])

  function go(delta: number) {
    const next = results[index + delta]
    if (next) onOpen(next, results)
  }
  function choosePoster() {
    if (key) setRematch(true)
    else onNeedSettings()
  }
  function release(el: HTMLElement) {
    el.parentElement?.removeAttribute('data-pulling')
    touch.current = null
  }
  const caption = [match?.title !== r.title && match?.title, match?.year && match.year + ' 年'].filter(Boolean).join(' · ')
  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent showCloseButton={false} aria-describedby={undefined}
      className="movie-detail flex h-[100dvh] max-w-full flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 sm:h-auto sm:max-h-[91dvh] sm:max-w-4xl sm:rounded-2xl"
      onKeyDown={e => {
        if ((e.target as HTMLElement).closest('[role="dialog"]') !== e.currentTarget) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          go(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}>
      <div className="flex shrink-0 items-center gap-0.5 border-b px-1 py-2 sm:gap-1 sm:px-4">
        <DialogClose asChild><Button size="icon" variant="ghost" aria-label="关闭详情"><X /></Button></DialogClose>
        <span className="mx-1 hidden h-4 border-l min-[360px]:block" />
        <Button size="icon" variant="ghost" aria-label="上一场" disabled={index <= 0} onClick={() => go(-1)}><ChevronLeft /></Button>
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground" aria-live="polite">{index + 1} / {results.length}</span>
        <Button size="icon" variant="ghost" aria-label="下一场" disabled={index + 1 === results.length} onClick={() => go(1)}><ChevronRight /></Button>
        <div className="ml-auto flex items-center gap-0.5 max-[360px]:[&_button]:px-1.5 sm:gap-1">
          <Screening records={results} all={records} initial={index} />
          <Button size="sm" variant="ghost" aria-label="分享票根" onClick={() => onShare(r)}><ImageDown /><span className="hidden sm:inline">分享票根</span></Button>
          <Button size="sm" variant="ghost" aria-label="编辑记录" onClick={() => onEdit(r)}><Pencil /><span className="hidden sm:inline">编辑</span></Button>
        </div>
      </div>
      <div key={r.id} className="detail-page min-h-0 flex-1 touch-pan-y overflow-auto overscroll-contain sm:grid sm:flex-auto sm:grid-cols-[38%_1fr]"
        onTouchStart={e => {
          release(e.currentTarget)
          if (e.touches.length !== 1 || (e.target as Element).closest('[role="dialog"]') !== e.currentTarget.parentElement) return
          const point = e.touches[0]
          touch.current = { x: point.clientX, y: point.clientY, time: e.timeStamp, pull: innerWidth < 640 && e.currentTarget.scrollTop <= 0 }
        }}
        onTouchMove={e => {
          const start = touch.current
          if (!start?.pull) return
          const dy = e.touches[0].clientY - start.y
          const dx = e.touches[0].clientX - start.x
          const panel = e.currentTarget.parentElement!
          if (dy <= Math.abs(dx) || e.currentTarget.scrollTop > 0) {
            panel.removeAttribute('data-pulling')
            return
          }
          panel.style.setProperty('--pull', dy * 0.78 + 'px')
          panel.style.setProperty('--shrink', String(1 - Math.min(0.15, dy / innerHeight * 0.45)))
          panel.setAttribute('data-pulling', '')
        }}
        onTouchCancel={e => release(e.currentTarget)}
        onTouchEnd={e => {
          const start = touch.current
          if (!start) return
          const dx = e.changedTouches[0].clientX - start.x
          const dy = e.changedTouches[0].clientY - start.y
          release(e.currentTarget)
          if (start.pull && dy > Math.abs(dx) * 1.5 && (dy > 110 || (dy > 56 && e.timeStamp - start.time < 220))) onClose()
          else if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? -1 : 1)
        }}>
        <div className="relative isolate flex flex-col items-center justify-center gap-4 overflow-hidden bg-gradient-to-br from-slate-700 via-stone-800 to-stone-950 p-5 text-white sm:p-8">
          {backdrop && <img src={backdrop} alt="" className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-45 blur-2xl" onError={e => { e.currentTarget.hidden = true }} />}
          <button aria-label={`选择《${r.title}》的封面`} onClick={choosePoster}
            className="relative aspect-[2/3] w-[min(48vw,27dvh)] rounded-xl shadow-2xl ring-1 ring-white/20 hover:ring-amber-300 sm:w-full sm:max-w-[min(32dvh,270px)]">
            <PosterArt record={r} match={match} size="w500" />
          </button>
          <button onClick={choosePoster}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/25 px-3 py-1.5 text-xs hover:bg-black/50">
            <ImagePlus size={14} />{key ? '换海报' : '设置海报匹配'}
          </button>
        </div>
        <div className="min-w-0 space-y-5 p-5 pb-8 sm:p-7">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm font-medium tabular-nums text-amber-700 dark:text-amber-400">
              {fullDate(r.date)}{countdown && <span>· {countdown}</span>}{r.region && <span>· {r.region}</span>}
              {visits.length > 1 && <span className="ml-auto inline-flex items-center gap-1 text-xs"><Repeat2 size={14} />第 {visits.findIndex(v => v.id === r.id) + 1} 刷</span>}
            </div>
            <DialogTitle className="break-words text-2xl font-bold leading-snug sm:text-3xl">{r.title}</DialogTitle>
            {caption && <p className="mt-1 text-sm text-muted-foreground">{caption}</p>}
          </div>
          <DetailPickupCard record={r} codes={pickupCodes} today={today} photoIds={photoIds} />
          <div className="rounded-xl border bg-muted/25">
            <div className="flex items-center gap-2.5 border-b border-dashed px-4 py-3.5">
              <ChainMark name={r.cinema} date={r.date} size={30} />
              <strong className="min-w-0 flex-1 break-words text-sm">{isUnknownCinema(r.cinema) ? '影院未记' : r.cinema}</strong>
              <span className="font-semibold tabular-nums">{formatPrice(r.price, r.currency)}</span>
            </div>
            <dl className="grid grid-cols-2 gap-4 p-4 text-sm">
              <Field label="影厅">{r.hall || '—'}</Field>
              <Field label="座位">{r.seat || '—'}</Field>
              <Field label="制式">{r.format ? <FormatMark format={r.format} date={r.date} /> : '—'}</Field>
              <Field label="特效厅">{r.special ? <FormatMark special={r.special} date={r.date} /> : '—'}</Field>
            </dl>
            <div className="flex flex-wrap justify-between gap-1 border-t border-dashed px-4 py-3 text-xs tabular-nums text-muted-foreground">
              <span>累计第 {ordinal} 场 · {year} 年第 {yearOrdinal} 场</span>
              <span className="font-mono">NO. {String(ticketNumber(r.id)).padStart(8, '0')}</span>
            </div>
          </div>
          {r.note && <section>
            <h3 className="mb-1 text-xs text-muted-foreground">观影随笔</h3>
            <p className="whitespace-pre-wrap break-words text-sm leading-6">{r.note}</p>
          </section>}
          {photoIds.has(r.id) && <TicketPhoto id={r.id} photoIds={photoIds} />}
          {visits.length > 1 && <section>
            <h3 className="mb-1 text-xs text-muted-foreground">全部观看记录 · {visits.length} 场</h3>
            {visits.map((v, i) => <button key={v.id} disabled={v.id === r.id}
              onClick={() => onOpen(v, results.some(item => item.id === v.id) ? results : visits)}
              className="flex w-full items-center gap-3 border-b py-2 text-left text-sm hover:text-amber-700 disabled:text-amber-700 dark:hover:text-amber-400 dark:disabled:text-amber-400">
              <span className="whitespace-nowrap tabular-nums">{i + 1} · {shortDate(v.date)}</span>
              <span className="flex-1 truncate">{v.cinema || v.region || v.format}</span>
              {v.id === r.id ? <span className="text-xs">本场</span> : <ChevronRight size={14} />}
            </button>)}
          </section>}
          {match?.id ? <FilmInfo key={match.id} id={match.id} title={r.title} /> : <FilmLinks title={r.title} />}
          <button className="flex items-center gap-1.5 py-2 text-xs text-muted-foreground hover:text-rose-500" onClick={() => onDelete(r)}><Trash2 size={14} />删除这条记录</button>
        </div>
      </div>
      {rematch && <RematchDialog title={r.title} year={firstYear} onClose={() => setRematch(false)} onNeedSettings={onNeedSettings} />}
    </DialogContent>
  </Dialog>
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="mb-1.5 text-xs text-muted-foreground">{label}</dt>
    <dd className="break-words font-medium">{children}</dd></div>
}

function FilmLinks({ title, id, imdb }: { title: string; id?: number; imdb?: string }) {
  const query = new URLSearchParams({ search_text: imdb || title, cat: '1002' })
  return <div className="flex flex-wrap gap-4 text-xs text-muted-foreground [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:hover:text-foreground">
    <a href={'https://search.douban.com/movie/subject_search?' + query} target="_blank" rel="noreferrer">豆瓣搜索 <ExternalLink size={12} /></a>
    {imdb && <a href={'https://www.imdb.com/title/' + imdb + '/'} target="_blank" rel="noreferrer">IMDb <ExternalLink size={12} /></a>}
    {id && <a href={'https://www.themoviedb.org/movie/' + id + '?language=zh-CN'} target="_blank" rel="noreferrer">TMDB <ExternalLink size={12} /></a>}
  </div>
}

function ratingDetail(rating: string, info: Details) {
  if (rating.startsWith('烂番茄')) return '影评人新鲜度'
  if (rating.startsWith('Metacritic')) return '媒体综合'
  const count = rating.startsWith('TMDB') ? info.votes : info.imdbVotes
  if (!count) return ''
  return (count < 10000 ? count + ' 人' : (count / 10000).toFixed(count >= 100000 ? 0 : 1) + ' 万人') + '评分'
}

function FilmInfo({ id, title }: { id: number; title: string }) {
  const [info, setInfo] = useState<Details>()
  const [error, setError] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const key = getTmdbKey()
  useEffect(() => {
    const controller = new AbortController()
    filmInfo(id, controller.signal, setInfo).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [id, key])
  if (!info) return <>
    <p className="text-xs text-muted-foreground">{!key ? '在设置中填写 TMDB Key 即可加载影片资料。' : error ? '影片资料暂时无法加载' : '正在加载影片资料…'}</p>
    <FilmLinks title={title} id={id} />
  </>
  return <section className="space-y-2 text-sm">
    <h3 className="text-xs text-muted-foreground">影片资料 · TMDB</h3>
    {info.originalTitle && info.originalTitle !== title && <strong className="block">{info.originalTitle}</strong>}
    <p>{[info.release, info.runtime && info.runtime + ' 分钟', info.countries, info.genres].filter(Boolean).join(' · ')}</p>
    {!!info.ratings.length && <div className="flex flex-wrap gap-1.5 py-1">{info.ratings.map(rating =>
      <div key={rating} className="grow rounded-lg bg-muted px-2 py-2 text-xs">
        <strong className="block font-semibold tabular-nums text-amber-800 dark:text-amber-300">{rating}</strong>
        <span className="text-[11px] text-muted-foreground">{ratingDetail(rating, info)}</span>
      </div>)}</div>}
    {info.ratingsError && <p className="text-xs text-muted-foreground">{info.ratingsError}</p>}
    {info.directors && <p>导演 · {info.directors}</p>}
    {info.cast && <p>主演 · {info.cast}</p>}
    {info.tagline && <p className="font-medium">{info.tagline}</p>}
    {info.overview && <p className={`leading-relaxed text-muted-foreground ${!expanded && info.overview.length > 80 ? 'line-clamp-4' : ''}`}>{info.overview}</p>}
    {info.overview && info.overview.length > 80 && <button className="text-xs font-semibold" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : '展开全部'}</button>}
    <FilmLinks title={title} id={id} imdb={info.imdb} />
  </section>
}
