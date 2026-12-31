import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ago,
  average,
  byFinish,
  formatYear,
  change,
  history,
  issuesAverage,
  type Item,
  level,
  problems,
  repeats,
  slugify,
  status,
  statusText,
} from '../lib/item.ts'

const NOW = '2026-12-29'
const film = (runs: Item['runs'], more: Partial<Item> = {}): Item => ({
  type: 'film',
  id: '1',
  title: 'X',
  runs,
  ...more,
})
const game = (runs: Item['runs'], more: Partial<Item> = {}): Item => ({
  type: 'game',
  id: '1',
  title: 'G',
  runs,
  ...more,
})
const done = (ended?: string) => ({ ended, outcome: 'finished' as const })

test('finished items without a date are listed after the dated ones', () => {
  const items = [film([done()]), film([done('2024')]), film([done('2025-12-24')])]
  assert.deepEqual(
    items.sort(byFinish).map((x) => x.runs[0].ended),
    ['2025-12-24', '2024', undefined],
  )
})
test('a Christmas film keeps every finish date when it is repeated', () => {
  let x = film([done('2024-12-24')])
  x = change(x, { action: 'finish', date: '2025-12-24' }, NOW)
  x = change(x, { action: 'start', date: '2026-12-20' }, NOW)
  assert.equal(statusText(x), 'Watching · rewatch')
  x = change(x, { action: 'finish', date: '2026-12-24' }, NOW)
  assert.equal(status(x), 'finished')
  assert.deepEqual(
    x.runs.map((r) => r.ended),
    ['2024-12-24', '2025-12-24', '2026-12-24'],
  )
  assert.equal(repeats(x), '2 rewatches')
  assert.deepEqual(history(x), [
    'First finished: 24 December 2024',
    'Rewatch 1: 24 December 2025',
    'Rewatch 2: 24 December 2026 (started 20 December 2026)',
  ])
})
test('giving up on a repeat does not undo having finished it', () => {
  const x = change(film([done('2024'), { started: '2026-12-01' }]), { action: 'drop' }, NOW)
  assert.equal(status(x), 'finished')
  assert.equal(repeats(x), 'No repeats')
})
test('an ongoing game retires, comes back as ongoing, and is never finished or dropped', () => {
  const x = game([{ started: '2024' }], { endless: true })
  assert.equal(status(x), 'ongoing')
  assert.throws(() => change(x, { action: 'finish' }, NOW), /Retire it instead/)
  const r = change(x, { action: 'retire' }, NOW)
  assert.equal(status(r), 'retired')
  assert.equal(status(change(r, { action: 'start' }, NOW)), 'ongoing')
})
test('a game in progress can become ongoing, and nothing else can', () => {
  const ongoing = { action: 'ongoing' as const }
  const x = change(game([{ started: '2026-07' }], { rating: 9 }), ongoing, NOW)
  assert.equal(status(x), 'ongoing')
  assert.deepEqual([x.runs, x.rating], [[{ started: '2026-07' }], 9])
  assert.throws(() => change(x, ongoing, NOW), /already/)
  for (const type of ['film', 'book', 'tv', 'comic'] as const)
    assert.throws(
      () => change({ ...film([{ started: '2026' }]), type }, ongoing, NOW),
      /Only games can be ongoing/,
    )
  assert.throws(
    () => change(game([{ ended: '2025', outcome: 'dropped' }]), ongoing, NOW),
    /not in progress or finished/,
  )
  assert.throws(
    () => change(game([{ started: '2026' }]), { ...ongoing, date: '2026-02' }, NOW),
    /date/,
  )
})
test('a finished game can become ongoing, and its page tells both parts', () => {
  const x = change(
    game([{ started: '2026-07', ended: '2026-10-29', outcome: 'finished' }]),
    { action: 'ongoing', date: '2026-11' },
    NOW,
  )
  assert.equal(status(x), 'ongoing')
  assert.equal(statusText(x), 'Ongoing · finished')
  assert.equal(repeats(x), 'No repeats')
  const lines = [
    'First finished: 29 October 2026 (started July 2026)',
    'Ongoing from: November 2026',
  ]
  assert.deepEqual(history(x), lines)
  assert.throws(() => change(x, { action: 'finish' }, NOW), /already|Retire it instead/)
  const r = change(x, { action: 'retire' }, NOW)
  assert.equal(statusText(r), 'Retired · finished')
  assert.deepEqual(history(r), [...lines, 'Retired: 29 December 2026'])
})
test('only an ongoing game can be stopped, so nothing is dropped by mistake', () => {
  for (const x of [film([{ started: '2026' }]), game([{ started: '2026' }])])
    assert.throws(() => change(x, { action: 'retire' }, NOW), /not an ongoing game/)
})
test('changes that make no sense are refused', () => {
  const open = film([{ started: '2026-12-01' }])
  assert.throws(() => change(open, { action: 'start' }, NOW), /already have/)
  assert.throws(() => change(film([done('2024')]), { action: 'drop' }, NOW), /not in progress/)
  assert.throws(
    () => change(open, { action: 'finish', date: '2026-11-01' }, NOW),
    /before it starts/,
  )
  assert.throws(() => change(open, { action: 'finish', date: '2027-01-01' }, NOW), /future/)
  assert.throws(() => change(open, { action: 'finish', date: '2026-02-31' }, NOW), /not a date/)
  assert.throws(() => change(open, {}, NOW), /Nothing changed/)
  assert.throws(() => change(open, { date: '2026-12-02', rating: 3 }, NOW), /needs an action/)
})
test('a change leaves the original untouched and only edits what was given', () => {
  const x = film([done('2024')], { rating: 7, favourite: true, tags: ['a'], review: 'Old.' })
  const y = change(x, { rating: 9 }, NOW)
  assert.equal(x.rating, 7)
  assert.deepEqual(y, { ...x, rating: 9 })
  assert.equal(change(x, { favourite: false }, NOW).favourite, undefined)
})
test('bad entries are caught', () => {
  assert.deepEqual(problems(film([done()]), NOW), [])
  for (const bad of [
    film([]),
    film([{}]),
    film([{ started: '2026' }, done('2026')]),
    film([done('2026')], { rating: 11 }),
    film([done('2026')], { rating: 7.3 }),
    film([done('2026')], { rating: 0.5 }),
    film([done('2026')], { platform: 'PC' }),
    film([done('2026')], { scores: { art: 5 } }),
    game([done('2026')], { scores: {} }),
    game([done('2026')], { scores: { art: 10.5 } }),
    game([done('2026')], { scores: { fun: 5 } as Item['scores'] }),
    film([done('2026')], { season: 1 }),
    film([done('2026')], { endless: true }),
    game([done('2026')], { endless: true }),
    film([done('2026')], { spoilers: true }),
    film([done('2026')], { details: { cover: '../x.png' } }),
    film([done('2026')], { details: { year: 19.5 } }),
    { ...film([done('2026')]), type: 'tv' as const },
    { ...film([done('2026')]), id: '../x' },
    { ...film([done('2026')]), nots: 1 } as Item,
  ])
    assert.notDeepEqual(problems(bad, NOW), [], JSON.stringify(bad))
})
test('an entry the source does not have, and a corrected year, are allowed', () => {
  assert.deepEqual(problems(game([done('2024')], { id: 'own-pokemon-prism' }), NOW), [])
  assert.deepEqual(problems(film([done()], { details: { year: -750, creator: 'H' } }), NOW), [])
  assert.deepEqual([formatYear(-750), formatYear(1955)], ['750 BC', '1955'])
})
test('a series read issue by issue is neither finished nor in progress', () => {
  const x: Item = {
    ...film([], {
      issues: [{ number: '4', rating: 9 }, { number: '5' }, { number: '6', rating: 6 }],
    }),
    type: 'comic',
    id: '4050-1',
  }
  assert.deepEqual(problems(x, NOW), [])
  assert.deepEqual([status(x), statusText(x), issuesAverage(x)], ['issues', '3 issues read', 7.5])
  assert.deepEqual([history(x), repeats(x)], [[], '3 issues read'])
  const read = (issue: object) => problems({ ...x, issues: [{ number: '4', ...issue }] })
  assert.deepEqual(read({ review: 'Good.', spoilers: true, id: '4000-12' }), [])
  for (const wrong of [{ review: ' ' }, { spoilers: true }, { id: '12' }])
    assert.match(read(wrong).join(), /Issues need/)
  const twice = { ...x, issues: [{ number: '4' }, { number: '4' }] }
  assert.notDeepEqual(problems(twice, NOW), [])
  assert.notDeepEqual(problems({ ...x, type: 'film', id: '1' }, NOW), [])
  assert.equal(status(change(x, { action: 'finish', date: '2026' }, NOW)), 'finished')
})
test('every rating from 1 to 10 has the name the owner chose', () => {
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => level(i + 1).label),
    [
      'Very bad',
      'Very bad',
      'Very bad',
      'Bad',
      'Meh',
      'Meh',
      'Good',
      'Good',
      'Very good',
      'Perfect',
    ],
  )
})
test('a half point stays in the level below', () => {
  assert.deepEqual(
    [3.5, 4.5, 6.5, 8.5, 9.5].map((n) => level(n).label),
    ['Very bad', 'Bad', 'Meh', 'Good', 'Very good'],
  )
})
test('a game keeps scores for its parts, and the average counts only those given', () => {
  const x = game([done('2026')], {
    rating: 8.5,
    scores: { story: 0, gameplay: 9.5, art: 8 },
    platform: 'PS4',
  })
  assert.deepEqual(problems(x, NOW), [])
  assert.equal(average(x.scores!), 5.83)
})
test('"started ... ago" reads naturally', () => {
  const cases = {
    '2026-12-29': 'today',
    '2026-12-28': 'yesterday',
    '2026-12-20': '9 days ago',
    '2026-12-08': '3 weeks ago',
    '2026-06-29': '6 months ago',
    '2023-12-01': '3 years ago',
    '2026-11': 'in November 2026',
  }
  for (const [d, text] of Object.entries(cases)) assert.equal(ago(d, NOW), text)
})
test('page addresses are plain, whatever the title', () => {
  assert.equal(slugify("Amélie: L'été / #1"), 'amelie-lete-1')
  assert.equal(slugify('千と千尋'), '')
})
