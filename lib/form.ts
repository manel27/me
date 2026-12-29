// Turns what the owner typed, in a GitHub form or the terminal, into an entry or a change.
import { type Action, type Change, type Item, LEVELS, type Run, today, type Type } from './item.ts'

/** Reads the text GitHub makes from an issue form: "### Label", then the answer. */
export function fields(body: string, labels: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  let rest = body.replaceAll('\r\n', '\n')
  labels.forEach((label, n) => {
    const head = `### ${label}\n`
    const at = rest.startsWith(head) ? 0 : rest.indexOf(`\n${head}`) + 1
    if (!rest.startsWith(head, at)) return
    rest = rest.slice(at + head.length)
    // The last field (the review) keeps everything, even lines that look like headings.
    const next = labels[n + 1]
    const end = next ? rest.indexOf(`\n### ${next}\n`) : -1
    const value = (end < 0 ? rest : rest.slice(0, end)).trim()
    out[label] = value === '_No response_' ? '' : value
    if (end >= 0) rest = rest.slice(end + 1)
  })
  return out
}

export const ADD_LABELS = [
  'Type',
  'Title or link',
  'Season',
  'Status',
  'Started',
  'Finished or dropped',
  'Rating',
  'Favourite',
  'Tags',
  'Review',
]
export const UPDATE_LABELS = [
  'Which item',
  'What happened',
  'When',
  'Rating',
  'Favourite',
  'Tags',
  'Review',
]

/** The rating menu, for example "8 · Good". The forms in .github/ISSUE_TEMPLATE repeat it. */
export const RATINGS = Array.from({ length: 10 }, (_, i) => 10 - i).map(
  (n) => `${n} · ${LEVELS.find((l) => n >= l.from && n <= l.to)!.label}`,
)

export const parseType = (text: string): Type => {
  const type = { book: 'book', film: 'film', tv: 'tv', game: 'game', comic: 'comic' }[
    text.toLowerCase()
  ]
  if (!type) throw new Error('Choose a type.')
  return type as Type
}

export function parseRating(text: string): number | undefined {
  const m = text.match(/^(\d+)( ·.*)?$/)
  if (m) return Number(m[1])
  if (!text || /^(not rated|no change)$/i.test(text)) return
  throw new Error(`"${text}" is not a rating.`)
}

/** Accepts 2026-12-24, 24/12/2026, 24.12.2026, 2026-12, 12/2026, 2026, today and yesterday. */
export function parseDate(text: string, now = today()): string | undefined {
  const t = text.trim().toLowerCase()
  if (!t) return
  if (t === 'today') return now
  if (t === 'yesterday') return new Date(Date.parse(now) - 86_400_000).toISOString().slice(0, 10)
  const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const month = t.match(/^(\d{1,2})[/.-](\d{4})$/)
  if (month) return `${month[2]}-${month[1].padStart(2, '0')}`
  const iso = t.match(/^(\d{4})[/.-](\d{1,2})(?:[/.-](\d{1,2}))?$/)
  if (iso)
    return iso
      .slice(1)
      .filter(Boolean)
      .map((n) => n.padStart(2, '0'))
      .join('-')
  return t // checked, with a clear message, by problems()
}

export const parseTags = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  ),
]

export type Draft = Omit<Item, 'id' | 'title'>
export function draft(f: Record<string, string>, now = today()): Draft {
  const type = parseType(f.Type ?? '')
  const season = f.Season?.match(/^\s*(?:season\s*)?(\d+)\s*$/i)?.[1]
  if (f.Season && !season) throw new Error(`"${f.Season}" is not a season number.`)
  const started = parseDate(f.Started ?? '', now)
  const ended = parseDate(f['Finished or dropped'] ?? '', now)
  let run: Run
  switch (f.Status) {
    case 'In progress':
    case 'Ongoing game':
      if (ended) throw new Error(`Something ${f.Status.toLowerCase()} can't have a finish date.`)
      run = { started: started ?? now }
      break
    case 'Finished':
    case 'Dropped':
      run = { started, ended, outcome: f.Status === 'Finished' ? 'finished' : 'dropped' }
      break
    default:
      throw new Error('Choose a status.')
  }
  const tags = parseTags(f.Tags ?? '')
  return {
    type,
    ...(type === 'tv' && season !== undefined && { season: Number(season) }),
    ...(f.Status === 'Ongoing game' && { endless: true }),
    runs: [JSON.parse(JSON.stringify(run))],
    rating: parseRating(f.Rating ?? ''),
    favourite: f.Favourite === 'Yes' || undefined,
    tags: tags.length ? tags : undefined,
    review: f.Review || undefined,
  }
}

export const ACTIONS: Record<string, Action> = {
  'Nothing, just editing': 'none',
  'Finished it': 'finish',
  'Dropped it': 'drop',
  'Started it again': 'start',
  'Make it an ongoing game': 'ongoing',
  'Stopped playing (ongoing game)': 'retire',
}
export function changes(f: Record<string, string>, now = today()): Change {
  const action = ACTIONS[f['What happened']]
  if (!action) throw new Error('Choose what happened.')
  return {
    action,
    date: parseDate(f.When ?? '', now),
    rating: parseRating(f.Rating ?? ''),
    favourite: { Yes: true, No: false }[f.Favourite],
    tags: parseTags(f.Tags ?? ''),
    review: f.Review || undefined,
  }
}
