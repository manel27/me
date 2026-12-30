// Add, update or delete entries from the PC: npm run me
import { createInterface } from 'node:readline/promises'
import { ACTIONS, changes, draft, RATINGS } from '../lib/form.ts'
import { change, finishes, type Item, name, open, statusText, TYPES } from '../lib/item.ts'
import { loadKeys } from '../lib/keys.ts'
import { assertData, publish, pull } from '../lib/repo.ts'
import { fromLink, lookup, search } from '../lib/sources.ts'
import { add, find, readAll, remove, save } from '../lib/store.ts'

const dir = 'data'
const rl = createInterface({ input: process.stdin, output: process.stdout })
const ask = async (q: string) => (await rl.question(`${q} `)).trim()

async function pick(question: string, options: string[], fallback?: string): Promise<number> {
  console.log(`\n${question}`)
  options.forEach((o, n) => console.log(`  ${n + 1}. ${o}`))
  for (;;) {
    const answer = await ask(fallback ? `Number (Enter for ${fallback}):` : 'Number:')
    if (!answer && fallback) return -1
    const n = Number(answer) - 1
    if (options[n]) return n
    console.log(`Type a number from 1 to ${options.length}.`)
  }
}
const choose = async (q: string, options: string[], fallback?: string) =>
  options[await pick(q, options, fallback)] ?? ''

async function review() {
  console.log('\nReview. Write as many lines as you like, then a line with only a full stop.')
  console.log('Everyone can read it. Type the full stop straight away to skip.')
  const lines: string[] = []
  for (;;) {
    const line = await rl.question('> ')
    if (line.trim() === '.') return lines.join('\n').trim()
    lines.push(line)
  }
}

async function addOne() {
  const f: Record<string, string> = {}
  f.Type = await choose(
    'What is it?',
    Object.values(TYPES).map((t) => t.label),
  )
  const type = f.Type.toLowerCase() as Item['type']
  let id: string | undefined
  let season: number | undefined
  while (!id) {
    const text = await ask('\nTitle, or a link to it:')
    if (!text) continue
    try {
      const link = await fromLink(type, text)
      if (link) {
        ;({ id, season } = link)
        break
      }
      const matches = await search(type, text)
      if (!matches.length) {
        console.log('Nothing found.')
        continue
      }
      const n = await pick(
        'Which one?',
        matches.map((m) => (m.hint ? `${m.title} (${m.hint})` : m.title)),
        'another search',
      )
      id = matches[n]?.id
    } catch (e) {
      console.log((e as Error).message)
      if (/key is not set/.test((e as Error).message)) return
    }
  }
  if (type === 'tv') f.Season = season === undefined ? await ask('Season number:') : String(season)
  f.Status = await choose('Status?', [
    'In progress',
    'Finished',
    'Dropped',
    ...(type === 'game' ? ['Ongoing game'] : []),
  ])
  const live = f.Status === 'In progress' || f.Status === 'Ongoing game'
  console.log('\nDates can be 2026-12-24, 24/12/2026, 2026-12, 2026, today or yesterday.')
  f.Started = await ask(live ? 'Started (Enter for today):' : 'Started (Enter if you forget):')
  if (!live) f['Finished or dropped'] = await ask(`${f.Status} (Enter if you forget):`)
  f.Rating = await choose('Rating?', RATINGS, 'no rating')
  f.Favourite = /^y/i.test(await ask('Favourite? (y/N)')) ? 'Yes' : 'No'
  f.Tags = await ask('Tags, separated by commas:')
  f.Review = await review()
  const { type: t, ...rest } = draft(f)
  if (t === 'tv' && rest.season === undefined) throw new Error('TV needs a season number.')
  const { title } = await lookup({ type: t, id, season: rest.season })
  const entry = add(dir, { type: t, id, title, ...rest })
  await publish(dir, `Add ${name(entry)}`)
  console.log(`\nAdded ${name(entry)}. The site updates in a few minutes.`)
}

async function existing() {
  for (;;) {
    const found = find(readAll(dir), await ask('\nWhich item?')).slice(0, 20)
    if (found.length === 1) return found[0]
    if (!found.length) console.log('Not in your library.')
    else {
      const n = await pick(
        'Which one?',
        found.map((e) => `${name(e)} (${e.type})`),
        'another search',
      )
      if (n >= 0) return found[n]
    }
  }
}

async function updateOne() {
  const { slug, ...item } = await existing()
  console.log(`\n${name(item)}: ${statusText(item)}, ${item.rating ?? 'not rated'}`)
  const f: Record<string, string> = {}
  const going = open(item)
  const possible = Object.keys(ACTIONS).filter((label) => {
    const action = ACTIONS[label]
    if (action === 'none') return true
    if (action === 'ongoing')
      return item.type === 'game' && !item.endless && (going || finishes(item).length)
    if (action === 'retire') return going && item.endless
    if (action === 'drop') return going && !item.endless
    if (action === 'start') return !going
    return !item.endless
  })
  f['What happened'] = await choose('What happened?', possible)
  const action = ACTIONS[f['What happened']]
  if (action !== 'none' && !(action === 'ongoing' && going))
    f.When = await ask('When? (Enter for today):')
  f.Rating = await choose('Rating?', RATINGS, 'no change')
  const fav = await ask(`Favourite? (y/n, Enter to leave it ${item.favourite ? 'on' : 'off'})`)
  f.Favourite = /^y/i.test(fav) ? 'Yes' : /^n/i.test(fav) ? 'No' : ''
  f.Tags = await ask('New tags, replacing the old ones (Enter for no change):')
  if (item.review) console.log(`\nCurrent review:\n${item.review}`)
  f.Review = await review()
  const next = change(item, changes(f))
  save(dir, { ...next, slug })
  await publish(dir, `Update ${name(next)}`)
  console.log(
    `\nUpdated ${name(next)}: ${statusText(next)}, finished ${finishes(next).length} times.`,
  )
}

async function deleteOne() {
  const entry = await existing()
  console.log(`\nThis takes ${name(entry)} off the site. Old versions stay in the public history.`)
  if ((await ask('Type delete to confirm:')) !== 'delete') return console.log('Nothing deleted.')
  remove(dir, entry.slug)
  await publish(dir, `Delete ${name(entry)}`)
  console.log('Deleted.')
}

loadKeys()
try {
  assertData(dir)
  pull(dir)
  await [addOne, updateOne, deleteOne][
    await pick('What do you want to do?', ['Add', 'Update', 'Delete'])
  ]()
} catch (e) {
  console.error(`\n${(e as Error).message}`)
  process.exitCode = 1
} finally {
  rl.close()
}
