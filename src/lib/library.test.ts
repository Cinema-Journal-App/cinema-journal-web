import { describe, expect, it } from 'vitest'
import { filmHistory, filterRecords, fullDate, initialFilters, posterRows, resolveVisits, searchCinemas, sequence, upcomingLabel, type Filters } from './library'
import { sanitizeRecord } from './records'
import { chainLogo } from './brands'

const first = sanitizeRecord({ id: 'a', title: '晚风吹过', date: '2021.3.20', format: '35mm 胶片', price: 30 })!
const second = sanitizeRecord({
  id: 'b', title: first.title, date: '2026.7.?', format: 'IMAX 2D', special: 'IMAX GT',
  region: '北京', cinema: '万达影城（CBD店）', hall: '3号厅', seat: '6排9座', note: '路演', price: 5, currency: 'USD',
})!
const last = sanitizeRecord({ id: 'c', title: '月光邮局', date: '2026.10.08', region: '北京' })!
const records = [first, last, second]
const posters = { '晚风吹过|2021': { id: 1, poster: null, year: 2021, title: 'Evening Wind' } }
const search = (change: Partial<Filters>) =>
  filterRecords(records, { ...initialFilters, ...change }, posters, new Set(['b'])).map(r => r.id)

describe('票根、海报墙和表格共用筛选', () => {
  it('同步后沿用原顺序，显示已修改的内容并跳过已删除的场次', () => {
    const renamed = { ...last, title: '月光' }
    const next = [first, renamed]
    expect(resolveVisits(next, [last.id, second.id, first.id])).toEqual([renamed, first])
    expect(sequence(records, last)).toEqual({ ordinal: 3, year: 2026, yearOrdinal: 2 })
    expect(sequence(next, renamed)).toEqual({ ordinal: 2, year: 2026, yearOrdinal: 1 })
  })
  it('全角和重音折叠，纯关键词展示分店，跨城市同名影院各自计数', () => {
    const list = [{ ...first, title: 'Café 10' }, { ...second, title: 'Café 2' }, { ...last, region: '上海', cinema: second.cinema }]
    expect(filterRecords(list, { ...initialFilters, q: 'ＣＡＦＥ', sort: 'title', desc: false }, {}, new Set()).map(r => r.id)).toEqual(['b', 'a'])
    const shanghai = { ...initialFilters, cinemaKey: '上海\n' + second.cinema }
    expect(filterRecords(list, shanghai, {}, new Set())).toEqual([list[2]])
    const q = { ...initialFilters, q: '万达 ＣＢＤ' }
    expect(searchCinemas(list, q).map(s => s.city)).toEqual(['上海', '北京'])
    expect(searchCinemas(list, { ...q, q: '北京 万达' }).map(s => s.records[0].id)).toEqual(['b'])
    expect(searchCinemas(list, { ...q, month: '07' })).toEqual([])
  })
  it('待看倒计时跨年按日历日计算，不给缺日票猜日期', () => {
    expect(upcomingLabel('2027.01.01', '2026-12-31')).toBe('明天')
    expect(upcomingLabel('2027.01.02', '2026-12-31')).toBe('还有 2 天')
    expect(upcomingLabel('2026.12.31', '2026-12-31')).toBe('今天')
    expect(upcomingLabel('2027.01.?', '2026-12-31')).toBe('')
    expect(upcomingLabel('2027.02.29', '2026-12-31')).toBe('')
    expect(fullDate('2026.12.25')).toBe('2026.12.25 周五')
    expect(fullDate('2026.02.?')).toBe('2026.02.？')
  })
  it('跨字段分词，所有词均命中，包含匹配片名和制式分类', () => {
    expect(search({ q: '  北京  cbd   WIND 激光 3号厅 6排 2026.07 路演' })).toEqual(['b'])
    expect(search({ q: '北京 万达 35mm' })).toEqual([])
    expect(search({ q: 'evening' })).toEqual(['b', 'a'])
  })
  it('组合筛选包含只记月份的票，有原图只看本机留档', () => {
    expect(search({ year: '2026', month: '07', region: '北京', cinemaKey: '北京\n' + second.cinema, category: 'IMAX 激光' })).toEqual(['b'])
    expect(search({ photos: true })).toEqual(['b'])
    expect(search({ photos: true, month: '10' })).toEqual([])
  })
  it('按折算价排序，两种方向的空价格都排在最后', () => {
    expect(search({ sort: 'price', desc: true })).toEqual(['b', 'a', 'c'])
    expect(search({ sort: 'price', desc: false })).toEqual(['a', 'b', 'c'])
  })
  it('按片折叠使用当前顺序的首张，全库场次序号与重看历史独立于筛选结果', () => {
    const sorted = [last, second, first]
    expect(posterRows(sorted, true)).toEqual([{ record: last, count: 1 }, { record: second, count: 2 }])
    expect(posterRows(sorted, false).map(p => p.record)).toEqual(sorted)
    expect(posterRows([second], true)[0].count).toBe(1)
    expect(filmHistory(sorted).get(second.title)).toEqual({ firstYear: 2021, visits: [first, second] })
    expect(sequence(records, second)).toEqual({ year: 2026, ordinal: 2, yearOrdinal: 1 })
  })
})

it('万达按观影日期切换标志', () => {
  expect(chainLogo('万达影城', '2026.4.19')).toBe('chain-wanda')
  expect(chainLogo('万达影城', '2026.4.20')).toBe('chain-wanda-rtime')
})
