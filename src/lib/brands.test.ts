import { describe, expect, it } from 'vitest'
import { formatMarks, posterFormat, posterLettering } from './brands'

const summary = (format: string, special: string | null = null, date = '') =>
  formatMarks({ format, special, date }, true).map(m => [m.logo, m.text].filter(Boolean).join(' '))

it('文字海报按去空格后的片名排版，汉字和数字最多六字竖排', () => {
  expect(posterLettering('沙丘 2')).toEqual({ text: '沙\n丘\n2', size: 19 })
  expect(posterLettering('一二三四五六').size).toBe(16)
  for (const title of ['Dune 2', '一二三四五六七', '沙丘：下']) expect(posterLettering(title)).toEqual({ text: title, size: 13 })
})

describe('票面制式和特效厅', () => {
  it('杜比同族取厅标，详情分栏保留拷贝和影厅', () => {
    const format = '杜比视界 2D'
    const special = '杜比影院'
    expect(summary(format, special)).toEqual(['format-dolby-cinema', '2D'])
    expect(formatMarks({ format })).toMatchObject([{ logo: 'format-dolby-vision' }, { text: '2D' }])
    expect(formatMarks({ special })).toMatchObject([{ logo: 'format-dolby-cinema' }])
    expect(summary('杜比视界 3D/杜比全景声', special)).toEqual(['format-dolby-cinema', '3D'])
    expect(summary('杜比视界 3D', '杜比视界·全景声厅')).toEqual(['format-dolby-vision-atmos', '3D'])
    expect(summary('Dolby Cinema 2D/Dolby Atmos')).toEqual(['format-dolby-cinema', '2D'])
  })

  it('只按观影日期切换杜比横标，双行组合标保持不变', () => {
    expect(summary('杜比视界 3D', '杜比影院', '2019.11.14')).toEqual(['format-dolby-cinema-legacy', '3D'])
    expect(summary('杜比影院 3D', null, '2019.11.15')).toEqual(['format-dolby-cinema', '3D'])
    expect(summary('杜比视界 2D/Dolby Atmos', null, '2019-11-14')).toEqual(['format-dolby-vision-legacy', '2D', 'format-dolby-atmos-legacy'])
    expect(summary('2D', 'Dolby Vision + Atmos', '2018.06.01')).toEqual(['2D', 'format-dolby-vision-atmos'])
  })

  it('普通拷贝的维度排在厅标前，独立音效只保留一次', () => {
    expect(summary('2D')).toEqual(['2D'])
    expect(summary('3D', '4DX')).toEqual(['3D', 'format-4dx'])
    expect(summary('4DX 3D', '4DX')).toEqual(['format-4dx', '3D'])
    expect(summary('2D/杜比全景声', '杜比全景声厅')).toEqual(['2D', 'format-dolby-atmos'])
    expect(summary('2D/DTS:X', 'DTS-X厅')).toEqual(['2D', 'format-dtsx'])
    expect(summary('IMAX3D Dolby Atmos', 'IMAX GT')).toEqual(['format-imax', '3D', 'format-dolby-atmos'])
    expect(formatMarks({ format: 'IMAX 激光 3D 杜比全景声' })).toMatchObject([
      { logo: 'format-imax', text: '激光' }, { text: '3D' }, { logo: 'format-dolby-atmos' },
    ])
  })

  it('CINITY LED 无论写在哪一栏都选组合标', () => {
    for (const [format, special] of [['CINITY LED 2D', 'CINITY'], ['CINITY 2D', 'CINITY LED'], ['CINITY LED 2D', 'CINITY LED']]) {
      expect(summary(format, special)).toEqual(['format-cinity-led', '2D'])
      expect(posterFormat({ format, special }).name).toBe('CINITY LED')
    }
    expect(summary('CINITY 3D', 'CINITY')).toEqual(['format-cinity', '3D'])
  })

  it('列表精简氙灯和激光型号，详细标注使用中文名', () => {
    for (const [model, caption] of [['Xenon', '氙灯'], ['COLA', '商业激光'], ['XT', 'XT 激光'], ['GT', 'GT 激光']]) {
      const special = 'IMAX ' + model
      expect(formatMarks({ format: 'IMAX 2D', special }, true)).toMatchObject([
        { logo: 'format-imax', text: '', color: '#2f80ed' }, { text: '2D' },
      ])
      expect(formatMarks({ special })).toMatchObject([{ logo: 'format-imax', text: caption }])
    }
    expect(summary('IMAX 70mm 胶片', 'IMAX GT 胶片')).toEqual(['format-imax GT 胶片'])
    expect(summary('IMAX 2D', 'IMAX Dome')).toEqual(['format-imax 球幕', '2D'])
    expect(summary('IMAX 2D', 'IMAX GT 15/70')).toEqual(['format-imax GT 胶片', '2D'])
  })

  it('同名球幕合并，非品牌内容保留原有描述', () => {
    expect(summary('球幕 3D', '球幕影院')).toEqual(['球幕影院', '3D'])
    expect(summary('35mm 胶片', 'LD Plus')).toEqual(['35mm 胶片', 'LD Plus'])
    expect(summary('中国巨幕 CGS 2D', '中国巨幕')).toEqual(['format-cgs', '2D'])
    expect(summary('2D', '杜比影院+I27')).toEqual(['2D', 'format-dolby-cinema I27'])
  })

  it('海报墙区分杜比影院、视界、全景声及普通拷贝', () => {
    const name = (format: string, special: string | null) => posterFormat({ format, special }).name
    expect(name('杜比视界 2D', '杜比影院')).toBe('杜比影院')
    expect(name('杜比视界 2D', null)).toBe('杜比视界')
    expect(name('杜比视界 2D', '杜比视界·全景声厅')).toBe('杜比视界+全景声')
    expect(name('2D', '杜比影院')).toBe('2D')
    expect(name('2D/杜比全景声', '杜比影院')).toBe('杜比全景声')
  })
})
