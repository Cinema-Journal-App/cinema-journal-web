import pairs from '@/data/t2s.txt?raw'
import { nameSkeleton } from './brands'

const simplified = new Map(pairs.trim().split('\n').map(pair => [pair[0], pair[2]]))

// 片库和票面只用简体字形比对，显示仍保留原片名。
export function titleKey(title: string) {
  const text = nameSkeleton(title)
  return text.replace(/\p{Script=Han}/gu, (c, i) => {
    const before = text[i - 1] + c
    const after = c + text[i + 1]
    if (/^(答覆|批覆|回覆|甚夥|慰藉|狼藉|幺麽|樊於)$/.test(before) ||
        /^(兒寬|瞭望|幺麽|乾隆|乾坤|乾卦)$/.test(after)) return c
    if (before === '看著') return '着'
    if (before === '計畫' || before === '企畫') return '划'
    if (after === '闔家') return '合'
    if (after === '鍾書') return '锺'
    if (after === '苧麻') return '苎'
    if (after === '讎定' || before === '校讎' || before === '仇讎') return '雠'
    return simplified.get(c) ?? c
  })
}
