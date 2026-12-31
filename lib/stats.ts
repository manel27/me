// Every number on the Stats page, worked out from the entries when the site is built.
import {
  average,
  finishes,
  issuesAverage,
  level,
  LEVELS,
  name,
  PARTS,
  type Type,
  TYPES,
  years,
} from './item.ts'
import { type Entry } from './store.ts'

export type Fact = Entry & { creator?: string; year?: number }

const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length
export const round = (n: number, digits = 1) => Number(n.toFixed(digits))
const typesOf = (entries: Fact[]) =>
  (Object.keys(TYPES) as Type[]).filter((t) => entries.some((e) => e.type === t))

/** For each type, how many of its rated entries are at each level. */
export function levels(entries: Fact[]) {
  const rated = entries.filter((e) => e.rating)
  return typesOf(rated).map((type) => {
    const mine = rated.filter((e) => e.type === type)
    return {
      type,
      total: mine.length,
      counts: LEVELS.map((l) => mine.filter((e) => level(e.rating!).key === l.key).length),
    }
  })
}

/** The final rating minus the average of the scores. The two are never mixed into one number. */
export const gap = (e: Fact) => (e.rating && e.scores ? e.rating - average(e.scores) : undefined)
export const GAPS = {
  lower: 'Lower than the average',
  same: 'About the same',
  higher: 'Higher than the average',
} as const
/** A quarter of a point is as close as half points can get. */
export function gapKey(e: Fact): keyof typeof GAPS | undefined {
  const g = gap(e)
  return g === undefined ? undefined : g < -0.25 ? 'lower' : g > 0.25 ? 'higher' : 'same'
}

/** From -1 to 1: how closely two lists of numbers go up and down together. */
export function correlation(pairs: [number, number][]) {
  const [a, b] = [mean(pairs.map((p) => p[0])), mean(pairs.map((p) => p[1]))]
  const sum = (f: (x: number, y: number) => number) =>
    pairs.reduce((s, [x, y]) => s + f(x - a, y - b), 0)
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((_, y) => y * y)) || 0
}

/** The parts of a game, from the one that follows the final rating the closest to the one that does the least. */
export const parts = (entries: Fact[]) =>
  (Object.keys(PARTS) as (keyof typeof PARTS)[])
    .map((key) => ({
      label: PARTS[key],
      weight: correlation(
        entries.flatMap((e) =>
          e.rating && e.scores?.[key] !== undefined ? [[e.scores[key], e.rating]] : [],
        ),
      ),
    }))
    .sort((a, b) => b.weight - a.weight)

/** Some sources name nobody: that comes as an empty text and counts as no one. */
export const creators = (e: Fact) => [...new Set(e.creator?.split(', ').filter(Boolean))]

/** Everyone with at least `min` rated entries, best average first. Series are left out: their source only names the publisher. */
export function names(entries: Fact[], min: number) {
  const by = new Map<string, number[]>()
  for (const e of entries)
    if (e.rating && !e.issues)
      for (const c of creators(e)) by.set(c, [...(by.get(c) ?? []), e.rating])
  return [...by]
    .filter(([, r]) => r.length >= min)
    .map(([who, r]) => ({ who, mean: mean(r), count: r.length }))
    .sort((a, b) => b.mean - a.mean || b.count - a.count || a.who.localeCompare(b.who))
}

/** A world the owner follows in more than one medium. Kept in worlds.json on the data branch. */
export interface World {
  name: string
  /** An entry belongs when its title has any of these, as whole words. */
  titles: string[]
  /** Page addresses of entries that match but don't belong. */
  not?: string[]
}
const plain = (s: string) =>
  ` ${s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `
export const belongs = (e: Fact, w: World) =>
  !w.not?.includes(e.slug) && w.titles.some((t) => plain(e.title).includes(plain(t)))

export function checkWorlds(worlds: World[], entries: Fact[]) {
  for (const w of worlds) {
    if (
      typeof w?.name !== 'string' ||
      !w.name ||
      !w.titles?.length ||
      !w.titles.every((t) => plain(t).trim())
    )
      throw new Error('worlds.json: every world needs a name and a list of titles.')
    for (const slug of w.not ?? [])
      if (!entries.some((e) => e.slug === slug))
        throw new Error(`worlds.json: there is no entry called "${slug}" (in ${w.name}).`)
  }
  return worlds
}

/** The average of each medium of a world. A series counts with the average of its issues. */
export const worldStats = (entries: Fact[], worlds: World[]) =>
  worlds
    .map((w) => {
      const mine = entries.flatMap((e) => {
        const rating = e.rating ?? issuesAverage(e)
        return rating && belongs(e, w) ? [{ type: e.type, rating }] : []
      })
      const media = (Object.keys(TYPES) as Type[]).flatMap((type) => {
        const r = mine.filter((m) => m.type === type).map((m) => m.rating)
        return r.length ? [{ type, mean: mean(r), count: r.length }] : []
      })
      return { name: w.name, media: media.sort((a, b) => b.mean - a.mean) }
    })
    .filter((w) => w.media.length > 1)

/** How many entries were on in each year, with no year skipped. */
export function perYear(entries: Fact[]) {
  const all = entries.flatMap(years).map(Number)
  if (!all.length) return []
  const first = Math.min(...all)
  return Array.from({ length: Math.max(...all) - first + 1 }, (_, i) => ({
    year: first + i,
    count: all.filter((y) => y === first + i).length,
  }))
}

export const decade = (year: number) =>
  year < 1900 ? 'before-1900' : String(Math.floor(year / 10) * 10)
export const decadeName = (d: string) => (d === 'before-1900' ? 'Before 1900' : `${d}s`)
export function perDecade(entries: Fact[], min: number) {
  const by = new Map<string, number[]>()
  for (const e of entries)
    if (e.rating && e.year !== undefined)
      by.set(decade(e.year), [...(by.get(decade(e.year)) ?? []), e.rating])
  return [...by]
    .filter(([, r]) => r.length >= min)
    .map(([key, r]) => ({ key, mean: mean(r), count: r.length }))
    .sort((a, b) => (parseInt(a.key) || 0) - (parseInt(b.key) || 0))
}

export const again = (entries: Fact[]) =>
  entries
    .map((entry) => ({ entry, times: finishes(entry).length }))
    .filter((r) => r.times > 1)
    .sort((a, b) => b.times - a.times || name(a.entry).localeCompare(name(b.entry)))
