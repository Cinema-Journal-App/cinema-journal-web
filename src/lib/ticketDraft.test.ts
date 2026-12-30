import { describe, expect, it } from 'vitest'
import { sanitizeRecord } from './records'
import { parseTicketText } from './ticketText'
import { completionCandidate, dateValue, draftFrom, fillTicket, groundTicket, learnTicketAliases, ticketGaps } from './ticketDraft'
import type { MovieRecord } from '@/types/movie'

const cinema = '万达影城 (华南 MALL 店)'
const visit = (patch: Partial<MovieRecord> = {}) => sanitizeRecord({
  id: '1', title: '沙丘3', cinema, region: '东莞', date: '2026.07.?', hall: '激光IMAX厅', special: 'IMAX GT', ...patch,
})!

describe('补全旧场次', () => {
  it('没读到票价或制式时保留手选的币种和格式，明确标注则采用票面值', () => {
    const base = draftFrom(visit({ format: 'IMAX 3D', currency: 'HKD' }))
    expect(fillTicket(base, parseTicketText('影厅：5号厅', []), false)).toEqual({ ...base, hall: '5号厅' })
    expect(fillTicket(base, parseTicketText('制式 2D', []), false).format).toBe('2D')
    const paid = { ...base, price: 75, currency: 'CNY' }
    const ticket = parseTicketText('票价 HK$75', [])
    expect(fillTicket(paid, ticket, true)).toEqual(paid)
    expect(fillTicket(paid, ticket, false)).toEqual({ ...paid, currency: 'HKD' })
  })

  it('优先同片同日，找不到再查同月缺日，其他月份各自保留', () => {
    const month = visit()
    const day = visit({ id: '2', date: '2026.07.18' })
    const list = [month, day]
    expect(completionCandidate(list, ' 沙丘3 ', '2026.7.18')).toBe(day)
    expect(completionCandidate(list, '沙丘3', '2026.07.19')).toBe(month)
    expect(completionCandidate(list, '沙丘3', '2026.08.01')).toBeUndefined()
    expect(completionCandidate(list, '沙丘3', '2026.07.?')).toBeUndefined()
    expect(completionCandidate(list, '沙丘', '2026.07.18')).toBeUndefined()
    const away = { ...day, region: '上海' }
    expect(completionCandidate([...list, away], '沙丘3', day.date, '上海')).toBe(away)
    expect(completionCandidate(list, '沙丘3', day.date, '上海')).toBeUndefined()
  })

  it('接受闰日和只记月份的票，拒绝日历会自动滚到下月的日期', () => {
    expect(dateValue('2024.2.29')?.getDate()).toBe(29)
    expect(dateValue('2026.2.？')?.getMonth()).toBe(1)
    for (const date of ['2026.02.29', '2026.9.31', '2026.13.?', '2026.1.0']) expect(dateValue(date)).toBeUndefined()
  })

  it('补齐场次的空栏时保留备注、零元票、币种和已有的影厅', () => {
    const base = draftFrom(visit({ note: '再看一遍', price: 0, currency: 'HKD', region: '未知', cinema: '?' }))
    const update = { date: '2026.07.18', price: 68, currency: 'CNY', cinema, region: '东莞', hall: '3号厅', seat: '6排9座', note: '路演' }
    expect(fillTicket(base, update, true)).toEqual({ ...base, date: update.date, cinema, region: '东莞', seat: update.seat })
    expect(fillTicket(base, { ...update, note: null }, false)).toEqual({ ...base, ...update, note: base.note })
  })

  it('云端返回缺项时只补读三个关键栏', () => {
    expect(ticketGaps({ title: '沙丘3', date: '2026.07.18', cinema })).toEqual([])
    expect(ticketGaps({ title: '沙丘3', date: '2026.02.29', cinema: '?' })).toEqual(['date', 'cinema'])
    expect(ticketGaps({})).toEqual(['title', 'date', 'cinema'])
  })
})

