import { globSync } from 'node:fs'
import { availableParallelism, loadavg } from 'node:os'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'

if (process.argv.length !== 2) throw Error('Run npm run test:overlap without filters')
const files = globSync('tests/*.test.mjs').sort()
const recovery = 'tests/faults.test.mjs'
if (!files.includes(recovery)) throw Error('Missing recovery tests')

process.env.DATASITE_FULL_DELAY = '1'
const cpus = availableParallelism()
const overlap = cpus >= 2 && (process.env.CI === 'true' || loadavg()[0] < cpus - 1)
console.log(
  overlap ? 'Running recovery alongside the serial suite' : 'Limited capacity, running serially',
)
const groups = overlap ? [[recovery], files.filter((file) => file !== recovery)] : [files]
for (const group of groups) {
  if (group.length === 0) continue
  const suite = run({ files: group, concurrency: 1, isolation: 'process' })
  suite.on('test:fail', () => {
    process.exitCode = 1
  })
  suite.compose(new spec()).pipe(process.stdout)
}
