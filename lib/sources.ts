// Looks things up at TMDB, IGDB, Open Library and Comic Vine. Runs on the PC and in GitHub Actions,
// never in the browser: it needs the private keys.
import { AUTHORS } from '../settings.ts'
import { type Issue, type Item, type Type } from './item.ts'

export interface Match {
  id: string
  title: string
  /** Extra words that tell two matches apart: year, author, publisher. */
  hint: string
  /** Its page at the source, to check it is the right one. */
  url?: string
}
/** What the site shows but the data branch doesn't store. */
export interface Meta {
  creator?: string
  year?: number
  cover?: string
  url: string
  /** Comic series: the cover of each issue that was read, or null when there is none. */
  issueCovers?: Record<string, string | null>
}

export const SOURCES: Record<Type, { name: string; url: string }> = {
  book: { name: 'Open Library', url: 'https://openlibrary.org/' },
  film: { name: 'TMDB', url: 'https://www.themoviedb.org/' },
  tv: { name: 'TMDB', url: 'https://www.themoviedb.org/' },
  game: { name: 'IGDB', url: 'https://www.igdb.com/' },
  comic: { name: 'Comic Vine', url: 'https://comicvine.gamespot.com/' },
}

/** The source's own search page, with the title already typed in. */
export const searchPage = (type: Type, text: string) =>
  ({
    book: 'https://openlibrary.org/search?',
    film: 'https://www.themoviedb.org/search/movie?',
    tv: 'https://www.themoviedb.org/search/tv?',
    game: 'https://www.igdb.com/search?',
    comic: 'https://comicvine.gamespot.com/search/?',
  })[type] +
  new URLSearchParams({ [type === 'film' || type === 'tv' ? 'query' : 'q']: text }).toString()

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Spaces out the requests to one source, however many are asked for at once. */
const gate = (ms: number) => {
  let next = 0
  return () => {
    const wait = Math.max(0, next - Date.now())
    next = Date.now() + wait + ms
    return sleep(wait)
  }
}
const key = (env: string) => {
  const value = process.env[env]
  if (!value) throw new Error(`The ${env} key is not set. See "Keys" in README.md.`)
  return value
}

// Errors name the source only: some addresses contain a key.
async function get(source: string, url: string | URL, init: RequestInit = {}): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    let res: Response | undefined
    try {
      res = await fetch(url, {
        ...init,
        headers: { 'User-Agent': 'me-library/1.0', Accept: 'application/json', ...init.headers },
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      // network trouble or a timeout: retried below
    }
    if (res?.ok) return res.json()
    const retry = !res || res.status === 429 || res.status >= 500
    if (!retry || attempt === 3)
      throw new Error(`${source} ${res ? `answered ${res.status}` : 'did not answer'}.`)
    await sleep(attempt * 1500)
  }
}

const tmdb = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(`https://api.themoviedb.org/3/${path}`)
  for (const [k, v] of Object.entries({ language: 'en-GB', ...params })) url.searchParams.set(k, v)
  return get('TMDB', url, { headers: { Authorization: `Bearer ${key('TMDB_TOKEN')}` } })
}

let igdbToken: Promise<string> | undefined
// 4 requests a second at most
const igdbTurn = gate(300)
async function igdb(query: string): Promise<any[]> {
  igdbToken ??= get('Twitch (for IGDB)', 'https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: key('IGDB_CLIENT_ID'),
      client_secret: key('IGDB_CLIENT_SECRET'),
      grant_type: 'client_credentials',
    }),
  }).then((r) => r.access_token)
  const token = await igdbToken
  await igdbTurn()
  return get('IGDB', 'https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': key('IGDB_CLIENT_ID'), Authorization: `Bearer ${token}` },
    body: query,
  })
}

const vineTurn = gate(1100)
async function vine(path: string, params: Record<string, string>): Promise<any> {
  const url = new URL(`https://comicvine.gamespot.com/api/${path}/`)
  url.search = new URLSearchParams({
    api_key: key('COMICVINE_KEY'),
    format: 'json',
    ...params,
  }).toString()
  await vineTurn()
  const data = await get('Comic Vine', url)
  if (data.status_code !== 1) throw new Error(`Comic Vine said: ${data.error}.`)
  return data.results
}

/** The covers of these issues of a series. */
async function issueCovers(series: string, issues: Issue[]) {
  const covers: Record<string, string | null> = {}
  for (const i of issues) covers[i.number] = null
  for (const i of issues.filter((i) => i.id))
    covers[i.number] =
      (await vine(`issue/${i.id}`, { field_list: 'image' })).image?.small_url ?? null
  const missing = new Set(issues.filter((i) => !i.id).map((i) => i.number))
  // A hundred at a time is the most it gives, and some series are longer.
  for (let offset = 0; missing.size; offset += 100) {
    const page: any[] = await vine('issues', {
      filter: `volume:${series.slice(5)}`,
      field_list: 'issue_number,image',
      offset: String(offset),
    })
    for (const r of page)
      if (missing.delete(r.issue_number)) covers[r.issue_number] = r.image?.small_url ?? null
    if (page.length < 100) break
  }
  return covers
}
const libraryTurn = gate(350)
const library = async (q: string, limit: number) => {
  const url = new URL('https://openlibrary.org/search.json')
  url.search = new URLSearchParams({
    q,
    fields: 'key,title,author_name,first_publish_year,cover_i',
    limit: String(limit),
  }).toString()
  await libraryTurn()
  return (await get('Open Library', url)).docs as any[]
}

