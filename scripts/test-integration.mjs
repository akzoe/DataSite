import { globSync } from 'node:fs'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { spawnSync } from 'node:child_process'

const files = globSync('tests/*.test.mjs').sort()
const recovery = 'tests/faults.test.mjs'
if (!files.includes(recovery)) throw Error('Missing recovery tests')

if (process.env.DATASITE_FULL_DELAY === '1' && process.argv.length === 2) {
  const suite = run({
    files: [recovery, ...files.filter((file) => file !== recovery)],
    concurrency: 2,
  })
  suite.on('test:fail', () => {
    process.exitCode = 1
  })
  suite.compose(new spec()).pipe(process.stdout)
} else {
  const args = ['--test', '--test-concurrency=1', ...process.argv.slice(2), ...files]
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
