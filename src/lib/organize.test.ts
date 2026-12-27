import { describe, expect, it } from 'vitest'
import { filmHistory } from './library'
import { applyChange, cinemaSuggestions, previewChange, relocatedPoster } from './organize'
import { titleSuggestions } from './titleSuggestions'
import { sanitizeRecord, type Snapshot } from './records'
import { cinemaKey, cinemaSites } from './viewingMap'

const cinema = '万达影城（CBD店）'
const alias = '万达影城(CBD店)'
const record = (id: string, name = cinema, region = '北京', title = '沙丘3') =>
  sanitizeRecord({ id, cinema: name, region, title, date: '2026.01.01', updatedAt: 1 })!
const records = [record('a'), record('b'), record('c', alias), record('d', cinema, '广州')]
const old = cinemaKey('北京', alias)
const target = cinemaKey('北京', cinema)
const location = { latitude: 39.9, longitude: 116.4, name: 'CBD', address: '朝阳区' }
const db: Snapshot = {
  schema: 5, records, cinemaCorrections: { [old]: { updatedAt: 1, location } },
  tombstones: [{ id: 'x', deletedAt: 2 }], apiKeys: { tmdb: { value: 'test', updatedAt: 3 } },
}

describe('影院整理', () => {
  it('同名异地单独计算，合并建议按城市分组，优先保留常去的写法', () => {
    const sites = cinemaSites([...records, record('missing', '?')])
    expect(sites).toHaveLength(3)
    const suggestions = cinemaSuggestions(sites)
    expect(suggestions).toHaveLength(1)
    expect(suggestions[0]).toMatchObject({ target: cinema, city: '北京', names: [cinema, alias] })
    expect(cinemaSuggestions(cinemaSites([...records].reverse()))[0].id).toBe(suggestions[0].id)
  })

  it('只改预览中过去的场次，原位置随店名迁移并保留旧位置的删除时间', () => {
    const change = { ids: ['a', 'b', 'c'], patch: { cinema, region: '北京' } }
    expect(previewChange(records, change)).toEqual({ affected: [records[2]], kept: records.slice(0, 2) })
    const result = applyChange(db, change, 10)
    expect(result.records.find(r => r.id === 'c')).toMatchObject({ cinema, updatedAt: 10 })
    expect(result.records.filter(r => r.id !== 'c')).toEqual(records.filter(r => r.id !== 'c'))
    expect(result).toMatchObject({ schema: 5, apiKeys: db.apiKeys, tombstones: db.tombstones })
    expect(result.cinemaCorrections).toEqual({ [old]: { updatedAt: 10 }, [target]: { updatedAt: 10, location } })
  })

  it('目标已有位置时保留目标，只迁走一部分场次时不动原位置', () => {
    const saved = { location: { ...location, name: '已校正' }, updatedAt: 5 }
    const both = { ...db, cinemaCorrections: { ...db.cinemaCorrections, [target]: saved } }
    const merged = applyChange(both, { ids: ['c'], patch: { cinema, region: '北京' } }, 20)
    expect(merged.cinemaCorrections).toEqual({ [target]: saved, [old]: { updatedAt: 20 } })
    const split = applyChange(both, { ids: ['a'], patch: { region: '天津' } }, 30)
    expect(split.cinemaCorrections).toEqual(both.cinemaCorrections)
    expect(split.records.filter(r => r.region === '天津').map(r => r.id)).toEqual(['a'])
  })
})

describe('片名纠错', () => {
  it('繁简同名不提示错配，拼音只差一个字母时优先核对片名，续集单列', () => {
    const titles = ['奧德賽', '碟中碟8：最终清算', '当哒当：斜视', '海风2', '海风3']
    const films = filmHistory(titles.map((name, i) => record('r' + i, cinema, '北京', name)))
    const entries = Object.fromEntries(['奥德赛', '碟中谍8：最终清算', '胆大党：邪视'].map((title, i) => [
      titles[i] + '|2026', { match: { id: i + 1, poster: null, year: 2026, title }, updatedAt: i === 2 ? 1 : 0 },
    ]))
    expect(titleSuggestions(films, entries)).toMatchObject([
      { id: '碟中谍8：最终清算\u001f碟中碟8：最终清算', typo: true, target: '碟中谍8：最终清算' },
      { typo: true, target: '胆大党：邪视' },
    ])
  })

  it('片库内有同音字时优先建议与海报相同的写法，繁简变体可以合并', () => {
    const titles = ['星海归图', '星海归途', '奧德賽', '奥德赛']
    const films = filmHistory(titles.map((name, i) => record('r' + i, cinema, '', name)))
    const entries = { '星海归途|2026': { match: { id: 3, title: '星海归途', poster: null, year: 2026 }, updatedAt: 0 } }
    expect(titleSuggestions(films, entries)).toMatchObject([
      { typo: true, target: '星海归途' }, { typo: false, names: ['奥德赛', '奧德賽'] },
    ])
  })

  const match = { id: 7, title: '沙丘3', year: 2026, poster: '/7.jpg' }
  const typo = record('typo', cinema, '北京', '沙丘 3')

  it('标点与空格写法可以归组，已手选的异名海报不提示重选', () => {
    expect(titleSuggestions(filmHistory([...records, typo]), {})).toMatchObject([{ names: ['沙丘3', '沙丘 3'], target: '沙丘3' }])
    const films = filmHistory([record('1', cinema, '北京', '星海归途')])
    const key = '星海归途|2026'
    expect(titleSuggestions(films, { [key]: { match, updatedAt: 0 } })).toMatchObject([{ match }])
    expect(titleSuggestions(films, { [key]: { match, updatedAt: 1 } })).toEqual([])
  })

  it('改名时可沿用原海报，保留目标片名手选的海报或文字封面', () => {
    const posters = { '沙丘 3|2026': match }
    expect(relocatedPoster([typo], '沙丘3', posters)).toEqual({ '沙丘3|2026': match })
    for (const existing of [null, { ...match, id: 9 }]) {
      expect(relocatedPoster([typo], '沙丘3', { ...posters, '沙丘3|2025': existing })).toBeUndefined()
    }
  })
})
