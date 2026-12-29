import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const keyFile = join(homedir(), 'me-library.env')
/** On the PC the keys are in a private file outside the project. In GitHub Actions they are secrets. */
export function loadKeys() {
  if (existsSync(keyFile)) process.loadEnvFile(keyFile)
}
