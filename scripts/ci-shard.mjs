import { globSync } from 'node:fs'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { pipeline } from 'node:stream/promises'

const files = globSync('tests/*.test.mjs').sort()
const recovery = 'tests/faults.test.mjs'
if (!files.includes(recovery)) throw Error('Missing settlement recovery tests')

// Keep Chromium off the runner doing the exhaustive catalog sweep. New files
// default to the API shard, never to an implicit exclusion list.
const browserFiles = new Set([
  'tests/backoffice.test.mjs',
  'tests/browser.test.mjs',
  'tests/customer-console.test.mjs',
  'tests/feedback.test.mjs',
  'tests/journey.test.mjs',
])
const { browser = [], api = [] } = Object.groupBy(
  files.filter((file) => file !== recovery),
  (file) => (browserFiles.has(file) ? 'browser' : 'api'),
)

async function check(group) {
  if (!group.length) throw Error('Empty CI shard')
  const suite = run({ files: group, concurrency: 1, isolation: 'process' })
  let passed = false
  suite.on('test:summary', ({ file, success, counts }) => {
    if (!file) passed = success && counts.passed > 0 && !counts.skipped && !counts.todo
  })
  await pipeline(suite, new spec(), process.stdout, { end: false })
  if (!passed) process.exitCode = 1
}

switch (process.argv[2]) {
  case 'browser':
    await check(browser)
    break
  case 'api':
    // Never lend the clock's slot to another file, even when recovery fails early.
    process.env.DATASITE_FULL_DELAY = '1'
    await Promise.all([check([recovery]), check(api)])
    break
  default:
    throw Error('Expected browser or api')
}
