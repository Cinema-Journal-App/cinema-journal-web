import { cinemaChain, cinemaChainKeyword } from './brands'
import { dateValue, type TicketRead } from './ticketDraft'
import { parsePrice, type MovieDraft } from '@/types/movie'

export interface OcrLine {
  text: string
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

const midY = ({ bbox }: OcrLine) => (bbox.y0 + bbox.y1) / 2
const height = ({ bbox }: OcrLine) => bbox.y1 - bbox.y0

/** 按第一块文字的行高分行，避免大号副券把相邻两行的金额连起来。 */
export function ticketTextRows(lines: OcrLine[]) {
  const rows: OcrLine[][] = []
  for (const block of [...lines].sort((a, b) => midY(a) - midY(b))) {
    const row = rows.at(-1)
    if (row && midY(block) - midY(row[0]) < Math.min(height(block), height(row[0])) / 2) row.push(block)
    else rows.push([block])
  }
  return rows.map(row => row.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(l => l.text).join(' ')).join('\n')
}

function screeningDate(text: string, lines: OcrLine[], today: Date) {
  // 八位取票码也像日期，只认日期栏内的数字。副券可能打断两行之间的阅读顺序。
  const heading = lines.find(l => /^(?:放映|观影|场次)日期 *[:：]?$/.test(l.text))
  if (heading) {
    const x = (heading.bbox.x0 + heading.bbox.x1) / 2
    const below = lines.find(l => midY(l) > midY(heading) && l.bbox.y0 - heading.bbox.y1 < height(heading)
      && l.bbox.x0 <= x && l.bbox.x1 >= x && /^20\d{6}$/.test(l.text))
    if (below) text = heading.text + below.text + '\n' + text
  }
  const source = text
    .replace(/(?:放映|观影|场次)日期 *[:：]?\s*(20\d\d)(\d\d)(\d\d)(?!\d)/g, '放映日期 $1.$2.$3')
    .replace(/\bDate *[:：]? *(\d{1,2})\/(\d{1,2})\/(20\d\d)/gi, 'Date $3.$2.$1')
  const dates = /((?:19|20)\d\d)\s*[年.\-/]\s*(\d{1,2})\s*[月.\-/]\s*(\d{1,2})(?!\d)|(\d{1,2}) *月 *(\d{1,2}) *日/g
  let first, timed
  for (const m of source.matchAll(dates)) {
    const before = source.slice(0, m.index).slice(-16)
    if (/(?:售票|下单|购买|购票|支付|订单|付款|有效期)(?:时间|日期|至)?\s*[:：]?\s*$/.test(before)) continue
    const month = Number(m[2] || m[4]), day = Number(m[3] || m[5])
    let year = Number(m[1]) || today.getFullYear()
    if (!m[1]) {
      const ahead = Date.UTC(year, month - 1, day) - Date.UTC(year, today.getMonth(), today.getDate())
      if (ahead > 62 * 86400000) year--
    }
    const date = `${year}.${month}.${day}`
    if (!dateValue(date)) continue
    const candidate = { date, uncertain: !m[1] || (before.endsWith('Date ') && day <= 12) }
    if (/(?:放映|观影|场次|开场)(?:时间|日期)?\s*[:：]?\s*$/.test(before)) return candidate
    if (/^日? *(?:周[一二三四五六日天]|星期|\d{1,2}[:：]\d{2})/.test(source.slice(m.index + m[0].length))) timed ??= candidate
    first ??= candidate
  }
  return timed ?? first
}

const units: [string, RegExp][] = [
  ['HKD', /HK\$|HKD|港币|港幣/i], ['MOP', /MOP\$?|澳门币|澳門幣/i], ['TWD', /NT\$|TWD|新台币|新台幣/i],
  ['USD', /US\$|USD|美元/i], ['JPY', /JP¥|JPY|日元|円/i], ['EUR', /€|EUR|欧元/i], ['KRW', /₩|KRW|韩元/i],
  ['CNY', /¥|CNY|人民币/i],
]
const symbol = `(?:${units.map(([, re]) => re.source).join('|')})`
const number = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:[.．,。｡]\d{1,2})?(?![\d.排号座年月日厅:/：-])/.source
const separator = / *[:：]? *(?:\n *)?[|\\]? */.source
const amount = `(${symbol}|Y)? *(${number})`

