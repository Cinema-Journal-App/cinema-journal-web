import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Camera as CameraIcon, ImagePlus, Loader2, ScanLine, X, ZoomIn } from 'lucide-react'
import { Camera } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { PhotoImage, PhotoViewer } from '@/components/TicketPhoto'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { readTicketPhoto } from '@/hooks/useTicketPhotos'
import { isCapacitorShell } from '@/lib/platform'
import { extractFromImage, getModel, getProvider, ticketImage, visionConfigured } from '@/lib/vision'
import { getOcrMode, ocrExtract } from '@/lib/ocr'
import { ticketGaps, type TicketRead } from '@/lib/ticketDraft'
import type { MovieDraft } from '@/types/movie'

interface Props {
  originalId?: string
  regions: string[]
  incoming?: File
  hasDraft: boolean
  onQueue: (files: File[]) => void
  editing: boolean
  busy: boolean
  onBusy: (value: boolean) => void
  onPhoto: (photo?: Blob | null) => void
  onResult: (result: TicketRead | null, supplemented?: (keyof MovieDraft)[]) => void
  onNeedSettings: () => void
}

export default function TicketInput({ originalId, regions, incoming, hasDraft, editing, busy, onBusy, onPhoto, onQueue, onResult, onNeedSettings }: Props) {
  const [original, setOriginal] = useState<{ id: string; file: Blob }>()
  const [picked, setPicked] = useState<Blob | null>()
  const [archive, setArchive] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const [confirmCloud, setConfirmCloud] = useState(false)
  const [dragging, setDragging] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const autoScan = useRef(false)
  const photo = picked === undefined ? (original?.id === originalId ? original?.file : undefined) : picked
  const cloud = getOcrMode() === 'ai'
  const native = isCapacitorShell()

  useEffect(() => {
    if (!originalId) return
    let active = true
    readTicketPhoto(originalId).then(file => { if (active && file) setOriginal({ id: originalId, file }) })
      .catch(() => toast.error('读取留档原图失败，可以继续编辑记录'))
    return () => { active = false }
  }, [originalId])

  useEffect(() => () => controller.current?.abort(), [])

  async function scan(file: Blob, useCloud: boolean) {
    if (useCloud && !visionConfigured()) {
      toast.error('请先配置云端识票服务')
      onNeedSettings()
      return
    }
    const task = new AbortController()
    controller.current = task
    const { signal } = task
    onBusy(true)
    setProgress(null)
    try {
      let result: TicketRead | undefined
      const supplemented: (keyof MovieDraft)[] = []
      if (useCloud) {
        try {
          const image = await ticketImage(file, true)
          signal.throwIfAborted()
          result = await extractFromImage(image.toDataURL('image/jpeg', 0.92), AbortSignal.any([signal, AbortSignal.timeout(60_000)]))
        } catch (error) {
          if (signal.aborted) return
          toast.warning(`${error instanceof Error ? error.message : '云端识别失败'}，已改用本机识别`)
        }
      }
      const gaps = ticketGaps(result ?? {})
      if (gaps.length) {
        try {
          const image = await ticketImage(file, false)
          const local = await ocrExtract(image, setProgress, signal, regions)
          if (!result || gaps.length === 3) result = local
          else for (const key of gaps) {
            if (!local[key]) continue
            result[key] = local[key]
            supplemented.push(key)
          }
        } catch (error) {
          if (signal.aborted) return
          if (!result) throw error
          toast.warning('本机补充识别失败，已保留云端结果')
        }
      }
      if (result && !signal.aborted) onResult(result, supplemented)
    } catch (error) {
      if (!signal.aborted) toast.error(error instanceof Error ? error.message : '识别失败，可对照原图手动填写')
    } finally {
      if (!signal.aborted) onBusy(false)
    }
  }

  function recognize(file: Blob) {
    if (cloud && visionConfigured()) setConfirmCloud(true)
    else if (cloud) {
      toast.info('云端服务尚未配置，已使用本机识别')
      void scan(file, false)
    }
    else void scan(file, false)
  }

  function choose(file: Blob, shouldScan: boolean) {
    if (busy) return
    setPicked(file)
    onResult(null)
    setArchive(true)
    onPhoto(file)
    if (shouldScan) recognize(file)
  }

  function accept(files: File[], picking = false) {
    if (!files.length) return
    if (editing) return choose(files[0], false)
    if (busy || photo || (hasDraft && !picking)) return onQueue(files)
    choose(files[0], true)
    if (files.length > 1) onQueue(files.slice(1))
  }

  const receive = useEffectEvent(accept)
  useEffect(() => {
    function handle(e: ClipboardEvent | DragEvent) {
      if (document.querySelector('[role="alertdialog"]') || fileRef.current?.closest('[aria-hidden="true"]')) return
      const data = 'clipboardData' in e ? e.clipboardData : e.dataTransfer
      const files = [...(data?.files ?? [])].filter(f => f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); receive(files) }
    }
    window.addEventListener('paste', handle)
    window.addEventListener('drop', handle)
    return () => {
      window.removeEventListener('paste', handle)
      window.removeEventListener('drop', handle)
    }
  }, [])
  useEffect(() => {
    if (!incoming) return
    const timer = setTimeout(() => receive([incoming]), 0)
    return () => clearTimeout(timer)
  }, [incoming])

  async function pick(shouldScan: boolean, camera = false) {
    if (!native) {
      autoScan.current = shouldScan
      if (fileRef.current) {
        fileRef.current.multiple = shouldScan
        fileRef.current.click()
      }
      return
    }
    try {
      const media = camera ? await Camera.takePhoto({ quality: 90, correctOrientation: true })
        : (await Camera.chooseFromGallery({ quality: 90 })).results?.[0]
      const src = media?.webPath ?? (media?.uri ? Capacitor.convertFileSrc(media.uri) : undefined)
      if (src) choose(await (await fetch(src)).blob(), shouldScan)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(message)) toast.error(`无法获取照片：${message}`)
    }
  }

  return <div className="space-y-3">
    <button type="button" disabled={busy} onClick={onNeedSettings} className="block max-w-full truncate text-left text-xs text-muted-foreground hover:text-foreground">
      票根识别 · {!cloud ? '本地 OCR' : visionConfigured() ? getModel() : '云端 AI 待配置'} ›
    </button>
    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => {
      const files = [...(e.target.files ?? [])]
      if (autoScan.current) accept(files, true)
      else if (files[0]) choose(files[0], false)
      e.target.value = ''
    }} />
    <div className={`relative rounded-xl border border-dashed p-3 ${dragging ? 'border-amber-500 bg-amber-500/10' : 'border-input bg-muted/30'}`}
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={() => setDragging(false)}>
      {photo ? <>
        <PhotoViewer photo={photo}>
          <button className="group relative flex w-full justify-center" title="查看票根原图">
            <PhotoImage photo={photo} alt="原票预览" className="max-h-[26dvh] rounded-lg object-contain md:max-h-[45dvh]" />
            <span className="absolute bottom-2 right-2 rounded-full bg-black/70 p-2 text-white"><ZoomIn size={16} /></span>
          </button>
        </PhotoViewer>
        <div className="mt-2 flex items-center justify-between gap-1">
          {busy ? <>
            <span className="inline-flex items-center gap-1.5 text-xs"><Loader2 className="size-4 animate-spin" />
              {progress == null ? '正在识别…' : `本地识别 ${progress}%`}</span>
            <Button variant="ghost" size="sm" onClick={() => { controller.current?.abort(); onBusy(false) }}>停止</Button>
          </> : <>
            <Button size="sm" variant="outline" onClick={() => recognize(photo)}><ScanLine />识别</Button>
            <Button size="sm" variant="ghost" onClick={() => pick(false)}>更换</Button>
            <Button size="sm" variant="ghost" onClick={() => {
              setPicked(null)
              onPhoto(originalId ? null : undefined)
              onResult(null)
            }}><X />移除</Button>
          </>}
        </div>
      </> : <>
        <button className="flex w-full flex-col items-center gap-1.5 py-3 text-center text-sm hover:text-amber-600" onClick={() => pick(!editing)}>
          {editing ? <ImagePlus size={22} /> : <ScanLine size={22} />}
          <span className="font-medium">{editing ? '添加票根原图' : '从票根自动填写'}</span>
          <span className="text-xs text-muted-foreground">{native ? '从相册选择票根图片' : editing ? '点击选图，也可拖入或粘贴' : '可多选，也可拖入或直接粘贴'}</span>
        </button>
        <div className="flex justify-center gap-1">
          {native && <Button size="sm" variant="outline" onClick={() => pick(!editing, true)}><CameraIcon />拍照</Button>}
          {!editing && <Button size="sm" variant="ghost" onClick={() => pick(false)}><ImagePlus />只添加原图</Button>}
        </div>
      </>}
    </div>
    {picked && <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={archive} onCheckedChange={v => { setArchive(!!v); onPhoto(v ? picked : undefined) }} />
      {originalId ? '替换留档原图' : '留档票根原图'}
    </label>}
    {picked === null && originalId &&
      <p className="text-xs text-muted-foreground">保存后移除原图
        <button className="ml-2 text-amber-700 dark:text-amber-400" onClick={() => { setPicked(undefined); onPhoto(undefined) }}>撤销</button></p>}
    <p className="text-xs leading-relaxed text-muted-foreground">原图仅保存在本机，不随 WebDAV 同步，也不包含在备份中。</p>

    <AlertDialog open={confirmCloud} onOpenChange={setConfirmCloud}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>发送这张票根进行识别？</AlertDialogTitle>
          <AlertDialogDescription>
            将在本机遮挡检测到的二维码和条形码，再把图片发送至 {getProvider().name}（{getModel()}）。
            {getProvider().id === 'custom' && <span className="mt-1 block break-all">{getProvider().baseUrl}</span>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction asChild><Button variant="outline" onClick={() => photo && void scan(photo, false)}>改用本机识别</Button></AlertDialogAction>
          <AlertDialogAction onClick={() => photo && void scan(photo, true)}>发送并识别</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
