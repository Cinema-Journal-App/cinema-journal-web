import { useEffect, useState } from 'react'
import { ChevronRight, Image as ImageIcon, Loader2, QrCode, X, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { PhotoImage } from '@/components/TicketPhoto'
import { readTicketPhoto } from '@/hooks/useTicketPhotos'
import { fullDate, upcomingLabel } from '@/lib/library'
import { cropPickupCodeToDataUrl, isUpcomingRecord, type PickupBox, type PickupReady } from '@/lib/pickupCodes'
import { isUnknownCinema, type MovieRecord } from '@/types/movie'

function pickupPlaceSummary(record: MovieRecord): string {
  return [
    isUnknownCinema(record.cinema) ? '' : record.cinema.trim(),
    record.hall.trim(),
    record.seat.trim(),
  ].filter(v => v && v !== '?' && v !== '？').join(' · ')
}

function useScreenWakeLock(active: boolean) {
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!active) return
    const wakeLock = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined
    if (!wakeLock?.request) return
    let disposed = false
    let sentinel: WakeLockSentinel | null = null

    async function acquire() {
      if (disposed || !wakeLock?.request) return
      try {
        const next = await wakeLock.request('screen')
        if (disposed) {
          await next.release().catch(() => undefined)
          return
        }
        sentinel = next
        setLocked(true)
        next.addEventListener?.('release', () => {
          if (sentinel === next) sentinel = null
          if (!disposed) setLocked(false)
        })
      } catch {
        if (!disposed) setLocked(false)
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      const current = sentinel
      sentinel = null
      if (current) void current.release().catch(() => undefined)
    }
  }, [active])

  return active && locked
}