function readPrice(text: string) {
  // 褪色的小数点只用副券上重复的完整金额确认，避免把相邻两栏当成一笔。
  const joined = text.replace(/(\d)[.。．] +(\d{1,2})/g, '$1.$2')
  text = joined.replace(/(票 *价 *[:：]? *)(\d{1,4}) +(\d\d) *元/g, (_, label, yuan, cents) => {
    const amount = yuan + '.' + cents + '元'
    return joined.match(/\d+\.\d\d元/g)?.includes(amount) ? label + amount : '票价 —'
  })
  const currencyOf = (unit: string) => units.find(([, re]) => re.test(unit || text))?.[0] ?? 'CNY'
  function fare(value: string, unit: string, uncertain: boolean) {
    const currency = currencyOf(unit)
    const price = parsePrice(value)
    if (price !== null && price < (currency === 'KRW' ? 200000 : 20000) && (!uncertain || price > 0)) return { price, currency, uncertain }
  }
  const labels = ['实付(?:金额)?|实际支付', '应付|合计|总价|支付金额|付款金额|(?<!优惠)金额', '票 *价|Price']
  for (const label of labels) {
    const prices = [...text.matchAll(new RegExp(`(?:${label})${separator}${amount}`, 'gi'))]
    const m = prices[0]
    if (!m) continue
    if (prices.some(p => /(?:服务费|服务費|手续费)[^\d\n]*$/.test(text.slice(0, p.index).slice(-16))
      || parsePrice(p[2]) !== parsePrice(m[2]) || currencyOf(p[1]) !== currencyOf(m[1]))) return
    return fare(m[2], m[1], false)
  }

  const fees = new RegExp(`(?:服务费|服务費|手续费|优惠(?:券|金额)?|立减|抵扣|平台券)${separator}${amount} *元?`, 'gi')
  const fares = text.replace(fees, '')
  for (const m of fares.matchAll(new RegExp(`(${symbol}) *(${number})|(${number}) *元`, 'gi'))) {
    const result = fare(m[2] || m[3], m[1], true)
    if (result) return result
  }
  const bare = /排 *\d{1,3} *[座号] +(\d{1,4}\.\d\d)(?:\s|$)/.exec(fares)
  if (bare) return fare(bare[1], '', true)
}

