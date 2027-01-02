import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  barcodesToPickupBoxes,
  getPickupCodesForRecord,
  invalidatePickupCache,
  isUpcomingRecord,
  PICKUP_CACHE_STORAGE,
  prunePickupCache,
  rankPickupCodes,
  readablePickupText,
  readCachedPickupCodes,
  scanUpcomingPickups,
  upcomingRecordsWithPhotos,
  writeCachedPickupCodes,
  type PickupBox,
} from './pickupCodes'
import { fullBackup } from './backup'
import { sanitizeRecord } from './records'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value) },
    removeItem: (key: string) => { store.delete(key) },
  })
})

describe('readablePickupText', () => {
  it('保留人类可读的纯取票码并去除首尾空白', () => {
    expect(readablePickupText(' 123456 ')).toBe('123456')
    expect(readablePickupText('AB12-3456 7890')).toBe('AB12-3456 7890')
    expect(readablePickupText('ABCD')).toBe('ABCD')
    expect(readablePickupText('123456789012345678901234')).toBe('123456789012345678901234')
  })

  it('过滤空值、过短/过长文本、URL 与含特殊符号的加密载荷', () => {
    expect(readablePickupText(null)).toBeUndefined()
    expect(readablePickupText(undefined)).toBeUndefined()
    expect(readablePickupText('   ')).toBeUndefined()
    expect(readablePickupText('123')).toBeUndefined()
    expect(readablePickupText('1234567890123456789012345')).toBeUndefined()
    expect(readablePickupText('https://a.cn/x')).toBeUndefined()
    expect(readablePickupText('HTTP123456')).toBeUndefined()
    expect(readablePickupText('weixin://pay/123')).toBeUndefined()
    expect(readablePickupText('{"code":"123456"}')).toBeUndefined()
    expect(readablePickupText('ab+cd/ef==')).toBeUndefined()
  })
})

describe('rankPickupCodes', () => {
  it('优先保留二维码、过滤页脚极小推广码并按面积和位置排序', () => {
    const mainQr: PickupBox = { left: 200, top: 300, right: 500, bottom: 600, twoD: true, displayText: '88886666' }
    const secondQr: PickupBox = { left: 200, top: 700, right: 450, bottom: 950, twoD: true, displayText: '99990000' }
    const tinyPromoQr: PickupBox = { left: 20, top: 1800, right: 100, bottom: 1880, twoD: true }
    const linearCode: PickupBox = { left: 100, top: 1200, right: 700, bottom: 1360, twoD: false }

    const ranked = rankPickupCodes([tinyPromoQr, linearCode, secondQr, mainQr], 1080, 1920)
    expect(ranked).toEqual([mainQr, secondQr])
  })

  it('同面积按上到下、左到右排序，并裁剪越界坐标与过小候选', () => {
    const rightTop: PickupBox = { left: 400, top: 100, right: 600, bottom: 300, twoD: true }
    const leftTop: PickupBox = { left: 100, top: 100, right: 300, bottom: 300, twoD: true }
    const lower: PickupBox = { left: 50, top: 400, right: 250, bottom: 600, twoD: true }
    const tooSmall: PickupBox = { left: 10, top: 10, right: 30, bottom: 30, twoD: true }
    const outOfBounds: PickupBox = { left: -20, top: -10, right: 200, bottom: 200, twoD: true }

    expect(rankPickupCodes([rightTop, lower, leftTop, tooSmall], 1000, 1000)).toEqual([leftTop, rightTop, lower])
    expect(rankPickupCodes([outOfBounds], 1000, 1000)).toEqual([
      { left: 0, top: 0, right: 200, bottom: 200, twoD: true },
    ])
    expect(rankPickupCodes([leftTop], 0, 1000)).toEqual([])
  })

  it('没有二维码时回退保留一维条形码', () => {
    const bar: PickupBox = { left: 80, top: 200, right: 580, bottom: 320, twoD: false, displayText: '60123456' }
    expect(rankPickupCodes([bar], 800, 800)).toEqual([bar])
  })
})

describe('barcodesToPickupBoxes', () => {
  it('正确区分二维/一维码格式、还原缩放坐标并忽略未知格式', () => {
    const makePos = (x1: number, y1: number, x2: number, y2: number) => ({
      topLeft: { x: x1, y: y1 },
      topRight: { x: x2, y: y1 },
      bottomRight: { x: x2, y: y2 },
      bottomLeft: { x: x1, y: y2 },
    })
    const boxes = barcodesToPickupBoxes(
      [
        { format: 'QRCode', text: ' 1234 5678 ', position: makePos(50, 100, 200, 250) },
        { format: 'Code128', text: '99887766', position: makePos(50, 300, 250, 360) },
        { format: 'OtherBarcode', text: 'ABCD', position: makePos(10, 10, 300, 300) },
      ],
      1000,
      1000,
      0.5,
    )
    expect(boxes).toEqual([
      { left: 100, top: 200, right: 400, bottom: 500, twoD: true, displayText: '1234 5678' },
    ])
  })
})

