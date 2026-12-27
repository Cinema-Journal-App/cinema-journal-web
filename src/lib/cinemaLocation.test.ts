import { describe, expect, it } from 'vitest'
import { matchCinemaLocation, regionAliases } from './cinemaLocation'

const name = '万达影城（华南MALL店）'
const exact = { name: '万达影城(华南MALL店)', address: '东莞市万江街道', latitude: 23, longitude: 113 }
const branch = { ...exact, name: '万达影城（东莞华南MALL店）' }

describe('影院自动定位', () => {
  it('同城有效候选中先取唯一同名，没有同名再按院线和分店匹配', () => {
    expect(matchCinemaLocation('东莞', name, [branch, exact])).toBe(exact)
    expect(matchCinemaLocation('东莞', name, [branch])).toBe(branch)
    expect(matchCinemaLocation('东莞', name, [exact, { ...exact, longitude: 114 }])).toBeUndefined()
    expect(matchCinemaLocation('广州', name, [exact])).toBeUndefined()
    expect(matchCinemaLocation('东莞', '万达影城（长安店）', [exact])).toBeUndefined()
  })

  it('地址未写城市时只接受唯一同名，英文与繁体地名互认', () => {
    const hk = { ...exact, name: '百老汇电影中心', address: 'Tuen Mun, Hong Kong' }
    const unknown = { ...hk, address: 'Tuen Mun, New Territories' }
    const other = { ...hk, address: 'Guangzhou, China' }
    expect(matchCinemaLocation('香港特别行政区', hk.name, [other, hk])).toBe(hk)
    expect(matchCinemaLocation('香港', hk.name, [unknown])).toBe(unknown)
    expect(matchCinemaLocation('香港', hk.name, [other])).toBeUndefined()
    expect(matchCinemaLocation('香港', hk.name, [unknown, { ...unknown, address: 'Kowloon' }])).toBeUndefined()
    expect(regionAliases('New Taipei City')).toContain('新北')
    expect(regionAliases('臺北市')).toContain('taipei')
    expect(matchCinemaLocation('京都', name, [{ ...exact, address: '東京都新宿区' }])).toBeUndefined()
    expect(matchCinemaLocation('东京', name, [{ ...exact, address: 'Shinjuku, Tokyo' }])).toBeDefined()
  })
})