function readCinema(blocks: string[]) {
  let chinese = '', english = '', branch = ''
  for (const block of blocks) {
    const line = block.trim().replace(/^(?:影院名称|电影院|影院|影城|地址|地点)(?: *[:：] *| +)/, '')
    if (/^[A-Z][A-Z0-9 .&'-]+ CINEMAS?(?: [\p{Script=Han}A-Z0-9 ]+)?$/iu.test(line)) {
      if (line.length > english.length) english = line
      continue
    }
    let s = line.replace(/\s/g, '').replace(/店》$/, '店）').replace(/(影城|影院|戏院|戲院)([^（）]{2,25}店）)/, '$1（$2')
    if (/^[A-Z0-9]/i.test(s)) {
      const rest = s.slice(1)
      const keyword = cinemaChainKeyword(rest)
      if (keyword && rest.startsWith(keyword)) s = rest
    }
    if (/^(?:影厅|片名|影片|特效厅|\d*号?(?:杜比|球幕|飞行)影院)/.test(s)) continue
    const suffix = /（[^）]{1,24}店）$/.exec(s)
    if (suffix && cinemaChainKeyword(s)) branch = cinemaChain(s) + suffix[0]
    const venue = /^[\p{Script=Han}A-Za-z0-9·&+]{1,30}?(?:影城|电影院|影院|戏院|戲院|电影城|電影城|电影中心|電影中心|电影资料馆)(?:（[^）]{1,25}）|[-·]?[\p{Script=Han}A-Za-z0-9]{2,24}店)?/u.exec(s)?.[0]
    if (venue && !/\d+月\d+日|(?:\d+|[a-zA-Z])排\d+[座号]|(?:杜比|球幕|飞行)影院$/.test(venue) && venue.length > chinese.length) chinese = venue
  }
  return { cinema: chinese || english || branch, uncertain: !chinese && !english && !!branch }
}

function readHall(text: string) {
  const label = /(?<![号\d])(?:影 *厅(?:名称)?|放映厅|厅号)(?!服务) *[:：]? *(?:座位 *)?(?:\n *)?/.source
  const name = /(?:\d{1,2} *号 *)?(?:CINITY *LED|IMAX *激光|激光 *IMAX|[A-Za-z0-9\p{Script=Han}+·]{1,14}?) *厅/u.source
  const house = /House *\d{1,2}/.source
  const auditorium = /(?:杜比|球幕|飞行)影院/.source
  const halls = text.replace(/(\d+) *号 *厅/g, '$1号厅').replace(/(\d+) +号 */g, '$1号')
  const named = new RegExp(`${label}(?!影厅|放映厅|特效厅)(${name}|${house}|(?:\\d{1,2}号)?${auditorium})`, 'iu').exec(halls)
  if (named) return named[1]
  let fallback = ''
  for (const [hall] of halls.matchAll(new RegExp(`${house}|${name}|\\d{1,2}号${auditorium}`, 'giu'))) {
    if (/影城|电影城|电影中心|戏院|戲院|服务费|检票|候场|大厅|^(?:影|放映|特效) *厅$/.test(hall)) continue
    if (/^(?:\d{1,2} *(?:号|厅)|House)/i.test(hall)) return hall
    fallback ||= hall
  }
  return fallback
}

function formatAndSpecial(text: string) {
  const has3D = /(?<![0-9])3D(?![A-Za-z0-9])/i.test(text)
  const dim = has3D ? '3D' : '2D'
  let format = dim
  let special: string | null = null
  if (/杜比影院|杜比视界/.test(text)) {
    // 「杜比影院」是旧标注，格式统一记为新标注「杜比视界」
    format = `杜比视界 ${dim}`
    special = /杜比影院/.test(text) ? '杜比影院' : '杜比视界·全景声厅'
  } else if (/CINITY\s*LED/i.test(text)) {
    format = `CINITY LED ${dim}`
    special = 'CINITY LED'
  } else if (/CINITY/i.test(text)) {
    format = `CINITY ${dim}`
    special = 'CINITY'
  } else if (/中国巨幕|CGS/i.test(text)) {
    format = `中国巨幕 CGS ${dim}`
    special = '中国巨幕 CGS'
  } else if (/MX4D/i.test(text)) {
    format = `MX4D ${dim}`
    special = 'MX4D'
  } else if (/4DX/i.test(text)) {
    format = `4DX ${dim}`
    special = '4DX'
  } else if (/LUXE/i.test(text)) {
    format = dim // LUXE 无特殊拷贝格式，仅作特效厅标注
    special = 'LUXE 巨幕'
  } else if (/ScreenX/i.test(text)) {
    format = 'ScreenX'
    special = 'ScreenX'
  } else if (/Onyx/i.test(text)) {
    format = dim
    special = 'Onyx LED'
  } else if (/IMAX/i.test(text)) {
    if (/胶片|15\/70|70\s*mm/i.test(text)) {
      format = 'IMAX 70mm 胶片'
      special = 'IMAX GT 胶片'
    } else if (/球幕|OMNIMAX|Dome/i.test(text)) {
      format = `IMAX ${dim}`
      special = 'IMAX 球幕'
    } else {
      format = `IMAX ${dim}`
      const model = /IMAX *(Xenon|COLA|XT|GT)\b/i.exec(text)?.[1]
      if (model) special = 'IMAX ' + (model.toLowerCase() === 'xenon' ? 'Xenon' : model.toUpperCase())
      else if (/IMAX(?:厅)? *（?(?:激数?光|Laser)|(?:激光|Laser) *IMAX/i.test(text)) special = 'IMAX 激光'
    }
  } else if (/杜比全景声|全景声|Dolby\s*Atmos/i.test(text)) {
    format = dim
    special = '杜比全景声厅'
  } else if (/球幕|Dome/i.test(text)) {
    format = `球幕 ${dim}`
    special = '球幕影院'
  } else if (/天象/.test(text)) {
    format = dim
    special = '天象厅'
  } else if (/飞行影院/.test(text)) {
    format = dim
    special = '飞行影院'
  } else if (/环幕|弧幕|穹幕/.test(text)) {
    format = dim
    special = '360° 环幕'
  } else if (/70\s*mm/i.test(text)) {
    format = '70mm 胶片'
  } else if (/35\s*mm/i.test(text)) {
    format = '35mm 胶片'
  } else if (/16\s*mm/i.test(text)) {
    format = '16mm 胶片'
  }

  return { format, special }
}

const APP_NOISE = /淘票票|猫眼|取票|订单|票根|二维码|验票|购票|影评|想看|看过|小程序|凭此|检票|入场|副券|售票|票价|服务费|爆米花|旗舰店|团体票|饰 /

function guessTitle(lines: OcrLine[]) {
  if (!lines.length) return ''
  const minY = Math.min(...lines.map(l => l.bbox.y0))
  const maxY = Math.max(...lines.map(l => l.bbox.y1))
  const median = lines.map(height).sort((a, b) => a - b)[Math.floor(lines.length / 2)] || 1
  let followsLabel = false, annotated = ''
  let best: { text: string; score: number } | undefined
  for (const line of lines) {
    const raw = line.text.trim().replace(/^[|丨]+ */, '').replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, '$1')
    const value = raw.replace(/^(?:(?:片名|影片名称|电影名称) *[:：]? *|Movie *[:：] *)/i, '')
    const labelled = raw !== value || followsLabel
    followsLabel = !value
    const t = value.replace(/^(?:杜比视界|IMAX|CINITY)? *[23]D *[-—] */i, '')
      .replace(/ *（ *(?:国语|粤语|英语|原声|配音|[23]D|数字|IMAX|杜比|CINITY|4DX|中国巨幕|[.。…]+$).*/i, '').trim()
    if (labelled && t && t.length <= 60 && !/^(?:日期|影院|影厅|座位|时间|House:|Seat:)/i.test(t)) return t
    if (t.length < 2 || t.length > 30 || APP_NOISE.test(t) || !/[\p{Script=Han}A-Za-z]/u.test(t)) continue
    if (/^(?:国语|粤语|英语|原声|配音|普通话|[23]D)(?:\s|）|$)/i.test(t)) continue
    if (/影城|影院|电影城|电影中心|戏院|戲院|厅|排|座|¥|\d{4}\s*[年.\-/]|CINEMAS?$|^(?:IMAX|CINITY|House|Seat|Date|Time)\b/i.test(t)) continue
    if (t !== value) annotated ||= t
    if (line.bbox.y0 > (minY + maxY) / 2 || height(line) < median * 1.1) continue
    const score = height(line) - (line.bbox.y0 - minY) * 0.02
    if (!best || score > best.score) best = { text: t, score }
  }
  return annotated || best?.text || ''
}

