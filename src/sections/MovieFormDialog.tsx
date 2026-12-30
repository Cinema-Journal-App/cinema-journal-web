import { useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, CircleHelp, CircleMinus, CirclePlus, Loader2, Repeat2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Calendar } from '@/components/ui/calendar'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { MovieRecord, MovieDraft, RecordCustomField } from '@/types/movie'
import { CURRENCIES, CURRENCY_NAMES, FORMAT_OPTIONS, SPECIAL_HALL_OPTIONS, cleanCustomFields, isUnknownCinema, listRegions, normalizeDate, parsePrice, rankedValues } from '@/types/movie'
import { nativePreferences, savePreferences } from '@/lib/backup'
import { completionCandidate, dateValue, draftFrom, fillTicket, groundTicket, learnTicketAliases, type TicketRead } from '@/lib/ticketDraft'
import { todayStamp } from '@/lib/download'
import TicketInput from './TicketInput'

interface Props {
  onOpenChange: (v: boolean) => void
  initial: MovieRecord | null
  incoming: File[]
  records: MovieRecord[]
  photoIds: Set<string>
  onSubmit: (draft: MovieDraft, target?: MovieRecord) => string | undefined
  demo: boolean
  onSavePhoto: (id: string, photo: Blob | null) => Promise<void>
  onNeedSettings: () => void
  suggestRegion: (cinema: string) => string
}

const empty = (): MovieDraft => ({
  title: '', date: todayStamp().replaceAll('-', '.'), format: '2D', cinema: '', hall: '', seat: '',
  price: null, currency: 'CNY', note: null, special: null, region: '',
})

interface Scan {
  raw: Partial<MovieDraft>
  applied: Partial<MovieDraft>
  uncertain: (keyof MovieDraft)[]
  supplemented: (keyof MovieDraft)[]
  suggestedCinema: string
  inferredSpecial: boolean
}

