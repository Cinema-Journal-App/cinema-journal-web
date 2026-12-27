import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowLeft, ChevronRight, LocateFixed, MapPin, Maximize2, Minimize2, Search } from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import { localCenters, outlineLayer } from '@/lib/outlineMap'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import VisitList from '@/components/VisitList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { MovieRecord } from '@/types/movie'
import type { OpenDetail } from '@/lib/library'
import type { CinemaCorrections } from '@/lib/records'
import { searchPlaces, viewingCities, type Place, type Point, type Site } from '@/lib/viewingMap'
import { matchCinemaLocation, regionAliases } from '@/lib/cinemaLocation'

export interface MapProps {
  onOpen: OpenDetail
  demo?: boolean
  initialSite?: Site
  records: MovieRecord[]
  corrections?: CinemaCorrections
  correctCinema: (key: string, location?: Place) => boolean
}

const stops = [12, 46, 74]
const streetKey = 'viewing-map-street'
const cityCache = 'viewing-city-centers'
const placeCache = 'viewing-cinema-places'
function readPositions<T extends Point>(key: string): Record<string, T> {
  try { return JSON.parse(localStorage.getItem(key) || '{}') }
  catch { return {} }
}

interface Pin { name: string; point: Point; count: number }
const coords = (p: Point): L.LatLngTuple => [p.latitude, p.longitude]

