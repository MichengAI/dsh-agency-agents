import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

// Tests must never read or persist data in the user's active DSH home.
const previousHome = process.env.DSH_HOME
const home = mkdtempSync(join(tmpdir(), 'agency-unit-home-'))
process.env.DSH_HOME = home
afterAll(() => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  rmSync(home, { recursive: true, force: true })
})
