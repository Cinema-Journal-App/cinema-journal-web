import readings from '@/data/pinyin.json'
import { comparableName, nameSkeleton } from './brands'
import { titleKey } from './titleName'
import type { History } from './library'
import type { Suggestion } from './organize'
import { findPoster, type PosterEntries } from './tmdb'

const pinyin = new Map<string, string>()
for (const [sound, chars] of Object.entries(readings)) {
  for (const c of chars) pinyin.set(c, sound)
}

// 整个片名允许相差一个拼音字母。数字、外文和没有读音的字都必须相同。
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

function form(title: string) {
  const letters = [...nameSkeleton(title)]
  const sounds = letters.map(c => pinyin.get(c))
  return { key: titleKey(title), letters, sounds }
}

function typo(a: ReturnType<typeof form>, b: ReturnType<typeof form>) {
  if (a.key === b.key || a.letters.length < 2 || a.letters.length !== b.letters.length) return false
  let edited = false
  for (let i = 0; i < a.letters.length; i++) {
    if (a.letters[i] === b.letters[i]) continue
    const x = a.sounds[i], y = b.sounds[i]
    if (!x || !y) return false
    if (x === y) continue
    if (edited || !oneEdit(x, y)) return false
    edited = true
  }
  return true
}

export function titleSuggestions(films: Map<string, History>, posters: PosterEntries) {
  const titles = [...films].sort(([a, x], [b, y]) => y.visits.length - x.visits.length || (a < b ? -1 : 1))
    .map(([name, history]) => {
      const entry = findPoster(posters, name, history.firstYear)
      const match = entry?.match
      const own = form(name)
      const other = match?.title ? form(match.title) : undefined
      return { name, own, count: history.visits.length, match, manual: !!entry?.updatedAt, other, agrees: own.key === other?.key }
    })

  const variants = new Map<string, typeof titles>()
  const groups = new Map<string, typeof titles>()
  const covered = new Set<string>()
  const fixes: Suggestion[] = [], reviews: Suggestion[] = []
  function fix(names: string[], target: string, typo: boolean) {
    fixes.push({ id: [target, ...names].join('\u001f'), names, target, typo })
    for (const name of names) covered.add(name)
  }
  for (const title of titles) {
    const { letters, sounds, key } = title.own
    const group = variants.get(key)
    if (group) { group.push(title); continue }
    if (key) variants.set(key, [title])
    if (letters.length < 2 || !sounds.some(Boolean)) continue
    const pattern = letters.map((c, i) => sounds[i] ? '*' : c).join('')
    const bucket = groups.get(pattern) ?? []
    for (const other of bucket) {
      if (typo(other.own, title.own)) {
        fix([other.name, title.name], !other.agrees && title.agrees ? title.name : other.name, true)
      }
    }
    bucket.push(title)
    groups.set(pattern, bucket)
  }

  for (const group of variants.values()) {
    if (group.length < 2) continue
    const chosen = group.find(t => t.count === group[0].count && t.match && comparableName(t.match.title) === comparableName(t.name))
    fix(group.map(t => t.name), (chosen ?? group[0]).name, false)
  }
  for (const { name, own, other, agrees, manual, match } of titles) {
    if (covered.has(name) || !other || !match || agrees) continue
    if (typo(own, other)) fix([name], match.title, true)
    else if (!manual) {
      const related = !!(own.key && other.key) && (own.key.includes(other.key) || other.key.includes(own.key))
      reviews.push({ id: name + '\u001f' + match.id, names: [name], target: match.title, match, related })
    }
  }
  fixes.sort((a, b) => Number(b.typo) - Number(a.typo) || (a.id < b.id ? -1 : 1))
  reviews.sort((a, b) => Number(a.related) - Number(b.related) || (a.names[0] < b.names[0] ? -1 : 1))
  return [...fixes, ...reviews]
}
