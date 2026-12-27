import { cinemaBranch, cinemaChain, foldSearch, likelyBranch, nameSkeleton } from './brands'
import type { Place } from './viewingMap'

function regionText(s: string) {
  return foldSearch(s).replace(/\s/g, '')
}

const aliases = [
  ['香港', 'Hong Kong', '中国香港', '中國香港', '香港特别行政区', '香港特別行政區'], ['澳门', '澳門', 'Macau', 'Macao', '澳门特别行政区', '澳門特別行政區'],
  ['台北', '臺北', 'Taipei'], ['新北', 'New Taipei'],
  ['桃园', '桃園', 'Taoyuan'], ['台中', '臺中', 'Taichung'],
  ['台南', '臺南', 'Tainan'], ['高雄', 'Kaohsiung'],
  ['新竹', 'Hsinchu'], ['花莲', '花蓮', 'Hualien'],
  ['东京', '東京', '东京都', '東京都', 'Tokyo'], ['大阪', 'Osaka'],
  ['京都', 'Kyoto'], ['横滨', '橫濱', 'Yokohama'],
  ['名古屋', 'Nagoya'], ['札幌', 'Sapporo'],
  ['福冈', '福岡', 'Fukuoka'], ['首尔', '首爾', '서울', 'Seoul'],
  ['釜山', 'Busan'], ['新加坡', 'Singapore'],
  ['曼谷', 'Bangkok'], ['清迈', '清邁', 'Chiang Mai'],
  ['吉隆坡', 'Kuala Lumpur'], ['槟城', '檳城', 'Penang'],
  ['悉尼', '雪梨', 'Sydney'], ['墨尔本', '墨爾本', 'Melbourne'],
  ['布里斯班', 'Brisbane'], ['奥克兰', '奧克蘭', 'Auckland'],
  ['伦敦', '倫敦', 'London'], ['巴黎', 'Paris'],
  ['柏林', 'Berlin'], ['罗马', '羅馬', 'Rome'],
  ['马德里', '馬德里', 'Madrid'], ['巴塞罗那', '巴塞隆納', 'Barcelona'],
  ['纽约', '紐約', 'New York', 'New York City'], ['洛杉矶', '洛杉磯', 'Los Angeles'],
  ['旧金山', '舊金山', '三藩市', 'San Francisco'], ['芝加哥', 'Chicago'],
  ['西雅图', '西雅圖', 'Seattle'], ['波士顿', '波士頓', 'Boston'],
  ['华盛顿', '華盛頓', 'Washington'], ['温哥华', '溫哥華', 'Vancouver'],
  ['多伦多', '多倫多', 'Toronto'], ['蒙特利尔', '蒙特婁', 'Montreal'],
  ['迪拜', '杜拜', 'Dubai'], ['北京', 'Beijing'],
  ['上海', 'Shanghai'], ['广州', '廣州', 'Guangzhou', 'Canton'],
  ['深圳', 'Shenzhen'], ['成都', 'Chengdu'],
  ['杭州', 'Hangzhou'], ['南京', 'Nanjing'],
  ['武汉', '武漢', 'Wuhan'], ['西安', 'Xi\'an', 'Xian'],
  ['重庆', '重慶', 'Chongqing'], ['天津', 'Tianjin'],
  ['苏州', '蘇州', 'Suzhou'], ['厦门', '廈門', 'Xiamen'],
  ['青岛', '青島', 'Qingdao'], ['大连', '大連', 'Dalian'],
  ['长沙', '長沙', 'Changsha'], ['昆明', 'Kunming'],
  ['哈尔滨', '哈爾濱', 'Harbin'], ['沈阳', '瀋陽', 'Shenyang'],
  ['郑州', '鄭州', 'Zhengzhou'], ['济南', '濟南', 'Jinan'],
  ['合肥', 'Hefei'], ['福州', 'Fuzhou'],
  ['海口', 'Haikou'], ['三亚', '三亞', 'Sanya'],
  ['贵阳', '貴陽', 'Guiyang'], ['南宁', '南寧', 'Nanning'],
  ['南昌', 'Nanchang'], ['宁波', '寧波', 'Ningbo'],
  ['无锡', '無錫', 'Wuxi'], ['佛山', 'Foshan'],
  ['珠海', 'Zhuhai'], ['东莞', '東莞', 'Dongguan'],
  ['中山', 'Zhongshan'], ['惠州', 'Huizhou'],
  ['泉州', 'Quanzhou'], ['温州', '溫州', 'Wenzhou'],
  ['常州', 'Changzhou'], ['徐州', 'Xuzhou'],
  ['烟台', '煙台', '煙臺', 'Yantai'], ['洛阳', '洛陽', 'Luoyang'],
  ['太原', 'Taiyuan'], ['石家庄', '石家莊', 'Shijiazhuang'],
  ['长春', '長春', 'Changchun'], ['兰州', '蘭州', 'Lanzhou'],
  ['乌鲁木齐', '烏魯木齊', 'Urumqi'],
].map(names => names.map(regionText))

export function regionAliases(city: string) {
  const key = regionText(city.trim().replace(/(?:特别行政区|特別行政區|市)$/, ''))
  if (!key) return []
  const exact = aliases.find(names => names.includes(key))
  if (exact) return exact
  // 「New Taipei City」取最长匹配，避免落到 Taipei。
  let best: string[] | undefined, length = 0
  for (const names of aliases) {
    for (const name of names) {
      if (name.length > length && key.includes(name)) { best = names; length = name.length }
    }
  }
  return best ?? (key.length >= 2 ? aliases.find(names => names.some(s => s.includes(key))) : undefined) ?? [key]
}

function namesCity(address: string, names: string[]) {
  return !names.length || names.some(name => {
    if (!address.includes(name)) return false
    let rest = address
    for (const group of aliases) {
      if (group === names) continue
      for (const longer of group) {
        if (longer.length > name.length && longer.includes(name)) rest = rest.replaceAll(longer, ' ')
      }
    }
    return rest.includes(name)
  })
}

/** 同城先选唯一同名，再选唯一分店。地址没标城市时，只接受无异地信息的唯一同名结果。 */
export function matchCinemaLocation(city: string, cinema: string, candidates: Place[]) {
  const names = regionAliases(city)
  const local = candidates.filter(c => namesCity(regionText(c.address), names))
  const key = nameSkeleton(cinema)
  const exact = (local.length ? local : candidates).filter(c => nameSkeleton(c.name) === key)
  if (!local.length) {
    if (exact.length !== 1) return
    const address = regionText(exact[0].address)
    if (/省|市|自治区|自治州|地区|特别行政区|特別行政區/.test(address) ||
      aliases.some(group => group !== names && group.some(n => address.includes(n)))) return
    return exact[0]
  }
  if (exact.length) return exact.length === 1 ? exact[0] : undefined
  const chain = cinemaChain(cinema), branch = cinemaBranch(cinema)
  const likely = local.filter(c => cinemaChain(c.name) === chain && likelyBranch(branch, cinemaBranch(c.name)))
  if (likely.length === 1) return likely[0]
}
