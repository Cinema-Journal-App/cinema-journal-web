import { brandColor, formatCategory, isUnknownCinema, normalizeDate, type MovieRecord } from '@/types/movie'

const chains: Record<string, string> = {
  万达: 'wanda', 万象: 'mixc', CGV: 'cgv', 卢米埃: 'lumiere', 博纳: 'bona', 幸福蓝海: 'omnijoi',
  沃美: 'wome', 寰映: 'huanying', 上影: 'sfc', 横店: 'hengdian', 中影: 'chinafilm', 英皇: 'emperor',
  UME: 'ume', 金逸: 'jinyi', 大地: 'dadi', 耀莱成龙: 'yaolai', 星轶: 'xingyi', 保利: 'poly',
  百老汇: 'broadway', 嘉禾: 'goldenharvest', MCL: 'mcl', 星美: 'stellar', 太平洋: 'pacific',
  喜满客: 'ximanke', 宝能: 'baoneng', 新天地: 'xintiandi', 百丽宫: 'palace',
  'Cinema City': 'cinemacity', AMC: 'amc', Cinemark: 'cinemark',
}

const keywords = [
  ...Object.keys(chains), '奥斯卡', '华夏', '苏宁', '文投', '海岸', '银兴', '嘉华', '飞扬', 'SFC', '耀莱',
]
const svg = new Set([
  'chain-amc', 'chain-cgv', 'chain-emperor', 'chain-goldenharvest', 'chain-cinemark',
  'format-imax', 'format-4dx', 'format-screenx', 'format-dolby-cinema', 'format-dolby-cinema-legacy',
  'format-dolby-vision', 'format-dolby-atmos',
])

export function logoUrl(name: string) {
  return `${import.meta.env.BASE_URL}logos/${name}.${svg.has(name) ? 'svg' : 'png'}`
}

export function comparableName(s: string) {
  return s.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\u2060\ufeff]/g, '')
}

export function foldSearch(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

export function nameSkeleton(s: string) {
  return comparableName(s).replace(/[\p{P}\p{S}]/gu, '')
}

const generic = /国际影城|电影城堡|电影中心|电影城|电影院|大戏院|大戲院|影城|影院|戏院|戲院|影都|国际|國際|艺术|藝術|imax|cinity|dolby|杜比|激光|巨幕|全景声|led|4dx|screenx|cgs|旗舰|店|厅/gi

export function cinemaChainKeyword(name: string) {
  const head = name.normalize('NFKC').split('(')[0].toLowerCase()
  return keywords.find(k => head.includes(k.toLowerCase()))
}

export function cinemaChain(name: string) {
  if (isUnknownCinema(name)) return ''
  const head = name.normalize('NFKC').split('(')[0].trim()
  const keyword = cinemaChainKeyword(head)
  if (keyword === 'SFC') return '上影'
  if (keyword === '耀莱') return '耀莱成龙'
  return keyword || head.replace(generic, '').trim() || head
}

export function cinemaCore(name: string) {
  return nameSkeleton(comparableName(name).replace(generic, ''))
}

export function cinemaBranch(name: string) {
  const word = cinemaChainKeyword(name)
  const core = cinemaCore(name)
  return word ? core.replaceAll(nameSkeleton(word), '') : core
}

export function likelyBranch(a: string, b: string) {
  return a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a)) &&
    Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.6
}

export function chainLogo(cinema: string, date = '') {
  const slug = chains[cinemaChain(cinema)]
  if (!slug) return
  if (slug === 'wanda' && (!date || normalizeDate(date.replaceAll('-', '.')) >= '2026.04.20')) return 'chain-wanda-rtime'
  return 'chain-' + slug
}

// 长词优先，组合标不能再拆成两个独立标识。
const screens = [
  ['dolby-vision-atmos', /(?:杜比视界|(?:dolby\s+)?vision)\s*(?:[·•/+]|and)?\s*(?:杜比|dolby\s+)?(?:全景声|atmos)/i],
  ['dolby-cinema', /杜比影院|dolby cinema/i], ['cinity', /cinity/i], ['cled', /cled/i],
  ['imax', /imax/i], ['cgs', /中国巨幕|cgs/i], ['onyx', /onyx/i], ['mx4d', /mx4d/i],
  ['4dx', /4dx/i], ['screenx', /screenx/i], ['luxe', /luxe\s*(?:巨幕)?/i],
  ['dolby-vision', /杜比视界|dolby vision/i],
] as const
const sounds = [
  ['dolby-atmos', /(?:杜比)?全景声|(?:dolby )?atmos/i], ['dtsx', /dts[:-]?x/i],
] as const
type Brand = typeof screens[number][0] | typeof sounds[number][0]
const words = new RegExp([...screens, ...sounds].map(([, pattern]) => pattern.source).join('|') + '|[23]d|影?厅', 'gi')
const dolby: Partial<Record<Brand, string>> = {
  'dolby-cinema': '杜比影院', 'dolby-vision': '杜比视界', 'dolby-vision-atmos': '杜比视界+全景声',
}
const dolbyName = (brand?: Brand) => brand && dolby[brand]
const includesAtmos = (brand?: Brand) => brand === 'dolby-cinema' || brand === 'dolby-vision-atmos'