export function HomePickupBanner({
  pickups,
  today,
  onOpenPickup,
}: {
  pickups: PickupReady[]
  today: string
  onOpenPickup: (item: PickupReady) => void
}) {
  if (!pickups.length) return null
  const primary = pickups[0]
  const relative = upcomingLabel(primary.record.date, today)
  const badge = ['待看取票', relative].filter(Boolean).join(' · ')
  const place = pickupPlaceSummary(primary.record) || fullDate(primary.record.date)

  return (
    <section aria-label="待看场次取票码" className="space-y-2">
      <button
        type="button"
        onClick={() => onOpenPickup(primary)}
        className="group flex w-full items-center gap-3 rounded-2xl border border-amber-500/35 bg-card px-3.5 py-3 text-left shadow-xs transition-colors hover:border-amber-500/65 hover:bg-amber-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 dark:border-amber-400/30 dark:hover:border-amber-400/55 dark:hover:bg-amber-400/[0.06] sm:gap-3.5 sm:px-4 sm:py-3.5"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400 sm:size-11">
          <QrCode className="size-5 sm:size-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-semibold text-amber-700 dark:text-amber-400 sm:text-xs">
            {badge}
          </span>
          <span className="block truncate text-sm font-bold text-foreground sm:text-base">
            {primary.record.title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {place}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-semibold text-stone-950 transition-colors group-hover:bg-amber-400 sm:px-3.5">
          亮码
        </span>
      </button>

      {pickups.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {pickups.slice(1).map(item => {
            const label = [item.record.title, upcomingLabel(item.record.date, today)].filter(Boolean).join(' · ')
            return (
              <button
                key={item.record.id}
                type="button"
                onClick={() => onOpenPickup(item)}
                className="inline-flex max-w-[16rem] shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-amber-500/60 hover:text-amber-700 dark:hover:text-amber-400"
              >
                <QrCode className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function DetailPickupCard({
  record,
  codes,
  today,
  photoIds,
}: {
  record: MovieRecord
  codes: PickupBox[]
  today: string
  photoIds: Set<string>
}) {
  const [open, setOpen] = useState(false)
  if (!isUpcomingRecord(record.date, today) || !codes.length) return null

  const subtitle = codes.length > 1
    ? `已识别 ${codes.length} 个取票码 · 点击亮码并保持屏幕常亮`
    : '已识别取票二维码 · 点击亮码并保持屏幕常亮'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 text-left transition-colors hover:border-amber-500/60 hover:bg-amber-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 dark:border-amber-400/35 dark:bg-amber-400/12 dark:hover:bg-amber-400/18"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-stone-950">
          <QrCode className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-foreground">出示取票码</span>
          <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      </button>
      {open && (
        <PickupDialog
          pickups={[{ record, codes }]}
          initialId={record.id}
          today={today}
          photoIds={photoIds}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

export interface PickupDialogProps {
  pickups: PickupReady[]
  initialId: string
  today: string
  photoIds: Set<string>
  onDetail?: (id: string) => void
  onClose: () => void
}

export function PickupDialog({
  pickups,
  initialId,
  today,
  photoIds,
  onDetail,
  onClose,
}: PickupDialogProps) {
  const [selectedId, setSelectedId] = useState(initialId)
  const [codeIndex, setCodeIndex] = useState(0)
  const [showOriginal, setShowOriginal] = useState(false)
  const [zoomed, setZoomed] = useState(false)

  const current = pickups.find(item => item.record.id === selectedId) ?? pickups[0]
  const currentId = current?.record.id ?? ''
  const codes = current?.codes ?? []
  const safeCodeIndex = codes.length ? Math.min(codeIndex, codes.length - 1) : 0
  const box = codes[safeCodeIndex]

  const wakeLocked = useScreenWakeLock(Boolean(current))

  const [photoState, setPhotoState] = useState<{ id: string; blob?: Blob; failed: boolean }>()
  useEffect(() => {
    if (!currentId) return
    let active = true
    readTicketPhoto(currentId)
      .then(blob => {
        if (active) setPhotoState({ id: currentId, blob, failed: !blob })
      })
      .catch(() => {
        if (active) setPhotoState({ id: currentId, failed: true })
      })
    return () => { active = false }
  }, [currentId, photoIds])

  const photoBlob = photoState?.id === currentId ? photoState.blob : undefined
  const photoFailed = photoState?.id === currentId ? photoState.failed : false

  const cropKey = box && photoBlob
    ? `${currentId}:${photoBlob.size}:${box.left},${box.top},${box.right},${box.bottom}`
    : ''

  const [cropState, setCropState] = useState<{ key: string; url?: string; failed: boolean }>()
  useEffect(() => {
    if (!cropKey || !photoBlob || !box) return
    let active = true
    cropPickupCodeToDataUrl(photoBlob, box)
      .then(url => {
        if (active) setCropState({ key: cropKey, url, failed: false })
      })
      .catch(() => {
        if (active) setCropState({ key: cropKey, failed: true })
      })
    return () => { active = false }
  }, [cropKey, photoBlob, box])

  if (!current || !box) return null

  const croppedUrl = cropState?.key === cropKey ? cropState.url : undefined
  const cropFailed = cropState?.key === cropKey ? cropState.failed : false
  const relative = upcomingLabel(current.record.date, today)
  const dateLine = [relative, fullDate(current.record.date)].filter(Boolean).join(' · ')
  const place = pickupPlaceSummary(current.record)

  const selectFilm = (id: string) => {
    setSelectedId(id)
    setCodeIndex(0)
    setShowOriginal(false)
    setZoomed(false)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex h-[100dvh] max-w-full flex-col gap-0 overflow-hidden rounded-none border-0 bg-[#121110] p-0 text-white sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:rounded-2xl sm:border sm:border-white/10"
      >
        <div className="relative flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-3 sm:px-4">
          <div className="flex min-w-20 items-center">
            {showOriginal && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => { setShowOriginal(false); setZoomed(false) }}
                className="h-8 px-2 text-xs font-semibold text-amber-300 hover:bg-white/10 hover:text-amber-200"
              >
                返回取票码
              </Button>
            )}
          </div>
          <DialogTitle className="text-base font-semibold text-white">
            {showOriginal ? '票根原图' : '取票码'}
          </DialogTitle>
          <div className="flex min-w-20 items-center justify-end gap-1">
            {showOriginal && photoBlob && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={zoomed ? '适应窗口' : '放大原图'}
                onClick={() => setZoomed(z => !z)}
                className="size-8 text-white/80 hover:bg-white/10 hover:text-white"
              >
                {zoomed ? <ZoomOut className="size-4" /> : <ZoomIn className="size-4" />}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="关闭取票码"
              onClick={onClose}
              className="size-8 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {showOriginal && photoBlob ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
              <button
                type="button"
                onClick={() => setZoomed(z => !z)}
                aria-label={zoomed ? '缩小票根原图' : '放大票根原图'}
                className={`flex items-center justify-center ${zoomed ? 'cursor-zoom-out' : 'h-full w-full cursor-zoom-in'}`}
              >
                <PhotoImage
                  photo={photoBlob}
                  alt="票根原图"
                  className={zoomed ? 'max-w-none w-[170%] rounded-lg' : 'max-h-full max-w-full rounded-lg object-contain'}
                />
              </button>
            </div>
            <p className="shrink-0 px-4 pb-4 text-center text-xs text-white/60">
              点击图片可缩放 · 点左上角返回取票码
            </p>
          </div>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-5 sm:py-6">
              {pickups.length > 1 && (
                <div className="mb-4 flex max-w-full gap-2 overflow-x-auto pb-1">
                  {pickups.map(item => {
                    const selected = item.record.id === current.record.id
                    return (
                      <button
                        key={item.record.id}
                        type="button"
                        onClick={() => selectFilm(item.record.id)}
                        className={`max-w-[13rem] shrink-0 truncate rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-amber-400 text-stone-950'
                            : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {item.record.title}
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="w-full max-w-[300px] rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
                <div
                  className={`flex w-full items-center justify-center ${
                    box.twoD ? 'aspect-square' : 'aspect-[2.2/1]'
                  }`}
                >
                  {croppedUrl ? (
                    <img
                      src={croppedUrl}
                      alt="取票二维码"
                      draggable={false}
                      style={{ imageRendering: 'pixelated' }}
                      className="size-full object-contain"
                    />
                  ) : photoFailed || cropFailed ? (
                    <div className="flex flex-col items-center gap-2 text-center text-xs text-stone-500">
                      <span>二维码裁剪失败</span>
                      {photoBlob && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setShowOriginal(true)}
                          className="text-stone-900"
                        >
                          查看原图
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Loader2 className="size-6 animate-spin text-amber-500" />
                  )}
                </div>
                {box.displayText && (
                  <p className="mt-3 select-all text-center font-mono text-lg font-bold tracking-[0.12em] text-stone-900">
                    {box.displayText}
                  </p>
                )}
              </div>

              {codes.length > 1 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {codes.map((_, index) => {
                    const selected = index === safeCodeIndex
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() => setCodeIndex(index)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-amber-400 text-stone-950'
                            : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        取票码 {index + 1} / {codes.length}
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="mt-5 max-w-sm space-y-1.5 text-center">
                <h3 className="line-clamp-2 font-serif text-xl font-bold leading-snug text-white sm:text-2xl">
                  {current.record.title}
                </h3>
                <p className="font-mono text-xs text-amber-300 sm:text-sm">
                  {dateLine}
                </p>
                {place && (
                  <p className="text-sm text-white/75">
                    {place}
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {photoBlob && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowOriginal(true)}
                    className="gap-1.5 border-white/25 bg-white/5 text-white hover:bg-white/15 hover:text-white"
                  >
                    <ImageIcon className="size-4" />
                    查看原图
                  </Button>
                )}
                {onDetail && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      onClose()
                      onDetail(current.record.id)
                    }}
                    className="font-semibold text-amber-300 hover:bg-white/10 hover:text-amber-200"
                  >
                    场次详情
                  </Button>
                )}
              </div>
            </div>

            <p className="shrink-0 px-4 pb-4 text-center text-xs text-white/55 sm:pb-5">
              {wakeLocked
                ? '已保持屏幕常亮 · 建议调高亮度后对准取票机扫描区'
                : '建议调高屏幕亮度 · 请将二维码对准取票机扫描区'}
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default PickupDialog
