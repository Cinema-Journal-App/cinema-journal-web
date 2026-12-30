import { afterEach, expect, it, vi } from 'vitest'
import { cleanCustomFields } from '@/types/movie'
import { fullBackup, parseImport } from './backup'
import { recordsCsv } from './csv'
import { filterRecords, initialFilters } from './library'
import { mergeSnapshots, parseSnapshot, parseSyncPayload, stampChanges, withApiKeys } from './records'
import { draftFrom, fillTicket } from './ticketDraft'

const fields = [
  { name: '同行人', value: '小林' },
  { name: '票类', value: '会员,"早鸟"\nA/B' },
  { name: '同行人', value: 'Yui' },
]
const rows = [
  { id: 'a', title: '花样年华', date: '2027.01.02', note: '首映', customFields: fields },
  { id: 'b', title: '花样年华', date: '2026.11.03' },
]

afterEach(() => { vi.unstubAllGlobals() })

it('录入按顺序保留同名栏，跳过整行空白，提示只填一半的栏', () => {
  const empty = { name: '', value: ' ' }
  expect(cleanCustomFields([empty])).toBeUndefined()
  expect(cleanCustomFields([empty, { name: ' 同行人 ', value: '\n小林 ' }, ...fields.slice(1)])).toEqual(fields)
  expect(() => cleanCustomFields([{ name: '', value: '小林' }])).toThrow('第 1 个')
  expect(() => cleanCustomFields([fields[0], { name: '票类', value: ' ' }])).toThrow('第 2 个')
  expect(() => parseImport('影片,自定义栏\n花样年华,票类', 'tickets.csv')).toThrow('自定义栏')
})

it('识票补全保留场次栏，关键词可以同时匹配自定义栏和内置字段', () => {
  const { records } = parseSnapshot(rows)
  const draft = draftFrom(records[0])
  expect(fillTicket(draft, { seat: 'A9' }, true).customFields).toEqual(fields)
  expect(fillTicket(draft, { seat: 'A9' }, false).customFields).toEqual(fields)
  const filters = { ...initialFilters, q: '2027 同行人 yui' }
  expect(filterRecords(records, filters, {}, new Set())).toEqual([records[0]])
})

it('JSON、CSV 和完整备份可混合导入新旧记录，完整备份省略顶层密钥', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const payload = parseSyncPayload({ schema: 6, records: rows, apiKeys: { tmdb: { value: 'hidden', updatedAt: 2 } } })
  const { records } = payload
  const csv = recordsCsv(records)
  expect(csv.split('\n')[0]).toMatch(/,自定义栏$/)
  expect(recordsCsv([records[1]])).not.toContain('自定义栏')
  expect(parseImport(csv, 'a.csv').records.map(r => r.customFields)).toEqual([fields, undefined])
  expect(parseImport(JSON.stringify(records), 'a.json').records).toEqual(records)
  const backup = fullBackup(payload)
  expect(backup.schema).toBe(6)
  expect(backup).not.toHaveProperty('apiKeys')
  expect(parseImport(JSON.stringify(backup), 'b.json').records).toEqual(records)
})

it('按记录内容升级或回退快照版本，移除 Key 时保留自定义栏', () => {
  const remote = parseSnapshot(rows)
  expect(remote.schema).toBe(6)
  const keys = { tmdb: { value: 'key', updatedAt: 1 } }
  const local = withApiKeys(remote, keys)
  expect(withApiKeys(local).schema).toBe(6)
  const changed = stampChanges(local, local.records.map(r => ({ ...r, customFields: undefined })), 10)
  const merged = mergeSnapshots(remote, changed)
  expect(merged.schema).toBe(5)
  expect(withApiKeys(merged).schema).toBe(3)
  expect(merged.records[0].customFields).toBeUndefined()
})
