import { globSync } from 'node:fs'
import { availableParallelism, loadavg } from 'node:os'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'

if (process.argv.length !== 2) throw Error('Run npm run test:overlap without filters')
const files = globSync('tests/*.test.mjs').sort()
const recovery = 'tests/faults.test.mjs'
if (!files.includes(recovery)) throw Error('Missing recovery tests')

process.env.DATASITE_FULL_DELAY = '1'
const overlap = loadavg()[0] < availableParallelism() - 1
console.log(overlap ? 'Recovery first, at most two files' : 'Limited capacity, running serially')
const suite = run({
  files: overlap ? [recovery, ...files.filter((file) => file !== recovery)] : files,
  concurrency: overlap ? 2 : 1,
  isolation: 'process',
})
suite.on('test:fail', () => {
  process.exitCode = 1
})
suite.compose(new spec()).pipe(process.stdout)
