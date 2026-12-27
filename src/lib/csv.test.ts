import { expect, it } from 'vitest'
import { parseImport } from './backup'
import { recordsCsv } from './csv'
import { sanitizeRecord } from './records'

it('影见 CSV 往返保留多行备注、逗号、引号、零票价和不确定日期', () => {
  const record = sanitizeRecord({ title: '海, "风"', date: '2024.5.？', seat: 'B9 B10', currency: 'HKD',
    note: '第一行\n第二行\r\n"点映"', special: 'IMAX GT', price: 0 })!
  const csv = recordsCsv([record])
  expect(csv.startsWith('\uFEFF影片,日期,地区,格式,影院,影厅,座位,票价,币种,备注,特效厅标注\n')).toBe(true)
  const backup = parseImport(csv, '观影.CSV')
  expect(backup.records).toEqual([{ ...record, id: expect.any(String) }])
  expect(backup.records[0].id).not.toBe(record.id)
  expect(backup.full).toBe(false)
})

it('调整列顺序，接受中英表头、CRLF 和缺省列，只统计缺片名的非空行', () => {
  const backup = parseImport('\uFEFF城市,Title,日期,制式,Price,币种,特效\r\n香港, A ,2025.2.3,2D,48.5,hkd,全景声厅\r\n,,,,,,\r\n北京,\r\n,月光', '')
  expect(backup.dropped).toBe(1)
  expect(backup.records).toMatchObject([
    { title: 'A', region: '香港', date: '2025.02.03', format: '2D', price: 48.5, currency: 'HKD', special: '全景声厅' },
    { title: '月光', date: '', price: null, currency: 'CNY' },
  ])
})

it('空表、缺标题列、引号未闭合时不提供替换操作；带 BOM 的 JSON 仍可导入', () => {
  for (const s of ['影片,日期\n', '日期,制式\n2026,3D', '片名,备注\nA,"未结束\nB,XYZ']) {
    expect(() => parseImport(s, 'a.csv')).toThrow()
  }
  expect(parseImport('\uFEFF[{"title":"风"}]', 'a.json').records[0].title).toBe('风')
})
