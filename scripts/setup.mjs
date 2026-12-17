import { existsSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dbId } from '../src/packages/verification/target.mjs'

if (process.argv[2] && process.argv[2] !== 'local') throw Error('Setup is local only')
if (!existsSync('.dev.vars')) {
  const secret = (bytes) => randomBytes(bytes).toString('base64url')
  writeFileSync('.dev.vars', `AUTH_SECRET=${secret(40)}\nDATA_KEY=${secret(32)}\n`, {
    flag: 'wx',
    mode: 0o600,
  })
}
execFileSync('cf', ['d1', 'migrations', 'apply', dbId, '--local'], { stdio: 'inherit' })
