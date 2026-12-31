// What an entry is, and every rule about it. Used by the site, the PC script and the phone forms.

export const TYPES = {
  book: { label: 'Book', doing: 'Reading', again: 'Reread', plural: 'rereads' },
  film: { label: 'Film', doing: 'Watching', again: 'Rewatch', plural: 'rewatches' },
  tv: { label: 'TV', doing: 'Watching', again: 'Rewatch', plural: 'rewatches' },
  game: { label: 'Game', doing: 'Playing', again: 'Replay', plural: 'replays' },
  comic: { label: 'Comic', doing: 'Reading', again: 'Reread', plural: 'rereads' },
} as const
export type Type = keyof typeof TYPES

export const LEVELS = [
  { key: 'very-bad', label: 'Very bad', from: 1, to: 3 },
  { key: 'bad', label: 'Bad', from: 4, to: 4 },
  { key: 'meh', label: 'Meh', from: 5, to: 6 },
  { key: 'good', label: 'Good', from: 7, to: 8 },
  { key: 'very-good', label: 'Very good', from: 9, to: 9 },
  { key: 'perfect', label: 'Perfect', from: 10, to: 10 },
] as const

export const STATUSES = {
  progress: 'In progress',
  finished: 'Finished',
  dropped: 'Dropped',
  ongoing: 'Ongoing',
  retired: 'Retired',
  issues: 'Issue by issue',
} as const
export type Status = keyof typeof STATUSES

/** Games only: what the owner scores apart from the rating, from 0 to 10. */
export const PARTS = {
  story: 'Story',
  gameplay: 'Gameplay',
  soundtrack: 'Soundtrack',
  art: 'Art',
} as const
export type Scores = Partial<Record<keyof typeof PARTS, number>>

/** One time through. No outcome means it is still going. Dates are YYYY, YYYY-MM or YYYY-MM-DD. */
export interface Run {
  started?: string
  ended?: string
  outcome?: 'finished' | 'dropped' | 'retired'
}

/** Facts the owner gives, used instead of what the source says. */
export interface Details {
  creator?: string
  /** Negative means BC. */
  year?: number
  /** A picture in public/covers. */
  cover?: string
}

/** One issue of a comic series, as printed: "15" or "Annual 2026". */
export interface Issue {
  number: string
  rating?: number
  review?: string
  /** This review gives the plot away. */
  spoilers?: boolean
  /** Its own Comic Vine id, "4000-…", when it isn't filed under the series, like most annuals. */
  id?: string
}

export interface Item {
  type: Type
  /** Its id at TMDB, IGDB, Open Library or Comic Vine, or "own-…" when the source doesn't have it. */
  id: string
  title: string
  /** TV only. */
  season?: number
  /** Games kept going with no end in sight: they have no ending, or it was finished before. */
  endless?: boolean
  /** Empty only for a series read issue by issue. */
  runs: Run[]
  /** Comics only: the issues of the series that were read, in order. */
  issues?: Issue[]
  /** 1 to 10, in halves. */
  rating?: number
  /** Games only. */
  scores?: Scores
  /** Games only: what it was played on, as the owner wrote it. */
  platform?: string
  favourite?: boolean
  tags?: string[]
  review?: string
  /** The review gives the plot away, so its page hides it until asked. */
  spoilers?: boolean
  details?: Details
}

/** An entry its source doesn't have: everything about it comes from the owner. */
export const isOwn = (item: Pick<Item, 'id'>) => /^own-[a-z0-9-]+$/.test(item.id)

