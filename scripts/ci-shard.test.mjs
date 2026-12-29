import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'ci-shards-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'tests'))
  const add = (name, body = '') =>
    writeFileSync(
      join(cwd, 'tests', `${name}.test.mjs`),
      `import { test } from 'node:test'
       import { writeFileSync } from 'node:fs'
       writeFileSync('${name}', '', { flag: 'wx' })
       test('${name}', (t) => { ${body} })`,
    )
  function run(shard, expected) {
    const env = { ...process.env, DATASITE_FULL_DELAY: '0' }
    delete env.NODE_TEST_CONTEXT
    const runner = fileURLToPath(new URL('./ci-shard.mjs', import.meta.url))
    const result = spawnSync(process.execPath, [runner, shard], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 15000,
    })
    assert.equal(result.status, expected, result.error?.message ?? result.stdout + result.stderr)
  }
  return {
    add,
    run,
    ran: () =>
      readdirSync(cwd)
        .filter((name) => name !== 'tests')
        .sort(),
  }
}

test('CI partitions the whole glob once, including new files, and forces real recovery', (t) => {
  const { add, run, ran } = fixture(t)
  add('browser')
  add('faults', `if (process.env.DATASITE_FULL_DELAY !== '1') throw Error('no delay')`)
  add('new')
  run('api', 0)
  assert.deepEqual(ran(), ['faults', 'new'])
  run('browser', 0)
  assert.deepEqual(ran(), ['browser', 'faults', 'new'])
})

for (const failing of ['faults', 'new']) {
  test(`CI rejects ${failing} failure and still runs both groups`, (t) => {
    const { add, run, ran } = fixture(t)
    for (const name of ['faults', 'new']) add(name, name === failing ? "throw Error('fixture')" : '')
    run('api', 1)
    assert.deepEqual(ran(), ['faults', 'new'])
  })
}

test('CI rejects missing recovery, empty shards and skipped tests', (t) => {
  const { add, run } = fixture(t)
  run('api', 1)
  add('faults')
  run('browser', 1)
  add('browser', 't.skip()')
  add('journey')
  run('browser', 1)
})