function cleanLine(text: string) {
  return text.replace(/[(〈]/g, '（').replace(/\)/g, '）').replace(/[ \t]+/g, ' ')
    .replace(/杜?社比(?=影院|视界|全景声)/g, '杜比').replace(/\bHouse *(\d{1,2})\b/gi, 'House $1')
    .replaceAll('￥', '¥').replaceAll('，', ',').replace(/[０-９]/g, s => s.normalize('NFKC'))
}

function readSeats(text: string) {
  const seats = new Set<string>()
  for (const m of text.matchAll(/(?<!\d)(\d{1,2}|[A-Za-z]) *排 *(\d{1,3}) *[座号]/g)) {
    seats.add(`${m[1].toUpperCase()}排${m[2]}座`)
  }
  if (!seats.size) {
    for (const m of text.matchAll(/(?:座位|座号|Seats?) *[:：]?\s*([A-Z]-?\d{1,2}(?: +[A-Z]-?\d{1,2})*)/gi)) {
      for (const s of m[1].toUpperCase().replaceAll('-', '').split(' ')) seats.add(s)
    }
  }
  return [...seats].join(' ')
}

/** 纠偏后的行框决定票面布局。原图只补独立字段，不能把错读的日期或费用拼进主票。 */
export function supplementAligned(aligned: TicketRead, original: string, today = new Date()): TicketRead {
  const result = { ...aligned }
  const text = cleanLine(original)
  const uncertain = new Set(result.uncertain)
  if (!result.seat) result.seat = readSeats(text)
  if (!result.hall) result.hall = readHall(text)
  if (!result.date) {
    const when = screeningDate(text, [], today)
    if (when) result.date = when.date
    if (when?.uncertain) uncertain.add('date')
  }
  const venue = readCinema(text.split('\n')).cinema
  const name = result.cinema
  const english = /\bHouse *[:：]/i.test(text) && /\bSeat *[:：]/i.test(text)
  if (name && name.length === venue.length && /(?:店）?| CINEMAS?)$/i.test(venue) && cinemaChainKeyword(venue) &&
      (english || !cinemaChainKeyword(name)) && [...venue].filter((c, i) => name[i] !== c).length === 1) {
    result.cinema = venue
    uncertain.delete('cinema')
  }
  result.uncertain = [...uncertain]
  return result
}

export function parseTicketText(fullText: string, lines: OcrLine[], knownRegions: string[] = [], today = new Date()): TicketRead {
  const text = cleanLine(fullText)
  const blocks = lines.map(l => ({ ...l, text: cleanLine(l.text) }))
  const when = screeningDate(text, blocks, today)
  const venue = readCinema(blocks.length ? blocks.map(b => b.text) : text.split('\n'))
  const fare = readPrice(text)
  const screening = text.replace(/IMAX *(?:影城|电影院|影院)/gi, '')
  const { format, special } = formatAndSpecial(screening)
  const title = guessTitle(blocks)
  const notes = ['点映', '路演', '观影团', '国语', '粤语', '配音', '首映', '零点场', '包场'].filter(s => text.includes(s))
  const region = knownRegions.filter(s => s.length >= 2 && text.includes(s)).sort((a, b) => b.length - a.length)[0]
  const uncertain: (keyof MovieDraft)[] = []
  if (title) uncertain.push('title')
  if (when?.uncertain) uncertain.push('date')
  if (venue.uncertain) uncertain.push('cinema')
  if (fare?.uncertain) uncertain.push('price')
  if (format === '2D' && !/(?<![0-9])2D(?![A-Za-z0-9])/i.test(screening)) uncertain.push('format')
  return {
    title, date: when?.date ?? '', format, special, region: region ?? '',
    cinema: venue.cinema, hall: readHall(text), seat: readSeats(text),
    price: fare?.price ?? null, currency: fare?.currency ?? 'CNY',
    note: notes.join(' ') || null, uncertain,
  }
}
