import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as s from '../lib/stats.ts'

const e = (o: Partial<s.Fact>): s.Fact => ({
  type: 'game',
  id: '1',
  title: 'X',
  slug: 'x',
  runs: [{ ended: '2020', outcome: 'finished' }],
  ...o,
})

test('levels count each type apart, and only what is rated', () => {
  const [film, game] = s.levels([e({ rating: 9.5 }), e({}), e({ type: 'film', rating: 3 })])
  assert.deepEqual(film, { type: 'film', total: 1, counts: [1, 0, 0, 0, 0, 0] })
  assert.deepEqual(game, { type: 'game', total: 1, counts: [0, 0, 0, 0, 1, 0] })
})
test('the final rating is compared with the average, never mixed', () => {
  const scores = { story: 8, art: 7.5 }
  assert.equal(s.gapKey(e({ rating: 8, scores })), 'same')
  assert.equal(s.gapKey(e({ rating: 7, scores })), 'lower')
  assert.equal(s.gapKey(e({ rating: 8.5, scores })), 'higher')
  assert.equal(s.gapKey(e({ scores })), undefined)
})
test('the part that follows the final rating comes first', () => {
  const games = [2, 5, 9].map((n) =>
    e({ rating: n, scores: { story: 10 - n, gameplay: n, soundtrack: 5, art: 5 } }),
  )
  const found = s.parts(games)
  assert.equal(found[0].label, 'Gameplay')
  assert.equal(found.at(-1)!.label, 'Story')
})
test('names need enough entries, share a joint work, and leave series out', () => {
  const list = [
    e({ creator: 'A, B', rating: 8 }),
    e({ creator: 'A, A', rating: 6 }),
    e({ creator: 'A', rating: undefined }),
    e({ creator: '', rating: 7 }),
    e({ creator: '', rating: 7 }),
    e({ type: 'comic', creator: 'B', rating: 9, issues: [{ number: '1' }] }),
  ]
  assert.deepEqual(s.names(list, 2), [{ who: 'A', mean: 7, count: 2 }])
  assert.equal(s.names(list, 1)[0].who, 'B')
})
test('a world matches whole words without accents, and can leave entries out', () => {
  const w = { name: 'Homer', titles: ['Iliada', 'The Odyssey'], not: ['no'] }
  assert.ok(s.belongs(e({ title: 'Ilíada' }), w))
  assert.ok(!s.belongs(e({ title: 'Super Mario Odyssey' }), w))
  assert.ok(!s.belongs(e({ title: 'The Odyssey', slug: 'no' }), w))
  assert.throws(() => s.checkWorlds([w], [e({})]), /no entry called "no"/)
  assert.throws(() => s.checkWorlds([{ name: 'Empty', titles: ['?'] }], []), /list of titles/)
})
test('a world needs two media, and a series counts with the average of its issues', () => {
  const list = [
    e({ title: 'Bat', rating: 6 }),
    e({
      title: 'Bat',
      type: 'comic',
      issues: [
        { number: '1', rating: 8 },
        { number: '2', rating: 9 },
      ],
    }),
  ]
  const worlds = [{ name: 'Bat', titles: ['Bat'] }]
  assert.deepEqual(s.worldStats(list, worlds)[0].media, [
    { type: 'comic', mean: 8.5, count: 1 },
    { type: 'game', mean: 6, count: 1 },
  ])
  assert.deepEqual(s.worldStats([list[0]], worlds), [])
})
test('years skip none, and count a game once in each year it touched', () => {
  const list = [e({ runs: [{ started: '2018-02', ended: '2020', outcome: 'finished' }] }), e({})]
  assert.deepEqual(
    s.perYear(list).map((y) => [y.year, y.count]),
    [
      [2018, 1],
      [2019, 0],
      [2020, 2],
    ],
  )
  assert.deepEqual(s.perYear([]), [])
})
test('decades are in order, with everything old together', () => {
  const list = [1994, -750, 1955, 1605].map((year) => e({ year, rating: 7 }))
  assert.deepEqual(
    s.perDecade(list, 1).map((d) => [s.decadeName(d.key), d.count]),
    [
      ['Before 1900', 2],
      ['1950s', 1],
      ['1990s', 1],
    ],
  )
})
test('only what was finished more than once is a repeat', () => {
  const run = { outcome: 'finished' as const }
  const list = [e({}), e({ title: 'Twice', runs: [run, run] })]
  assert.deepEqual(
    s.again(list).map((r) => [r.entry.title, r.times]),
    [['Twice', 2]],
  )
})
