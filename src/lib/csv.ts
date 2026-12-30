import type { MovieDraft, MovieRecord } from '@/types/movie'

const columns: [keyof MovieDraft, ...string[]][] = [
  ['title', '影片', '片名'], ['date', '日期'], ['region', '地区', '城市'], ['format', '格式', '制式'],
  ['cinema', '影院'], ['hall', '影厅'], ['seat', '座位'], ['price', '票价'], ['currency', '币种'],
  ['note', '备注'], ['special', '特效厅标注', '特效厅', '特效'],
  ['customFields', '自定义栏'],
]

export function recordsCsv(records: MovieRecord[]): string {
  const escape = (value: string | number | null | undefined) => {
    const s = String(value ?? '')
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
  }
  const exported = records.some(r => r.customFields?.length) ? columns : columns.filter(([key]) => key !== 'customFields')
  const header = exported.map(([, name]) => name).join(',')
  const lines = records.map(r => exported.map(([key]) => {
    if (key === 'customFields') return r.customFields?.length ? escape(JSON.stringify(r.customFields)) : ''
    return escape(key === 'currency' ? r.currency || 'CNY' : r[key])
  }).join(','))
  return '\uFEFF' + [header, ...lines].join('\n')
}

// 引号内可能有逗号、换行和成对的双引号。空白行不计入忽略条数。
function csvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === undefined) throw new Error('CSV 引号未闭合')
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"' && !cell) {
      quoted = true
    } else if (c === ',' || c === '\r' || c === '\n' || c === undefined) {
      row.push(cell.trim())
      cell = ''
      if (c === ',') continue
      if (row.some(Boolean)) rows.push(row)
      row = []
      if (c === '\r' && text[i + 1] === '\n') i++
    } else cell += c
  }
  return rows
}

/** 只映射列名，日期、币种、空值和新 ID 与 JSON 共用同一条导入路径。 */
export function csvRecords(text: string) {
  const [header, ...rows] = csvRows(text.replace(/^\uFEFF/, ''))
  const names = header?.map(s => s.toLowerCase()) ?? []
  const fields = columns.map(([key, ...aliases]) => {
    const index = [...aliases, key.toLowerCase()].map(name => names.indexOf(name)).find(i => i >= 0)
    return { key, index }
  })
  if (fields[0].index === undefined) throw new Error('CSV 表头需包含「影片」「片名」或 title')
  return rows.map(row => {
    const record: Record<string, unknown> = {}
    for (const { key, index } of fields) {
      if (index === undefined) continue
      const value = row[index] ?? ''
      if (key === 'customFields') {
        if (!value) continue
        try { record[key] = JSON.parse(value) }
        catch { throw new Error('CSV 中的自定义栏需填写 JSON 数组或留空') }
      } else record[key] = value
    }
    return record
  })
}