export default function ViewingMap({ records, corrections, correctCinema, demo, onOpen, initialSite }: MapProps) {
  const cities = useMemo(() => viewingCities(records), [records])
  const [centers, setCenters] = useState(() => readPositions<Point>(cityCache))
  const [automatic, setAutomatic] = useState<Record<string, Place>>(() => demo ? {} : readPositions<Place>(placeCache))
  const [hints, setHints] = useState<Record<string, string>>({})
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  const [cityName, setCity] = useState(initialSite?.city ?? '')
  const [siteName, setSite] = useState(initialSite?.name ?? '')
  const [draft, setDraft] = useState<Place>()
  const [height, setHeight] = useState(stops[1])
  const drag = useRef({ y: 0, height: 0 })
  const { isDark } = useTheme()
  const [street, setStreet] = useState(() => localStorage.getItem(streetKey) === '1')
  const [full, setFull] = useState(false)
  const [notice, setNotice] = useState('')
  function changeMap(online: boolean) {
    setStreet(online)
    setNotice('')
    localStorage.setItem(streetKey, online ? '1' : '0')
  }
  const city = cities.find(c => c.name === cityName)
  const site = city?.cinemas.find(s => s.name === siteName)
  const location = (s: Site) => corrections?.[s.key]?.location ?? automatic[s.key]
  const source = (s: Site) => corrections?.[s.key]?.location ? '已校正' : automatic[s.key] ? '自动定位'
    : street && hints[s.key] || '待定位'
  const center = centers[cityName]
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const overview = useRef<{ center: L.LatLng; zoom: number; scroll: number } | null>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function locate() {
      const cache = readPositions<Point>(cityCache)
      const local = await localCenters(cities.map(c => c.name), signal).catch(() => ({}))
      if (signal.aborted) return
      const known: Record<string, Point> = { ...cache, ...local }
      setCenters(known)
      if (street) for (const { name } of cities) {
        if (signal.aborted) return
        if (known[name]) continue
        try {
          const names = regionAliases(name)
          const candidates = (await searchPlaces(name, signal, undefined, true))
            .filter(p => regionAliases(p.name).some(n => names.includes(n)))
          const point = candidates.length === 1 && candidates[0]
          if (point && !signal.aborted) {
            cache[name] = point
            setCenters({ ...cache, ...local })
            try { localStorage.setItem(cityCache, JSON.stringify(cache)) } catch { /* 本次仍可使用 */ }
          }
        } catch { /* 未定位的城市仍显示在列表中 */ }
      }
      if (!signal.aborted) setLoading(false)
    }
    void locate()
    return () => controller.abort()
  }, [cities, street])

  const needsLookup = useEffectEvent((key: string) => !automatic[key] && hints[key] !== '需要确认位置')
  const cachePlace = useEffectEvent((key: string, hit: Place) => {
    const points = { ...automatic, [key]: hit }
    setAutomatic(points)
    if (!demo) {
      try { localStorage.setItem(placeCache, JSON.stringify(points)) } catch { /* 本次仍可查看 */ }
    }
  })
  useEffect(() => {
    if (!street || !city || loading) return
    const controller = new AbortController()
    const { signal } = controller
    const sites = city.cinemas.filter(s => !corrections?.[s.key]?.location)
    const hint = (s: Site, value: string) => setHints(prev => ({ ...prev, [s.key]: value }))
    async function locateCinemas() {
      let next = 0
      for (const s of sites) {
        if (!needsLookup(s.key)) continue
        if (next > Date.now()) await new Promise(resolve => setTimeout(resolve, next - Date.now()))
        if (signal.aborted) return
        next = Date.now() + 1100
        hint(s, '正在查找…')
        try {
          const places = await searchPlaces(s.city + ' ' + s.name, signal, center)
          if (signal.aborted) return
          const hit = matchCinemaLocation(s.city, s.name, places)
          if (!hit) { hint(s, '需要确认位置'); continue }
          cachePlace(s.key, hit)
        } catch {
          if (signal.aborted) return
          hint(s, '地点服务暂不可用')
        }
      }
    }
    void locateCinemas()
    return () => controller.abort()
  }, [street, city, center, corrections, loading, retry])

  useEffect(() => {
    const el = container.current!
    const instance = L.map(el, { minZoom: 2, maxZoom: 19, zoomAnimation: false }).setView([34, 108], 4)
    map.current = instance
    L.control.scale({ imperial: false }).addTo(instance)
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: true }))
    observer.observe(el)
    return () => { observer.disconnect(); instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const m = map.current!
    const controller = new AbortController()
    let layer: L.Layer | undefined
    if (street) {
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      })
      tiles.once('tileerror', () => {
        if (controller.signal.aborted) return
        setStreet(false)
        setNotice('街道图不可用，已切回轮廓图')
      })
      layer = tiles.addTo(m)
    } else {
      outlineLayer(isDark, controller.signal).then(outline => {
        if (!controller.signal.aborted) layer = outline.addTo(m)
      }).catch(() => {
        if (!controller.signal.aborted) setNotice('轮廓图加载失败，仍可按城市查看记录')
      })
    }
    return () => { controller.abort(); layer?.remove() }
  }, [street, isDark])

  const pins: Pin[] = []
  if (city) {
    for (const s of city.cinemas) {
      const point = s === site && draft ? draft : location(s)
      if (point) pins.push({ name: s.name, point, count: s.records.length })
    }
  } else {
    for (const c of cities) {
      const point = centers[c.name] ?? c.cinemas.map(location).find(Boolean)
      if (point) pins.push({ name: c.name, point, count: c.visits })
    }
  }

  function openPin(name: string) {
    setDraft(undefined)
    if (city) setSite(name)
    else {
      const m = map.current!
      overview.current = { center: m.getCenter(), zoom: m.getZoom(), scroll: list.current!.scrollTop }
      setCity(name)
    }
  }

  function fit() {
    const m = map.current!
    const selected = site && (draft ?? location(site))
    if (selected) m.setView(coords(selected), street ? 16 : 9, { animate: false })
    else if (pins.length) m.fitBounds(pins.map(p => coords(p.point)), { padding: [40, 40], maxZoom: city && street ? 15 : 8, animate: false })
    else if (center) m.setView(coords(center), street ? 11 : 8)
    else m.setView([34, 108], 4)
  }

  useEffect(() => {
    const m = map.current!
    const group = L.layerGroup().addTo(m)
    function renderPins() {
      group.clearLayers()
      const taken: L.Point[] = []
      for (const pin of pins) {
        const active = site?.name === pin.name
        const origin = m.latLngToLayerPoint(coords(pin.point))
        // 聚在一起的城市沿圆周错开，用细线连接真实位置。
        let pos = origin
        for (let i = 0; taken.some(p => p.distanceTo(pos) < 55); i++) {
          const angle = 2 * Math.PI * i / 6
          const radius = 61 * (1 + Math.floor(i / 6))
          pos = origin.add([Math.cos(angle) * radius, Math.sin(angle) * radius])
        }
        taken.push(pos)
        const at = m.layerPointToLatLng(pos)
        if (pos !== origin) L.polyline([coords(pin.point), at], {
          weight: 1, color: isDark ? '#fff' : '#475569', interactive: false,
        }).addTo(group)
        const label = document.createElement('span')
        label.textContent = pin.name
        const icon = L.divIcon({
          className: 'viewing-pin', iconSize: [32, 32],
          html: `<div class="grid h-full place-items-center rounded-full border-2 border-white font-bold shadow-lg ${active ? 'bg-stone-900 text-white' : 'bg-amber-400 text-stone-950'}">${pin.count}</div>`,
        })
        const marker = L.marker(at, { icon, title: pin.name, zIndexOffset: active ? 1000 : 0 })
          .bindTooltip(label, { direction: 'top', offset: [0, -14], permanent: active || (!city && pins.length <= 15) })
          .on('click', () => openPin(pin.name)).addTo(group)
        marker.getElement()?.setAttribute('aria-label', pin.name + ' · ' + pin.count + ' 场')
      }
    }
    renderPins()
    m.on('zoomend', renderPins)
    function pick({ latlng }: L.LeafletMouseEvent) {
      if (site) setDraft({ name: site.name, address: '', latitude: Number(latlng.lat.toFixed(7)), longitude: Number(latlng.wrap().lng.toFixed(7)) })
    }
    m.on('click', pick)
    return () => { group.remove(); m.off('click', pick); m.off('zoomend', renderPins) }
  })

  const fitSelection = useEffectEvent(fit)
  const focus = city ? center : centers
  const located = site && location(site)
  useEffect(() => {
    if (!city && overview.current) {
      const saved = overview.current
      map.current!.setView(saved.center, saved.zoom, { animate: false })
      list.current!.scrollTop = saved.scroll
      overview.current = null
    } else fitSelection()
  }, [city, site, corrections, focus, street, located])

  function back() {
    setDraft(undefined)
    if (site) setSite('')
    else setCity('')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="relative isolate min-h-0 flex-1">
        <div ref={container} className="h-full w-full" />
        <div className="absolute right-3 top-3 z-[1000] flex gap-2">
          <div className="flex items-center rounded-lg border bg-card p-1 shadow">
            {['轮廓', '街道'].map((label, i) => <button key={label} aria-pressed={street === !!i}
              className="rounded-md px-3 py-1 text-xs font-medium aria-pressed:bg-amber-400 aria-pressed:text-stone-950"
              onClick={() => changeMap(!!i)}>{label}</button>)}
          </div>
          <Button aria-label="重新取景" size="icon" variant="outline" onClick={fit}><LocateFixed /></Button>
          <Button aria-label={full ? '显示列表' : '全屏地图'} size="icon" variant="outline" onClick={() => setFull(!full)}>
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
        {notice && <button onClick={() => setNotice('')} className="absolute right-3 top-16 z-[1000] rounded bg-card px-2 py-1 text-xs">{notice} ×</button>}
      </div>
      <div style={{ height: `${height}dvh` }} className={`${full ? 'hidden' : 'flex'} flex-col border-t bg-card text-sm md:!h-full md:w-96 md:border-l md:border-t-0`}>
        <button aria-label="调整列表高度" className="grid h-6 shrink-0 touch-none cursor-ns-resize place-items-center md:hidden"
          onPointerDown={e => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { y: e.clientY, height }
          }}
          onPointerMove={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
            const next = drag.current.height + (drag.current.y - e.clientY) * 100 / window.innerHeight
            setHeight(Math.min(stops[2], Math.max(stops[0], next)))
          }}
          onLostPointerCapture={() => setHeight(h => stops.reduce((a, b) => Math.abs(a - h) < Math.abs(b - h) ? a : b))}
          onClick={e => {
            if (!e.detail || Math.abs(e.clientY - drag.current.y) < 4)
              setHeight(h => stops[(stops.indexOf(h) + 1) % stops.length])
          }}>
          <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
        </button>
        <div className="flex items-center gap-2 border-b px-4 py-3 font-semibold">
          {city && <button aria-label="返回上一级" className="p-1" onClick={back}><ArrowLeft size={18} /></button>}
          <span className="truncate">{site?.name ?? (city ? `${city.name} · ${city.visits} 场` : `${cities.length} 座城市`)}</span>
          {loading && !city && <span className="text-xs text-muted-foreground">定位中…</span>}
          {street && city?.cinemas.some(s => !location(s) && hints[s.key] === '地点服务暂不可用') &&
            <button className="ml-auto shrink-0 text-xs text-amber-700 dark:text-amber-400" onClick={() => setRetry(n => n + 1)}>重试定位</button>}
        </div>
        <div key={site?.key ?? cityName} ref={list} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {demo && <p className="px-4 py-2 text-xs text-muted-foreground">演示位置仅供本次预览，不会保存或同步。</p>}
          {street && !site && <p className="px-4 py-2 text-xs text-muted-foreground">街道模式会通过 Photon 查找所选城市的影院。</p>}
          {!cities.length && <p className="p-5 text-muted-foreground">在观影记录中填入地区和影院，即可在地图上查看。</p>}
          {!city && cities.map(c => <Row key={c.name} name={c.name} count={c.visits} onClick={() => openPin(c.name)}
            detail={`${c.cinemas.length} 家影院${!loading && !pins.some(p => p.name === c.name) ? ' · 未定位' : ''}`} />)}
          {city && !site && city.cinemas.map(s => <Row key={s.key} name={s.name} count={s.records.length} onClick={() => openPin(s.name)}
            detail={`最近 ${s.records[0].date} · ${source(s)}`} />)}
          {site && city && <CinemaDetail key={site.key} street={street} site={site} city={city.name} center={center}
            saved={corrections?.[site.key]?.location} automatic={automatic[site.key]} status={source(site)} draft={draft} onOpen={onOpen}
            preview={p => {
              setDraft(p)
              const point = p ?? location(site)
              if (point) map.current!.setView(coords(point), street ? 16 : 9)
            }}
            save={p => { if (correctCinema(site.key, p)) setDraft(undefined) }} />}
        </div>
      </div>
    </div>
  )
}

