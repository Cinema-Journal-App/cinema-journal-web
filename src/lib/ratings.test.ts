import { afterEach, expect, it, vi } from 'vitest'
import { omdbRatings } from './ratings'

afterEach(() => vi.unstubAllGlobals())

it('评分列表只有烂番茄时，从独立字段补全 IMDb 和 Metacritic', async () => {
  vi.stubGlobal('fetch', async () => Response.json({
    imdbRating: '8.2', imdbVotes: '138,000', Metascore: '79',
    Ratings: [{ Source: 'Rotten Tomatoes', Value: '94%' }],
  }))
  expect(await omdbRatings('test', 'tt12345', new AbortController().signal))
    .toEqual({ ratings: ['IMDb 8.2/10', '烂番茄 94%', 'Metacritic 79/100'], imdbVotes: 138000 })
})

it('同时返回两种格式时每个来源只展示一次，跳过缺失值', async () => {
  vi.stubGlobal('fetch', async () => Response.json({
    imdbRating: '8.2', Metascore: 'N/A',
    Ratings: [
      { Source: 'Internet Movie Database', Value: '8.2/10' },
      { Source: 'Rotten Tomatoes', Value: 'N/A' },
      { Source: 'Metacritic', Value: '79/100' },
    ],
  }))
  expect((await omdbRatings('test', 'tt12345', new AbortController().signal)).ratings).toEqual(['IMDb 8.2/10', 'Metacritic 79/100'])
})
