import { lazy, Suspense, useRef, useState, useCallback, useEffect, useLayoutEffect, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { ChartNoAxesCombined, Grid2X2, Building2, SpellCheck, Table2, Ticket, Check, ChevronDown, Clapperboard, Database, Loader2, Download, FileSpreadsheet, Info, Monitor, Moon, Plus, RotateCcw, Settings, Sparkles, Sun, Upload, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import AppUpdate from '@/components/AppUpdate'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Toaster, toast } from 'sonner'
import { useMovies, exportJson, exportCsv, LAST_EXPORT_KEY } from '@/hooks/useMovies'
import { useTheme, type ThemePref } from '@/hooks/useTheme'
import { isNativeShell } from '@/lib/platform'
import { loadSyncConfig } from '@/lib/webdav'
import { discardStalePosters, getTmdbKey, setKeyInvalidHandler } from '@/lib/tmdb'
import { OMDB_KEY_STORAGE } from '@/lib/ratings'
import SyncButton from '@/sections/SyncButton'
import MovieDetail from '@/sections/MovieDetail'
import PickupDialog from '@/sections/PickupDialog'

// 各区块按需加载：图表（recharts）、日历、识别等重依赖不进首屏主包
const CatalogDialog = lazy(() => import('@/sections/CatalogDialog'))
const ViewingMap = lazy(() => import('@/sections/ViewingMap'))
const StatsOverview = lazy(() => import('@/sections/StatsOverview'))
const ShareDialog = lazy(() => import('@/sections/ShareDialog'))
const MovieFormDialog = lazy(() => import('@/sections/MovieFormDialog'))
const SettingsDialog = lazy(() => import('@/sections/SettingsDialog'))

function SectionFallback() {
  return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-amber-500 dark:text-amber-400" />
    </div>
  )
}
import type { MovieRecord, MovieDraft } from '@/types/movie'
import { normalizeDate, viewingYear } from '@/types/movie'
import { backupKeyNames, nativePreferences, savePreferences, parseImport, type Backup } from '@/lib/backup'
import Library from '@/sections/Library'
import { filmHistory, initialFilters, resolveVisits, type OpenDetail, type PosterSource } from '@/lib/library'
import { overallStats } from '@/lib/stats'
import type { Catalog } from '@/lib/organize'
import type { Site } from '@/lib/viewingMap'
import { useTicketPhotos } from '@/hooks/useTicketPhotos'
import { useToday } from '@/hooks/useToday'
import { useUpcomingPickups } from '@/hooks/usePickupCodes'
import { takeSharedTickets } from '@/lib/sharedTickets'
import { newId, SchemaTooNewError, sortRecords } from '@/lib/records'
import { version } from '../../package.json'

