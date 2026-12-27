import { useState, useSyncExternalStore } from 'react'
import { Check, ChevronDown, Columns3, Loader2, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { getTmdbKey, isMatchingPosters, subscribeMatching } from '@/lib/tmdb'
import JournalGrid, { type GridProps } from './JournalGrid'

function subscribeWidth(fn: () => void) {
  window.addEventListener('resize', fn)
  return () => window.removeEventListener('resize', fn)
}
const getWidth = () => window.innerWidth
const columnKey = (wide: boolean) => 'movie-db-wall-columns-' + (wide ? 'wide' : 'narrow')

export default function PosterWall({ onNeedSettings, byFilm, onByFilm, ...feed }: GridProps & {
  onNeedSettings: () => void; byFilm: boolean; onByFilm: (value: boolean) => void
}) {
  const width = useSyncExternalStore(subscribeWidth, getWidth)
  const wide = width >= 640
  const [preferred, setPreferred] = useState(() => ({
    wide: Number(localStorage.getItem(columnKey(true))), narrow: Number(localStorage.getItem(columnKey(false))),
  }))
  const requested = wide ? preferred.wide : preferred.narrow
  const auto = wide ? width >= 1024 ? 6 : 4 : width < 360 ? 2 : 3
  const limit = Math.min(wide ? 8 : 4, Math.floor((width - 24) / 92))
  const columns = Math.max(2, Math.min(requested || auto, limit))
  const fetching = useSyncExternalStore(subscribeMatching, isMatchingPosters)
  const key = getTmdbKey()

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {fetching && <><Loader2 className="size-3.5 animate-spin" />正在匹配海报</>}
        {!key && <button onClick={onNeedSettings} className="inline-flex items-center gap-1 hover:text-foreground">
          <Settings2 size={14} />设置 TMDB 匹配海报
        </button>}
      </div>
      <div className="flex items-center gap-1.5">
        <div className="flex rounded-lg bg-muted p-0.5 text-xs">
          {['按场次', '按影片'].map((label, i) => <button key={label}
            className="rounded-md px-2.5 py-1.5 text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            aria-pressed={byFilm === (i === 1)} onClick={() => onByFilm(i === 1)}>{label}</button>)}
        </div>
        <Popover>
          <PopoverTrigger asChild><Button size="sm" variant="outline" className="gap-1.5 text-xs" aria-label="海报列数">
            <Columns3 />{columns} 列<ChevronDown />
          </Button></PopoverTrigger>
          <PopoverContent className="w-52 space-y-2 p-3" align="end">
            <div className="text-sm font-medium">{wide ? '宽屏' : '窄屏'}海报列数</div>
            <div className="grid grid-cols-3 gap-1">
              {[0, ...(wide ? [3, 4, 5, 6, 7, 8] : [2, 3, 4])].filter(n => n <= limit || n === requested).map(n =>
                <button key={n} aria-pressed={n === requested}
                  className="flex items-center justify-center gap-0.5 rounded px-1 py-2 text-xs hover:bg-muted aria-pressed:bg-amber-400 aria-pressed:text-stone-950"
                  onClick={() => {
                    setPreferred({ ...preferred, [wide ? 'wide' : 'narrow']: n })
                    localStorage.setItem(columnKey(wide), String(n))
                  }}>{n === requested && <Check size={12} />}{n ? n + ' 列' : '自动'}</button>)}
            </div>
            <p className="text-xs text-muted-foreground">窄屏和宽屏分别记忆</p>
          </PopoverContent>
        </Popover>
      </div>
    </div>
    <JournalGrid {...feed} byFilm={byFilm} wallColumns={columns} />
  </div>
}
