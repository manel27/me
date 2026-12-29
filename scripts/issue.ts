// Run by .github/workflows/entry.yml. Everything typed by a person is read from the event file,
// never pasted into a shell command.
import { appendFileSync, readFileSync } from 'node:fs'
import { handle, recall, remember } from '../lib/issue.ts'
import { name } from '../lib/item.ts'
import { assertData, publish, pull } from '../lib/repo.ts'
import { fromLink, lookup, search } from '../lib/sources.ts'
import { add, readAll, save } from '../lib/store.ts'

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, 'utf8'))
const { issue, comment, repository, sender } = event
const owner = repository.owner.login
// The workflow checks this too. Only the owner's own issues and replies count.
if (sender.login !== owner || issue.user.login !== owner) {
  console.log('Not from the owner: ignored.')
  process.exit(0)
}

async function github(path: string, method = 'GET', body?: object) {
  const res = await fetch(`${process.env.GITHUB_API_URL}/repos/${repository.full_name}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
    },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${method} ${path}`)
  return res.json()
}
const say = (body: string) => github(`/issues/${issue.number}/comments`, 'POST', { body })

const dir = 'data'
try {
  assertData(dir)
  let offered: string[] | undefined
  if (comment) {
    const comments: any[] = await github(`/issues/${issue.number}/comments?per_page=100`)
    offered = comments
      .filter((c) => c.user.login === 'github-actions[bot]')
      .map((c) => recall(c.body))
      .findLast(Boolean)
  }
  const result = await handle(
    { body: issue.body ?? '', reply: comment?.body, offered },
    { entries: () => readAll(dir), search, fromLink, lookup },
  )
  if (result.do === 'ask') await say(`${result.question}\n\n${remember(result.ids)}`)
  if (result.do === 'add' || result.do === 'save') {
    pull(dir)
    let entry
    if (result.do === 'add') entry = add(dir, result.item)
    else save(dir, (entry = result.entry))
    await publish(dir, `${result.do === 'add' ? 'Add' : 'Update'} ${name(entry)}`)
    await say(
      `Saved. It will be on the site in a few minutes: ${process.env.SITE_URL}items/${entry.slug}/`,
    )
    await github(`/issues/${issue.number}`, 'PATCH', { state: 'closed', state_reason: 'completed' })
  }
} catch (e) {
  const message = (e as Error).message
  appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? '/dev/null', `${message}\n`)
  console.error(message)
  await say(
    `That didn't work: ${message}\n\nYou can also edit the form above and save it to try again.`,
  )
  process.exitCode = 1
}
