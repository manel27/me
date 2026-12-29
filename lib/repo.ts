// Saves entries to the "data" branch, checked out in the data/ folder, and asks for a new build.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const run = (cmd: string, args: string[], cwd = '.') =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** data/ must be its own checkout: otherwise git would act on the code around it. */
export function assertData(dir: string) {
  if (!existsSync(join(dir, '.git')))
    throw new Error(`${dir}/ is not a checkout of the data branch. See "Set up" in README.md.`)
  const branch = run('git', ['branch', '--show-current'], dir)
  if (branch !== 'data') throw new Error(`${dir}/ is on "${branch}", not on the data branch.`)
}

export const pull = (dir: string) => run('git', ['pull', '--rebase', 'origin', 'data'], dir)

export async function publish(dir: string, message: string) {
  run('git', ['add', '--all', 'items'], dir)
  run('git', ['commit', '-m', message], dir)
  // Another entry may land at the same moment, so catch up and try again.
  for (let attempt = 1; ; attempt++) {
    try {
      run('git', ['push', 'origin', 'data'], dir)
      break
    } catch (e) {
      if (attempt === 5)
        throw new Error(`Saved, but could not send it to GitHub: ${(e as Error).message}`)
      await new Promise((r) => setTimeout(r, attempt * 1000))
      pull(dir)
    }
  }
  run('gh', ['workflow', 'run', 'deploy.yml', '--ref', 'main'])
}
