import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import baseData from '@/data/movies.json'
import type { MovieRecord, MovieDraft } from '@/types/movie'
import { learnRegionMap } from '@/types/movie'
import { SCHEMA_VERSION, SchemaTooNewError, setCinemaCorrection, withApiKeys, deriveYear, mergeInto, mergeSnapshots, mergeSyncedApiKeys, newId, parseSnapshot, parseStored, replaceWith, sanitizeRecords, snapshotKey, stampChanges, syncPayloadKey } from '@/lib/records'
import type { CinemaCorrection, Snapshot, SyncPayload, SyncedApiKeys } from '@/lib/records'
import { OMDB_KEY_STORAGE } from '@/lib/ratings'
import { TMDB_KEY_STORAGE, getPosterCache, getPosterEntries, setPosterMatches, mergePosterEntries, replacePosterEntries, subscribePosters } from '@/lib/tmdb'
import { LAST_SYNC_KEY, checkSyncConfig, loadSyncConfig, syncNow as davSyncNow } from '@/lib/webdav'
import { apiKeyChanges, readApiKeySettings, type ApiKeyChanges } from '@/lib/settings'
import { applyPreferences, downloadBackup, type Backup } from '@/lib/backup'
import { downloadFile, todayStamp } from '@/lib/download'
import { applyChange, relocatedPoster, type Change } from '@/lib/organize'
import { recordsCsv } from '@/lib/csv'

/**
 * 本地数据：v2 快照 `{ schema, records, tombstones }`。
 * 旧版 v1（纯记录数组，数字 id）只读不删：首次加载时迁移过来；
 * 仍开着的旧版页面继续写 v1 也不会破坏 v2。
 */
export const STORAGE_KEY = 'movie-db-v2'
export const LEGACY_STORAGE_KEY = 'movie-db-v1'
/** 演示期间只保存 Key 槽位。保留了 v1 的浏览器用空快照表示已恢复演示，避免再次迁移。 */
const DEMO_STORAGE = 'movie-db-demo-api-keys'
/** 最后一次导出备份的时间戳（毫秒），用于备份提醒 */
export const LAST_EXPORT_KEY = 'movie-db-last-export'

/** 内置演示数据：固定 id（demo-n），修改时间为 0 */
const base: MovieRecord[] = sanitizeRecords(
  (baseData as Array<Record<string, unknown>>).map(r => ({ ...r, id: `demo-${r.id}` }))
).records
const demoIds = new Set(base.map(r => r.id))
const BASE_SNAPSHOT: Snapshot = { schema: SCHEMA_VERSION, records: base, tombstones: [] }
/** 空快照：演示数据不参与同步（配合同步的设备上 demo 会被远端真实数据自然取代） */
const EMPTY_SNAPSHOT: Snapshot = { schema: SCHEMA_VERSION, records: [], tombstones: [] }

/** 旧浏览器存档可能把未改动的内置场次和真实记录保存在一起。 */
export function userSnapshot(snap: Snapshot): Snapshot {
  if (snap.records === base) return snap.apiKeys ? withApiKeys(EMPTY_SNAPSHOT, snap.apiKeys) : EMPTY_SNAPSHOT
  const records = snap.records.filter(r => !demoIds.has(r.id) || r.updatedAt !== 0)
  const tombstones = snap.tombstones.filter(t => !demoIds.has(t.id))
  return { ...snap, records, tombstones }
}

export class LibraryReadError extends Error {}

export function loadSnapshot(): Snapshot {
  try {
    const current = localStorage.getItem(STORAGE_KEY)
    const demo = current === null ? localStorage.getItem(DEMO_STORAGE) : null
    const raw = current ?? (demo === null ? localStorage.getItem(LEGACY_STORAGE_KEY) : null)
    if (raw === null) {
      const keys = loadSyncConfig()?.syncApiKeys && parseStored(demo)?.apiKeys
      return keys ? withApiKeys(BASE_SNAPSHOT, keys) : BASE_SNAPSHOT
    }
    const data = JSON.parse(raw)
    const stored = parseSnapshot(data)
    if (stored.records.length !== (Array.isArray(data) ? data : data.records).length) {
      throw new LibraryReadError('部分记录缺少片名。请先导出原始存档，修复后再打开。')
    }
    if (current === null) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stored)) } catch { /* 下次再迁移 */ }
    }
    return stored.apiKeys && !loadSyncConfig()?.syncApiKeys ? withApiKeys(stored) : stored
  } catch (error) {
    if (error instanceof LibraryReadError) throw error
    if (error instanceof SchemaTooNewError) throw new LibraryReadError('片库来自更新版本的影见。请更新应用后重新打开。')
    if (error instanceof DOMException) throw new LibraryReadError('无法访问本机存储。请允许此网站保存数据后重试。')
    throw new LibraryReadError('无法解析本机片库。请先导出原始存档，修复后再打开。')
  }
}