describe('识票采用历史写法', () => {
  it('按片库习惯保留简繁写法，猜测片名已命中时不再提示', () => {
    const local = groundTicket({ title: '奧德賽', uncertain: ['title', 'date'] }, [visit({ title: '奥德赛' })])
    expect(local.draft).toMatchObject({ title: '奥德赛', uncertain: ['date'] })
  })
  it('唯一接近的分店可用历史写法，字序相反的同名影厅可补特效厅', () => {
    const scan = { title: '沙丘 3', cinema: '万达影城（东莞华南MALL店）', hall: 'IMAX激光厅' }
    expect(groundTicket(scan, [visit()])).toMatchObject({
      draft: { title: '沙丘3', cinema, hall: '激光IMAX厅', special: 'IMAX GT', region: '东莞' },
      inferredSpecial: true, suggestedCinema: '',
    })
    expect(groundTicket({ ...scan, special: 'IMAX 激光' }, [visit()]).draft.special).toBe('IMAX 激光')
  })

  it('地名太短、几家分店都相像时只提示，异地不替换', () => {
    const name = '万达影城（宝安大仟里店）'
    const scan = { cinema: '万达影城（宝安店）' }
    expect(groundTicket(scan, [visit({ cinema: name })])).toMatchObject({ draft: scan, suggestedCinema: name })
    const north = '万达影城（华南MALL北店）'
    const south = '万达影城（华南MALL南店）'
    expect(groundTicket({ cinema }, [visit({ cinema: north }), visit({ cinema: south }), visit({ cinema: south })]))
      .toMatchObject({ draft: { cinema }, suggestedCinema: south })
    const away = { cinema, region: '北京' }
    expect(groundTicket(away, [visit({ cinema: north })])).toMatchObject({ draft: away, suggestedCinema: '' })
  })

  it('同名影院按票面城市区分影厅、厅型和别名，城市不明时不猜测', () => {
    const name = '万达影城（万达广场店）'
    const north = visit({ cinema: name, region: '北京', hall: '3号厅', special: 'IMAX GT' })
    const south = visit({ cinema: name, region: '上海', hall: '3厅', special: '杜比影院' })
    const list = [north, north, south]
    const scan = { cinema: name, hall: '3厅' }
    const aliases = learnTicketAliases(scan, draftFrom(north))
    expect(groundTicket({ ...scan, region: '上海' }, list, aliases).draft)
      .toMatchObject({ region: '上海', hall: '3厅', special: '杜比影院' })
    expect(groundTicket({ ...scan, region: '武汉' }, list, aliases).draft).toEqual({ ...scan, region: '武汉' })
    expect(groundTicket(scan, list, aliases).draft).toEqual({ ...scan, uncertain: ['region'] })
    const raw = { ...scan, hall: '未识别' }
    const learned = learnTicketAliases(raw, draftFrom(south), learnTicketAliases(raw, draftFrom(north)))
    expect(groundTicket({ ...raw, region: '北京' }, list, learned).draft.hall).toBe('3号厅')
    expect(groundTicket({ ...raw, region: '上海' }, list, learned).draft.hall).toBe('3厅')
    expect(groundTicket(raw, list, learned).draft.hall).toBe('未识别')
  })

  it('两地票面简称相同，改名按票面城市分别记忆', () => {
    const north = visit({ region: '北京', cinema: '北城影城' })
    const south = visit({ region: '上海', cinema: '南城影城' })
    const scan = { cinema: '城市剧院' }
    const first = learnTicketAliases({ ...scan, region: '北京' }, draftFrom(north))
    const aliases = learnTicketAliases({ ...scan, region: '上海' }, draftFrom(south), first)
    for (const row of [north, south]) {
      expect(groundTicket({ ...scan, region: row.region }, [north, south], aliases).draft.cinema).toBe(row.cinema)
    }
    expect(groundTicket(scan, [north, south], aliases).draft.cinema).toBe(scan.cinema)
  })

  it('厅号不能重排，普通场至少占一半时不推测特效厅', () => {
    const scan = { cinema, hall: '12厅' }
    expect(groundTicket(scan, [visit({ hall: '21号厅' })]).draft).toEqual({ ...scan, region: '东莞' })
    expect(groundTicket(scan, [visit({ hall: '12号厅' }), visit({ hall: '12号厅', special: null })]))
      .toMatchObject({ draft: { hall: '12号厅' }, inferredSpecial: false })
  })

  it('记住已核对的错字和分店内的影厅名，改回原字时清除，不把广告语记成片名', () => {
    const scan = { title: '星海归逢', cinema: 'WANDA CINEMA 华南', hall: '3厅' }
    const saved = draftFrom(visit({ title: '星海归途', hall: '3号厅' }))
    const aliases = learnTicketAliases(scan, saved)
    expect(groundTicket(scan, [], aliases).draft).toEqual({ title: saved.title, cinema, hall: '3号厅' })
    expect(groundTicket({ cinema: '另一家', hall: '3厅' }, [], aliases).draft.hall).toBe('3厅')
    expect(learnTicketAliases(scan, { ...saved, title: scan.title, hall: scan.hall }, aliases))
      .toEqual({ halls: {}, titles: {}, cinemas: aliases.cinemas })
    expect(learnTicketAliases({ title: '欢迎再次光临' }, saved).titles).toEqual({})
  })
})
