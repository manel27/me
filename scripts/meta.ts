// Before a build: fetches creators, years and covers for every entry into .cache/meta.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { loadKeys } from '../lib/keys.ts'
import { refresh } from '../lib/meta.ts'
import { readAll } from '../lib/store.ts'

const file = '.cache/meta.json'
loadKeys()
try {
  const cache = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const items = readAll(process.env.ME_DATA ?? 'data')
  const metas = await refresh(items, cache)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(file, JSON.stringify(metas, null, 2))
  console.log(`Details ready for ${items.length} entries.`)
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