const year = (date?: string) => (date ? Number(date.slice(0, 4)) || undefined : undefined)
const unixYear = (seconds?: number) =>
  seconds === undefined ? undefined : new Date(seconds * 1000).getUTCFullYear()
const hint = (...parts: unknown[]) => parts.filter(Boolean).join(', ')
const issueTitle = (r: any) => {
  const series = r.volume?.name ?? ''
  if (!r.name) return `${series} #${r.issue_number}`
  return !series || r.name.toLowerCase().includes(series.toLowerCase())
    ? r.name
    : `${series}: ${r.name}`
}

export function seriesAndNumber(text: string) {
  const m = text
    .trim()
    .match(/^(.*?\S)[\s,:-]*?(?:\s|#)(?:(?:volume|vol|book|tpb)\b\.?\s*)?#?(\d{1,3})$/i)
  return m ? { series: m[1], number: Number(m[2]) } : undefined
}
/** "Saga 1" or "Saga vol. 1": Comic Vine's search ignores the number, so find the series, then that book. */
async function comicByNumber(text: string): Promise<Match[]> {
  const m = seriesAndNumber(text)
  if (!m) return []
  const series: any[] = await vine('search', { resources: 'volume', query: m.series, limit: '20' })
  if (!series.length) return []
  const books: any[] = await vine('issues', {
    filter: `volume:${series.map((s) => s.id).join('|')},issue_number:${m.number}`,
    limit: '100',
  })
  const plain = (s: string) => s.toLowerCase().replace(/^the |[^\p{L}\p{N}]/gu, '')
  // Collected volumes of the series that was asked for come first, single issues last.
  const score = (b: any) =>
    (plain(b.volume.name) === plain(m.series) ? 4 : 0) +
    (/\b(vol|volume|book|tpb)\b/i.test(b.name ?? '') ? 2 : 0) +
    (b.name && !/\b(chapter|part|pt)\b/i.test(b.name) ? 1 : 0)
  const place = (b: any) => series.findIndex((s) => s.id === b.volume.id)
  return books
    .sort((a, b) => score(b) - score(a) || place(a) - place(b))
    .slice(0, 12)
    .map((b) => {
      const s = series[place(b)]
      return {
        id: `4000-${b.id}`,
        title: issueTitle(b),
        hint: hint(s?.publisher?.name, year(b.cover_date), s && `${s.count_of_issues} in series`),
        url: b.site_detail_url,
      }
    })
}

export async function search(type: Type, text: string): Promise<Match[]> {
  switch (type) {
    case 'film':
    case 'tv': {
      const { results } = await tmdb(`search/${type === 'film' ? 'movie' : 'tv'}`, { query: text })
      return results.slice(0, 8).map((r: any) => ({
        id: String(r.id),
        title: r.title ?? r.name,
        hint: hint(year(r.release_date ?? r.first_air_date)),
        url: `https://www.themoviedb.org/${type === 'film' ? 'movie' : 'tv'}/${r.id}`,
      }))
    }
    case 'book':
      return (await library(text, 8)).map((r) => ({
        id: r.key.split('/').pop(),
        title: r.title,
        hint: hint(r.author_name?.[0], r.first_publish_year),
        url: `https://openlibrary.org${r.key}`,
      }))
    case 'game': {
      const safe = text.replace(/["\\;]/g, ' ')
      const games = await igdb(
        // Without DLC (1), mods (5), seasons (7), packs (13), updates (14) and special editions, which
        // crowd out the game itself. A link still reaches any of them.
        `search "${safe}"; fields name,url,first_release_date,platforms.abbreviation; ` +
          'where game_type != (1,5,7,13,14) & version_parent = null; limit 8;',
      )
      return games.map((g) => ({
        id: String(g.id),
        title: g.name,
        url: g.url,
        hint: hint(
          unixYear(g.first_release_date),
          g.platforms
            ?.map((p: any) => p.abbreviation)
            .filter(Boolean)
            .slice(0, 3)
            .join('/'),
        ),
      }))
    }
    case 'comic': {
      const numbered = await comicByNumber(text)
      if (numbered.length) return numbered
      const found = await vine('search', { resources: 'volume,issue', query: text, limit: '20' })
      return found.slice(0, 12).map((r: any) =>
        r.resource_type === 'volume'
          ? {
              id: `4050-${r.id}`,
              title: r.name,
              hint: hint(r.publisher?.name, r.start_year, `${r.count_of_issues} in series`),
              url: r.site_detail_url,
            }
          : {
              id: `4000-${r.id}`,
              title: issueTitle(r),
              hint: hint('single book', year(r.cover_date)),
              url: r.site_detail_url,
            },
      )
    }
  }
}

/** Understands a pasted link to the exact item. Returns undefined for anything else. */
export async function fromLink(
  type: Type,
  text: string,
): Promise<{ id: string; season?: number } | undefined> {
  // GitHub writes a link pasted over selected text as [words](address).
  const link = text.match(/https?:\/\/[^\s<>()]+/)?.[0]
  if (!link) return
  const { hostname, pathname } = new URL(link)
  const host = hostname.replace(/^www\./, '')
  let m: RegExpMatchArray | null
  if (type === 'film' && host === 'themoviedb.org' && (m = pathname.match(/^\/movie\/(\d+)/)))
    return { id: m[1] }
  if (
    type === 'tv' &&
    host === 'themoviedb.org' &&
    (m = pathname.match(/^\/tv\/(\d+)[^/]*(?:\/season\/(\d+))?/))
  )
    return { id: m[1], ...(m[2] && { season: Number(m[2]) }) }
  if (
    type === 'comic' &&
    host === 'comicvine.gamespot.com' &&
    (m = pathname.match(/\/(40[05]0-\d+)/))
  )
    return { id: m[1] }
  if (type === 'book' && host === 'openlibrary.org') {
    if ((m = pathname.match(/\/works\/(OL\d+W)/))) return { id: m[1] }
    if ((m = pathname.match(/\/books\/(OL\d+M)/))) {
      const edition = await get('Open Library', `https://openlibrary.org/books/${m[1]}.json`)
      return { id: edition.works[0].key.split('/').pop() }
    }
  }
  if (type === 'game' && host === 'igdb.com' && (m = pathname.match(/^\/games\/([a-z0-9-]+)/))) {
    const [game] = await igdb(`fields id; where slug = "${m[1]}";`)
    if (game) return { id: String(game.id) }
  }
  throw new Error(`That link is not a ${SOURCES[type].name} page for a ${type}.`)
}

/** The title and details of one exact item. */
export async function lookup(
  item: Pick<Item, 'type' | 'id' | 'season' | 'issues'>,
): Promise<Meta & { title: string }> {
  const { type, id, season } = item
  switch (type) {
    case 'film': {
      const r = await tmdb(`movie/${id}`, { append_to_response: 'credits' })
      return {
        title: r.title,
        creator: r.credits.crew
          .filter((p: any) => p.job === 'Director')
          .map((p: any) => p.name)
          .slice(0, 2)
          .join(', '),
        year: year(r.release_date),
        cover: r.poster_path && `https://image.tmdb.org/t/p/w500${r.poster_path}`,
        url: `https://www.themoviedb.org/movie/${id}`,
      }
    }
    case 'tv': {
      const show = await tmdb(`tv/${id}`)
      const s = await tmdb(`tv/${id}/season/${season}`)
      const poster = s.poster_path ?? show.poster_path
      return {
        title: show.name,
        creator: (show.created_by.length ? show.created_by : show.networks)
          .map((p: any) => p.name)
          .slice(0, 2)
          .join(', '),
        year: year(s.air_date ?? show.first_air_date),
        cover: poster && `https://image.tmdb.org/t/p/w500${poster}`,
        url: `https://www.themoviedb.org/tv/${id}/season/${season}`,
      }
    }
    case 'book': {
      const r = (await library(`key:/works/${id}`, 1))[0]
      if (!r) throw new Error('Open Library does not have that book.')
      return {
        title: r.title,
        creator: r.author_name
          ?.slice(0, 2)
          .map((a: string) => AUTHORS[a] ?? a)
          .join(', '),
        year: r.first_publish_year,
        cover: r.cover_i && `https://covers.openlibrary.org/b/id/${r.cover_i}-L.jpg`,
        url: `https://openlibrary.org/works/${id}`,
      }
    }
    case 'game': {
      const [g] = await igdb(
        `fields name,url,first_release_date,cover.image_id,involved_companies.developer,involved_companies.company.name; where id = ${id};`,
      )
      if (!g) throw new Error('IGDB does not have that game.')
      return {
        title: g.name,
        creator: g.involved_companies
          ?.filter((c: any) => c.developer)
          .map((c: any) => c.company.name)
          .slice(0, 2)
          .join(', '),
        year: unixYear(g.first_release_date),
        cover:
          g.cover &&
          `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${g.cover.image_id}.jpg`,
        url: g.url,
      }
    }
    case 'comic': {
      const issue = id.startsWith('4000-')
      const r = await vine(`${issue ? 'issue' : 'volume'}/${id}`, {
        field_list: issue
          ? 'name,issue_number,volume,cover_date,image,site_detail_url,person_credits'
          : 'name,start_year,image,site_detail_url,publisher',
      })
      const writers = r.person_credits
        ?.filter((p: any) => /writer/i.test(p.role))
        .map((p: any) => p.name)
      return {
        title: issue ? issueTitle(r) : r.name,
        creator: writers?.slice(0, 2).join(', ') || r.publisher?.name,
        year: issue ? year(r.cover_date) : Number(r.start_year) || undefined,
        cover: r.image?.medium_url,
        url: r.site_detail_url,
        ...(item.issues && !issue && { issueCovers: await issueCovers(id, item.issues) }),
      }
    }
  }
}
