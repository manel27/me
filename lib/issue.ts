// The phone forms. Decides what to do with a new issue or a reply; scripts/issue.ts carries it out.
import { ADD_LABELS, changes, draft, fields, UPDATE_LABELS } from './form.ts'
import { change, type Item, name } from './item.ts'
import type { Match } from './sources.ts'
import { type Entry, find } from './store.ts'

export interface Event {
  body: string
  /** The owner's reply, when there is one. */
  reply?: string
  /** The bot's latest list of choices on this issue. */
  offered?: string[]
}
export interface Tools {
  entries: () => Entry[]
  search: (type: Item['type'], text: string) => Promise<Match[]>
  fromLink: (
    type: Item['type'],
    text: string,
  ) => Promise<{ id: string; season?: number } | undefined>
  lookup: (item: Pick<Item, 'type' | 'id' | 'season'>) => Promise<{ title: string }>
}
export type Result =
  | { do: 'add'; item: Item }
  | { do: 'save'; entry: Entry }
  | { do: 'ask'; question: string; ids: string[] }
  | { do: 'ignore' }

const list = (rows: string[]) => rows.map((r, n) => `${n + 1}. ${escape(r)}`).join('\n')
/** Titles come from other sites: no links, mentions or formatting from them. */
const escape = (s: string) => s.replace(/[\\`*_{}[\]<>#|~]/g, '\\$&').replaceAll('@', '@\u200b')

/** Hides the ids in the bot's comment, so a reply of "2" always means what the list showed. */
export const remember = (ids: string[]) => `<!-- choices:${JSON.stringify(ids)} -->`
export function recall(comment: string): string[] | undefined {
  const m = comment.match(/<!-- choices:(\[.*\]) -->/)
  return m ? JSON.parse(m[1]) : undefined
}

export async function handle(event: Event, tools: Tools): Promise<Result> {
  const adding = event.body.includes('### Title or link')
  if (!adding && !event.body.includes('### Which item')) return { do: 'ignore' }

  let chosen: string | undefined
  if (event.reply !== undefined) {
    const n = event.reply.trim().match(/^#?(\d+)\.?$/)?.[1]
    if (!event.offered) return { do: 'ignore' }
    if (!n) return { do: 'ignore' } // an ordinary comment
    chosen = event.offered[Number(n) - 1]
    if (!chosen) throw new Error(`Reply with a number from 1 to ${event.offered.length}.`)
  }

  if (adding) {
    const f = fields(event.body, ADD_LABELS)
    const wanted = f['Title or link']
    if (!wanted) throw new Error('The title is missing.')
    const d = draft(f)
    const link = chosen ? undefined : await tools.fromLink(d.type, wanted)
    if (link?.season !== undefined) d.season = link.season
    if (d.type === 'tv' && d.season === undefined) throw new Error('TV needs a season number.')
    const id = chosen ?? link?.id
    if (!id) {
      const matches = await tools.search(d.type, wanted)
      if (!matches.length)
        throw new Error(
          `Nothing found for "${escape(wanted)}". Try another spelling, or paste a link to it.`,
        )
      return {
        do: 'ask',
        question: `Which one is it? Reply with its number.\n\n${list(matches.map((m) => (m.hint ? `${m.title} (${m.hint})` : m.title)))}\n\nNot here? Edit the title above, or replace it with a link.`,
        ids: matches.map((m) => m.id),
      }
    }
    const { title } = await tools.lookup({ type: d.type, id, season: d.season })
    const { type, ...rest } = d
    return { do: 'add', item: { type, id, title, ...rest } }
  }

  const f = fields(event.body, UPDATE_LABELS)
  const entries = tools.entries()
  const found = chosen
    ? entries.filter((e) => e.slug === chosen)
    : find(entries, f['Which item'] ?? '')
  if (!found.length) throw new Error(`"${escape(f['Which item'] ?? '')}" is not in your library.`)
  if (found.length > 1) {
    const few = found.slice(0, 15)
    return {
      do: 'ask',
      question: `Which one? Reply with its number.\n\n${list(few.map((e) => `${name(e)} (${e.type})`))}`,
      ids: few.map((e) => e.slug),
    }
  }
  const { slug, ...item } = found[0]
  return { do: 'save', entry: { ...change(item, changes(f)), slug } }
}
