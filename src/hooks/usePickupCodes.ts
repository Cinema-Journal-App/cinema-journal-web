import { useEffect, useMemo, useState } from 'react'
import type { MovieRecord } from '@/types/movie'
import { readTicketPhoto } from '@/hooks/useTicketPhotos'
import {
  getPickupCodesForRecord,
  isUpcomingRecord,
  scanUpcomingPickups,
  upcomingRecordsWithPhotos,
  type PickupBox,
  type PickupReady,
} from '@/lib/pickupCodes'

const EMPTY_PICKUPS: PickupReady[] = []
const EMPTY_CODES: PickupBox[] = []

/** 扫描当前待看且有本机原图留档的场次取票码，按观影日期由近到远返回。 */
export function useUpcomingPickups(records: MovieRecord[], photoIds: Set<string>, today: string): PickupReady[] {
  const candidates = useMemo(() => upcomingRecordsWithPhotos(records, photoIds, today), [records, photoIds, today])
  const [scanned, setScanned] = useState<PickupReady[]>(EMPTY_PICKUPS)

  useEffect(() => {
    if (!candidates.length) return
    let active = true
    scanUpcomingPickups(candidates, photoIds, today, readTicketPhoto).then(items => {
      if (active) setScanned(items)
    }).catch(() => {
      if (active) setScanned(EMPTY_PICKUPS)
    })
    return () => { active = false }
  }, [candidates, photoIds, today])

  return useMemo(() => {
    if (!candidates.length) return EMPTY_PICKUPS
    const codesById = new Map(scanned.map(item => [item.record.id, item.codes]))
    const activeItems: PickupReady[] = []
    for (const record of candidates) {
      const codes = codesById.get(record.id)
      if (codes?.length) activeItems.push({ record, codes })
    }
    return activeItems
  }, [candidates, scanned])
}

/** 仅针对待看且有本机原图的单条场次解析取票码。 */
export function useRecordPickupCodes(record: MovieRecord, photoIds: Set<string>, today: string): PickupBox[] {
  const eligible = photoIds.has(record.id) && isUpcomingRecord(record.date, today)
  const [resolved, setResolved] = useState<{ id: string; codes: PickupBox[] }>({
    id: '',
    codes: EMPTY_CODES,
  })

  useEffect(() => {
    if (!eligible) return
    let active = true
    readTicketPhoto(record.id)
      .then(blob => (blob ? getPickupCodesForRecord(record.id, blob) : EMPTY_CODES))
      .then(codes => {
        if (active) setResolved({ id: record.id, codes })
      })
      .catch(() => {
        if (active) setResolved({ id: record.id, codes: EMPTY_CODES })
      })
    return () => { active = false }
  }, [eligible, record.id, photoIds])

  if (!eligible || resolved.id !== record.id) return EMPTY_CODES
  return resolved.codes
}
