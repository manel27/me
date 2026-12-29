import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { FORMS } from '../scripts/forms.ts'
import { ADD_LABELS, draft, fields, parseDate, UPDATE_LABELS } from '../lib/form.ts'
import { handle, recall, remember, type Tools } from '../lib/issue.ts'
import { add, find, readAll } from '../lib/store.ts'

const NONE = '_No response_'
const body = (labels: string[], values: Record<string, string>) =>
  labels.map((l) => `### ${l}\n\n${values[l] ?? NONE}`).join('\n\n')
const added = (v: Record<string, string>) =>
  body(ADD_LABELS, {
    Type: 'Film',
    'Title or link': 'Dune',
    Status: 'Finished',
    Rating: 'Not rated',
    Favourite: 'No',
    ...v,
  })
const updated = (v: Record<string, string>) =>
  body(UPDATE_LABELS, {
    'What happened': 'Finished it',
    Rating: 'No change',
    Favourite: 'No change',
    ...v,
  })

const tools = (more: Partial<Tools> = {}): Tools => ({
  entries: () => readAll('sample-data'),
  search: async () => [
    { id: '10', title: 'Dune', hint: '1984', url: 'https://www.themoviedb.org/movie/10' },
    { id: '20', title: 'Dune [x](http://evil) @someone', hint: '2021' },
  ],
  fromLink: async (_, text) => (text.includes('https://') ? { id: '99' } : undefined),
  lookup: async ({ id }) => ({ title: `Title ${id}` }),
  ...more,
})