export default function MovieFormDialog({ onOpenChange, initial, incoming, records, photoIds, onSubmit, demo, onSavePhoto, onNeedSettings, suggestRegion }: Props) {
  const [form, setForm] = useState(() => initial ? draftFrom(initial) : empty())
  const [priceText, setPriceText] = useState(() => String(initial?.price ?? ''))
  const [calOpen, setCalOpen] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [photo, setPhoto] = useState<Blob | null>()
  const [scan, setScan] = useState<Scan>()
  const [seq, setSeq] = useState(0)
  const [currentFile, setCurrentFile] = useState<File | undefined>(incoming[0])
  const [queue, setQueue] = useState(() => incoming.slice(1))
  const [completing, setCompleting] = useState<{ record: MovieRecord; before: MovieDraft }>()
  const [pendingDup, setPendingDup] = useState<{ existing: MovieRecord; keepOpen: boolean }>()
  const [retry, setRetry] = useState<{ id: string; keepOpen: boolean }>()
  const titleRef = useRef<HTMLInputElement>(null)
  const regions = useMemo(() => listRegions(records), [records])
  const cinemas = useMemo(() => rankedValues(records.map(r => r.cinema).filter(s => !isUnknownCinema(s))), [records])
  const halls = useMemo(() => rankedValues(records
    .filter(r => r.cinema.trim() === form.cinema.trim() && r.region.trim() === form.region.trim())
    .map(r => r.hall)), [records, form.cinema, form.region])
  const customFields = form.customFields ?? []
  const fieldNames = useMemo(() => rankedValues(records.flatMap(r => (r.customFields ?? []).map(f => f.name))), [records])
  const hasDraft = !!(form.title || form.cinema || form.note || form.seat || form.hall || priceText || form.region || form.special ||
    customFields.some(f => f.name || f.value) ||
    form.currency !== 'CNY' || form.format !== '2D' || form.date !== todayStamp().replaceAll('-', '.'))
  const target = initial ?? completing?.record
  const removed = !!target && !records.some(r => r.id === target.id)
  const originalId = target && photoIds.has(target.id) ? target.id : undefined
  const match = !target && completionCandidate(records, form.title, form.date, form.region)
  const seen = target || !form.title.trim() ? 0 : records.filter(r => r.title.trim() === form.title.trim()).length
  const price = parsePrice(priceText)
  const invalidPrice = !!priceText.trim() && (price === null || price < 0)
  const parsed = dateValue(form.date)
  const invalidDate = !parsed && (removed || form.date !== initial?.date)
  const incomplete = customFields.findIndex(f => !!f.name.trim() !== !!f.value.trim())
  const valid = form.title.trim() && !invalidDate && !invalidPrice && incomplete < 0
  const busy = saving || extracting

  function set<K extends keyof MovieDraft>(k: K, v: MovieDraft[K]) {
    setForm(f => ({ ...f, [k]: v }))
  }
  function replaceForm(draft: MovieDraft) {
    setForm(draft)
    setPriceText(String(draft.price ?? ''))
  }

  function applyScan(raw: TicketRead | null, supplemented: (keyof MovieDraft)[] = []) {
    if (!raw) { setScan(undefined); return }
    const { draft, suggestedCinema, inferredSpecial } = groundTicket(raw, records, nativePreferences().ticketAliases)
    const base = { ...form, price }
    const next = fillTicket(base, draft, !!target)
    const changed = Object.entries(next).filter(([key, value]) => value !== base[key as keyof MovieDraft])
    const applied = Object.fromEntries(changed)
    if ('price' in applied || 'currency' in applied) {
      applied.price = next.price
      applied.currency = next.currency ?? 'CNY'
    }
    setScan({ raw, suggestedCinema, inferredSpecial, uncertain: draft.uncertain ?? [], supplemented, applied })
    replaceForm(next)
    if (!changed.length) toast.info('没有可自动填写的新内容，可对照原图手动填写')
  }

  function complete(record: MovieRecord) {
    const before = { ...form, price }
    setCompleting({ record, before })
    replaceForm(fillTicket(draftFrom(record), before, true))
  }

  function commit(keepOpen: boolean) {
    const draft: MovieDraft = {
      ...form, title: form.title.trim(), date: normalizeDate(form.date), price,
      cinema: form.cinema.trim(), region: form.region.trim(),
      format: form.format.trim(), hall: form.hall.trim(), seat: form.seat.trim(),
      special: form.special?.trim() || null, note: form.note?.trim() || null,
      customFields: cleanCustomFields(customFields),
    }
    const id = onSubmit(draft, removed ? undefined : target)
    if (!id) return
    if (scan && !demo) {
      try { savePreferences({ ticketAliases: learnTicketAliases(scan.raw, draft, nativePreferences().ticketAliases) }) }
      catch { toast.warning('未能记住本次识票改名') }
    }
    void archive(id, keepOpen)
  }

  async function archive(id: string, keepOpen: boolean) {
    if (photo !== undefined && !demo) {
      setSaving(true)
      try { await onSavePhoto(id, photo) }
      catch { setRetry({ id, keepOpen }); return }
      finally { setSaving(false) }
    }
    finish(keepOpen)
  }

  function finish(keepOpen: boolean) {
    setRetry(undefined)
    if ((keepOpen || queue.length) && !initial) {
      setCurrentFile(queue[0])
      setQueue(queue.slice(1))
      setSeq(n => n + 1)
      replaceForm(empty())
      setPhoto(undefined)
      setScan(undefined)
      setCompleting(undefined)
      titleRef.current?.focus()
    } else onOpenChange(false)
  }

  function submit(keepOpen = false) {
    if (!valid || busy) return
    const existing = target ? undefined : records.find(r => r.title.trim() === form.title.trim() && normalizeDate(r.date) === normalizeDate(form.date))
    if (existing) setPendingDup({ existing, keepOpen })
    else void commit(keepOpen)
  }

  const field = (key: keyof MovieDraft, label: string, node: React.ReactNode, span = false) => {
    const filled = scan && (key === 'price'
      ? 'price' in scan.applied && scan.applied.price === price && scan.applied.currency === form.currency
      : scan.applied[key] != null && scan.applied[key] === form[key])
    const hint = key === 'special' && scan?.inferredSpecial ? '历史补全，请核对' : scan?.supplemented.includes(key)
      ? '本机补全，请核对' : scan?.uncertain.includes(key) || (key === 'price' && scan?.uncertain.includes('currency')) ? '请核对' : ''
    return <div className={span ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
      <div className="mb-1.5 flex items-center justify-between">
        <Label htmlFor={'movie-' + key} className="text-xs text-muted-foreground">{label}</Label>
        {filled && <span className="flex items-center gap-0.5 text-[11px] text-amber-700 dark:text-amber-400">
          {hint ? <><CircleHelp size={12} />{hint}</> : <><Check size={12} />识别填入</>}</span>}
      </div>
      {node}
    </div>
  }
  const duplicate = pendingDup?.existing
  const infoCls = 'rounded-lg bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed'
  const actionCls = 'ml-2 font-medium text-amber-800 underline underline-offset-2 dark:text-amber-300'
  const unknownDay = normalizeDate(form.date).endsWith('.?')
  return <Dialog open onOpenChange={v => { if (!saving) onOpenChange(v) }}>
    <DialogContent aria-describedby={undefined} className="flex max-h-[94dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-4xl"
      onOpenAutoFocus={e => { e.preventDefault(); titleRef.current?.focus({ preventScroll: true }) }}>
      <DialogHeader className="border-b px-5 py-4">
        <DialogTitle>{initial ? '编辑记录' : completing ? '补全记录' : '新增观影记录'}</DialogTitle>
        {queue.length > 0 && <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>还有 {queue.length} 张待核对</span>
          <button disabled={saving} className="hover:underline" onClick={() => { setExtracting(false); finish(true) }}>跳过这张</button>
          <button disabled={saving} className="hover:underline" onClick={() => setQueue([])}>清空队列</button>
        </div>}
      </DialogHeader>
      <div className="grid min-h-0 gap-5 overflow-auto overscroll-contain p-4 sm:p-5 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)]">
        <div className="min-w-0 self-start md:sticky md:top-0">
          {demo ? <p className="rounded-xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">演示记录的修改仅在本次浏览中有效。用「记一笔」添加自己的场次，即可识票并留档原图。</p> : <TicketInput key={seq} incoming={currentFile} editing={!!initial} originalId={originalId} onNeedSettings={onNeedSettings}
            hasDraft={hasDraft} onQueue={files => setQueue(q => [...q, ...files])}
            regions={regions} busy={busy} onBusy={setExtracting} onPhoto={setPhoto} onResult={applyScan} />}
        </div>
        <fieldset disabled={busy} className="grid min-w-0 content-start gap-3.5 sm:grid-cols-2">
          {field('title', '影片 *', <Input id="movie-title" ref={titleRef} value={form.title} onChange={e => set('title', e.target.value)} placeholder="片名" />, true)}
          {removed ? <p role="status" className={`sm:col-span-2 ${infoCls}`}>原场次已在同步时删除，当前内容可另存为新场次。</p>
          : completing ? <div className={`sm:col-span-2 ${infoCls}`}>
            正在补全 {completing.record.date} 的《{completing.record.title}》，已保留填写过的内容。
            <button className={actionCls} onClick={() => { replaceForm(completing.before); setCompleting(undefined) }}>改成新增</button>
          </div> : match ? <div className={`sm:col-span-2 ${infoCls}`}>
            已记过 {match.date} 的《{match.title}》{match.cinema && ' · ' + match.cinema}。
            <button className={actionCls} disabled={invalidPrice} onClick={() => complete(match)}>补全那条</button>
          </div> : seen > 0 && <p className="inline-flex items-center gap-1.5 text-xs text-amber-700 sm:col-span-2 dark:text-amber-400">
            <Repeat2 size={14} />第 {seen + 1} 次看《{form.title.trim()}》
          </p>}
          {field('date', '日期（YYYY.MM.DD）', <>
            <div className="flex gap-1">
              <Input id="movie-date" value={form.date} onChange={e => set('date', e.target.value)} aria-invalid={invalidDate} placeholder="2026.07.24" />
              <Popover open={calOpen} onOpenChange={setCalOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="icon" title="从日历选择"><CalendarDays /></Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar mode="single" selected={unknownDay ? undefined : parsed} defaultMonth={parsed}
                    onSelect={d => {
                      if (d) { set('date', normalizeDate(`${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`)); setCalOpen(false) }
                    }} />
                </PopoverContent>
              </Popover>
            </div>
            {invalidDate ? <p className="mt-1 text-xs text-rose-600">请核对日期，日未知可填 ?</p>
              : parsed && <button className="mt-1 text-xs text-muted-foreground hover:underline" onClick={() => {
                set('date', normalizeDate(form.date).slice(0, 8) + (unknownDay ? '01' : '?'))
              }}>{unknownDay ? '只记月份 · 改填日期' : '只记月份'}</button>}
          </>)}
          {field('region', '地区', <>
            <Input id="movie-region" value={form.region} onChange={e => set('region', e.target.value)} placeholder="城市 / 地区" list="region-options" />
            <datalist id="region-options">{regions.map(r => <option key={r} value={r} />)}</datalist>
          </>)}
          {field('cinema', '影院', <>
            <Input id="movie-cinema" value={form.cinema} onChange={e => {
              const cinema = e.target.value
              setForm(f => ({ ...f, cinema, region: !f.region || (!target && f.region === suggestRegion(f.cinema)) ? suggestRegion(cinema) : f.region }))
            }} placeholder="输入时自动补全历史影院" list="cinema-options" />
            <datalist id="cinema-options">{cinemas.map(c => <option key={c} value={c} />)}</datalist>
            {scan?.suggestedCinema && form.cinema === scan.raw.cinema &&
              <button className="mt-1 text-xs text-amber-700 dark:text-amber-400" onClick={() => setForm(f => ({
                ...f, cinema: scan.suggestedCinema, region: f.region || suggestRegion(scan.suggestedCinema),
              }))}>换成去过的「{scan.suggestedCinema}」</button>}
            {scan?.raw.cinema && scan.applied.cinema === form.cinema && form.cinema !== scan.raw.cinema &&
              <button className="mt-1 text-left text-xs text-muted-foreground hover:underline" type="button" onClick={() => setForm(f => ({
                ...f, cinema: scan.raw.cinema!, region: scan.raw.region || suggestRegion(scan.raw.cinema!),
                hall: scan.applied.hall === f.hall ? scan.raw.hall || '' : f.hall,
                special: scan.inferredSpecial && scan.applied.special === f.special ? null : f.special,
              }))}>用回票面写法「{scan.raw.cinema}」</button>}
          </>, true)}
          {field('hall', '影厅', <>
            <Input id="movie-hall" value={form.hall} onChange={e => set('hall', e.target.value)} placeholder="3 号厅" list="hall-options" />
            <datalist id="hall-options">{halls.map(h => <option key={h} value={h} />)}</datalist>
          </>)}
          {field('seat', '座位', <Input id="movie-seat" value={form.seat} onChange={e => set('seat', e.target.value)} placeholder="5排13座" />)}
          {field('special', '特效厅', <>
            <Input id="movie-special" value={form.special ?? ''} onChange={e => set('special', e.target.value)} placeholder="普通厅留空" list="special-options" />
            <datalist id="special-options">{SPECIAL_HALL_OPTIONS.map(o => <option key={o} value={o} />)}</datalist>
          </>)}
          {field('format', '制式（拷贝版本）', <>
            <Input id="movie-format" value={form.format} onChange={e => set('format', e.target.value)} placeholder="选择或手动输入" list="format-options" />
            <datalist id="format-options">{FORMAT_OPTIONS.map(o => <option key={o} value={o} />)}</datalist>
          </>)}
          {field('price', '票价（留空表示未知）', <>
            <div className="flex gap-2">
              <Input id="movie-price" className="flex-1" value={priceText} aria-invalid={invalidPrice} onChange={e => setPriceText(e.target.value)} placeholder="金额" inputMode="decimal" />
              <Select value={form.currency ?? 'CNY'} onValueChange={v => set('currency', v)}>
                <SelectTrigger className="w-36" aria-label="币种"><SelectValue /></SelectTrigger>
                <SelectContent>{CURRENCIES.map(c => <SelectItem key={c} value={c}>{CURRENCY_NAMES[c]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {invalidPrice && <p className="mt-1 text-xs text-rose-600">请填写有效金额</p>}
          </>, true)}
          {field('note', '观影随笔 / 备注', <textarea id="movie-note" className="block min-h-20 w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground sm:text-sm"
            value={form.note ?? ''} onChange={e => set('note', e.target.value)} placeholder="散场后，想记住什么？" />, true)}
          <CustomFieldsEditor fields={customFields} names={fieldNames} onChange={rows => set('customFields', rows)} incomplete={incomplete} />
        </fieldset>
      </div>
      <DialogFooter className="flex-row flex-wrap justify-end border-t px-4 py-3">
        <Button variant="ghost" className="mr-auto hidden sm:flex" disabled={saving} onClick={() => onOpenChange(false)}>取消</Button>
        {!initial && !removed && !queue.length && <Button variant="outline" disabled={!valid || busy} onClick={() => submit(true)}>保存并继续下一张</Button>}
        <Button className="bg-amber-500 text-stone-950 hover:bg-amber-400" disabled={!valid || busy} onClick={() => submit()}>
          {saving && <Loader2 className="animate-spin" />}{removed ? '另存为新场次' : initial ? '保存修改' : completing ? '保存补全' : '添加记录'}{queue.length > 0 && '并继续下一张'}
        </Button>
      </DialogFooter>
      <AlertDialog open={!!pendingDup} onOpenChange={v => !v && setPendingDup(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>疑似重复记录</AlertDialogTitle>
            <AlertDialogDescription>
              已有《{duplicate?.title}》在 {duplicate?.date}（{duplicate?.cinema || '未知影院'}）的观影记录。同一天又看了一场可继续添加。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>返回修改</AlertDialogCancel>
            {duplicate && <AlertDialogAction onClick={() => complete(duplicate)}>补全那条</AlertDialogAction>}
            <AlertDialogAction className="bg-amber-500 text-stone-950 hover:bg-amber-400" onClick={() => void commit(!!pendingDup?.keepOpen)}>仍要添加</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!retry}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{photo === null ? '原图未能移除' : '原图未能保存'}</AlertDialogTitle>
            <AlertDialogDescription>文字记录已保存。请检查浏览器存储空间，重试只会更新原图。跳过将保留原有留档状态。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => retry && finish(retry.keepOpen)}>跳过</Button>
            <Button disabled={saving} onClick={() => retry && void archive(retry.id, retry.keepOpen)}>重试原图</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogContent>
  </Dialog>
}

function CustomFieldsEditor({ fields, names, onChange, incomplete }: {
  fields: RecordCustomField[]
  names: string[]
  onChange: (rows: RecordCustomField[]) => void
  incomplete: number
}) {
  const used = new Set(fields.map(f => f.name.trim()))
  const options = [...new Set([...names, '同行人', '票类', '购票平台', '电影节'])].filter(n => !used.has(n)).slice(0, 8)
  function change(index: number, patch: Partial<RecordCustomField>) {
    onChange(fields.map((row, i) => i === index ? { ...row, ...patch } : row))
  }
  function add(name = '') {
    const blank = name ? fields.map(f => f.name.trim()).lastIndexOf('') : -1
    if (blank >= 0) change(blank, { name })
    else onChange([...fields, { name, value: '' }])
    const id = `custom-${name ? 'value' : 'name'}-${blank >= 0 ? blank : fields.length}`
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }
  return <section className="min-w-0 space-y-2 sm:col-span-2">
    <div className="flex items-center justify-between">
      <h3 className="text-xs font-medium text-muted-foreground">自定义栏</h3>
      <button className="inline-flex items-center gap-1 py-1 text-sm font-medium text-amber-800 hover:underline dark:text-amber-300"
        type="button" onClick={() => add()}><CirclePlus size={16} />添加自定义栏</button>
    </div>
    {fields.map((f, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_auto] items-start gap-2">
      <Input id={`custom-name-${i}`} aria-label={`栏名 ${i + 1}`} placeholder="栏名" value={f.name}
        onChange={e => change(i, { name: e.target.value })} />
      <textarea id={`custom-value-${i}`} aria-label={`内容 ${i + 1}`} placeholder="内容" rows={Math.min(5, f.value.split('\n').length)}
        className="max-h-36 min-h-10 min-w-0 resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm [field-sizing:content] sm:text-sm"
        value={f.value} onChange={e => change(i, { value: e.target.value })} />
      <Button type="button" variant="ghost" size="icon" aria-label={`删除自定义栏 ${f.name || i + 1}`}
        onClick={() => onChange(fields.filter((_, j) => i !== j))}><CircleMinus className="text-rose-500" /></Button>
    </div>)}
    {incomplete >= 0 && <p className="text-xs text-rose-600" role="status">请补全第 {incomplete + 1} 个自定义栏的栏名和内容，或删除这一栏</p>}
    <div className="flex flex-wrap gap-1.5">
      {options.map(name => <button type="button" key={name} className="max-w-full truncate rounded-full bg-muted px-3 py-1.5 text-xs hover:bg-amber-500/15"
        onClick={() => add(name)}>{name}</button>)}
    </div>
    <p className="text-xs leading-5 text-muted-foreground">只记在这次观影里。分享票根时，可单独选择要显示的栏。</p>
  </section>
}
