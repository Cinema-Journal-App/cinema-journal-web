import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { shortDate } from '@/lib/library'
import { previewChange, type Change } from '@/lib/organize'
import { isUnknownCinema, type MovieRecord } from '@/types/movie'

export interface EditGroup {
  rows: MovieRecord[]
  target: string
  city?: string
}

interface Props {
  group: EditGroup
  records: MovieRecord[]
  onApply: (change: Change) => void
  onClose: () => void
}

export default function ChangeDialog({ group, records, onClose, onApply }: Props) {
  const [name, setName] = useState(group.target)
  const [city, setCity] = useState(group.city ?? '')
  const [preview, setPreview] = useState(false)
  const target = name.trim()
  const titles = group.city === undefined
  const names = [...new Set(group.rows.map(r => titles ? r.title : r.cinema))]
  const regions = [...new Set(records.map(r => r.region).filter(Boolean))]
  const choices = new Set(records.filter(r => titles || (r.region === city.trim() && !isUnknownCinema(r.cinema)))
    .map(r => titles ? r.title : r.cinema))
  const change: Change = {
    ids: group.rows.map(r => r.id),
    patch: titles ? { title: target } : { cinema: target, region: city.trim() },
  }
  const { affected, kept } = previewChange(records, change)
  const label = titles ? '片名' : '影院名称'
  const location = [city.trim(), target].filter(Boolean).join(' · ')
  const merging = names.length > 1
  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto p-5 sm:max-w-lg sm:p-6">
      <DialogHeader><DialogTitle>{preview ? '确认修改' : titles ? '片名纠错' : '影院合并与纠错'}</DialogTitle></DialogHeader>
      {preview ? <>
        <div className="rounded-xl bg-muted p-4">
          <p className="break-words font-semibold">{location}</p>
          <p className="mt-1 text-sm text-muted-foreground">改动 {affected.length} 场 · 已有 {kept.length} 场 · 合计 {affected.length + kept.length} 场</p>
        </div>
        <div className="max-h-[38dvh] divide-y overflow-auto overscroll-contain text-sm">
          {affected.map(r => <div className="py-2" key={r.id}>
            <div className="flex gap-2"><span className="shrink-0 tabular-nums text-muted-foreground">{shortDate(r.date)}</span>
              <span className="break-words">{r.title}</span></div>
            <p className="mt-1 break-words text-xs text-muted-foreground">
              {!titles && [r.region, r.cinema].filter(Boolean).join(' · ')}
              <ArrowRight className="mx-1 inline size-3" />{location}
            </p>
          </div>)}
        </div>
      </> : <>
        {merging ? <div className="space-y-1">
          <p className="text-xs text-muted-foreground">选择保留的{label}，也可以自行修改</p>
          {names.map(n => <label key={n} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm">
            <input type="radio" name="retained" className="mt-1 accent-amber-500" checked={n === name} onChange={() => setName(n)} />
            <span className="flex-1 break-words">{n}</span>
            <span className="text-muted-foreground">{group.rows.filter(r => (titles ? r.title : r.cinema) === n).length} 场</span>
          </label>)}
        </div> : <p className="break-words text-sm text-muted-foreground">{names[0]} · {group.rows.length} 场</p>}
        {!titles && <label className="space-y-1 text-sm">
          <span>城市</span>
          <Input list="change-cities" placeholder="填写城市" value={city} onChange={e => setCity(e.target.value)} />
          <datalist id="change-cities">{regions.map(n => <option key={n} value={n} />)}</datalist>
        </label>}
        <label className="space-y-1 text-sm">
          <span>{label}</span>
          <Input list="change-names" value={name} onChange={e => setName(e.target.value)} />
          <datalist id="change-names">{[...choices].map(n => <option key={n} value={n} />)}</datalist>
        </label>
        {!titles && !merging && group.city === city.trim() && choices.size > 1 &&
          <select aria-label="并入同城影院" className="h-9 w-full rounded-lg border bg-background px-2 text-sm" value=""
            onChange={e => setName(e.target.value)}>
            <option disabled value="">并入同城其他影院…</option>
            {[...choices].filter(c => c !== names[0]).map(c => <option key={c}>{c}</option>)}
          </select>}
        {!!affected.length && !!kept.length && <p className="text-xs text-amber-700 dark:text-amber-400">
          已有 {kept.length} 场使用这个{label}，修改后将归在一起。
        </p>}
      </>}
      <DialogFooter>
        <Button variant="outline" onClick={() => preview ? setPreview(false) : onClose()}>{preview ? '返回修改' : '取消'}</Button>
        <Button className="bg-amber-500 text-stone-950 hover:bg-amber-400"
          disabled={!target || (!titles && (isUnknownCinema(target) || (!!group.city && !city.trim()))) || !affected.length}
          onClick={() => preview ? onApply({ ...change, ids: affected.map(r => r.id) }) : setPreview(true)}>
          {preview ? '确认修改 ' + affected.length + ' 场' : '预览修改'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