describe('待看筛选与本机缓存隔离', () => {
  const watched = sanitizeRecord({ id: 'past', title: '旧片', date: '2026.05.01' })!
  const todayRec = sanitizeRecord({ id: 'today', title: '今日场', date: '2026.05.10' })!
  const tomorrowRec = sanitizeRecord({ id: 'tomorrow', title: '明日场', date: '2026.05.11' })!
  const laterRec = sanitizeRecord({ id: 'later', title: '下周场', date: '2026.05.18' })!
  const fuzzyRec = sanitizeRecord({ id: 'fuzzy', title: '缺日场', date: '2026.05.?' })!
  const today = '2026-05-10'

  it('只筛选今日及未来且有本机原图的场次，并按日期由近到远排序', () => {
    expect(isUpcomingRecord('2026.05.09', today)).toBe(false)
    expect(isUpcomingRecord('2026.05.10', today)).toBe(true)
    expect(isUpcomingRecord('2026.05.11', today)).toBe(true)
    expect(isUpcomingRecord('2026.05.?', today)).toBe(false)

    const photoIds = new Set([watched.id, laterRec.id, todayRec.id, fuzzyRec.id])
    const selected = upcomingRecordsWithPhotos([watched, laterRec, tomorrowRec, todayRec, fuzzyRec], photoIds, today)
    expect(selected.map(r => r.id)).toEqual([todayRec.id, laterRec.id])
  })

  it('命中缓存时不重复识别；原图变更或显式失效后重新识别', async () => {
    const qr: PickupBox = { left: 100, top: 100, right: 300, bottom: 300, twoD: true, displayText: '43218765' }
    const detect = vi.fn(async () => [qr])
    const blobV1 = new Blob(['first-ticket'], { type: 'image/png' })

    expect(await getPickupCodesForRecord('r1', blobV1, detect)).toEqual([qr])
    expect(detect).toHaveBeenCalledTimes(1)

    // 同一尺寸和 MIME 直接命中缓存
    expect(await getPickupCodesForRecord('r1', new Blob(['first-ticket'], { type: 'image/png' }), detect)).toEqual([qr])
    expect(detect).toHaveBeenCalledTimes(1)

    // 原图大小变化自动失效并重扫
    const blobV2 = new Blob(['replaced-ticket-longer'], { type: 'image/png' })
    expect(await getPickupCodesForRecord('r1', blobV2, detect)).toEqual([qr])
    expect(detect).toHaveBeenCalledTimes(2)

    // 原图 MIME 变化自动失效并重扫
    const blobV3 = new Blob(['replaced-ticket-longer'], { type: 'image/jpeg' })
    expect(await getPickupCodesForRecord('r1', blobV3, detect)).toEqual([qr])
    expect(detect).toHaveBeenCalledTimes(3)

    // savePhoto 替换或删除时显式失效，即使同大小同类型也会重扫
    invalidatePickupCache('r1')
    expect(readCachedPickupCodes('r1', blobV3)).toBeUndefined()
    expect(await getPickupCodesForRecord('r1', blobV3, detect)).toEqual([qr])
    expect(detect).toHaveBeenCalledTimes(4)
  })

  it('空识别结果也会缓存，清理已删场次并容忍损坏缓存', async () => {
    const detectEmpty = vi.fn(async () => [] as PickupBox[])
    const blob = new Blob(['no-qr'], { type: 'image/jpeg' })
    expect(await getPickupCodesForRecord('empty-1', blob, detectEmpty)).toEqual([])
    expect(await getPickupCodesForRecord('empty-1', blob, detectEmpty)).toEqual([])
    expect(detectEmpty).toHaveBeenCalledTimes(1)

    writeCachedPickupCodes('keep-1', blob, [{ left: 10, top: 10, right: 90, bottom: 90, twoD: true }])
    prunePickupCache(['keep-1'])
    expect(readCachedPickupCodes('empty-1', blob)).toBeUndefined()
    expect(readCachedPickupCodes('keep-1', blob)).toHaveLength(1)

    store.set(PICKUP_CACHE_STORAGE, '{broken json')
    expect(readCachedPickupCodes('keep-1', blob)).toBeUndefined()
  })

  it('scanUpcomingPickups 只扫描待看场次且缓存绝不进入完整备份', async () => {
    const qr: PickupBox = { left: 100, top: 100, right: 320, bottom: 320, twoD: true, displayText: '77778888' }
    const blobs = new Map<string, Blob>([
      [watched.id, new Blob(['watched-img'], { type: 'image/png' })],
      [laterRec.id, new Blob(['later-img'], { type: 'image/png' })],
      [todayRec.id, new Blob(['today-img'], { type: 'image/png' })],
    ])
    const readPhoto = vi.fn(async (id: string) => blobs.get(id))
    const detect = vi.fn(async (blob: Blob) => (blob === blobs.get(todayRec.id) ? [qr] : []))

    const ready = await scanUpcomingPickups(
      [watched, laterRec, todayRec],
      new Set([watched.id, laterRec.id, todayRec.id]),
      today,
      readPhoto,
      detect,
    )

    expect(readPhoto).not.toHaveBeenCalledWith(watched.id)
    expect(ready).toEqual([{ record: todayRec, codes: [qr] }])

    const exported = fullBackup({ schema: 3, records: [todayRec], tombstones: [], posters: {} })
    expect(JSON.stringify(exported)).not.toContain('77778888')
    expect(JSON.stringify(exported)).not.toContain(PICKUP_CACHE_STORAGE)
  })
})