export function readStoredText() {
  try { return localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(DEMO_STORAGE) ?? localStorage.getItem(LEGACY_STORAGE_KEY) }
  catch { return null }
}

export function readStoredRecords(): MovieRecord[] | null {
  return parseStored(readStoredText())?.records ?? null
}

/** 换账号或重新启用时丢弃旧槽位，只用本机非空的值做种子。空字符串仅表示用户主动清除。 */
export function updateApiKeySnapshot(snapshot: Snapshot, changes: ApiKeyChanges = {}): Snapshot {
  const local = readApiKeySettings()
  if (!local.config?.syncApiKeys) return snapshot.apiKeys ? withApiKeys(snapshot) : snapshot
  const reset = changes.accountChanged || changes.syncApiKeysEnabled
  const keys: SyncedApiKeys = reset ? {} : { ...snapshot.apiKeys }
  let changed = !!reset && !!snapshot.apiKeys
  const now = Date.now()
  for (const name of ['tmdb', 'omdb'] as const) {
    const value = changes[name]
    if (!reset && value !== undefined) {
      keys[name] = { value, updatedAt: now }
      changed = true
    } else if (!keys[name] && local[name]) {
      keys[name] = { value: local[name], updatedAt: 0 }
      changed = true
    }
  }
  return changed ? withApiKeys(snapshot, keys) : snapshot
}

