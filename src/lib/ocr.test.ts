import { describe, it, expect } from 'vitest'
import { parseTicketText } from '@/lib/ocr'
import { supplementAligned, ticketTextRows } from './ticketText'
import { CURRENCIES, formatPrice } from '@/types/movie'

interface OcrLine { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }
const line = (text: string, y0: number, height: number): OcrLine => ({
  text,
  bbox: { x0: 0, y0, x1: 100, y1: y0 + height },
})

describe('parseTicketText（本地 OCR 票面解析）', () => {
  it('转正后保留清楚的厅号和日期，从原图找回漏掉的座位、已知分店名', () => {
    const aligned = parseTicketText('House: House8\nDate: 08/05/2026', [])
    const original = 'House: House 7\nSeat: E-3\nDate: 08/05/2826\nPrice: $95'
    expect(supplementAligned(aligned, original)).toMatchObject({ date: '2026.5.8', hall: 'House 8', seat: 'E3', price: null })
    const branch = parseTicketText('英垦电影城-星河店\n3号厅 6排8号', [])
    expect(supplementAligned(branch, '英皇电影城-星河店\n片名：夏日终曲\n放映日期 2026.12.06'))
      .toMatchObject({ cinema: '英皇电影城-星河店', title: '', hall: '3号厅', seat: '6排8座', date: '2026.12.6' })
    expect(supplementAligned({ cinema: '万达影城（北店）' }, '万达影城（南店）').cinema).toBe('万达影城（北店）')
  })

  it('团体票和套餐字号更大，仍能认出副券上带制式或被截断的片名', () => {
    for (const [raw, title] of [['|片名：雾港来信2（杜比视界 2D）', '雾港来信2'], ['社比视界3D-山海之间：夏', '山海之间：夏'], ['夏日终曲(...', '夏日终曲']]) {
      const lines = [line('团体票', 10, 44), line('爆米花套餐', 70, 46), line('2D）（英语）', 125, 24), line(raw, 170, 24)]
      expect(parseTicketText(ticketTextRows(lines), lines).title).toBe(title)
    }
  })

  it('模糊的杜比、激光标注和分店名不与影院混淆', () => {
    expect(parseTicketText('社比视界3D-夏日终曲\n7号杜社比影院 4K', []))
      .toMatchObject({ format: '杜比视界 3D', hall: '7号杜比影院', cinema: '' })
    expect(parseTicketText('IMAX 激数光\n影厅 IMAX厅', []).special).toBe('IMAX 激光')
    expect(parseTicketText('B万达影城（海滨店》', []).cinema).toBe('万达影城（海滨店）')
    for (const row of ['5排2座海滨影城', '4排12座 5排2座 海滨影城', '2026年12月1日 海滨影城']) {
      expect(parseTicketText(row, []).cinema).toBe('')
    }
    expect(parseTicketText('123排20号', []).seat).toBe('')
  })

  it('票价断字只用重复的完整金额确认，币种冲突和单独服务费留空', () => {
    for (const [text, price] of [
      ['票价: 42 50元\n副券 |42.50元', 42.5], ['票价 42 50元\n服务费 3元', null],
      ['3排6座 65. 00\n0.00', 65], ['票价 Y56', 56], ['票价\n\\56', 56],
      ['优惠金额 6元\n票价 —\n服务费 ¥5', null], ['票价 HK$65\n票价 ¥65', null],
    ] as const) expect(parseTicketText(text, []).price, text).toBe(price)
  })

  it('影厅座位分栏，保留厅号和组合名称，副券不取代主票', () => {
    const read = (text: string) => parseTicketText(text, [])
    for (const [text, hall] of [
      ['影厅 座位\n杜比影院 6排9座', '杜比影院'], ['影厅 座位\n6排9座', ''], ['影 厅 座位', ''], ['特效厅 IMAX', ''],
      ['影厅 6号 IMAX 激光厅', '6号 IMAX 激光厅'], ['影厅 激光 IMAX 厅', '激光 IMAX 厅'],
      ['影厅：4DX厅', '4DX厅'], ['3号影厅', '3号影厅'], ['7号杜比影院 4K48帧', '7号杜比影院'],
      ['影厅：\n影厅：杜比影院厅（请对号入座）', '杜比影院厅'],
    ]) expect(read(text).hall, text).toBe(hall)
    expect(read('示例电影城-海滨店\nLED 厅 6号CINITY\n6号CINITY LED 厅 9排15号\n9排15座\n影厅服务费 3元'))
      .toMatchObject({ cinema: '示例电影城-海滨店', hall: '6号CINITY LED 厅', seat: '9排15座', price: null })
    expect(read('座号 G排15座 C排 7座').seat).toBe('G排15座 C排7座')
  })

  it('制式随场次，影院招牌不参与判定，明确印出的 IMAX 型号可直接填入', () => {
    expect(parseTicketText('山海之间（2D）\n示例IMAX影城\n1号厅', []).format).toBe('2D')
    for (const model of ['GT', 'COLA', 'Xenon', 'XT', '激光']) {
      expect(parseTicketText('IMAX ' + model + ' 3D', []).special).toBe('IMAX ' + model)
    }
    expect(parseTicketText('影院 万达影城（CBD店）\n影厅 座位\nIMAX厅（激光） 5排9座\n票价\n¥68', []))
      .toMatchObject({ cinema: '万达影城（CBD店）', hall: 'IMAX厅', special: 'IMAX 激光', seat: '5排9座', price: 68 })
    expect(parseTicketText('杜比视界 杜比影院\n影厅 杜比影院・6排9座', []))
      .toMatchObject({ cinema: '', hall: '杜比影院', special: '杜比影院', format: '杜比视界 2D' })
  })

  it('放映日排除售票日期、取票码和不存在的日期，跨年推测提醒核对', () => {
    const read = (text: string) => parseTicketText(text, [], [], new Date(2026, 0, 6))
    for (const value of ['2026年2月29日', '2026-04-31', '售票 2026-08-01 16:00', '放映日期：—\n取票码 20260501']) {
      expect(read(value).date).toBe('')
    }
    expect(read('售票时间：2026-04-30 18:55\n放映日期：\n20260501').date).toBe('2026.5.1')
    expect(read('下单时间 2026-01-01\n观影 12月20日')).toMatchObject({ date: '2025.12.20', uncertain: expect.arrayContaining(['date']) })
    const lines = [line('放映日期：', 10, 25), line('20261206', 42, 25), line('副券', 10, 25)]
    lines[2].bbox.x0 = 300
    expect(parseTicketText(ticketTextRows(lines), lines).date).toBe('2026.12.6')
  })

  it('跨年预售按放映日推算，保留票面写明的年份', () => {
    const read = (text: string, year = 2026) => parseTicketText(text, [], [], new Date(year, 11, 30))
    expect(read('下单时间 2026-12-30\n放映日期 1月1日 周五 19:30'))
      .toMatchObject({ date: '2027.1.1', uncertain: expect.arrayContaining(['date']) })
    expect(read('放映日期 2026年1月1日').date).toBe('2026.1.1')
    expect(read('3月2日').date).toBe('2027.3.2')
    expect(read('3月3日').date).toBe('2026.3.3')
    expect(read('2月29日', 2027).date).toBe('2028.2.29')
    expect(read('2月29日', 2024).date).toBe('2024.2.29')
    expect(read('2月29日').date).toBe('')
  })

  it('票价优先级、服务费、冲突金额和八种币种', () => {
    for (const currency of CURRENCIES) {
      expect(parseTicketText('票价\n' + formatPrice(42, currency), [])).toMatchObject({ currency, price: 42 })
    }
    for (const value of ['票价 —\n3号厅 5排7座\n服务费 5元', '票价\n2026-12-06 18:00', '服务费 PRICE 票价 4.00元 12.00元',
      '票价 4.00元\nPRICE 12.00元\n服务费', '优惠金额 6.00元']) expect(parseTicketText(value, []).price, value).toBeNull()
    expect(parseTicketText('服务费 0.00元\n45.00元', []).price).toBe(45)
    expect(parseTicketText('总价 ¥69 实付：¥0.00', []).price).toBe(0)
    expect(parseTicketText('票价 ₩22,000', [])).toMatchObject({ currency: 'KRW', price: 22000 })
    expect(parseTicketText('票价 ￥６５。８０', []).price).toBe(65.8)
    expect(parseTicketText('实付 €12,50', []).price).toBe(12.5)
    const lines = [line('3排8座', 40, 30), line('58.00', 44, 30), line('0.00', 72, 30), line('副券', 30, 80)]
    const text = ticketTextRows(lines)
    expect(text.startsWith('3排8座 58.00')).toBe(true)
    expect(parseTicketText(text, lines)).toMatchObject({ price: 58, uncertain: expect.arrayContaining(['price']) })
  })

  it('英文日月顺序、连字符座号和英文片名', () => {
    const rows = ['EXAMPLE CITY CINEMA', 'Movie: Summer Light', 'House: House 5', 'Seat: C-8', 'Date: 07/10/2026 Time: 08:30 PM']
    expect(parseTicketText(rows.join('\n'), rows.map((t, i) => line(t, i * 40, 24)))).toMatchObject({
      title: 'Summer Light', cinema: rows[0], hall: 'House 5', seat: 'C8', date: '2026.10.7', uncertain: expect.arrayContaining(['date']),
    })
  })

  it('片名去除制式、语言和营销内容，模糊分店可和历史记录对应', () => {
    for (const [s, title] of [['片名：雾港来信2（杜比视界 2D）', '雾港来信2'], ['山海之间：夏（国语）2D', '山海之间：夏'],
      ['杜比视界3D-山海之间：夏', '山海之间：夏'], ['夏日终曲（数字IMAX', '夏日终曲']]) {
      const lines = [line('EXAMPLE CINEMA', 0, 52), line('示例影城', 48, 30), line('2号厅', 90, 18), line(s, 130, 28), line('爆米花套餐', 160, 40)]
      expect(parseTicketText(ticketTextRows(lines), lines).title).toBe(title)
    }
    expect(parseTicketText('中影□城（星河店）\n深圳市 4号厅', [], ['深圳', '深圳市']))
      .toMatchObject({ cinema: '中影（星河店）', region: '深圳市', uncertain: expect.arrayContaining(['cinema']) })
  })

  it('纸票在照片中央，中文片名合并字间空白，英文片名保留单词间距', () => {
    for (const title of ['月 光 邮 局', 'Evening Wind']) {
      const lines = [line(title, 650, 54), line('示例影城(测试广场店)', 738, 21), line('3 号 厅 6 排 9 座', 770, 22)]
      const r = parseTicketText(lines.map(l => l.text).join('\n'), lines)
      expect(r).toMatchObject({ title: title.startsWith('月') ? '月光邮局' : title, cinema: '示例影城（测试广场店）', hall: '3号厅', seat: '6排9座' })
    }
  })

  it('优先放映日与实付款，保留赠票零元', () => {
    const text = '下单时间 2026-07-01\n放映时间 2026 年 7 月 18 日\n票价 ¥68\n实付 0.00 元'
    expect(parseTicketText(text, [])).toMatchObject({ date: '2026.7.18', price: 0 })
  })

  it.each([['€12.50', 'EUR', 12.5], ['JPY 1800', 'JPY', 1800], ['₩12000', 'KRW', 12000]])(
    '保留票面外币 %s', (text, currency, price) => expect(parseTicketText(text, [])).toMatchObject({ price, currency }),
  )

  it('淘票票风格票面：全字段', () => {
    const text = '流浪地球3 2026年8月15日 19:30 万达影城（CBD万达广场店） 1号激光IMAX厅 5排13座 实付：¥68.00 淘票票 取票码 1234'
    const lines = [
      line('流浪地球3', 10, 40),
      line('2026年8月15日 19:30', 60, 20),
      line('万达影城（CBD万达广场店）', 90, 20),
      line('1号激光IMAX厅 5排13座', 120, 20),
      line('实付：¥68.00', 150, 20),
    ]
    const r = parseTicketText(text, lines)
    expect(r.title).toBe('流浪地球3')
    expect(r.date).toBe('2026.8.15')
    expect(r.cinema).toBe('万达影城（CBD万达广场店）')
    expect(r.seat).toBe('5排13座')
    expect(r.price).toBe(68)
    expect(r.currency).toBe('CNY')
    expect(r.format).toBe('IMAX 2D')
  })

  it('日期三种写法通吃', () => {
    expect(parseTicketText('2026年8月15日 某影城', []).date).toBe('2026.8.15')
    expect(parseTicketText('2026-08-15 某影城', []).date).toBe('2026.8.15')
    expect(parseTicketText('2026.08.15 某影城', []).date).toBe('2026.8.15')
  })

  it('多张票座位合并去重', () => {
    const r = parseTicketText('5排13座 5排14座 5排13座 某影城', [])
    expect(r.seat).toBe('5排13座 5排14座')
  })

  it('港币票识别币种', () => {
    const r = parseTicketText('某電影 2026年1月1日 百老匯戲院 HK$110', [])
    expect(r.price).toBe(110)
    expect(r.currency).toBe('HKD')
  })

  it('价格优先取「实付/总价」类标签', () => {
    const r = parseTicketText('票价¥45 服务费¥5 实付¥50 某影城', [])
    expect(r.price).toBe(50)
  })

  it('杜比影院旧标注归一为新标注', () => {
    const r = parseTicketText('某片 2026年1月1日 某影城 杜比影院 3D', [])
    expect(r.format).toBe('杜比视界 3D')
    expect(r.special).toBe('杜比影院')
  })

  it('CINITY LED 优先于 CINITY', () => {
    const r = parseTicketText('某片 2026年1月1日 某影城 CINITY LED厅', [])
    expect(r.format).toBe('CINITY LED 2D')
    expect(r.special).toBe('CINITY LED')
  })

  it('IMAX 不猜氙灯/激光，special 留空', () => {
    const r = parseTicketText('某片 2026年1月1日 某影城 IMAX 3D', [])
    expect(r.format).toBe('IMAX 3D')
    expect(r.special).toBeNull()
  })

  it('杜比全景声厅、IMAX 胶片与科教格式', () => {
    const atmos = parseTicketText('某片 2026年1月1日 某影城 杜比全景声厅 3D', [])
    expect(atmos.format).toBe('3D')
    expect(atmos.special).toBe('杜比全景声厅')

    const film = parseTicketText('奥本海默 2024年1月1日 某影城 IMAX 70mm 胶片', [])
    expect(film.format).toBe('IMAX 70mm 胶片')
    expect(film.special).toBe('IMAX GT 胶片')

    const dome = parseTicketText('穹顶星空 2024年1月1日 天文馆 球幕影院 2D', [])
    expect(dome.format).toBe('球幕 2D')
    expect(dome.special).toBe('球幕影院')
  })

  it('点映/路演等关键词进备注', () => {
    const r = parseTicketText('某片 2026年1月1日 某影城 超前点映场 主创路演', [])
    expect(r.note).toContain('点映')
    expect(r.note).toContain('路演')
  })

  it('片名启发式：上半部分字高最大的非噪声行', () => {
    const lines = [
      line('淘票票', 0, 20),
      line('长安的荔枝', 30, 44),   // 大字标题
      line('2026年8月1日', 90, 18),
      line('幸福蓝海影城（江宁店）', 120, 18),
    ]
    const text = lines.map(l => l.text).join(' ')
    expect(parseTicketText(text, lines).title).toBe('长安的荔枝')
  })

  it('噪声行不会被当作片名', () => {
    const lines = [
      line('取票二维码', 0, 30),
      line('2026年8月1日', 40, 18),
    ]
    expect(parseTicketText(lines.map(l => l.text).join(' '), lines).title).toBe('')
  })
})
