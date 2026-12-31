import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { Item } from '../lib/item.ts'
import { refresh } from '../lib/meta.ts'
import { fromLink, lookup, search, seriesAndNumber } from '../lib/sources.ts'

const real = globalThis.fetch
afterEach(() => void (globalThis.fetch = real))
Object.assign(process.env, {
  TMDB_TOKEN: 't',
  IGDB_CLIENT_ID: 'c',
  IGDB_CLIENT_SECRET: 's',
  COMICVINE_KEY: 'secret-key',
})
const answer = (routes: Record<string, unknown>) => {
  globalThis.fetch = (async (input: any) => {
    const hit = Object.keys(routes).find((r) => String(input).includes(r))
    if (!hit) return new Response('', { status: 404 })
    return Response.json(routes[hit])
  }) as typeof fetch
}

test('TMDB seasons use the season poster and year', async () => {
  answer({
    '/tv/5/season/2': { poster_path: '/s2.jpg', air_date: '2020-03-01' },
    '/tv/5': {
      name: 'Show',
      created_by: [{ name: 'Ana' }],
      networks: [],
      poster_path: '/s.jpg',
      first_air_date: '2018-01-01',
    },
  })
  assert.deepEqual(await lookup({ type: 'tv', id: '5', season: 2 }), {
    title: 'Show',
    creator: 'Ana',
    year: 2020,
    cover: 'https://image.tmdb.org/t/p/w500/s2.jpg',
    url: 'https://www.themoviedb.org/tv/5/season/2',
  })
})
test('a comic with a number finds that book, collected volumes first', async () => {
  const asked: string[] = []
  const volume = (id: number, name: string, n: number) => ({ id, name, count_of_issues: n })
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input))
    if (url.pathname.includes('/search/')) {
      asked.push(url.searchParams.get('query')!)
      return Response.json({
        status_code: 1,
        results: [volume(1, 'Saga', 72), volume(2, 'Saga', 12), volume(3, 'Vinland Saga', 29)],
      })
    }
    assert.equal(url.searchParams.get('filter'), 'volume:1|2|3,issue_number:1')
    const book = (id: number, name: string, v: number, series: string) => ({
      id,
      name,
      issue_number: '1',
      volume: { id: v, name: series },
    })
    return Response.json({
      status_code: 1,
      results: [
        book(30, 'Volume 1', 3, 'Vinland Saga'),
        book(10, 'Chapter One', 1, 'Saga'),
        book(20, 'Volume One', 2, 'Saga'),
      ],
    })
  }) as typeof fetch
  const found = await search('comic', 'Saga 1')
  assert.deepEqual(asked, ['Saga'])
  assert.deepEqual(
    found.map((m) => m.id),
    ['4000-20', '4000-10', '4000-30'],
  )
  assert.deepEqual([found[0].title, found[0].hint], ['Saga: Volume One', '12 in series'])
})
test('the number in a comic title is understood however it is typed', () => {
  for (const text of [
    'Saga 1',
    'Saga vol. 1',
    'Saga Volume 01',
    'Saga #1',
    'Saga, Vol 1',
    'Saga vol.1',
  ])
    assert.deepEqual(seriesAndNumber(text), { series: 'Saga', number: 1 }, text)
  assert.deepEqual(seriesAndNumber('Y: The Last Man 2'), { series: 'Y: The Last Man', number: 2 })
  for (const text of ['Watchmen', '300', 'Batman: Year One', 'Marvel 1602', 'X-Men'])
    assert.equal(seriesAndNumber(text), undefined, text)
})
test('a link is found however GitHub writes it', async () => {
  const link = 'https://www.themoviedb.org/movie/129-spirited-away'
  for (const text of [
    link,
    `[Spirited Away](${link})`,
    `[${link}](${link})`,
    `<${link}>`,
    ` ${link}\n`,
  ])
    assert.deepEqual(await fromLink('film', text), { id: '129' }, text)
  assert.equal(await fromLink('film', 'Spirited Away (2001)'), undefined)
})
test('the game search leaves out packs, seasons and special editions', async () => {
  let query = ''
  globalThis.fetch = (async (input: any, init: any) => {
    if (String(input).includes('oauth2/token')) return Response.json({ access_token: 'x' })
    query = init.body
    return Response.json([])
  }) as typeof fetch
  await search('game', 'Overwatch "2"')
  assert.match(query, /^search "Overwatch  2 "; /)
  assert.match(query, /where game_type != \(1,5,7,13,14\) & version_parent = null;/)
})
test('IGDB games and Comic Vine books are read', async () => {
  answer({
    'oauth2/token': { access_token: 'x' },
    'v4/games': [
      {
        id: 7,
        name: 'G',
        first_release_date: 1577836800,
        url: 'u',
        cover: { image_id: 'abc' },
        involved_companies: [
          { developer: true, company: { name: 'Dev' } },
          { developer: false, company: { name: 'Pub' } },
        ],
      },
    ],
    'api/issue/4000-3': {
      status_code: 1,
      results: {
        name: 'Vol. 1',
        issue_number: '1',
        volume: { name: 'Saga' },
        cover_date: '2012-10-01',
        image: { medium_url: 'm' },
        site_detail_url: 'd',
        person_credits: [
          { name: 'W', role: 'writer' },
          { name: 'A', role: 'artist' },
        ],
      },
    },
  })
  const g = await lookup({ type: 'game', id: '7' })
  assert.deepEqual(
    [g.creator, g.year, g.cover],
    ['Dev', 2020, 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/abc.jpg'],
  )
  const c = await lookup({ type: 'comic', id: '4000-3' })
  assert.deepEqual([c.title, c.creator, c.year], ['Saga: Vol. 1', 'W', 2012])
})
test('errors never show a key', async () => {
  answer({})
  await assert.rejects(
    search('comic', 'x'),
    (e: Error) => /404/.test(e.message) && !e.message.includes('secret-key'),
  )
})
test('links are understood, and links to the wrong place refused', async () => {
  assert.deepEqual(await fromLink('film', 'https://www.themoviedb.org/movie/603-the-matrix'), {
    id: '603',
  })
  assert.deepEqual(await fromLink('tv', 'https://www.themoviedb.org/tv/1396-x/season/2'), {
    id: '1396',
    season: 2,
  })
  assert.deepEqual(await fromLink('comic', 'https://comicvine.gamespot.com/saga-1/4000-12/'), {
    id: '4000-12',
  })
  assert.equal(await fromLink('film', 'Dune'), undefined)
  await assert.rejects(fromLink('film', 'https://example.com/movie/603'), /not a TMDB page/)
})

const item: Item = { type: 'film', id: '1', title: 'X', runs: [{ outcome: 'finished' }] }
const now = Date.parse('2026-12-29')
const old = (days: number) => ({
  'film:1': { url: 'old', fetched: new Date(now - days * 86_400_000).toISOString() },
})
const down = async () => {
  throw new Error('TMDB did not answer.')
}
const up = async () => ({ url: 'new' })
test('details: fresh ones are reused, older ones refreshed, very old ones never shown', async () => {
  const log = () => {}
  assert.equal((await refresh([item], old(1), { now, look: down, log }))['film:1'].url, 'old')
  assert.equal((await refresh([item], old(20), { now, look: up, log }))['film:1'].url, 'new')
  assert.equal((await refresh([item], old(20), { now, look: down, log }))['film:1'].url, 'old')
  await assert.rejects(refresh([item], old(200), { now, look: down, log }), /Could not get details/)
  await assert.rejects(refresh([item], {}, { now, look: down, log }), /did not answer/)
  assert.deepEqual(await refresh([], old(1), { now, log }), {}, 'deleted entries leave the cache')
})
test('details: a series is looked up again when it gets a new issue', async () => {
  const series = (...n: string[]) =>
    ({
      type: 'comic',
      id: '4050-1',
      title: 'S',
      runs: [],
      issues: n.map((number) => ({ number })),
    }) as Item
  let calls = 0
  const look = async (i: Item) => {
    calls++
    return { url: 'u', issueCovers: Object.fromEntries(i.issues!.map((x) => [x.number, null])) }
  }
  const cache = await refresh([series('1')], {}, { look })
  await refresh([series('1')], cache, { look })
  assert.equal(calls, 1)
  await refresh([series('1', '2')], cache, { look })
  assert.equal(calls, 2)
})
test('a series gets the covers of its issues, over several pages, and of an annual filed elsewhere', async () => {
  const page = (from: number, n: number) => ({
    status_code: 1,
    results: Array.from({ length: n }, (_, i) => ({
      issue_number: String(from + i),
      image: { small_url: `https://c/${from + i}.jpg` },
    })),
  })
  answer({
    'offset=100': page(101, 5),
    '/issues/': page(1, 100),
    '/issue/4000-9/': { status_code: 1, results: { image: { small_url: 'https://c/annual.jpg' } } },
    '/volume/': {
      status_code: 1,
      results: { name: 'S', start_year: '2024', site_detail_url: 'u' },
    },
  })
  const issues = [
    { number: '2' },
    { number: '103' },
    { number: '500' },
    { number: 'Annual', id: '4000-9' },
  ]
  const { issueCovers } = await lookup({ type: 'comic', id: '4050-1', issues })
  assert.deepEqual(issueCovers, {
    2: 'https://c/2.jpg',
    103: 'https://c/103.jpg',
    500: null,
    Annual: 'https://c/annual.jpg',
  })
})
