import { useMemo, useRef, useState } from 'react'
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, PieChart, Pie, Cell,
} from 'recharts'
import { Clapperboard, Film, MapPin, Wallet, Ticket, ImageDown } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import VisitList from '@/components/VisitList'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { brandColor, formatCategory, formatPrice, viewingYear } from '@/types/movie'
import { overallStats, spendByCurrency, byYear, byFormat, topCinemas, byMonth, topRewatched, activitySummary, dayCounts, yoyCompare } from '@/lib/stats'
import { chartPalette, useTheme } from '@/hooks/useTheme'
import Featured from './Featured'
import { useToday } from '@/hooks/useToday'
import type { MovieRecord } from '@/types/movie'
import type { OpenDetail } from '@/lib/library'
import type { Catalog } from '@/lib/organize'

import { sortRecords } from '@/lib/records'
import { cinemaKey } from '@/lib/viewingMap'

interface Selection {
  label: string
  filter: (record: MovieRecord) => boolean
}

export default function StatsOverview({ records, onOpen, onMap, onCatalog, onReview }: {
  records: MovieRecord[]
  onOpen: OpenDetail
  onMap: (year?: number) => void
  onReview: (year: number) => void
  onCatalog: (mode: Catalog, siteKey?: string) => void
}) {
  const years = useMemo(() => [...new Set(records.map(viewingYear))].sort((a, b) => b - a), [records])
  const [requested, setYear] = useState('all')
  const [selection, setSelection] = useState<Selection>()
  const [category, setCategory] = useState('')
  const touch = useRef<{ x: number; y: number } | null>(null)
  const year = years.includes(Number(requested)) ? requested : 'all'
  const isAll = year === 'all'
  const today = useToday()
  const { isDark } = useTheme()
  const pal = chartPalette(isDark)

  const TT = {
    contentStyle: {
      backgroundColor: pal.tooltipBg,
      border: `1px solid ${pal.tooltipBorder}`,
      borderRadius: 8,
      fontSize: 12,
      color: pal.tooltipText,
    },
    itemStyle: { color: pal.tooltipText },
    labelStyle: { color: pal.tooltipText, marginBottom: 2 },
  } as const

  const filtered = useMemo(
    () => (isAll ? records : records.filter(r => viewingYear(r) === Number(year))),
    [records, year, isAll]
  )

  const s = useMemo(() => overallStats(filtered), [filtered])
  const spending = useMemo(() => spendByCurrency(filtered), [filtered])
  const yearly = useMemo(() => byYear(records), [records])
  const monthly = useMemo(() => byMonth(filtered), [filtered])
  const formats = useMemo(() => byFormat(filtered), [filtered])
  const cinemas = useMemo(() => topCinemas(filtered), [filtered])
  const rewatched = useMemo(() => topRewatched(filtered), [filtered])
  const heat = useMemo(() => (isAll ? null : dayCounts(records, Number(year))), [records, year, isAll])
  const yoy = useMemo(() => (isAll ? null : yoyCompare(records, Number(year))), [records, year, isAll])

  const active = formats.find(f => f.name === category)
  const activity = heat && activitySummary(heat)
  const visits = useMemo(() => selection ? sortRecords(filtered.filter(selection.filter), 'date', true) : [], [filtered, selection])
  function showMonth(month: number) {
    setSelection({ label: (isAll ? '历年' : year + ' 年 ') + month + ' 月', filter: r => Number(r.date.slice(5, 7)) === month })
  }
  function openFormat(name: string) {
    setCategory(name)
    setSelection({ label: name, filter: r => formatCategory(r) === name })
  }
  const hasForeign = spending.some(c => c.currency !== 'CNY')

  const trendData = isAll ? yearly : monthly
  const choosePeriod = (i: number) => {
    if (isAll) setYear(yearly[i].year)
    else if (monthly[i].场次) showMonth(i + 1)
  }
  const trendKey = isAll ? 'year' : 'month'

  const multiLine = (lines: string[]) => (
    <span className="leading-tight">
      {lines.map((l, i) => (
        <span key={i} className={i > 0 ? 'block text-sm font-medium' : 'block'}>{l}</span>
      ))}
    </span>
  )

  const cards = [
    { icon: Ticket, label: '观影场次', value: String(s.total), action: () => setSelection({ label: isAll ? '全部场次' : year + ' 年观影', filter: () => true }) },
    { icon: Film, label: '不同影片', value: String(s.films), action: () => onCatalog('titles') },
    { icon: MapPin, label: '打卡影院', value: String(s.cinemas), action: () => onCatalog('cinemas') },
    {
      icon: Wallet,
      label: '累计花费',
      value: spending.length
        ? multiLine(spending.map(c => formatPrice(c.spend, c.currency)))
        : '—',
    },
    {
      icon: Clapperboard,
      label: '平均票价',
      value: spending.length
        ? multiLine(spending.map(c => formatPrice(c.avg, c.currency)))
        : '—',
    },
  ]

  return (
    <div className="space-y-4"
      onTouchStart={e => {
        const point = e.touches[0]
        touch.current = e.touches.length === 1 && !(e.target as Element).closest('[data-featured], [role="dialog"], [role="listbox"], .overflow-x-auto')
          ? { x: point.clientX, y: point.clientY } : null
      }}
      onTouchEnd={e => {
        if (!touch.current) return
        const dx = e.changedTouches[0].clientX - touch.current.x
        const dy = e.changedTouches[0].clientY - touch.current.y
        touch.current = null
        if (Math.abs(dx) < 64 || Math.abs(dx) <= Math.abs(dy) * 2) return
        const tabs = ['all', ...years.map(String)]
        const next = tabs[tabs.indexOf(year) + (dx < 0 ? 1 : -1)]
        if (next) setYear(next)
      }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="whitespace-nowrap text-sm font-medium text-muted-foreground">
          {isAll ? '全部年份的观影统计' : `${year} 年的观影统计`}
        </h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm"
            className="border-input bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
            disabled={records.length === 0}
            onClick={() => onReview(isAll ? years[0] : Number(year))}>
            <ImageDown className="mr-1.5 h-3.5 w-3.5" />年度报告
          </Button>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger aria-label="统计年份" className="w-32 border-input bg-card text-foreground">
              <SelectValue placeholder="年份" />
            </SelectTrigger>
            <SelectContent className="border-input bg-popover text-popover-foreground">
              <SelectItem value="all">全部年份</SelectItem>
              {years.map(y => <SelectItem key={y} value={String(y)}>{y} 年</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!!filtered.length && <Featured key={year + today} today={today} records={filtered} all={records} onOpen={onOpen} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <Card key={c.label} className="relative border-border bg-card py-0">
            {c.action && <button className="absolute inset-0 rounded-xl hover:ring-1 hover:ring-amber-500" onClick={c.action}
              aria-label={c.label === '打卡影院' ? '全部影院总览' : c.label === '不同影片' ? '全部影片纠错' : '查看场次'} />}
            <CardContent className="flex min-w-0 items-center gap-2 p-3 sm:gap-3 sm:p-4">
              <div className="rounded-lg bg-amber-400/10 p-2">
                <c.icon className="h-5 w-5 text-amber-500 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">{c.label}{c.action && ' ›'}</div>
                <div className="break-words text-lg font-semibold tabular-nums text-foreground sm:text-xl">{c.value}</div>
              </div>
            </CardContent>
          </Card>
        ))}
        <button onClick={() => onMap(isAll ? undefined : Number(year))} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-amber-500">
          <MapPin className="h-9 w-9 shrink-0 rounded-lg bg-amber-400/10 p-2 text-amber-500" />
          <span><span className="block text-xs text-muted-foreground">观影地图 ›</span>
            <span className="text-xl font-semibold">{s.regions}</span> <span className="text-xs">座城市</span>
          </span>
        </button>
      </div>
      {yoy && (yoy.prevCount > 0 || yoy.prevSpend > 0) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            较 {Number(year) - 1} 年同期（1–{yoy.maxMonth}月）
          </span>
          <Delta label="场次" cur={yoy.count} prev={yoy.prevCount} />
          {yoy.prevSpend > 0 && <Delta label="花费" cur={yoy.spend} prev={yoy.prevSpend} prefix="¥" />}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="border-border bg-card lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-foreground">
              {isAll ? '每年场次与花费' : `${year} 年各月场次与花费`}
              {hasForeign && <span className="ml-2 text-xs font-normal text-muted-foreground">（花费曲线仅计人民币票价）</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="h-64 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trendData} onClick={state => {
                if (state?.activeTooltipIndex != null) choosePeriod(Number(state.activeTooltipIndex))
              }} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={pal.grid} vertical={false} />
                <XAxis dataKey={trendKey} tick={{ fill: pal.tick, fontSize: 12 }} axisLine={{ stroke: pal.axis }} tickLine={false} />
                <YAxis yAxisId="l" tick={{ fill: pal.tick, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="r" orientation="right" tick={{ fill: pal.tick, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip {...TT} cursor={{ fill: pal.cursor }} />
                <Bar yAxisId="l" dataKey="场次" cursor="pointer" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Line yAxisId="r" type="monotone" dataKey="花费" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} activeDot={{ cursor: 'pointer' }} />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border-border bg-card lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-foreground">制式分布</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="relative h-56 overflow-hidden">
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <span className="text-lg font-semibold tabular-nums">{active ? Math.round(active.share * 100) + '%' : s.total + ' 场'}</span>
              </div>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie cursor="pointer" onClick={(_, i) => openFormat(formats[i].name)} data={formats} dataKey="value" nameKey="name" innerRadius={50} outerRadius={82} paddingAngle={2} strokeWidth={0}>
                    {formats.map(f => (
                      <Cell key={f.name} fill={brandColor(f.name)} />
                    ))}
                  </Pie>
                  <Tooltip {...TT} formatter={(v: number, name: string) => [`${v} 场`, name]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 pb-2 pt-1">
              {formats.map(f => (
                <button key={f.name} onClick={() => openFormat(f.name)} aria-pressed={category === f.name}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground">
                  <span className="size-2 rounded-full" style={{ background: brandColor(f.name) }} />
                  {f.name} {f.value} 场
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
            {isAll ? '月份分布（历年合计）' : year + ' 年各月明细'}
            <span className="text-xs font-normal text-muted-foreground">场次 · 人民币花费</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-2 px-3 sm:grid-cols-6 sm:px-6 xl:grid-cols-12">
          {monthly.map((m, i) => <button key={m.month} className="rounded-lg bg-muted/60 px-1.5 py-2 text-sm tabular-nums hover:bg-amber-400/15 disabled:opacity-50"
            disabled={!m.场次} onClick={() => showMonth(i + 1)}>
            <span className="text-xs text-muted-foreground">{m.month}</span>
            <span className="my-0.5 block font-semibold">{m.场次} 场</span>
            <span className="block truncate text-xs text-muted-foreground">{formatPrice(m.花费)}</span>
          </button>)}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Ranking title="常去影院" items={cinemas} onPick={i => {
          const c = cinemas[i]
          if (isAll) onCatalog('cinemas', c.key)
          else setSelection({ label: c.full, filter: r => cinemaKey(r.region, r.cinema) === c.key })
        }} />
        <Ranking title={isAll ? '重看影片' : year + ' 年二刷的影片'} items={rewatched} onPick={i => {
          const title = rewatched[i].name
          setSelection({ label: '《' + title + '》', filter: r => r.title.trim() === title })
        }} />
      </div>

      {heat && (
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-foreground">{year} 年观影日历 · {activity?.activeDays} 个观影日</CardTitle>
            {activity?.busiestDay && activity.busiestDay.count > 1 && <p className="text-xs text-muted-foreground">
              最忙的一天 · {activity.busiestDay.month} 月 {activity.busiestDay.day} 日连看 {activity.busiestDay.count} 场
            </p>}
          </CardHeader>
          <CardContent>
            <div className="space-y-1 overflow-x-auto pb-1">
              {Array.from({ length: 12 }, (_, mi) => {
                const month = mi + 1
                const dim = new Date(Number(year), month, 0).getDate()
                return (
                  <div key={month} className="flex items-center gap-1">
                    <span className="w-8 shrink-0 text-right text-[10px] text-muted-foreground">{month}月</span>
                    {Array.from({ length: 31 }, (_, di) => {
                      const day = di + 1
                      if (day > dim) return <span key={day} className="size-4 shrink-0" />
                      const c = heat.get(`${month}-${day}`) ?? 0
                      return (
                        <button disabled={!c}
                          key={day}
                          aria-label={`${month}月${day}日 · ${c} 场`}
                          onClick={() => {
                            const list = filtered.filter(r => r.date === `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`)
                            if (list.length) onOpen(list[0], list)
                          }}
                          title={`${month}月${day}日${c ? ` · ${c} 场` : ''}`}
                          className={`size-4 shrink-0 rounded-[3px] ${c ? 'hover:ring-2 hover:ring-amber-600' : 'bg-muted/60'}`}
                          style={c ? { backgroundColor: `rgba(245,158,11,${c >= 3 ? 1 : c === 2 ? 0.7 : 0.4})` } : undefined}
                        />
                      )
                    })}
                  </div>
                )
              })}
            </div>
            <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
              少
              {[0.15, 0.4, 0.7, 1].map(a => (
                <span key={a} className="h-3 w-3 rounded-[2px]" style={{ backgroundColor: `rgba(245,158,11,${a})` }} />
              ))}
              多
            </div>
          </CardContent>
        </Card>
      )}
      {selection && <Dialog open onOpenChange={open => !open && setSelection(undefined)}>
        <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] flex-col gap-3 overflow-hidden p-4 sm:max-w-xl sm:p-6">
          <DialogTitle className="break-words pr-6">{selection.label}</DialogTitle>
          <p className="text-sm tabular-nums text-muted-foreground">
            {[visits.length + ' 场', ...spendByCurrency(visits).map(s => formatPrice(s.spend, s.currency))].join(' · ')}
          </p>
          <div className="overflow-y-auto overscroll-contain"><VisitList records={visits} onOpen={onOpen} /></div>
        </DialogContent>
      </Dialog>}
    </div>
  )
}

function Ranking({ title, items, onPick }: { title: string; items: { name: string; full?: string; value: number }[]; onPick: (index: number) => void }) {
  return <Card className="gap-4">
    <CardHeader><CardTitle className="text-sm font-medium">{title}</CardTitle></CardHeader>
    <CardContent>
      {items.length ? items.map(({ name, full, value }, i) => <button key={i} onClick={() => onPick(i)}
        className="group flex w-full items-center gap-3 py-1.5 text-left text-xs hover:text-amber-700 dark:hover:text-amber-400" title={full || name}>
        <span className="w-[46%] shrink-0 truncate">{full || name}</span>
        <span className="h-2 flex-1 rounded-full bg-muted">
          <span className="block h-full rounded-full bg-amber-500/80 group-hover:bg-amber-500" style={{ width: value * 100 / items[0].value + '%' }} />
        </span>
        <span className="w-12 shrink-0 text-right tabular-nums">{value} 场</span>
      </button>) : <p className="text-sm text-muted-foreground">暂无记录</p>}
    </CardContent>
  </Card>
}

/** 同比数字：当前值 vs 去年同期，带涨跌箭头和百分比 */
function Delta({ label, cur, prev, prefix = '' }: { label: string; cur: number; prev: number; prefix?: string }) {
  const diff = Math.round((cur - prev) * 100) / 100
  const pct = prev > 0 ? Math.round((diff / prev) * 100) : null
  const up = diff > 0
  return (
    <span className="flex items-baseline gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums text-foreground">{prefix}{cur}</span>
      <span className="text-xs text-muted-foreground">vs {prefix}{prev}</span>
      {diff !== 0 && (
        <span className={`text-xs font-medium tabular-nums ${up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}`}>
          {up ? '↑' : '↓'}{prefix}{Math.abs(diff)}{pct !== null ? `（${up ? '+' : ''}${pct}%）` : ''}
        </span>
      )}
    </span>
  )
}
