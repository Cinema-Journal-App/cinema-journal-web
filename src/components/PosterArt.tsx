import type { MovieRecord } from '@/types/movie'
import { posterUrl, type PosterMatch } from '@/lib/tmdb'
import { shortDate } from '@/lib/library'
import { posterFormat, posterLettering } from '@/lib/brands'
import { posterColors } from '@/lib/canvasKit'

/** 图片加载期间和离线时沿用同一张文字海报。 */
export default function PosterArt({ record, match, size = 'w342', ordinal, badges }: {
  record: MovieRecord
  match?: PosterMatch | null
  size?: Parameters<typeof posterUrl>[1]
  ordinal?: number
  badges?: React.ReactNode
}) {
  const url = posterUrl(match?.poster ?? null, size)
  const { top, bottom } = posterColors(record.title)
  const lettering = posterLettering(record.title)
  return <span data-poster="" className="absolute inset-0 isolate block overflow-hidden rounded-[inherit] text-white [container-type:inline-size]"
    style={{ background: `linear-gradient(${top}, ${bottom})` }}>
    <span aria-hidden="true" className="absolute inset-0 block p-[11%] text-left"
      style={{ paddingRight: badges ? 'max(11%, 44px)' : undefined }}>
      <strong className="line-clamp-6 whitespace-pre-line break-words font-serif font-semibold leading-[1.2] text-white/90"
        style={{ fontSize: lettering.size + 'cqw', lineHeight: ordinal ? 1.1 : undefined }}>{lettering.text}</strong>
      <span className="absolute bottom-[6%] right-[9%] text-[max(7px,6.5cqw)] tracking-[.36em] text-white/45">影见</span>
    </span>
    {url && <img key={url} src={url} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover"
      onError={e => { e.currentTarget.hidden = true }} />}
    {badges}
    {ordinal && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">#{ordinal}</span>}
  </span>
}

export function PosterCaption({ record, monthOnly }: { record: MovieRecord; monthOnly: boolean }) {
  const { name, color } = posterFormat(record)
  const date = shortDate(record.date)
  const short = record.date.endsWith('.?') ? Number(record.date.slice(5, 7)) + ' 月' : date.replace(/^\d{4}\./, '')
  return <span className="block h-12 px-0.5 pt-2 text-left">
    <span className="block truncate text-[13px] font-medium leading-[18px]">{record.title}</span>
    <span className="mt-0.5 flex items-center gap-1 text-[11px] leading-4 tabular-nums text-muted-foreground">
      <span className="shrink-0">{monthOnly ? short : date}</span>
      {name && <>
        <span className="size-[5px] shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="min-w-0 flex-1 overflow-hidden [container-type:inline-size]" title={name}>
          <span className="poster-format">{name}</span>
        </span>
      </>}
    </span>
  </span>
}
