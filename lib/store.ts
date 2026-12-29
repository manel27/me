// Reads and writes entries: one JSON file per entry, named after its page address.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Item, name, problems, slugify } from './item.ts'

export interface Entry extends Item {
  slug: string
}

export function readAll(dir: string): Entry[] {
  const folder = join(dir, 'items')
  if (!existsSync(folder))
    throw new Error(`There are no entries in ${folder}. See "Set up" in README.md.`)
  return readdirSync(folder)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => {
      let item: Item
      try {
        item = JSON.parse(readFileSync(join(folder, file), 'utf8'))
      } catch (e) {
        throw new Error(`${file} is not valid JSON: ${(e as Error).message}`)
      }
      const wrong = problems(item)
      if (wrong.length) throw new Error(`${file}: ${wrong.join(' ')}`)
      return { ...item, slug: file.slice(0, -5) }
    })
}

export const same = (a: Item, b: Item) =>
  a.type === b.type && a.id === b.id && a.season === b.season

export function add(dir: string, item: Item): Entry {
  const wrong = problems(item)
  if (wrong.length) throw new Error(wrong.join(' '))
  const all = existsSync(join(dir, 'items')) ? readAll(dir) : []
  const twin = all.find((e) => same(e, item))
  if (twin) throw new Error(`${name(twin)} is already there. Use "Update an item" instead.`)
  const base = slugify(name(item)) || item.type
  const taken = new Set(all.map((e) => e.slug))
  let slug = base
  for (const extra of [item.type, ...Array.from({ length: 50 }, (_, n) => String(n + 2))]) {
    if (!taken.has(slug)) break
    slug = `${base}-${extra}`
  }
  const entry = { ...item, slug }
  save(dir, entry)
  return entry
}

export function save(dir: string, { slug, ...item }: Entry) {
  mkdirSync(join(dir, 'items'), { recursive: true })
  writeFileSync(join(dir, 'items', `${slug}.json`), JSON.stringify(item, null, 2) + '\n')
}

export const remove = (dir: string, slug: string) => rmSync(join(dir, 'items', `${slug}.json`))

const plain = (s: string) => slugify(s).replaceAll('-', ' ')
/** Entries whose name matches: an exact name or page address wins, otherwise anything containing it. */
export function find(entries: Entry[], text: string): Entry[] {
  const address = text.match(/items\/([a-z0-9-]+)/)?.[1]
  if (address) return entries.filter((e) => e.slug === address)
  const q = plain(text)
  if (!q) return []
  const exact = entries.filter((e) => plain(name(e)) === q || plain(e.title) === q)
  return exact.length ? exact : entries.filter((e) => plain(name(e)).includes(q))
}