function Row({ name, count, detail, onClick }: { name: string; count: number; detail: string; onClick: () => void }) {
  return <button className="flex w-full items-center gap-3 border-b px-4 py-3 text-left hover:bg-accent" onClick={onClick}>
    <span className="flex-1">{name}<span className="mt-1 block text-xs text-muted-foreground">{detail}</span></span>
    <span className="tabular-nums">{count} 场</span><ChevronRight size={16} />
  </button>
}

function CinemaDetail({ site, city, center, saved, automatic, status, draft, preview, save, onOpen, street }: {
  onOpen: OpenDetail
  site: Site; city: string; center?: Point; saved?: Place; automatic?: Place; status: string; draft?: Place; street: boolean
  preview: (place?: Place) => void; save: (place?: Place) => void
}) {
  const point = draft ?? saved ?? automatic
  return <div className="space-y-3 p-4">
    <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin size={14} />{city} · {street
      ? '搜索地点、点图或填写坐标' : '点图或填写坐标，切换到街道图可搜索地点'}</p>
    {street && <PlaceSearch site={site} center={center} preview={preview} />}
    <Coordinates key={draft ? [draft.latitude, draft.longitude, draft.address].join('|') : saved ? 'saved' : 'automatic'}
      name={site.name} point={point} status={status} corrected={!!saved} edited={!!draft} preview={preview} save={save} />
    <h3 className="pt-2 font-semibold">观影记录 · {site.records.length} 场</h3>
    <VisitList records={site.records} showHall onOpen={onOpen} />
  </div>
}

