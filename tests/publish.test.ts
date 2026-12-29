// The whole phone-form path against a real git remote; only GitHub's API and `gh` are stand-ins.
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { test } from 'node:test'
import { UPDATE_LABELS } from '../lib/form.ts'

const script = resolve('scripts/issue.ts')
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.test',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.test',
}
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' })

const calls: { path: string; body: any }[] = []
const server = createServer(async (req, res) => {
  let text = ''
  for await (const part of req) text += part
  if (text) calls.push({ path: `${req.method} ${req.url}`, body: JSON.parse(text) })
  res.setHeader('Content-Type', 'application/json').end('[]')
})

test('an update is saved, published and answered; two at once both survive; strangers are ignored', async (t) => {
  await new Promise<void>((r) => server.listen(0, r))
  t.after(() => server.close())
  const root = mkdtempSync(join(tmpdir(), 'me-'))
  const remote = join(root, 'remote.git')
  git(root, 'init', '-q', '--bare', '-b', 'data', remote)
  const seed = join(root, 'seed')
  git(root, 'clone', '-q', remote, seed)
  git(seed, 'checkout', '-q', '-B', 'data')
  cpSync('sample-data/items', join(seed, 'items'), { recursive: true })
  git(seed, 'add', '.')
  git(seed, 'commit', '-qm', 'seed')
  git(seed, 'push', '-q', 'origin', 'data')
  const bin = join(root, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${root}/gh.log"\n`)
  chmodSync(join(bin, 'gh'), 0o755)

  const send = (number: number, which: string, sender = 'me') => {
    const cwd = join(root, `run${number}`)
    mkdirSync(cwd)
    git(cwd, 'clone', '-q', '-b', 'data', remote, 'data')
    const answers: Record<string, string> = {
      'Which item': which,
      'What happened': 'Nothing, just editing',
      Rating: '1 · Very bad',
      Favourite: 'No change',
      Review: '$(touch hacked) `touch hacked`',
    }
    const event = {
      sender: { login: sender },
      repository: { owner: { login: 'me' }, full_name: 'me/me' },
      issue: {
        number,
        user: { login: sender },
        body: UPDATE_LABELS.map((l) => `### ${l}\n\n${answers[l] ?? '_No response_'}`).join('\n\n'),
      },
    }
    writeFileSync(join(cwd, 'event.json'), JSON.stringify(event))
    return new Promise<void>((done, fail) =>
      execFile(
        process.execPath,
        [script],
        {
          cwd,
          env: {
            ...env,
            PATH: `${bin}${delimiter}${process.env.PATH}`,
            GITHUB_EVENT_PATH: join(cwd, 'event.json'),
            GITHUB_API_URL: `http://localhost:${(server.address() as AddressInfo).port}`,
            SITE_URL: 'https://x.test/',
          },
        },
        (e, out, err) => (e ? fail(new Error(out + err)) : done()),
      ).on('error', fail),
    )
  }
  await Promise.all([send(1, 'Gravel Kings'), send(2, 'Orbit of Regret'), send(3, 'Tidewright')])
  await send(4, 'Mother of Lanterns', 'stranger')

  git(seed, 'pull', '-q', 'origin', 'data')
  const rating = (slug: string) =>
    JSON.parse(readFileSync(join(seed, 'items', `${slug}.json`), 'utf8')).rating
  assert.deepEqual(
    ['gravel-kings', 'orbit-of-regret', 'tidewright', 'mother-of-lanterns'].map(rating),
    [1, 1, 1, 9],
  )
  assert.equal(readFileSync(join(root, 'gh.log'), 'utf8').trim().split('\n').length, 3)
  assert.ok(!existsSync(join(root, 'run1', 'hacked')), 'a review is never run as a command')
  const first = calls.filter((c) => c.path.includes('/issues/1'))
  assert.match(first[0].body.body, /https:\/\/x\.test\/items\/gravel-kings\//)
  assert.equal(first[1].body.state, 'closed')
  assert.ok(!calls.some((c) => c.path.includes('/issues/4')))
})
