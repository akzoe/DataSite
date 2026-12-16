import { existsSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const task = process.argv[2] ?? 'local'
const db = 'c79de75a-93fa-4190-8491-b2798d366f31'
export function protect(path, data) {
  writeFileSync(path, data, { flag: 'wx', mode: 0o600 })
}
const bindings = () => ({
  AUTH_SECRET: randomBytes(40).toString('base64url'),
  DATA_KEY: randomBytes(32).toString('base64url'),
})
if (task === 'local') {
  if (!existsSync('.dev.vars'))
    protect(
      '.dev.vars',
      Object.entries(bindings())
        .map(([key, val]) => key + '=' + val)
        .join('\n') + '\n',
    )
  execFileSync('cf', ['d1', 'migrations', 'apply', db, '--local'], { stdio: 'inherit' })
} else if (task === 'secrets') {
  protect('.deployment.local', JSON.stringify(bindings(), null, 2) + '\n')
  console.log('Created local bindings (0600). Existing files are never replaced.')
} else if (task === 'bootstrap') {
  await (await import('./remote.mjs')).bootstrap()
} else {
  throw Error('Use local, secrets or bootstrap')
}