function Coordinates({ name, point, status, corrected, edited, preview, save }: {
  name: string; point?: Place; status: string; corrected: boolean; edited: boolean
  preview: (place?: Place) => void; save: (place?: Place) => void
}) {
  const [lat = String(point?.latitude ?? ''), setLat] = useState<string>()
  const [lon = String(point?.longitude ?? ''), setLon] = useState<string>()
  const [address = point?.address ?? '', setAddress] = useState<string>()
  const latitude = Number(lat)
  const longitude = Number(lon)
  const valid = !!lat.trim() && !!lon.trim() && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
  const changed = edited || latitude !== point?.latitude || longitude !== point?.longitude || address.trim() !== point?.address
  const place = { name: point?.name || name, address: address.trim(), latitude, longitude }
  return <div className="space-y-2 rounded-xl bg-muted/70 p-3">
    <div className="flex items-baseline justify-between gap-1">
      <span className="truncate font-medium">{point && changed ? '待保存' : status} {point?.name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">WGS-84</span>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-xs">纬度
        <Input inputMode="decimal" placeholder="−90 到 90" value={lat} className="mt-1 bg-card px-2 text-sm" onChange={e => setLat(e.target.value)} />
      </label>
      <label className="text-xs">经度
        <Input inputMode="decimal" placeholder="−180 到 180" value={lon} className="mt-1 bg-card px-2 text-sm" onChange={e => setLon(e.target.value)} />
      </label>
    </div>
    <Input aria-label="地址" className="bg-card text-sm" placeholder="地址（选填）" value={address} onChange={e => setAddress(e.target.value)} />
    <div className="flex flex-wrap gap-1">
      <Button size="sm" disabled={!valid || !changed} onClick={() => save(place)}>保存位置</Button>
      <Button size="sm" variant="outline" disabled={!valid} onClick={() => preview(place)}>预览</Button>
      {changed && (edited || point) && <Button size="sm" variant="ghost" onClick={() => {
        if (edited) preview()
        else {
          setLat(undefined)
          setLon(undefined)
          setAddress(undefined)
        }
      }}>取消</Button>}
      {!changed && corrected && <AlertDialog>
        <AlertDialogTrigger asChild><Button size="sm" variant="ghost">恢复自动</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>清除「{name}」的位置校正？</AlertDialogTitle>
            <AlertDialogDescription>将移除手动保存的地址和坐标，保留全部观影记录。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => save()}>清除校正</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </div>
  </div>
}

function PlaceSearch({ site, center, preview }: { site: Site; center?: Point; preview: (place: Place) => void }) {
  const [query, setQuery] = useState(site.city + ' ' + site.name)
  const [results, setResults] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function search() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setResults([])
    setMessage('搜索中…')
    try {
      const places = await searchPlaces(query, controller.signal, center)
      setResults(places)
      setMessage(places.length ? '' : '没有匹配地点，可缩短关键词或直接在地图选点。')
    } catch {
      if (!controller.signal.aborted) setMessage('地点查询失败，请重试或直接在地图选点。')
    }
  }
  return <>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void search() }}>
      <Input aria-label="地点关键词" value={query} onChange={e => setQuery(e.target.value)} />
      <Button size="icon" variant="outline" aria-label="搜索地点" disabled={!query.trim()}><Search /></Button>
    </form>
    {message && <p className="text-xs">{message}</p>}
    {results.map((p, i) => <button className="block w-full text-left hover:text-amber-500" key={i}
      onClick={() => { preview(p); setResults([]) }}>{p.name}<span className="block text-xs text-muted-foreground">{p.address}</span></button>)}
  </>
}