function parseMark(value: string, hall = false) {
  const text = value.normalize('NFKC')
  const screen = screens.find(([, pattern]) => pattern.test(text))?.[0]
  const audio = sounds.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
  let brand: Brand | undefined = screen
  if (hall) {
    if (screen === 'dolby-vision' && audio.includes('dolby-atmos')) brand = 'dolby-vision-atmos'
    else if (!screen) brand = audio[0]
  }
  const dimension = /3d/i.test(text) ? '3D' : /2d/i.test(text) ? '2D' : ''
  const extra = text.replace(words, ' ').replace(/(?:[\s·•,、+|()]|\/(?!70\b))+/g, ' ').trim()
  return { brand, audio, dimension, extra }
}

function imaxVariant(variant: string) {
  switch (variant.toLowerCase()) {
    case 'xenon': return '氙灯'
    case 'cola': case 'commercial laser': return '商业激光'
    case 'xt': return 'XT 激光'
    case 'gt': return 'GT 激光'
    case 'laser': return '激光'
    case 'gt 胶片': case 'gt film': case 'gt 70mm': case 'gt 15/70': case '15/70': return 'GT 胶片'
    case '70mm': return '70mm 胶片'
    case 'film': return '胶片'
    case 'omnimax': case 'dome': return '球幕'
    default: return variant
  }
}

type Source = Partial<Pick<MovieRecord, 'format' | 'date' | 'special'>>
interface Mark { logo?: string; text: string; color: string }

/** 同时展示时合并同族主标，单独传制式或特效厅时显示该栏的完整内容。 */
export function formatMarks({ format = '', special, date = '' }: Source, compact = false): Mark[] {
  const film = parseMark(format)
  const hall = special?.trim() ? parseMark(special, true) : undefined
  const merged = hall && (film.brand && hall.brand
    ? film.brand === hall.brand || !!(dolbyName(film.brand) && dolbyName(hall.brand))
    : !film.brand && !hall.brand && !!film.extra && hall.extra.toLowerCase().includes(film.extra.toLowerCase()))
  const legacy = date && normalizeDate(date.replaceAll('-', '.')) < '2019.11.15'
  const marks: Mark[] = []
  function add(brand: Brand | undefined, text: string) {
    if (!brand && !text) return
    let category = formatCategory({ format: [brand?.toUpperCase(), text].join(' '), special: null })
    let logo = brand && 'format-' + brand
    if (brand === 'imax') {
      if (compact && (category === 'IMAX 激光' || category === 'IMAX 氙灯')) {
        category = 'IMAX 氙灯'
        text = ''
      }
    } else if (brand === 'cinity' || brand === 'cled') {
      category = 'CINITY'
      if (brand === 'cinity' && /LED/i.test(text)) {
        logo = 'format-cinity-led'
        text = text.replace(/LED/i, '').trim()
      }
    } else if (brand?.startsWith('dolby-')) {
      category = '杜比视界'
      if (legacy && brand !== 'dolby-vision-atmos') logo += '-legacy'
    } else if (category === '其他') {
      category = ''
    }
    marks.push({ logo, text, color: brandColor(category) })
  }
  function addHall(h: ReturnType<typeof parseMark>) {
    let variant = h.brand === 'imax' ? imaxVariant(h.extra) : h.extra
    if (merged && h.brand === 'cinity' && /LED/i.test(film.extra) && !/LED/i.test(variant)) variant += ' LED'
    add(h.brand, variant)
  }
  if (merged) addHall(hall)
  else if (film.brand) add(film.brand, film.extra)
  else if (film.extra) add(undefined, [film.dimension, film.extra].filter(Boolean).join(' · '))
  if (film.dimension && (merged || film.brand || !film.extra)) add(undefined, film.dimension)
  for (const sound of film.audio) {
    if (sound === hall?.brand) continue
    if (sound === 'dolby-atmos' && (includesAtmos(film.brand) || (merged && includesAtmos(hall.brand)))) continue
    add(sound, '')
  }
  if (hall && !merged) addHall(hall)
  return marks
}

/** 海报墙按拷贝显示简称，普通拷贝放在杜比影院时保留原来的 2D / 3D。 */
export function posterFormat(record: Pick<MovieRecord, 'format' | 'special'>) {
  const category = formatCategory({ format: record.format.normalize('NFKC'), special: record.special?.normalize('NFKC') ?? null })
  const film = parseMark(record.format)
  const hall = record.special ? parseMark(record.special, true) : undefined
  const vision = dolbyName(film.brand)
  const cinema = dolbyName(hall?.brand)
  const atmos = film.audio.includes('dolby-atmos')
  let name = category
  if (vision) name = cinema || vision
  else if (cinema) name = atmos ? '杜比全景声' : film.dimension || cinema
  else if (category === 'CINITY' && (/led/i.test(film.extra) || (hall && /led/i.test(hall.extra)))) name = 'CINITY LED'
  else if (category === '中国巨幕') name = '巨幕'
  else if (category === 'LUXE 巨幕') name = 'LUXE'
  else if (category === 'Onyx LED') name = 'Onyx'
  else if (category === '普通 2D' || category === '普通 3D' || category === '其他') {
    name = atmos || (hall && hall.brand === 'dolby-atmos') ? '杜比全景声' : film.dimension
  }
  return { name, color: brandColor(name.startsWith('杜比') ? '杜比视界' : category) }
}

/** 六字以内的汉字、数字片名在文字海报中竖排。 */
export function posterLettering(title: string) {
  const compact = title.replace(/\s/g, '')
  const vertical = /^[\u3400-\u4dbf\u4e00-\u9fff\p{N}]{1,6}$/u.test(compact)
  return vertical ? { text: [...compact].join('\n'), size: Math.min(19, 96 / [...compact].length) }
    : { text: title, size: 13 }
}