export function useMovies() {
  const [db, publishDb] = useState<Snapshot>(loadSnapshot)
  const dbRef = useRef(db)
  // 演示片库可试用纠错、位置校正等功能，编辑不写入个人快照。
  const [demo, setDemo] = useState(BASE_SNAPSHOT)
  const isCustomized = db.records !== base
  const active = isCustomized ? db : demo
  const records = active.records

  // 写入成功后再发布新快照。同步、撤销和票根留档都只看到已保存的场次。
  const setDb = useCallback((update: Snapshot | ((prev: Snapshot) => Snapshot)) => {
    const prev = dbRef.current
    const next = typeof update === 'function' ? update(prev) : update
    if (next === prev) return true
    try {
      if (next.records === base) {
        if (next.apiKeys || localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
          localStorage.setItem(DEMO_STORAGE, JSON.stringify(userSnapshot(next)))
        } else localStorage.removeItem(DEMO_STORAGE)
        if (prev.records !== base) localStorage.removeItem(STORAGE_KEY)
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        localStorage.removeItem(DEMO_STORAGE)
      }
    } catch {
      toast.error('未能保存片库，请检查浏览器存储空间和网站权限后重试')
      return false
    }
    dbRef.current = next
    publishDb(next)
    return true
  }, [])

  const setActive = useCallback((update: (prev: Snapshot) => Snapshot) => {
    if (dbRef.current.records !== base) return setDb(update)
    setDemo(update)
    return true
  }, [setDb])

  /** 所有修改都走这里：操作只产出新记录列表，修改时间与删除标记由 stampChanges 统一维护 */
  const setRecords = useCallback((update: (prev: MovieRecord[]) => MovieRecord[]) => {
    return setActive(prev => {
      const next = update(prev.records)
      return next === prev.records ? prev : stampChanges(prev, next, Date.now())
    })
  }, [setActive])

  // ---- WebDAV 同步 ----
  // 脏状态判断靠 snapshotKey 内容指纹：同步应用的合并结果指纹与上传内容一致，
  // 不会因对象身份变化而反复触发同步；同步期间的并发编辑因指纹不同会再触发一轮
  const syncInFlight = useRef(false)
  const lastSyncedKey = useRef<string | null>(null)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [syncing, setSyncing] = useState(false)
  /** 上次同步成功时间（顶栏同步按钮显示用） */
  const [lastSync, setLastSync] = useState(() => Number(localStorage.getItem(LAST_SYNC_KEY)) || 0)
  /** 最近一次同步失败的原因；成功后清空 */
  const [syncError, setSyncError] = useState<string | null>(null)

  // 海报匹配也参与同步：变化时同样触发自动同步
  const posterEntries = useSyncExternalStore(subscribePosters, getPosterEntries)

  const applySyncedApiKeys = useCallback((keys?: SyncedApiKeys): boolean => {
    if (!keys) return false
    let changed = false
    if (keys.tmdb) {
      const val = keys.tmdb.value.trim()
      const cur = (localStorage.getItem(TMDB_KEY_STORAGE) ?? '').trim()
      if (val !== cur) {
        if (val) localStorage.setItem(TMDB_KEY_STORAGE, val)
        else localStorage.removeItem(TMDB_KEY_STORAGE)
        changed = true
      }
    }
    if (keys.omdb) {
      const val = keys.omdb.value.trim()
      const cur = (localStorage.getItem(OMDB_KEY_STORAGE) ?? '').trim()
      if (val !== cur) {
        if (val) localStorage.setItem(OMDB_KEY_STORAGE, val)
        else localStorage.removeItem(OMDB_KEY_STORAGE)
        changed = true
      }
    }
    return changed
  }, [])

  /** 同步输入：演示数据视为空；关闭 Key 同步时剥离 apiKeys，避免误覆盖其他设备已同步的 Key */
  const syncInputOf = useCallback((snap: Snapshot): SyncPayload => {
    return { ...updateApiKeySnapshot(userSnapshot(snap)), posters: getPosterEntries() }
  }, [])

  /** 执行一次同步（手动 / 自动共用）；抛错由调用方展示 */
  const sync = useCallback(async (): Promise<{ pulled: boolean }> => {
    const config = loadSyncConfig()
    if (!config) throw new Error('请先在设置中完成 WebDAV 同步配置')
    if (syncInFlight.current) throw new Error('上一次同步还没结束')
    syncInFlight.current = true
    setSyncing(true)
    try {
      const includeKeys = config.syncApiKeys === true
      const input = syncInputOf(dbRef.current)
      const merged = await davSyncNow(config, input, undefined, () => checkSyncConfig(config))
      checkSyncConfig(config)
      // 关闭 Key 同步时远端槽位只在 WebDAV 读改写中保留，不写入本机。
      const remote = includeKeys ? merged : withApiKeys(merged)
      let pulled = snapshotKey(remote) !== snapshotKey(input)
      if (pulled) {
        const saved = setDb(prev => {
          const local = userSnapshot(prev)
          const next = mergeSnapshots(remote, includeKeys ? local : withApiKeys(local))
          if (prev.records === base && !next.records.length && !next.tombstones.length && !next.cinemaCorrections) {
            return withApiKeys(BASE_SNAPSHOT, next.apiKeys)
          }
          return next
        })
        if (!saved) throw new Error('未能将同步结果保存到本机')
      }
      if (includeKeys && applySyncedApiKeys(mergeSyncedApiKeys(remote.apiKeys, dbRef.current.apiKeys))) {
        pulled = true
      }
      // 海报：合并结果优先（含平局时的远端基准），再叠上同步期间本地新增的匹配
      const posters = mergePosterEntries(merged.posters, getPosterEntries())
      if (JSON.stringify(posters) !== JSON.stringify(getPosterEntries())) {
        if (!replacePosterEntries(posters)) throw new Error('未能将海报匹配保存到本机')
        pulled = true
      }
      // 基线只包含本轮服务端已有的内容，上传期间新换的海报留给下一轮。
      lastSyncedKey.current = syncPayloadKey({ ...remote, posters: merged.posters })
      // 加密同步本身就是一份异地备份，刷新备份提醒计时
      markExported()
      try { localStorage.setItem(LAST_SYNC_KEY, String(Date.now())) } catch { /* ignore */ }
      setLastSync(Date.now())
      setSyncError(null)
      return { pulled }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '未知错误')
      throw err
    } finally {
      syncInFlight.current = false
      setSyncing(false)
    }
  }, [applySyncedApiKeys, syncInputOf, setDb])

  /** 编辑后防抖触发自动同步（仅当配置里开了 autoSync）；已干净或配置未开时不动作 */
  const scheduleAutoSync = useCallback((delay = 5000) => {
    if (!loadSyncConfig()?.autoSync) return
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(function attempt() {
      if (!loadSyncConfig()?.autoSync) return
      if (syncInFlight.current) {
        // 上一轮还没完，过会儿再看；结束后若仍有未同步改动会继续触发
        syncTimer.current = setTimeout(attempt, delay)
        return
      }
      if (syncPayloadKey(syncInputOf(dbRef.current)) === lastSyncedKey.current) return
      sync().catch(err => {
        toast.error(`自动同步失败：${err instanceof Error ? err.message : '未知错误'}`)
      })
    }, delay)
  }, [sync, syncInputOf])

  /** 「立即同步」在保存后紧接着读取 dbRef，不能等到下一次渲染才更新。 */
  const recordApiKeyChanges = useCallback((changes: ApiKeyChanges) => {
    const current = dbRef.current
    const next = updateApiKeySnapshot(current, changes)
    if (!setDb(next)) throw new Error('未能保存影讯服务同步设置')
    if (changes.accountChanged) {
      localStorage.removeItem(LAST_SYNC_KEY)
      setLastSync(0)
      setSyncError(null)
    }
    if (changes.accountChanged || changes.syncApiKeysEnabled !== undefined) lastSyncedKey.current = null
    if (changes.accountChanged || changes.syncApiKeysEnabled !== undefined || changes.autoSyncEnabled) scheduleAutoSync()
  }, [scheduleAutoSync, setDb])

  // 数据或海报变化（含首次加载）后调度自动同步；指纹干净（同步应用的成果）时不调度
  useEffect(() => {
    if (syncPayloadKey(syncInputOf(db)) === lastSyncedKey.current) return
    scheduleAutoSync()
  }, [db, posterEntries, scheduleAutoSync, syncInputOf])

  /** 影院 → 地区，从现有数据学习，用于预填 */
  const regionMap = useMemo(() => learnRegionMap(isCustomized ? records : []), [records, isCustomized])
  const suggestRegion = useCallback(
    (cinema: string) => regionMap.get(cinema.trim()) ?? '',
    [regionMap]
  )

  const addRecord = useCallback((draft: MovieDraft, id = newId()) => {
    return setDb(prev => {
      const own = userSnapshot(prev)
      const region = draft.region?.trim() || learnRegionMap(own.records).get(draft.cinema.trim()) || ''
      const next = { ...draft, region, id, year: deriveYear(draft.date), updatedAt: 0 }
      return stampChanges(own, [...own.records, next], Date.now())
    })
  }, [setDb])

  const updateRecord = useCallback((id: string, draft: MovieDraft) => {
    return setRecords(prev =>
      prev.map(r => {
        if (r.id !== id) return r
        const cinema = draft.cinema.trim()
        const region = draft.region?.trim() || (cinema === r.cinema.trim() ? '' : learnRegionMap(prev).get(cinema) ?? '')
        const year = draft.date === r.date ? r.year : deriveYear(draft.date)
        return { ...draft, region, id, year, updatedAt: r.updatedAt }
      })
    )
  }, [setRecords])

  const deleteRecord = useCallback((id: string) => {
    return setRecords(prev => prev.filter(r => r.id !== id))
  }, [setRecords])

  /** 把误删的记录按原 id 放回去（配合删除后的「撤销」） */
  const restoreRecords = useCallback((list: MovieRecord[]) => {
    return setRecords(prev => {
      const existing = new Set(prev.map(r => r.id))
      const back = list.filter(r => !existing.has(r.id))
      return back.length ? [...prev, ...back] : prev
    })
  }, [setRecords])

  const deleteMany = useCallback((ids: string[]) => {
    const set = new Set(ids)
    return setRecords(prev => prev.filter(r => !set.has(r.id)))
  }, [setRecords])

  const changeRecords = useCallback((change: Change) => {
    if (!setActive(prev => applyChange(prev, change, Date.now()))) return false
    if ('title' in change.patch && isCustomized) {
      const ids = new Set(change.ids)
      const copy = relocatedPoster(records.filter(r => ids.has(r.id)), change.patch.title, getPosterCache())
      if (copy && !setPosterMatches(copy, true)) toast.warning('已完成改名，海报匹配未能保存')
    }
    return true
  }, [records, setActive, isCustomized])

  const setRegionFor = (ids: string[], region: string) => changeRecords({ ids, patch: { region } })

  const importBackup = (data: Backup, replace: boolean) => {
    const prev = userSnapshot(db)
    const result = replace ? { merged: replaceWith(data.records), added: data.records.length, skipped: 0 }
      : mergeInto(prev.records, data.records)
    const next = stampChanges(prev, result.merged, Date.now())
    // 手动导入不删除本机保留的场次。其他删除标记仍可阻止旧设备将记录带回。
    const live = new Set(next.records.map(r => r.id))
    const tombstones = data.full ? data.tombstones.filter(t => !live.has(t.id)) : []
    const mergedDb = mergeSnapshots(next, { schema: data.schema, records: [], tombstones, cinemaCorrections: data.cinemaCorrections })
    if (!setDb(mergedDb)) return
    if (Object.keys(data.posters).length && !replacePosterEntries(mergePosterEntries(getPosterEntries(), data.posters))) {
      toast.warning('片库已导入，海报匹配未能保存')
    }
    if (data.settings) {
      const before = readApiKeySettings()
      try {
        if (applyPreferences(data.settings).keepGateway) {
          toast.info('本机已配置自定义 Key，保留原网关地址。可在设置中切换。')
        }
        recordApiKeyChanges(apiKeyChanges(before))
      } catch {
        toast.warning('片库已导入，部分偏好设置未能保存')
      }
    }
    return result
  }

  const exportBackup = () => {
    downloadBackup(syncInputOf(db))
    markExported()
  }

  const clearDemoRecords = () => setDb(userSnapshot)

  const resetToBase = useCallback(() => {
    if (!setDb(prev => prev.apiKeys ? withApiKeys(BASE_SNAPSHOT, prev.apiKeys) : BASE_SNAPSHOT)) return false
    setDemo(BASE_SNAPSHOT)
    return true
  }, [setDb])

  /** 撤销替换时恢复该操作之前的片库，保留之后修改的服务设置。 */
  const restoreAll = () => {
    if (!isCustomized) {
      if (!resetToBase()) return false
      setDemo(demo)
      return true
    } else {
      return setDb(prev => prev.records === base
        ? withApiKeys(db, prev.apiKeys)
        : stampChanges({ ...prev, cinemaCorrections: db.cinemaCorrections }, records, Date.now()))
    }
  }

  const correctCinema = useCallback((key: string, location?: CinemaCorrection['location']) => {
    const now = Date.now()
    return setActive(prev => setCinemaCorrection(prev, key, location, now))
  }, [setActive])

  return { corrections: active.cinemaCorrections, correctCinema, changeRecords, records, addRecord, updateRecord, deleteRecord, restoreRecords, restoreAll, deleteMany, setRegionFor, clearDemoRecords, importBackup, exportBackup, resetToBase, isCustomized, suggestRegion, baseCount: base.length, sync, syncing, lastSync, syncError, recordApiKeyChanges }
}

export function exportJson(records: MovieRecord[]) {
  markExported()
  const blob = new Blob([JSON.stringify(records, null, 1)], { type: 'application/json' })
  downloadFile(blob, `观影数据库_${todayStamp()}.json`)
}

export function exportCsv(records: MovieRecord[]) {
  markExported()
  const blob = new Blob([recordsCsv(records)], { type: 'text/csv;charset=utf-8' })
  downloadFile(blob, `观影数据库_${todayStamp()}.csv`)
}

export function markExported() {
  try { localStorage.setItem(LAST_EXPORT_KEY, String(Date.now())) } catch { /* ignore */ }
}
