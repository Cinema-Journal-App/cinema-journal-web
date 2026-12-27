import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { Download, Image as ImageIcon, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { readTicketPhoto } from '@/hooks/useTicketPhotos'
import { downloadFile } from '@/lib/download'

export function PhotoImage({ photo, alt, className, style }: { photo: Blob; alt: string; className: string; style?: React.CSSProperties }) {
  const attach = useCallback((img: HTMLImageElement | null) => {
    if (!img) return
    const url = URL.createObjectURL(photo)
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [photo])
  return <img ref={attach} alt={alt} className={className} style={style} draggable={false} />
}

const fit = { scale: 1, x: 0, y: 0 }
type Point = { x: number; y: number }

function gesture(points: Map<number, Point>) {
  const [a, b] = points.values()
  if (!b) return { ...a, distance: 0 }
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
}

export function PhotoViewer({ photo, children }: { photo: Blob; children: React.ReactElement }) {
  const [view, setView] = useState(fit)
  const points = useRef(new Map<number, Point>())
  const zoom = view.scale > 1
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (!points.current.has(e.pointerId)) return
    const prev = gesture(points.current)
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const next = gesture(points.current)
    const bounds = e.currentTarget.getBoundingClientRect()
    const image = e.currentTarget.querySelector('img')!
    const width = image.clientWidth
    const height = image.clientHeight
    setView(v => {
      const scale = Math.min(5, Math.max(1, v.scale * (prev.distance ? next.distance / prev.distance : 1)))
      if (scale === 1) return fit
      const ratio = scale / v.scale
      const clamp = (n: number, max: number) => Math.max(-max, Math.min(max, n))
      // 让两指之间的票面内容始终停在手指之间。
      const x = v.x * ratio + next.x - prev.x + (prev.x - bounds.left - bounds.width / 2) * (1 - ratio)
      const y = v.y * ratio + next.y - prev.y + (prev.y - bounds.top - bounds.height / 2) * (1 - ratio)
      return { scale, x: clamp(x, Math.max(0, width * scale - bounds.width) / 2), y: clamp(y, Math.max(0, height * scale - bounds.height) / 2) }
    })
  }
  const toggle = () => setView(zoom ? fit : { ...fit, scale: 2 })
  return <Dialog onOpenChange={() => { setView(fit); points.current.clear() }}>
    <DialogTrigger asChild>{children}</DialogTrigger>
    <DialogContent aria-describedby={undefined}
      className="flex h-[95dvh] flex-col gap-2 overflow-hidden border-none bg-stone-950 p-3 text-white sm:max-w-4xl">
      <div className="flex items-center gap-1 pr-9">
        <DialogTitle className="mr-auto pl-1 text-sm">票根原图</DialogTitle>
        <Button variant="ghost" size="sm" onClick={toggle} aria-label={zoom ? '适应窗口' : '放大'}>
          {zoom ? <ZoomOut /> : <ZoomIn />}
        </Button>
        <Button variant="ghost" size="sm" aria-label="下载原图" onClick={() =>
          downloadFile(photo, photo instanceof File && photo.name || '原始票根.' + (photo.type.split('/')[1] || 'jpg'))}><Download /></Button>
      </div>
      <button type="button" aria-label="缩放票根原图"
        className={`flex min-h-0 w-full flex-1 touch-none select-none items-center justify-center overflow-hidden ${zoom ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        onDoubleClick={toggle} onClick={e => { if (e.detail === 0) toggle() }}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId)
          points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onPointerMove={move} onLostPointerCapture={e => points.current.delete(e.pointerId)}>
        <PhotoImage photo={photo} alt="票根原图" className="pointer-events-none max-h-full max-w-full"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} />
      </button>
      <p className="text-center text-xs text-white/70">{Math.round(view.scale * 100)}% · 双击或双指缩放，拖动查看</p>
    </DialogContent>
  </Dialog>
}

export function TicketPhoto({ id, photoIds }: { id: string; photoIds: Set<string> }) {
  const [photo, setPhoto] = useState<Blob>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    readTicketPhoto(id).then(blob => {
      if (!active) return
      if (blob) setPhoto(blob)
      else setFailed(true)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [id, photoIds])
  if (!photo) return <span className="text-xs text-muted-foreground">{failed ? '原图读取失败' : '正在读取原图…'}</span>
  return <PhotoViewer photo={photo}>
    <button className="flex w-full items-center gap-3 rounded-xl border p-2 text-left text-sm hover:border-amber-500">
      <PhotoImage alt="" className="size-12 rounded-lg bg-muted object-cover" photo={photo} />
      <span className="flex-1 font-medium">原始票根<span className="block text-xs font-normal text-muted-foreground">已在本机留档 · 查看大图</span></span>
      <ImageIcon size={18} className="mr-2 text-muted-foreground" />
    </button>
  </PhotoViewer>
}
