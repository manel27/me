// The stats of this library, and the one-sentence finding of each section. Home shows them too.
import { LEVELS, name, status, type Type, TYPES } from '../../lib/item.ts'
import * as stats from '../../lib/stats.ts'
import { byTitle, isSample, worlds } from './library.ts'

const { round } = stats
export const number = (n: number) => n.toLocaleString('en')
export const counted = (n: number, type: Type) =>
  `${number(n)} ${n === 1 ? NOUNS[type][0] : NOUNS[type][1]}`
const NOUNS: Record<Type, [string, string]> = {
  book: ['book', 'books'],
  film: ['film', 'films'],
  tv: ['TV season', 'TV seasons'],
  game: ['game', 'games'],
  comic: ['comic', 'comics'],
}

const of = (...types: Type[]) => byTitle.filter((e) => types.includes(e.type))
const games = of('game')

// The invented library is too small for the real minimums.
const min = (n: number) => (isSample ? 1 : n)
export const MIN = { film: min(5), game: min(3), page: min(2), decade: min(5) }

export const levels = stats.levels(byTitle)
export const ranked = {
  Films: stats.names(of('film'), MIN.film),
  Games: stats.names(games, MIN.game),
  'Books and comics': stats.names(of('book', 'comic'), MIN.page),
}

export const compared = games
  .flatMap((entry) => {
    const gap = stats.gap(entry)
    return gap === undefined ? [] : [{ entry, gap, key: stats.gapKey(entry)! }]
  })
  .sort((a, b) => a.gap - b.gap)
export const gaps = Object.entries(stats.GAPS).map(([key, label]) => ({
  key,
  label,
  count: compared.filter((c) => c.key === key).length,
}))
export const parts = stats.parts(games)
export const worldStats = stats.worldStats(byTitle, worlds)
export const gameYears = stats.perYear(games)
export const filmDecades = stats.perDecade(of('film'), MIN.decade)
export const again = stats.again(byTitle)
export const dropped = (Object.keys(TYPES) as Type[]).flatMap((type) => {
  const mine = of(type)
  const count = mine.filter((e) => status(e) === 'dropped').length
  return count ? [{ type, count, total: mine.length }] : []
})

export const percent = (part: number, whole: number) => {
  const p = (part / whole) * 100
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
}
const rated = levels.reduce((n, l) => n + l.total, 0)
const byLevel = LEVELS.map((l, i) => ({
  label: l.label.toLowerCase(),
  count: levels.reduce((n, t) => n + t.counts[i], 0),
}))
const most = [...byLevel].sort((a, b) => b.count - a.count)[0]
const perfect = byLevel.at(-1)!.count

const mainGap = [...gaps].sort((a, b) => b.count - a.count)[0]
const GAP_WORDS = { lower: 'lower than', same: 'about the same as', higher: 'higher than' }

const leaders = [
  [ranked.Films[0], 'film'],
  [ranked.Games[0], 'game'],
] as const
const leader = ([who, type]: (typeof leaders)[number]) =>
  who && `${who.who} (${round(who.mean)} over ${counted(who.count, type)})`

// The world whose best and worst medium are furthest apart. One title is not enough to judge a medium.
const apart = worldStats
  .map((w) => {
    const media = w.media.filter((m) => m.count >= min(2))
    return { name: w.name, best: media[0], worst: media.at(-1)! }
  })
  .filter((w) => w.best && w.best !== w.worst)
  .sort((a, b) => b.best.mean - b.worst.mean - (a.best.mean - a.worst.mean))[0]

const busiest = [...gameYears].sort((a, b) => b.count - a.count)[0]
const bestDecade = [...filmDecades].sort((a, b) => b.mean - a.mean)[0]
// Several can share the first place.
const top = again.filter((r) => r.times === again[0].times).slice(0, 3)

/** Sections without enough entries have no finding, and are not shown. */
export const findings = [
  {
    id: 'rate',
    title: 'How I rate',
    text:
      rated &&
      `I say “${most.label}” the most: ${percent(most.count, rated)} of ${number(rated)} ratings. Only ${number(perfect)} ${perfect === 1 ? 'is' : 'are'} perfect.`,
  },
  {
    id: 'average',
    title: 'Average and final rating',
    text:
      compared.length &&
      `My final rating is ${GAP_WORDS[mainGap.key as keyof typeof GAP_WORDS]} the average of the scores in ${mainGap.count} of ${counted(compared.length, 'game')}.`,
  },
  {
    id: 'names',
    title: 'Names I trust',
    text: leaders.every(leader) && `Nobody does better than ${leaders.map(leader).join(' and ')}.`,
  },
  {
    id: 'worlds',
    title: 'Same world, different medium',
    text:
      apart &&
      `${apart.name} works best for me as ${NOUNS[apart.best.type][1]} (${round(apart.best.mean)}) and worst as ${NOUNS[apart.worst.type][1]} (${round(apart.worst.mean)}).`,
  },
  {
    id: 'years',
    title: 'Through the years',
    text:
      busiest &&
      bestDecade &&
      `${busiest.year} was my busiest year of games, with ${busiest.count}. The films I rate highest are from ${bestDecade.key === 'before-1900' ? 'before 1900' : `the ${bestDecade.key}s`}.`,
  },
  {
    id: 'again',
    title: 'Again and again',
    text:
      top.length &&
      `${new Intl.ListFormat('en').format(top.map((r) => name(r.entry)))} ${top.length === 1 ? 'is' : 'are'} what I finished most: ${top[0].times} times${top.length === 1 ? '' : ' each'}.`,
  },
].flatMap(({ text, ...f }) => (text ? [{ ...f, text }] : []))
