import { useEffect, useState } from 'react'
import { ImageDown, Loader2, Share2, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { Paper } from '@/lib/canvasKit'
import { downloadFile } from '@/lib/download'
import { findPoster, getPosterCache } from '@/lib/tmdb'
import { renderTicketCard } from '@/lib/ticketCard'
import { renderReviewCard } from '@/lib/reviewCard'
import { viewingYear, type MovieRecord } from '@/types/movie'

interface Props {
  target: MovieRecord | number
  records: MovieRecord[]
  onClose: () => void
}

export default function ShareDialog({ target, records: initialRecords, onClose }: Props) {
  const [records] = useState(initialRecords)
  const [tone, setTone] = useState<Paper>('light')
  const [vertical, setVertical] = useState(true)
  const [selected, setSelected] = useState<number[]>([])
  const [year, setYear] = useState(typeof target === 'number' ? target : viewingYear(target))
  const ticket = typeof target !== 'number'
  const years = [...new Set(records.map(viewingYear))].sort((a, b) => b - a)
  const option = 'rounded-md px-3 py-1.5 text-sm text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm'
  return <Dialog open onOpenChange={v => !v && onClose()}>
    <DialogContent aria-describedby={undefined} className="max-h-[95dvh] gap-3 overflow-y-auto p-4 sm:max-w-2xl sm:p-5">
      <DialogTitle>{ticket ? '分享票根' : '分享观影报告'}</DialogTitle>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {ticket ? <div className="flex rounded-lg bg-muted p-1">
          <button className={option} aria-pressed={vertical} onClick={() => setVertical(true)}>竖版</button>
          <button className={option} aria-pressed={!vertical} onClick={() => setVertical(false)}>横版</button>
        </div> : <select aria-label="报告年份" className="h-10 rounded-lg border bg-background px-3 text-sm"
          value={year} onChange={e => setYear(Number(e.target.value))}>
          {years.map(y => <option value={y} key={y}>{y} 年</option>)}
        </select>}
        <div className="flex rounded-lg bg-muted p-1">
          <button className={option} aria-pressed={tone === 'light'} onClick={() => setTone('light')}>纸质</button>
          <button className={option} aria-pressed={tone === 'dark'} onClick={() => setTone('dark')}>深色</button>
        </div>
      </div>
      {ticket && !!target.customFields?.length && <fieldset className="min-w-0 rounded-lg bg-muted/50 p-3">
        <legend className="px-1 text-xs text-muted-foreground">显示自定义栏 · {selected.length ? `已选 ${selected.length} 项` : '全部隐藏'}</legend>
        <div className="flex max-h-28 flex-wrap gap-x-4 gap-y-2 overflow-auto">
          {target.customFields.map((field, i) => <label key={i} className="flex min-w-0 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 shrink-0 accent-amber-500" checked={selected.includes(i)}
              onChange={e => setSelected(e.target.checked ? [...selected, i] : selected.filter(id => id !== i))} />
            <span className="truncate" title={field.value}>{field.name} · {field.value}</span>
          </label>)}
        </div>
      </fieldset>}
      <Preview key={`${tone}-${vertical}-${year}-${selected.join()}`} target={ticket ? target : year} records={records} tone={tone} vertical={vertical} selected={selected} />
    </DialogContent>
  </Dialog>
}

function Preview({ target, records, tone, vertical, selected }: Omit<Props, 'onClose'> & { tone: Paper; vertical: boolean; selected: number[] }) {
  const [image, setImage] = useState<{ file: File; url: string }>()
  const [failed, setFailed] = useState(false)
  const [zoom, setZoom] = useState(false)
  const name = typeof target === 'number' ? `${target}观影报告` : `票根_${target.title}_${target.date}`
  useEffect(() => {
    let active = true
    let url = ''
    const posters = getPosterCache()
    const card = typeof target === 'number' ? renderReviewCard(records, target, posters, tone)
      : renderTicketCard(target, records, findPoster(posters, target.title, target.year)?.poster ?? null, tone, vertical,
        target.customFields?.filter((_, i) => selected.includes(i)))
    card.then(blob => {
      if (!active) return
      const file = new File([blob], name + '.png', { type: 'image/png' })
      url = URL.createObjectURL(file)
      setImage({ file, url })
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [target, records, name, tone, vertical, selected])

  async function share(file: File) {
    try { await navigator.share({ files: [file] }) }
    catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast.error('系统分享不可用，可下载 PNG')
    }
  }
  return <>
    <div className="grid max-h-[58dvh] min-h-40 place-items-center overflow-auto overscroll-contain rounded-lg border bg-muted/40 p-2">
      {image ? <button className={zoom ? 'w-full cursor-zoom-out' : 'cursor-zoom-in'} onClick={() => setZoom(!zoom)}>
        <img src={image.url} alt={name} className={`rounded-md shadow ${zoom ? 'w-full' : 'max-h-[54dvh]'}`} />
      </button> : failed ? <p className="text-sm">无法生成图片，请稍后重试</p> : <Loader2 className="animate-spin text-amber-500" />}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button className="mr-auto" variant="ghost" size="icon" aria-label={zoom ? '缩小预览' : '放大预览'} disabled={!image}
        onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut /> : <ZoomIn />}</Button>
      {image && navigator.canShare?.({ files: [image.file] }) &&
        <Button variant="outline" onClick={() => share(image.file)}><Share2 />分享</Button>}
      <Button className="bg-amber-500 text-stone-950 hover:bg-amber-400" disabled={!image}
        onClick={() => image && downloadFile(image.file, image.file.name)}><ImageDown />下载 PNG</Button>
    </div>
  </>
}
