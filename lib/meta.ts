// Details fetched from the sources, kept in a cache that never enters the repo.
import { isOwn, type Item, name } from './item.ts'
import { lookup, type Meta } from './sources.ts'

export type Cached = Meta & { fetched: string }
export const metaKey = (i: Pick<Item, 'type' | 'id' | 'season'>) =>
  [i.type, i.id, i.season].filter((x) => x !== undefined).join(':')

const DAY = 86_400_000
/** IGDB deletes replaced images after 30 days, so refresh well before that. */
export const REFRESH_DAYS = 14
/** TMDB data may be kept for 6 months at most. */
export const MAX_DAYS = 150

/**
 * Returns details for exactly these items, except the owner's own, which have no source. Fresh ones come from the cache. If a source is down, details up
 * to MAX_DAYS old are reused; otherwise this throws, the build stops and the site online stays as it is.
 */
export async function refresh(
  items: Item[],
  cache: Record<string, Cached>,
  { now = Date.now(), look = lookup as (i: Item) => Promise<Meta>, log = console.log } = {},
) {
  const out: Record<string, Cached> = {}
  const failed: string[] = []
  const one = async (item: Item) => {
    const key = metaKey(item)
    const old = cache[key]
    const age = old ? (now - Date.parse(old.fetched)) / DAY : Infinity
    // A series that got a new issue needs its cover too.
    const complete = item.issues?.every((i) => i.number in (old?.issueCovers ?? {})) ?? true
    if (old && complete && age < REFRESH_DAYS) {
      out[key] = old
      return
    }
    try {
      const { creator, year, cover, url, issueCovers } = await look(item)
      const fetched = new Date(now).toISOString()
      out[key] = { creator, year, cover, url, issueCovers, fetched }
    } catch (e) {
      const why = `${name(item)}: ${(e as Error).message}`
      if (old && age < MAX_DAYS) {
        log(`Using older details for ${why}`)
        out[key] = old
      } else failed.push(why)
    }
  }
  // Eight at a time; lib/sources.ts keeps each source within its own limit.
  const queue = items.filter((i) => !isOwn(i)).values()
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const item of queue) await one(item)
    }),
  )
  if (failed.length) throw new Error(`Could not get details for:\n- ${failed.join('\n- ')}`)
  return out
}