const ID: Record<Type, RegExp> = {
  book: /^OL\d+W$/,
  film: /^\d+$/,
  tv: /^\d+$/,
  game: /^\d+$/,
  comic: /^40[05]0-\d+$/,
}
/** A whole or half number, so 8.5 but not 8.3. */
const isScore = (n: unknown, min: number) =>
  typeof n === 'number' && Number.isInteger(n * 2) && n >= min && n <= 10
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false
  const [y, m = '01', d = '01'] = value.split('-')
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`)
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === `${y}-${m}-${d}`
}

/** Today where the owner lives (TZ is set in the workflows). */
export const today = (now = new Date()) =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')

const before = (a: string, b: string) => {
  const n = Math.min(a.length, b.length)
  return a.slice(0, n) < b.slice(0, n)
}

/** Everything wrong with an entry, in words the owner can act on. */
export function problems(item: Item, now = today()): string[] {
  const out: string[] = []
  if (!item || typeof item !== 'object') return ['The entry is not an object.']
  if (!Object.hasOwn(TYPES, item.type)) return [`Unknown type "${item.type}".`]
  const known =
    'type id title season endless runs issues rating scores platform favourite tags review spoilers details'.split(
      ' ',
    )
  for (const key of Object.keys(item)) if (!known.includes(key)) out.push(`Unknown field "${key}".`)
  if (!ID[item.type].test(item.id) && !isOwn(item))
    out.push(`"${item.id}" is not a valid ${item.type} id.`)
  if (typeof item.title !== 'string' || !item.title.trim()) out.push('The title is missing.')
  if (
    item.type === 'tv'
      ? !Number.isInteger(item.season) || item.season! < 0
      : item.season !== undefined
  )
    out.push(item.type === 'tv' ? 'TV needs a season number.' : 'Only TV has seasons.')
  if (item.endless && item.type !== 'game') out.push('Only games can be ongoing.')
  if (item.rating !== undefined && !isScore(item.rating, 1))
    out.push('The rating must be from 1 to 10, in whole or half points.')
  if ((item.scores !== undefined || item.platform !== undefined) && item.type !== 'game')
    out.push('Only games have scores and a platform.')
  if (item.platform !== undefined && typeof item.platform !== 'string')
    out.push('The platform must be text.')
  if (item.scores !== undefined) {
    const scores = Object.entries(item.scores ?? {})
    if (!scores.length || !scores.every(([k, n]) => Object.hasOwn(PARTS, k) && isScore(n, 0)))
      out.push(`Scores are ${Object.keys(PARTS).join(', ')}, from 0 to 10 in whole or half points.`)
  }
  if (item.review !== undefined && typeof item.review !== 'string')
    out.push('The review must be text.')
  if (item.details !== undefined) {
    const { creator, year, cover, ...rest } = item.details ?? {}
    if (
      Object.keys(rest).length ||
      (creator !== undefined && typeof creator !== 'string') ||
      (year !== undefined && !Number.isInteger(year)) ||
      (cover !== undefined && !/^[a-z0-9-]+\.(webp|png|jpg)$/.test(cover))
    )
      out.push('Details are a creator, a year and the file name of a cover.')
  }
  if (item.spoilers && !item.review) out.push('Spoilers need a review.')
  if (
    item.tags &&
    !(Array.isArray(item.tags) && item.tags.every((t) => typeof t === 'string' && t))
  )
    out.push('Tags must be a list of words.')
  if (item.issues !== undefined) {
    const { issues } = item
    if (item.type !== 'comic') out.push('Only comics have issues.')
    if (
      !Array.isArray(issues) ||
      !issues.length ||
      new Set(issues.map((i) => i?.number)).size !== issues.length ||
      !issues.every(
        (i) =>
          typeof i?.number === 'string' &&
          i.number.trim() &&
          (i.rating === undefined || isScore(i.rating, 1)) &&
          (i.review === undefined || (typeof i.review === 'string' && i.review.trim())) &&
          (!i.spoilers || i.review) &&
          (i.id === undefined || /^4000-\d+$/.test(i.id)),
      )
    )
      out.push(
        'Issues need a number each, once. A rating from 1 to 10, a review and a Comic Vine id are optional.',
      )
  }
  if (!Array.isArray(item.runs) || (!item.runs.length && !item.issues))
    return [...out, 'There is no start or finish.']
  item.runs.forEach((run, n) => {
    for (const date of [run.started, run.ended]) {
      if (date === undefined) continue
      if (!isDate(date)) out.push(`"${date}" is not a date. Use a form like 2026-12-24.`)
      else if (before(now, date)) out.push(`${date} is in the future.`)
    }
    if (run.started && run.ended && before(run.ended, run.started))
      out.push(`It ends (${run.ended}) before it starts (${run.started}).`)
    if (run.outcome && !['finished', 'dropped', 'retired'].includes(run.outcome))
      out.push(`Unknown outcome "${run.outcome}".`)
    if (run.outcome === 'retired' && !item.endless) out.push('Only an ongoing game can be retired.')
    if (run.outcome === 'finished' && item.endless && n === item.runs.length - 1)
      out.push('An ongoing game has no finish. Retire it instead.')
    if (!run.outcome && run.ended) out.push('It has an end date but no outcome.')
    if (!run.outcome && !run.started) out.push('Something in progress needs a start date.')
    if (!run.outcome && n < item.runs.length - 1)
      out.push('Only the latest run can still be going.')
  })
  return [...new Set(out)]
}

export const open = (item: Item) => (item.runs.at(-1)?.outcome ? undefined : item.runs.at(-1))
export const finishes = (item: Item) => item.runs.filter((r) => r.outcome === 'finished')

export function status(item: Item): Status {
  const last = item.runs.at(-1)
  if (!last) return 'issues'
  if (!last.outcome) return item.endless ? 'ongoing' : 'progress'
  // Giving up on a rewatch does not undo having finished it.
  if (last.outcome === 'dropped' && finishes(item).length) return 'finished'
  return last.outcome
}

export function statusText(item: Item) {
  const s = status(item)
  if (s === 'issues')
    return `${item.issues!.length} ${item.issues!.length === 1 ? 'issue' : 'issues'} read`
  if (item.endless && finishes(item).length) return `${STATUSES[s]} · finished`
  if (s !== 'progress') return STATUSES[s]
  const { doing, again } = TYPES[item.type]
  return finishes(item).length ? `${doing} · ${again.toLowerCase()}` : doing
}

/** A half point stays in the level below it: 9.5 is very good, only 10 is perfect. */
export const level = (rating: number) => LEVELS.find((l) => Math.floor(rating) <= l.to)!

/** The mean of the scores that were given, to two decimals. */
export const average = (scores: Scores) => mean(Object.values(scores))
const mean = (given: number[]) =>
  Math.round((given.reduce((a, b) => a + b, 0) / given.length) * 100) / 100

/** The mean of the issues that were rated, or nothing when none was. */
export function issuesAverage(item: Item) {
  const given = item.issues?.flatMap((i) => i.rating ?? []) ?? []
  return given.length ? mean(given) : undefined
}

export const name = (item: Item) =>
  item.type === 'tv' ? `${item.title}, ${seasonName(item)}` : item.title
export const seasonName = (item: Item) => (item.season === 0 ? 'Specials' : `Season ${item.season}`)

/** For sorting: when it last ended, '' when nobody wrote it down. */
export const lastFinished = (item: Item) => finishes(item).at(-1)?.ended ?? ''
/** Newest finish first; the ones without a date come last. */
export const byFinish = (a: Item, b: Item) => lastFinished(b).localeCompare(lastFinished(a))

const MONTHS =
  'January February March April May June July August September October November December'.split(' ')
export function formatDate(date: string) {
  const [y, m, d] = date.split('-')
  return [d && String(+d), m && MONTHS[+m - 1], y].filter(Boolean).join(' ')
}

/** "3 weeks ago". The page's script calls this too, so the text stays right between builds. */
export function ago(date: string, now = today()) {
  if (date.length < 10) return `in ${formatDate(date)}`
  const days = Math.round((Date.parse(now) - Date.parse(date)) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  const [n, unit] =
    days < 14
      ? [days, 'day']
      : days < 60
        ? [Math.floor(days / 7), 'week']
        : days < 730
          ? [Math.floor(days / 30.44), 'month']
          : [Math.floor(days / 365.25), 'year']
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

export function history(item: Item): string[] {
  const { again } = TYPES[item.type]
  const when = (d?: string) => (d ? formatDate(d) : 'date not recorded')
  let done = 0
  return item.runs.flatMap((run) => {
    // Going back to a finished game now and then is not a replay.
    const kept = done && item.endless && (!run.outcome || run.outcome === 'retired')
    const label = done && !kept ? `${again} ${done}` : ''
    if (run.outcome === 'finished') {
      done++
      const start = run.started ? ` (started ${formatDate(run.started)})` : ''
      return [`${label || 'First finished'}: ${when(run.ended)}${start}`]
    }
    const start = run.started
      ? [
          `${kept ? 'Ongoing from' : label ? `${label} started` : 'Started'}: ${formatDate(run.started)}`,
        ]
      : []
    if (!run.outcome) return start
    const word = run.outcome === 'retired' ? 'Retired' : 'Dropped'
    return [...start, `${label ? `${label} dropped` : word}: ${when(run.ended)}`]
  })
}

export const formatYear = (year: number) => (year < 0 ? `${-year} BC` : String(year))

export function repeats(item: Item) {
  if (status(item) === 'issues') return statusText(item)
  const done = finishes(item).length
  const n = Math.max(done - 1, 0) + (done && open(item) && !item.endless ? 1 : 0)
  if (!n) return 'No repeats'
  const { again, plural } = TYPES[item.type]
  return `${n} ${n === 1 ? again.toLowerCase() : plural}`
}

export const years = (item: Item) =>
  [
    ...new Set(
      item.runs.flatMap((r) => [r.started, r.ended]).flatMap((d) => (d ? [d.slice(0, 4)] : [])),
    ),
  ].sort((a, b) => b.localeCompare(a))

export const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')

export type Action = 'none' | 'finish' | 'drop' | 'start' | 'ongoing' | 'retire'
export interface Change {
  action?: Action
  date?: string
  rating?: number | null
  review?: string
  favourite?: boolean
  tags?: string[]
}

/** Returns the changed entry, or throws with a message for the owner. */
export function change(item: Item, c: Change, now = today()): Item {
  const next: Item = structuredClone(item)
  const date = c.date ?? now
  const current = open(next)
  switch (c.action ?? 'none') {
    case 'none':
      if (c.date) throw new Error('A date needs an action, such as Finished.')
      break
    case 'start':
      if (current) throw new Error(`You already have ${name(item)} on the go.`)
      next.runs.push({ started: date })
      break
    case 'finish':
      // Finishing something that isn't open logs a repeat done in one go, like a Christmas film.
      if (current) Object.assign(current, { ended: date, outcome: 'finished' })
      else next.runs.push({ ended: date, outcome: 'finished' })
      break
    case 'ongoing':
      if (item.type !== 'game') throw new Error('Only games can be ongoing.')
      if (item.endless) throw new Error(`${name(item)} is already an ongoing game.`)
      if (!current && !finishes(item).length)
        throw new Error(`${name(item)} is not in progress or finished.`)
      if (current && c.date)
        throw new Error('Leave the date empty: the game keeps the start date it has.')
      // A finished game keeps its finish, and goes on from here.
      if (!current) next.runs.push({ started: date })
      next.endless = true
      break
    case 'drop':
    case 'retire':
      if (c.action === 'retire' && !item.endless)
        throw new Error(`${name(item)} is not an ongoing game.`)
      if (!current) throw new Error(`${name(item)} is not in progress.`)
      Object.assign(current, { ended: date, outcome: item.endless ? 'retired' : 'dropped' })
      break
  }
  if (c.rating === null) delete next.rating
  else if (c.rating !== undefined) next.rating = c.rating
  if (c.review) next.review = c.review
  if (c.favourite !== undefined) next.favourite = c.favourite || undefined
  if (c.tags?.length) next.tags = c.tags
  const wrong = problems(next, now)
  if (wrong.length) throw new Error(wrong.join(' '))
  if (JSON.stringify(next) === JSON.stringify(item)) throw new Error('Nothing changed.')
  return next
}
