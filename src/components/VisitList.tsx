import { useSyncExternalStore } from 'react'
import { ChevronRight } from 'lucide-react'
import { formatPrice, isUnknownCinema, type MovieRecord } from '@/types/movie'
import { shortDate, type OpenDetail } from '@/lib/library'
import { posterFormat } from '@/lib/brands'
import { findPoster, getPosterCache, subscribePosters } from '@/lib/tmdb'
import PosterArt from './PosterArt'

export default function VisitList({ records, onOpen, showHall = false }: {
  records: MovieRecord[]; onOpen: OpenDetail; showHall?: boolean
}) {
  const posters = useSyncExternalStore(subscribePosters, getPosterCache)
  return <div className="divide-y">
    {records.map(r => <button key={r.id} onClick={() => onOpen(r, records)}
      className="flex w-full items-center gap-3 rounded-lg p-2 text-left text-sm hover:bg-muted focus-visible:bg-muted">
      <span className="relative aspect-[2/3] w-9 shrink-0 rounded">
        <PosterArt record={r} size="w154" match={findPoster(posters, r.title, r.year)} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{r.title}</span>
        <span className="mt-1 block truncate text-xs tabular-nums text-muted-foreground">
          {[shortDate(r.date), showHall ? r.hall : !isUnknownCinema(r.cinema) && r.cinema, posterFormat(r).name || r.format].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="text-xs tabular-nums">{formatPrice(r.price, r.currency)}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>)}
  </div>
}
