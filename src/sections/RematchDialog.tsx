import { useEffect, useState } from 'react'
import { Check, ImageOff, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { findPoster, getPosterCache, getTmdbKey, matchForTitle, posterUrl, searchCandidates, type PosterCandidate, type PosterMatch } from '@/lib/tmdb'

export default function RematchDialog({ title, year, onClose, onNeedSettings }: {
  title: string
  year: number
  onClose: () => void
  onNeedSettings: () => void
}) {
  const apiKey = getTmdbKey()
  const current = findPoster(getPosterCache(), title, year)
  const [q, setQ] = useState(title)
  const [y, setY] = useState('')
  const [query, setQuery] = useState<{ title: string; year: number | null }>({ title, year: null })
  const [results, setResults] = useState<PosterCandidate[]>()
  const [error, setError] = useState('')
  function onPick(match: PosterMatch | null) {
    if (matchForTitle(title, year, match)) onClose()
    else setError('未能保存海报匹配，请检查浏览器存储空间后重试')
  }

  useEffect(() => {
    const controller = new AbortController()
    searchCandidates(query.title, query.year, apiKey, controller.signal)
      .then(list => { if (!controller.signal.aborted) setResults(list) })
      .catch(e => {
        if (!controller.signal.aborted) setError(e instanceof Error && e.message === 'TMDB_KEY_INVALID' ? 'TMDB Key 无效' : '搜索失败，请检查网络或稍后重试')
      })
    return () => controller.abort()
  }, [query, apiKey])

  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] flex-col gap-3 border-border bg-background text-foreground sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="break-words pr-6 text-left">重新匹配《{title}》的海报</DialogTitle>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={e => {
          e.preventDefault()
          if (!q.trim()) return
          setResults(undefined)
          setError('')
          setQuery({ title: q.trim(), year: y ? Number(y) : null })
        }}>
          <Input aria-label="匹配片名" className="min-w-0 flex-1" value={q} onChange={e => setQ(e.target.value)} placeholder="片名、原名或英文名" />
          <Input aria-label="上映年份" className="w-24" value={y} onChange={e => setY(e.target.value)}
            placeholder="不限年份" inputMode="numeric" pattern="[0-9]{4}" title="四位上映年份，留空不限" />
          <Button type="submit" className="bg-amber-500 text-stone-950 hover:bg-amber-400" disabled={!q.trim()} aria-label="搜索海报">
            {!results && !error ? <Loader2 className="animate-spin" /> : <Search />}
          </Button>
        </form>
        {error && <p role="alert" className="text-sm text-muted-foreground">{error}
          {error.includes('Key') && <button onClick={onNeedSettings} className="ml-2 underline">影片服务设置</button>}
        </p>}
        <div className="min-h-0 divide-y overflow-y-auto overscroll-contain">
          {results?.map(({ match: r, originalTitle, overview }) => {
            const url = posterUrl(r.poster, 'w154')
            return <button key={r.id} onClick={() => onPick(r)} aria-pressed={r.id === current?.id}
              aria-label={r.title + ' · ' + (r.year || '年份未知')}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted aria-pressed:bg-amber-400/10">
              <span className="grid h-[84px] w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <ImageOff className="size-5 text-muted-foreground" />}
              </span>
              <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                <span className="flex items-baseline gap-2">
                  <strong className="truncate text-sm text-foreground">{r.title}</strong>
                  <span className="tabular-nums">{r.year}</span>
                </span>
                {originalTitle && originalTitle !== r.title && <span className="mt-0.5 block truncate">{originalTitle}</span>}
                {overview && <span className="mt-1 line-clamp-2 leading-relaxed">{overview}</span>}
              </span>
              {r.id === current?.id && <Check className="size-5 shrink-0 rounded-full bg-amber-400 p-1 text-stone-950" />}
            </button>
          })}
          {results?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">
            没有搜索结果。试试缩短片名、改用英文原名，或清空年份。
          </p>}
        </div>
        <div className="flex justify-between">
          <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => onPick(null)}>使用文字封面</Button>
          <Button variant="outline" onClick={onClose}>关闭</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
