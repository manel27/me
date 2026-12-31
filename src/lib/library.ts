// Everything the pages know: the owner's entries joined with the details fetched by scripts/meta.ts.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { byFinish, isOwn, type Issue, level, name, open, status } from '../../lib/item.ts'
import { type Meta } from '../../lib/sources.ts'
import { type Entry, readAll } from '../../lib/store.ts'
import { metaKey } from '../../lib/meta.ts'
import { checkWorlds, type World } from '../../lib/stats.ts'
import { SHOW_COMIC_COVERS } from '../../settings.ts'

export const dataDir = process.env.ME_DATA ?? 'data'
export const isSample = dataDir === 'sample-data'

const metaFile = isSample ? 'sample-data/meta.json' : join('.cache', 'meta.json')
if (!existsSync(metaFile))
  throw new Error(`${metaFile} is missing. Run "npm run build", which makes it.`)
const metas: Record<string, Meta> = JSON.parse(readFileSync(metaFile, 'utf8'))

export type Full = Omit<Entry, 'issues'> &
  Omit<Meta, 'url' | 'issueCovers'> & { source?: string; issues?: (Issue & { cover?: string })[] }

/** An address inside this site, whatever the base path is. */
export const url = (path = '') => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`

export const all: Full[] = readAll(dataDir).map((entry) => {
  const meta: Partial<Meta> | undefined = isOwn(entry) ? {} : metas[metaKey(entry)]
  if (!meta) throw new Error(`No details for ${name(entry)}. Run "npm run build" again.`)
  const { url: source, ...rest } = meta
  const shown = (address?: string | null) =>
    entry.type === 'comic' && !SHOW_COMIC_COVERS
      ? undefined
      : address?.startsWith('sample:')
        ? url(`sample-covers/${address.slice(7)}.svg`)
        : address || undefined
  let cover = shown(rest.cover)
  const { cover: own, ...facts } = entry.details ?? {}
  if (own) cover = url(`covers/${own}`)
  const issues = entry.issues?.map((i) => ({ ...i, cover: shown(rest.issueCovers?.[i.number]) }))
  return { ...entry, ...rest, ...facts, cover, issues, source }
})

const sortTitle = (e: Full) => e.title.toLowerCase().replace(/^(the|an?) /, '')
export const byTitle = [...all].sort(
  (a, b) =>
    sortTitle(a).localeCompare(sortTitle(b), 'en', { numeric: true }) ||
    (a.season ?? 0) - (b.season ?? 0),
)

const worldsFile = join(dataDir, 'worlds.json')
export const worlds: World[] = existsSync(worldsFile)
  ? checkWorlds(JSON.parse(readFileSync(worldsFile, 'utf8')), all)
  : []

const latest = (e: Full) => open(e)?.started ?? e.runs.at(-1)?.ended ?? ''
const newest = [...byTitle].sort((a, b) => latest(b).localeCompare(latest(a)))

// Longest-running first: those are the ones to finish.
export const inProgress = byTitle
  .filter((e) => status(e) === 'progress')
  .sort((a, b) => open(a)!.started!.localeCompare(open(b)!.started!))
export const ongoing = byTitle.filter((e) => status(e) === 'ongoing')
// Something being repeated belongs to "In progress", not here.
export const recent = byTitle.filter((e) => status(e) === 'finished').sort(byFinish)
export const favourites = newest.filter((e) => e.favourite)
const rated = (key: string) => newest.filter((e) => e.rating && level(e.rating).key === key)
export const perfect = rated('perfect')
export const veryBad = rated('very-bad')
