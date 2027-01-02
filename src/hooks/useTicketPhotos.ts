import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaRequest } from '@/lib/mediaStore'
import { invalidatePickupCache, prunePickupCache } from '@/lib/pickupCodes'
import { toast } from 'sonner'
import type { MovieRecord } from '@/types/movie'

// 图片按场次 ID 单独保存。列表只读索引，打开详情或编辑时再取原图。
export function readTicketPhoto(id: string): Promise<Blob | undefined> {
  return mediaRequest('photos', 'readonly', store => store.get(id))
}

export function useTicketPhotos(records: MovieRecord[], held: MovieRecord[], personal: boolean) {
  const hasLibrary = useRef(personal)
  const [photoIds, setIds] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    mediaRequest('photos', 'readonly', store => store.getAllKeys())
      .then(keys => setIds(new Set(keys.map(String))))
      .catch(() => toast.warning('无法读取本机票根原图，仍可查看和编辑文字记录'))
  }, [])

  const savePhoto = useCallback(async (id: string, photo: Blob | null) => {
    if (photo) await mediaRequest('photos', 'readwrite', store => store.put(photo, id))
    else await mediaRequest('photos', 'readwrite', store => store.delete(id))
    invalidatePickupCache(id)
    setIds(prev => {
      const ids = new Set(prev)
      if (photo) ids.add(id)
      else ids.delete(id)
      return ids
    })
  }, [])

  // 只有成功打开个人片库后才清理。撤销提示未关闭时，对应原图仍属于该场次。
  useEffect(() => {
    if (personal) hasLibrary.current = true
    if (!hasLibrary.current || !photoIds.size) return
    const live = new Set([...records, ...held].map(r => r.id))
    const removed = [...photoIds].filter(id => !live.has(id))
    if (!removed.length) return
    mediaRequest('photos', 'readwrite', store => {
      for (const id of removed) store.delete(id)
      return store.getAllKeys()
    }).then(keys => {
      const next = keys.map(String)
      prunePickupCache(next)
      setIds(new Set(next))
    })
      .catch(() => toast.error('未能清理已删除场次的原图'))
  }, [photoIds, records, held, personal])

  return { photoIds, savePhoto }
}
