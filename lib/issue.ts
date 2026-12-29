// The phone forms. Decides what to do with a new issue or a reply; scripts/issue.ts carries it out.
import { ADD_LABELS, changes, draft, fields, UPDATE_LABELS } from './form.ts'
import { change, type Item, name } from './item.ts'
import { type Match, searchPage, SOURCES } from './sources.ts'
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

const list = (rows: string[]) => rows.map((r, n) => `${n + 1}. ${r}`).join('\n')
/** Titles come from other sites: no links, mentions or formatting from them. */
const escape = (s: string) => s.replace(/[\\`*_{}[\]<>#|~]/g, '\\$&').replaceAll('@', '@\u200b')

/** The title opens its page at the source, to check it is the right one. */
const row = (m: Match) => {
  const title = /^https:\/\/[^\s<>()]+$/.test(m.url ?? '')
    ? `[${escape(m.title)}](${m.url})`
    : escape(m.title)
  return m.hint ? `${title} (${escape(m.hint)})` : title
}
const elsewhere = (type: Item['type'], text: string) =>
  `[Search ${SOURCES[type].name}](${searchPage(type, text)}), copy the address of the right page and reply with it.`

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
  // A link in a reply replaces the title in the form.
  const pasted = adding && event.reply?.match(/https?:\/\/\S+/) ? event.reply : undefined
  if (event.reply !== undefined && !pasted) {
    const n = event.reply.trim().match(/^#?(\d+)\.?$/)?.[1]
    if (!event.offered) return { do: 'ignore' }
    if (!n) return { do: 'ignore' } // an ordinary comment
    chosen = event.offered[Number(n) - 1]
    if (!chosen) throw new Error(`Reply with a number from 1 to ${event.offered.length}.`)
  }

  if (adding) {
    const f = fields(event.body, ADD_LABELS)
    const wanted = pasted ?? f['Title or link']
    if (!wanted) throw new Error('The title is missing.')
    const d = draft(f)
    const link = chosen ? undefined : await tools.fromLink(d.type, wanted)
    if (link?.season !== undefined) d.season = link.season
    if (d.type === 'tv' && d.season === undefined) throw new Error('TV needs a season number.')
    const id = chosen ?? link?.id
    if (!id) {
      const matches = await tools.search(d.type, wanted)
      if (!matches.length)
        throw new Error(`Nothing found for "${escape(wanted)}". ${elsewhere(d.type, wanted)}`)
      return {
        do: 'ask',
        question: `Which one is it? Reply with its number.\n\n${list(matches.map(row))}\n\nNot here? ${elsewhere(d.type, wanted)}`,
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
      question: `Which one? Reply with its number.\n\n${list(few.map((e) => escape(`${name(e)} (${e.type})`)))}`,
      ids: few.map((e) => e.slug),
    }
  }
  const { slug, ...item } = found[0]
  return { do: 'save', entry: { ...change(item, changes(f)), slug } }
}