test('adding asks which match, and a reply of 2 picks the second', async () => {
  const text = added({
    Rating: '8 · Good',
    Favourite: 'Yes',
    Tags: 'Desert, sci-fi, desert',
    'Finished or dropped': '24/12/2025',
    Review: 'Sand.\n\n### Type\n\nstill the review',
  })
  const first = await handle({ body: text }, tools())
  assert.equal(first.do, 'ask')
  if (first.do !== 'ask') return
  assert.match(first.question, /1\. \[Dune\]\(https:\/\/www\.themoviedb\.org\/movie\/10\) \(1984\)/)
  assert.doesNotMatch(first.question, /[^\\]\]\(http:\/\/evil/, 'a title cannot add a link')
  assert.match(
    first.question,
    /\[Search TMDB\]\(https:\/\/www\.themoviedb\.org\/search\/movie\?query=Dune\)/,
  )
  assert.ok(!first.question.includes('@someone'), 'a title cannot mention people')
  const offered = recall(`${first.question}\n\n${remember(first.ids)}`)
  const second = await handle({ body: text, reply: ' 2 ', offered }, tools())
  assert.deepEqual(second.do === 'add' && JSON.parse(JSON.stringify(second.item)), {
    type: 'film',
    id: '20',
    title: 'Title 20',
    runs: [{ ended: '2025-12-24', outcome: 'finished' }],
    rating: 8,
    favourite: true,
    tags: ['desert', 'sci-fi'],
    review: 'Sand.\n\n### Type\n\nstill the review',
  })
})
test('a link skips the question', async () => {
  const r = await handle(
    { body: added({ 'Title or link': 'https://www.themoviedb.org/movie/99' }) },
    tools(),
  )
  assert.equal(r.do === 'add' && r.item.id, '99')
})
test('a link can be sent as a reply, after a list or after nothing was found', async () => {
  const reply = '[the page](https://www.themoviedb.org/movie/99)'
  for (const offered of [['10', '20'], undefined]) {
    const r = await handle({ body: added({ Rating: '8 · Good' }), reply, offered }, tools())
    assert.equal(r.do === 'add' && `${r.item.id} ${r.item.rating}`, '99 8')
  }
  await assert.rejects(
    handle({ body: added({ 'Title or link': 'Dune (x)' }) }, tools({ search: async () => [] })),
    /Nothing found.*search\/movie\?query=Dune\+%28x%29\)/,
  )
})
test('ordinary comments and unrelated issues do nothing; a wrong number is explained', async () => {
  assert.equal(
    (await handle({ body: added({}), reply: 'thanks', offered: ['1'] }, tools())).do,
    'ignore',
  )
  assert.equal((await handle({ body: added({}), reply: '1' }, tools())).do, 'ignore')
  assert.equal((await handle({ body: 'hello' }, tools())).do, 'ignore')
  await assert.rejects(
    handle({ body: added({}), reply: '5', offered: ['1', '2'] }, tools()),
    /from 1 to 2/,
  )
})
test('TV without a season is refused before anything is saved', async () => {
  await assert.rejects(handle({ body: added({ Type: 'TV' }) }, tools()), /season/)
})
test('updating by title, by page link, and when two items match', async () => {
  const one = await handle(
    { body: updated({ 'Which item': 'lantern courier', When: '2026-12-28' }) },
    tools(),
  )
  assert.equal(one.do === 'save' && one.entry.runs.at(-1)!.outcome, 'finished')
  const link = await handle(
    {
      body: updated({
        'Which item': 'https://manel27.github.io/me/items/the-tinsel-heist/',
        'What happened': 'Nothing, just editing',
        Rating: '9 · Very good',
      }),
    },
    tools(),
  )
  assert.equal(link.do === 'save' && link.entry.rating, 9)
  const two = await handle({ body: updated({ 'Which item': 'harbour office' }) }, tools())
  assert.equal(two.do === 'ask' && two.ids.length, 2)
  await assert.rejects(
    handle({ body: updated({ 'Which item': 'nope' }) }, tools()),
    /not in your library/,
  )
})
test('the forms on GitHub match what the code reads', () => {
  for (const [file, text] of Object.entries(FORMS))
    assert.equal(
      readFileSync(`.github/ISSUE_TEMPLATE/${file}`, 'utf8'),
      text,
      `${file}: run node scripts/forms.ts`,
    )
  const labels = (t: string) => [...t.matchAll(/label: "(.*)"/g)].map((m) => m[1])
  assert.deepEqual(labels(FORMS['1-add.yml']), ADD_LABELS)
  assert.deepEqual(labels(FORMS['2-update.yml']), UPDATE_LABELS)
})
test('Windows line endings and empty answers are read correctly', () => {
  const f = fields(added({ Tags: 'a' }).replaceAll('\n', '\r\n'), ADD_LABELS)
  assert.equal(f.Season, '')
  assert.equal(f.Tags, 'a')
  assert.equal(draft(f, '2026-12-29').rating, undefined)
})
test('dates can be typed several ways', () => {
  assert.equal(parseDate('3/1/2026'), '2026-01-03')
  assert.equal(parseDate('yesterday', '2026-01-01'), '2025-12-31')
  assert.equal(parseDate(' '), undefined)
  for (const text of ['2025-1', '2025-01', '1/2025', '2025/1'])
    assert.equal(parseDate(text), '2025-01')
  assert.equal(parseDate('2025-1-3'), '2025-01-03')
  assert.equal(parseDate('2025'), '2025')
})
test('entries never overwrite each other and duplicates are refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'me-'))
  const item = {
    type: 'film' as const,
    id: '1',
    title: 'Dune',
    runs: [{ outcome: 'finished' as const }],
  }
  assert.equal(add(dir, item).slug, 'dune')
  assert.equal(add(dir, { ...item, id: '2' }).slug, 'dune-film')
  assert.equal(add(dir, { ...item, id: '3' }).slug, 'dune-2')
  assert.equal(add(dir, { ...item, id: '4', title: '千' }).slug, 'film')
  assert.throws(() => add(dir, item), /already there/)
  assert.equal(readAll(dir).length, 4)
  assert.equal(find(readAll(dir), 'DUNE').length, 3)
})