/** 只在两端都能看见同一张海报时做进出转场。详情内翻页仍直接切换场次。 */
function transitionPoster(source: PosterSource | undefined, id: string, change: () => void) {
  if (!source || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const selector = source === 'grid' ? 'data-record-id' : 'data-featured'
  const cover = document.querySelector<HTMLElement>(`[${selector}="${CSS.escape(id)}"] [data-poster]`)
  if (!cover) return change()
  const rect = cover.getBoundingClientRect()
  if (rect.bottom <= 58 || rect.top >= innerHeight) return change()
  const root = document.documentElement
  const detail = document.querySelector<HTMLElement>('.movie-detail [data-poster]')
  if (detail) {
    const target = detail.getBoundingClientRect()
    if (target.bottom <= 0 || target.top >= innerHeight) return change()
  }
  root.dataset.posterTransition = ''
  cover.dataset.origin = ''
  const transition = document.startViewTransition(() => flushSync(change))
  void transition.finished.finally(() => {
    delete cover.dataset.origin
    delete root.dataset.posterTransition
  })
}

export default function Home() {
  const { corrections, correctCinema, changeRecords, records, addRecord, updateRecord, deleteRecord, restoreRecords, restoreAll, deleteMany, setRegionFor, clearDemoRecords, importBackup, exportBackup, resetToBase, isCustomized, suggestRegion, baseCount, sync, syncing, lastSync, syncError, recordApiKeyChanges } = useMovies()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MovieRecord | null>(null)
  const [deleting, setDeleting] = useState<MovieRecord | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsFocusSync, setSettingsFocusSync] = useState(false)
  const openSettings = (focusSync = false) => { setSettingsFocusSync(focusSync); setSettingsOpen(true) }
  const [backup, setBackup] = useState<Backup | null>(null)
  // 弹窗首次打开时才挂载（触发懒加载），之后保持挂载以保留关闭动画
  const [settingsMounted, setSettingsMounted] = useState(false)
  if (settingsOpen && !settingsMounted) setSettingsMounted(true)
  const [tab, setTab] = useState<string>(() => nativePreferences().homeLayout ?? 'wall')
  const [catalog, setCatalog] = useState<Catalog>()
  const [initialSite, setInitialSite] = useState<string>()
  const [mapView, setMapView] = useState<{ site?: Site; year?: number }>()
  const mapRows = useMemo(() => mapView?.year ? records.filter(r => viewingYear(r) === mapView.year) : records, [records, mapView])
  const [filters, setFilters] = useState(initialFilters)
  const [share, setShare] = useState<MovieRecord | number | null>(null)
  const [incoming, setIncoming] = useState<File[]>([])
  const [held, setHeld] = useState<MovieRecord[]>([])
  const { photoIds, savePhoto } = useTicketPhotos(records, held, isCustomized)
  const today = useToday()
  const pickups = useUpcomingPickups(records, photoIds, today)
  const [pickupId, setPickupId] = useState<string | null>(null)
  const archived = useMemo(() => records.filter(r => photoIds.has(r.id)).length, [records, photoIds])
  const removedPhotos = useMemo(() => {
    if (!backup || !archived) return 0
    const retained = new Set(backup.records.map(r => r.id))
    return records.filter(r => photoIds.has(r.id) && !retained.has(r.id)).length
  }, [backup, archived, records, photoIds])
  const films = useMemo(() => filmHistory(records), [records])
  useLayoutEffect(() => discardStalePosters(films), [films])
  const [detail, setDetail] = useState<{ id: string; ids: string[]; source?: PosterSource } | null>(null)
  const showDetail: OpenDetail = (r, results, source) => {
    const ids = results.map(item => item.id)
    transitionPoster(detail ? undefined : source, r.id, () => setDetail({ id: r.id, ids, source }))
  }
  const results = useMemo(() => resolveVisits(records, detail?.ids), [records, detail])
  const current = results.find(r => r.id === detail?.id)
  const edit = (r: MovieRecord) => { setEditing(r); setFormOpen(true) }
  const changeTab = (value: string) => {
    if (value === 'overview' || value === 'records') window.scrollTo({ top: 0, behavior: 'instant' })
    setTab(value)
    if (value === 'wall' || value === 'tickets') savePreferences({ homeLayout: value })
  }
  const { theme, preference, setPreference } = useTheme()
  const native = isNativeShell()
  // 原生 App 总能同步（直连 WebDAV），按钮常驻；网页版只有配置过同步（部署启用了代理）才显示
  const syncConfig = loadSyncConfig()
  const showSync = native || !!syncConfig
  const restoredKeys = backupKeyNames(backup?.settings)
  const exportsKeys = !!(getTmdbKey().trim() || localStorage.getItem(OMDB_KEY_STORAGE)?.trim())
  useEffect(() => {
    setKeyInvalidHandler(() => toast.error('TMDB API Key 无效，请在设置中检查', { duration: 5000 }))
  }, [])
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [demoDismissed, setDemoDismissed] = useState(false)
  const [dataMenuOpen, setDataMenuOpen] = useState(false)
  const [lastExport, setLastExport] = useState<number>(() => Number(localStorage.getItem(LAST_EXPORT_KEY)) || 0)
  const [openedAt] = useState(Date.now)
  const backupOverdue = isCustomized && records.length > 0 && (!lastSync && lastExport === 0 || openedAt - Math.max(lastExport, lastSync) > 30 * 24 * 3600 * 1000)

  const handleExportBackup = () => { exportBackup(); setLastExport(Date.now()) }
  const handleExportJson = () => { exportJson(records); setLastExport(Date.now()) }
  const handleExportCsv = () => { exportCsv(records); setLastExport(Date.now()) }
  const fileRef = useRef<HTMLInputElement>(null)
  const totals = useMemo(() => overallStats(records), [records])
  const since = useMemo(() => records.map(r => normalizeDate(r.date)).filter(d => /^\d{4}\.\d{2}/.test(d)).sort()[0]?.slice(0, 7), [records])
  const summaryLink = 'py-1 underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:text-amber-600'
  const summary = !records.length ? '还没有记录，点「记一笔」添加第一场观影' : <>
    {records.length} 场观影 · <button className={summaryLink} title="片名纠错" onClick={() => setCatalog('titles')}>{totals.films} 部影片</button>
    {' · '}<button className={summaryLink} title="影院总览" onClick={() => setCatalog('cinemas')}>{totals.cinemas} 家影院</button>
    {' · '}<button className={summaryLink} title="观影地图" onClick={() => setMapView({})}>{totals.regions} 座城市</button>
    {since && <span className="hidden sm:inline"> · 始于 {since}</span>}
  </>

  // 演示数据 → 清空开始自己的记录；撤销即恢复演示数据
  const clearDemo = () => withUndo('已清空演示数据，点「记一笔」添加你的第一场', clearDemoRecords)

  // 撤销窗口与提示的实际存活时间一致，悬停提示时也保留原图。
  const undoToast = useRef<{ id: string | number; armed: boolean } | null>(null)
  const withUndo = (message: string, run: () => boolean, deleted?: MovieRecord[]) => {
    if (!run()) return false
    if (undoToast.current) toast.dismiss(undoToast.current.id)
    setHeld(deleted ?? records)
    const release = () => {
      if (undoToast.current?.id !== id) return
      undoToast.current = null
      setHeld([])
    }
    const id = toast.success(message, {
      duration: deleted ? 6000 : 10000,
      onDismiss: release, onAutoClose: release,
      action: { label: '撤销', onClick: e => {
        if (undoToast.current?.id !== id) return
        if (!(deleted ? restoreRecords(deleted) : restoreAll())) { e.preventDefault(); return }
        release()
      } },
    })
    undoToast.current = { id, armed: false }
    return true
  }
  // 操作之后数据又被改动（如紧接着记了一笔），快照已过期：收起撤销，避免回滚时误删新数据
  useEffect(() => {
    const u = undoToast.current
    if (!u) return
    if (!u.armed) u.armed = true // 第一次变化是操作本身
    else toast.dismiss(u.id)
  }, [records])
  const handleSubmit = (draft: MovieDraft, target?: MovieRecord) => {
    const id = target?.id ?? newId()
    if (target) {
      if (!updateRecord(id, draft)) return
      toast.success(`已${editing ? '更新' : '补全'}《${draft.title}》`)
    } else {
      if (!addRecord(draft, id)) return
      toast.success(`已添加《${draft.title}》`)
      if (!isCustomized) setFilters(initialFilters)
    }
    return id
  }

  const handleDeleteMany = (list: MovieRecord[]) => {
    return withUndo(`已删除 ${list.length} 条记录`, () => deleteMany(list.map(r => r.id)), list)
  }

  const handleSetRegion = (ids: string[], region: string) => {
    if (!setRegionFor(ids, region)) return false
    toast.success(`已将 ${ids.length} 条记录的地区改为「${region}」`)
    return true
  }

  const openTickets = useCallback((files: File[]) => {
    if (!files.length) return
    setEditing(null)
    setIncoming(files)
    setFormOpen(true)
  }, [])
  useEffect(() => {
    takeSharedTickets().then(openTickets).catch(() => toast.error('无法读取分享的票根，请从相册重新选择'))
  }, [openTickets])

  // 快捷键：N 记一笔，/ 聚焦搜索（输入框聚焦时或有弹窗时不生效）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (formOpen || settingsOpen || deleting || resetOpen || t.closest('[role="dialog"],[role="alertdialog"],[role="listbox"]')) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setEditing(null)
        setFormOpen(true)
      } else if (e.key === '/') {
        e.preventDefault()
        if (records.length && tab === 'overview') setTab('records')
        requestAnimationFrame(() => document.getElementById('records-search')?.focus())
      }
    }
    const acceptTickets = (e: ClipboardEvent | DragEvent) => {
      const data = 'clipboardData' in e ? e.clipboardData : e.dataTransfer
      const files = [...(data?.files ?? [])].filter(f => f.type.startsWith('image/'))
      if (!files.length) return
      e.preventDefault()
      if (formOpen || document.querySelector('[role="dialog"],[role="alertdialog"]')) return
      openTickets(files)
    }
    const dragOver = (e: DragEvent) => {
      if ([...(e.dataTransfer?.items ?? [])].some(item => item.type.startsWith('image/'))) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', acceptTickets)
    window.addEventListener('dragover', dragOver)
    window.addEventListener('drop', acceptTickets)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', acceptTickets)
      window.removeEventListener('dragover', dragOver)
      window.removeEventListener('drop', acceptTickets)
    }
  }, [formOpen, settingsOpen, deleting, resetOpen, tab, records.length, openTickets])

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = parseImport(String(reader.result), file.name)
        if (parsed.dropped > 0) toast.warning(`文件中有 ${parsed.dropped} 条记录缺少片名或格式不对，已忽略`)
        setBackup(parsed)
      } catch (err) {
        toast.error(err instanceof SchemaTooNewError
          ? '导入失败：这个文件来自更新版本的应用，请先刷新页面升级'
          : err instanceof Error && err.message.startsWith('CSV') ? err.message
          : '导入失败，请选择有效的 JSON、CSV 或影见完整备份')
      }
    }
    reader.onerror = () => toast.error('文件读取失败，请重新选择')
    reader.readAsText(file)
    e.target.value = ''
  }

  const doImport = (replace: boolean) => {
    if (!backup) return
    if (replace && !backup.full && !backup.cinemaCorrections && !Object.keys(backup.posters).length) {
      if (!withUndo(`已整体替换为文件中的 ${backup.records.length} 条记录`, () => !!importBackup(backup, true))) return false
      setFilters(initialFilters)
      return true
    }
    const result = importBackup(backup, replace)
    if (!result) return false
    setFilters(initialFilters)
    const { added, skipped } = result
    const layout = backup.settings?.homeLayout
    if (layout === 'wall' || layout === 'tickets') setTab(layout)
    toast.success(`已导入 ${added} 条记录${skipped ? `，跳过重复 ${skipped} 条` : ''}`)
    return true
  }

  const btnCls = 'border-input bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground'

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-3 py-3 sm:px-5 sm:py-8">
        <header className="mb-3 grid grid-cols-[auto_1fr] items-center gap-y-1.5 sm:mb-5 sm:flex sm:flex-wrap sm:justify-between sm:gap-4">
          <div className="contents sm:block">
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width="38" height="38" className="size-7 sm:size-[38px]" />
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">影见</h1>
              <span className="hidden font-serif text-lg tracking-tight text-muted-foreground sm:inline">Cinema Journal</span>
            </div>
            <p className="col-span-2 row-start-2 text-xs text-muted-foreground sm:mt-2 sm:text-sm">
              {summary}
              {!isCustomized && records.length > 0 && (
                <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">演示数据</span>
              )}
            </p>
          </div>
          <div className="col-start-2 row-start-1 flex flex-wrap justify-end gap-1 sm:gap-2">
            <Button className="gap-1 bg-amber-500 text-stone-950 hover:bg-amber-400 max-sm:px-2 sm:gap-2" title="快捷键 N" onClick={() => { setEditing(null); setFormOpen(true) }}>
              <Plus className="h-4 w-4" />记一笔
            </Button>
            <Popover open={dataMenuOpen} onOpenChange={setDataMenuOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className={btnCls + ' max-sm:size-9 max-sm:px-0'} title="数据" aria-label="数据">
                  <Database className="h-4 w-4" /><span className="hidden sm:inline">数据</span><ChevronDown className="hidden size-3.5 opacity-60 sm:block" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-52 border-border p-1">
                {!!records.length && <>
                  <MenuItem icon={SpellCheck} label="片名纠错" onClick={() => { setDataMenuOpen(false); setCatalog('titles') }} />
                  <MenuItem icon={Building2} label="影院总览" onClick={() => { setDataMenuOpen(false); setCatalog('cinemas') }} />
                  <div className="my-1 h-px bg-border" />
                </>}
                {isCustomized && <MenuItem icon={Download} label="导出完整备份" hint={exportsKeys ? '含明文 Key' : undefined} onClick={() => {
                  setDataMenuOpen(false)
                  handleExportBackup()
                }} />}
                <MenuItem icon={Download} label="导出 JSON" hint="仅记录" onClick={() => { setDataMenuOpen(false); handleExportJson() }} />
                <MenuItem icon={FileSpreadsheet} label="导出 CSV" hint="表格软件" onClick={() => { setDataMenuOpen(false); handleExportCsv() }} />
                <MenuItem icon={Upload} label="导入 JSON / CSV" onClick={() => { setDataMenuOpen(false); fileRef.current?.click() }} />
                {isCustomized && <>
                  <div className="my-1 h-px bg-border" />
                  <MenuItem icon={RotateCcw} label="恢复演示数据" danger onClick={() => { setDataMenuOpen(false); setResetOpen(true) }} />
                </>}
              </PopoverContent>
            </Popover>
            {showSync && (
              <SyncButton
                className={btnCls}
                sync={sync}
                syncing={syncing}
                lastSync={lastSync}
                syncError={syncError}
                onNeedSetup={() => openSettings(true)}
              />
            )}
            <Button variant="outline" size="icon" className={btnCls} title="设置" onClick={() => openSettings()}>
              <Settings className="h-4 w-4" />
            </Button>
            <Popover open={themeMenuOpen} onOpenChange={setThemeMenuOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="icon" className={btnCls} title="外观">
                  {preference === 'system' ? <Monitor className="h-4 w-4" /> : theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-40 border-border p-1">
                {THEME_OPTIONS.map(o => (
                  <MenuItem key={o.value} icon={o.icon} label={o.label} checked={preference === o.value}
                    onClick={() => { setThemeMenuOpen(false); setPreference(o.value) }} />
                ))}
              </PopoverContent>
            </Popover>
            <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" className="hidden" onChange={handleImport} />
          </div>
        </header>
        {import.meta.env.PROD && !native && <AppUpdate />}

        {!isCustomized && records.length > 0 && !demoDismissed && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-400/5 px-2.5 py-2 text-xs sm:mb-5 sm:flex-wrap sm:gap-3 sm:px-4 sm:py-3 sm:text-sm">
            <Sparkles className="hidden size-4 shrink-0 text-amber-500 dark:text-amber-400 sm:block" />
            <span className="hidden min-w-[14rem] flex-1 text-muted-foreground sm:inline">
              正在浏览 <span className="text-foreground">{baseCount} 场演示记录</span>。修改演示记录仅本次有效。新增或导入后，只显示你的记录。
            </span>
            <span className="flex-1 text-muted-foreground sm:hidden">演示修改仅本次有效，新增或导入后自动清空演示。</span>
            <div className="flex items-center gap-2">
              <Button size="sm" className="hidden bg-amber-500 text-stone-950 hover:bg-amber-400 sm:inline-flex" onClick={clearDemo}>清空，开始记录</Button>
              <Button size="sm" variant="outline" className={btnCls} onClick={() => fileRef.current?.click()}>导入备份</Button>
              <button className="text-muted-foreground hover:text-foreground" title="知道了" onClick={() => setDemoDismissed(true)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {backupOverdue && !bannerDismissed && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-400/10 px-2.5 py-2 text-xs sm:mb-6 sm:gap-3 sm:px-4 sm:py-3 sm:text-sm">
            <Info className="hidden size-4 shrink-0 text-amber-500 dark:text-amber-400 sm:block" />
            <span className="flex-1 text-foreground">
              {!lastSync && lastExport === 0
                ? native
                  ? '记录仅存在本机，可开启 WebDAV 同步或导出备份。'
                  : '记录仅存在当前浏览器，清理前请先备份。'
                : '上次备份已超过 30 天。'}
              {exportsKeys && '完整备份含明文 TMDB / OMDb Key，请妥善保管。'}
            </span>
            <Button size="sm" className="bg-amber-500 text-stone-950 hover:bg-amber-400" onClick={handleExportBackup}>
              导出完整备份
            </Button>
            <button className="text-muted-foreground hover:text-foreground" title="知道了" onClick={() => setBannerDismissed(true)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {records.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border px-6 py-20 text-center">
            <div className="rounded-2xl bg-amber-400/10 p-4">
              <Clapperboard className="h-8 w-8 text-amber-500 dark:text-amber-400" />
            </div>
            <div>
              <p className="font-medium text-foreground">还没有观影记录</p>
              <p className="mt-1 text-sm text-muted-foreground">记下看过的每一场，统计图表和海报墙会自动生成。支持上传票根截图识别填表。</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button className="bg-amber-500 text-stone-950 hover:bg-amber-400" onClick={() => { setEditing(null); setFormOpen(true) }}>
                <Plus className="mr-1.5 h-4 w-4" />记第一笔
              </Button>
              <Button variant="outline" className={btnCls} onClick={() => fileRef.current?.click()}>
                <Upload className="mr-1.5 h-4 w-4" />导入备份
              </Button>
              <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => withUndo('已恢复演示数据', resetToBase)}>
                看看演示数据
              </Button>
            </div>
          </div>
        ) : (
          <Tabs value={tab} onValueChange={changeTab}>
            <TabsList className={`mb-2 grid h-11 w-full grid-cols-4 p-1 sm:w-fit ${tab === 'wall' || tab === 'tickets' ? 'sticky top-[max(4px,env(safe-area-inset-top))] z-20 shadow-sm' : ''}`}>
              {views.map(({ id, icon: Icon, label }) => <TabsTrigger value={id} key={id}
                className="h-full gap-1 px-1 text-xs data-[state=active]:bg-amber-400 data-[state=active]:text-stone-950 sm:gap-2 sm:px-5 sm:text-sm">
                <Icon className="hidden size-4 min-[380px]:block" />{label}
              </TabsTrigger>)}
            </TabsList>
            <TabsContent value="overview" className="min-w-0">
              <Suspense fallback={<SectionFallback />}>
                <StatsOverview records={records} onOpen={showDetail} onMap={year => setMapView({ year })} onCatalog={(mode, key) => { setCatalog(mode); setInitialSite(key) }} onReview={setShare} />
              </Suspense>
            </TabsContent>
            {tab !== 'overview' && <TabsContent value={tab} className="min-w-0">
              <Library tab={tab} records={records} photoIds={photoIds} films={films} filters={filters} onChange={setFilters}
                pickups={pickups} onOpenPickup={item => setPickupId(item.record.id)}
                focus={detail?.source === 'grid' ? current : undefined}
                onCinema={key => { setCatalog('cinemas'); setInitialSite(key) }}
                onOpen={showDetail} onEdit={edit} onShare={setShare} onDelete={setDeleting} onNeedSettings={() => openSettings()}
                onDeleteMany={handleDeleteMany} onSetRegion={handleSetRegion} />
            </TabsContent>}
          </Tabs>
        )}

        <footer className="mt-10 border-t border-border/60 pt-4 text-xs text-muted-foreground">
          {native
            ? '数据保存在这台设备上；开启 WebDAV 同步后会加密备份到你的网盘，也可在「数据」菜单导出完整备份。'
            : '清除浏览器数据或换设备前，请在「数据」菜单中导出完整备份。'}
          {archived > 0 && ' 票根原图仅保存在本机，请单独下载。'}
          <span className="ml-2 text-muted-foreground/60">观影数据库 v{version}</span>
        </footer>
      </div>

      <Suspense fallback={null}>
      {catalog && <CatalogDialog mode={catalog} initialSite={initialSite} records={records} films={films} onOpen={showDetail} onEdit={edit}
        onClose={() => { setCatalog(undefined); setInitialSite(undefined) }} onChange={changeRecords} onMap={site => setMapView({ site })} onNeedSettings={() => openSettings()} />}
      {mapView && <Dialog open onOpenChange={open => !open && setMapView(undefined)}>
        <DialogContent aria-describedby={undefined} className="flex h-[100dvh] max-w-full flex-col gap-0 rounded-none border-0 p-0 sm:max-w-full">
          <DialogTitle className="px-5 py-4 text-base">观影地图 · {mapView.year ?? '全部年份'}</DialogTitle>
          <ViewingMap records={mapRows} initialSite={mapView.site} demo={!isCustomized} corrections={corrections}
            correctCinema={correctCinema} onOpen={showDetail} />
        </DialogContent>
      </Dialog>}
      {current && <MovieDetail record={current} results={results} records={records} history={films.get(current.title)!}
        photoIds={photoIds} onOpen={(r, list) => showDetail(r, list, detail?.source)}
        onClose={() => transitionPoster(detail?.source, current.id, () => setDetail(null))} onEdit={edit} onShare={setShare}
        onDelete={setDeleting} onNeedSettings={() => openSettings()} />}
      {pickupId && pickups.length > 0 && <PickupDialog
        pickups={pickups}
        initialId={pickupId}
        today={today}
        photoIds={photoIds}
        onDetail={id => {
          const target = records.find(r => r.id === id)
          if (target) showDetail(target, sortRecords(records, 'date', true))
        }}
        onClose={() => setPickupId(null)}
      />}
      {share && <ShareDialog target={share} records={records} onClose={() => setShare(null)} />}
      {formOpen && <MovieFormDialog
        onOpenChange={v => { setFormOpen(v); if (!v) { setIncoming([]); setEditing(null) } }}
        incoming={incoming}
        photoIds={photoIds}
        records={isCustomized || editing ? records : []}
        initial={editing}
        onSubmit={handleSubmit}
        demo={!!editing && !isCustomized}
        onSavePhoto={savePhoto}
        onNeedSettings={() => openSettings()}
        suggestRegion={suggestRegion}
      />}
      {settingsMounted && <SettingsDialog films={films} open={settingsOpen} onOpenChange={setSettingsOpen} sync={sync} syncing={syncing} focusSync={settingsFocusSync} onApiKeysSaved={recordApiKeyChanges} />}
      </Suspense>

      <AlertDialog open={!!deleting} onOpenChange={v => !v && setDeleting(null)}>
        <AlertDialogContent className="border-border bg-background text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条记录？</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              《{deleting?.title}》 · {deleting?.date} · {deleting?.cinema}
              {deleting && photoIds.has(deleting.id) && <><br />本机留档的票根原图也会删除。</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={btnCls}>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-rose-600 text-white hover:bg-rose-500"
              onClick={e => {
                if (deleting) {
                  const snapshot = deleting
                  if (!withUndo(`已删除《${snapshot.title}》`, () => deleteRecord(snapshot.id), [snapshot])) { e.preventDefault(); return }
                  setDetail(null)
                  setDeleting(null)
                }
              }}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent className="border-border bg-background text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>恢复演示数据？</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              当前的 {records.length} 条记录会被替换为内置的 {baseCount} 条演示数据。建议先导出备份。
              {archived > 0 && <strong className="mt-2 block text-foreground">本机留档的 {archived} 张原图也会被删除。备份中没有原图，请提前下载。</strong>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={btnCls}>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-rose-600 text-white hover:bg-rose-500"
              onClick={e => { if (!withUndo('已恢复演示数据', resetToBase)) e.preventDefault() }}>
              恢复
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!backup} onOpenChange={v => !v && setBackup(null)}>
        <AlertDialogContent className="border-border bg-background text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>如何导入这 {backup?.records.length ?? 0} 条记录？</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {isCustomized ? `当前已有 ${records.length} 条记录。` : '导入时会移除演示记录。'}<br />
              {backup?.dropped ? <strong className="text-amber-600">已忽略 {backup.dropped} 条无效记录。<br /></strong> : null}
              {backup && (backup.full || backup.cinemaCorrections || Object.keys(backup.posters).length > 0) && <>{Object.keys(backup.posters).length} 条海报匹配，{Object.keys(backup.cinemaCorrections ?? {}).length} 条影院校正，均按修改时间合并。<br /></>}
              {backup?.settings && <>同时恢复外观、识别方式和模型偏好，保留本机的云端识别 Key 和 WebDAV 凭据。<br /></>}
              {restoredKeys.length > 0 && <strong className="text-foreground">
                合并和替换都会用备份中的 {restoredKeys.join(' / ')} Key 覆盖本机对应的 Key。
                {syncConfig?.syncApiKeys && '更改会参与 WebDAV 同步。'}<br />
              </strong>}
              <strong className="text-foreground">合并</strong>会保留现有记录，跳过片名、日期、影院和座位相同的场次。<br />
              <strong className="text-foreground">替换</strong>后只保留文件中的场次。
              {removedPhotos > 0 && <strong className="mt-2 block text-foreground">整体替换会一并删除 {removedPhotos} 张本机留档原图。备份中没有原图，请提前下载。</strong>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-between">
            <AlertDialogCancel className={btnCls}>取消</AlertDialogCancel>
            <div className="flex gap-2">
              <AlertDialogAction className="bg-amber-500 text-stone-950 hover:bg-amber-400" onClick={e => { if (!doImport(false)) e.preventDefault() }}>
                合并到现有数据
              </AlertDialogAction>
              <AlertDialogAction className="bg-rose-600 text-white hover:bg-rose-500" onClick={e => { if (!doImport(true)) e.preventDefault() }}>
                整体替换
              </AlertDialogAction>
            </div>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Toaster theme={theme} position="bottom-right" />
    </div>
  )
}

const views = [
  { id: 'tickets', label: '票根', icon: Ticket },
  { id: 'wall', label: '海报墙', icon: Grid2X2 },
  { id: 'records', label: '全部记录', icon: Table2 },
  { id: 'overview', label: '统计概览', icon: ChartNoAxesCombined },
]

const THEME_OPTIONS: { value: ThemePref; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'system', label: '跟随系统', icon: Monitor },
]

function MenuItem({ icon: Icon, label, hint, danger, checked, onClick }: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  hint?: string
  danger?: boolean
  checked?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent ${danger ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}
    >
      <Icon className="h-4 w-4 opacity-70" />
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {checked && <Check className="h-4 w-4 text-amber-500 dark:text-amber-400" />}
    </button>
  )
}
