import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

function runnerSandbox(t, cpus, load) {
  mkdirSync('tmp', { recursive: true })
  const cwd = mkdtempSync('tmp/runner-')
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(`${cwd}/tests`)
  writeFileSync(
    `${cwd}/probe.mjs`,
    `
    import os from 'node:os'
    import { syncBuiltinESMExports } from 'node:module'
    os.availableParallelism = () => ${cpus}
    os.loadavg = () => ${JSON.stringify(load)}
    syncBuiltinESMExports()
  `,
  )
  function fixture(name, body) {
    writeFileSync(
      `${cwd}/tests/${name}.test.mjs`,
      `
      import { existsSync, writeFileSync } from 'node:fs'
      import { setTimeout as delay } from 'node:timers/promises'
      import assert from 'node:assert/strict'
      const mark = name => writeFileSync(name, '', { flag: 'wx' })
      async function waitFor(name) {
        for (let i = 0; i < 500 && !existsSync(name); i++) await delay(10)
        assert.ok(existsSync(name), 'no overlap with ' + name)
      }
      ${body}
    `,
    )
  }
  const run = (env = {}) => {
    const merged = { ...process.env, DATASITE_FULL_DELAY: '0', CI: '', ...env }
    delete merged.NODE_TEST_CONTEXT
    return spawnSync(
      process.execPath,
      ['--import', './probe.mjs', resolve('scripts/test-integration.mjs')],
      { cwd, env: merged, encoding: 'utf8', timeout: 15000 },
    )
  }
  return { cwd, fixture, run }
}

function overlapFixtures(fixture) {
  fixture(
    'faults',
    `
    assert.equal(process.env.DATASITE_FULL_DELAY, '1')
    await waitFor('started')
    mark('recovered')
  `,
  )
  fixture(
    'a',
    `
    mark('started')
    await waitFor('recovered')
    await delay(400)
    mark('finished')
  `,
  )
  fixture(
    'b',
    `
    assert.ok(existsSync('finished'), 'ordinary files overlapped')
    mark('last')
  `,
  )
}

function assertOverlapped(result, cwd) {
  assert.equal(result.status, 0, result.error?.message ?? result.stdout + result.stderr)
  assert.ok(existsSync(`${cwd}/last`), 'last test was not executed')
}

test('finishing recovery early never starts a second ordinary file in parallel', (t) => {
  {
    const { cwd, fixture, run } = runnerSandbox(t, 4, [0, 0, 0])
    overlapFixtures(fixture)
    assertOverlapped(run(), cwd)
  }
  {
    const { cwd, fixture, run } = runnerSandbox(t, 2, [50, 50, 50])
    overlapFixtures(fixture)
    assertOverlapped(run({ CI: 'true' }), cwd)
  }
  {
    const { cwd, fixture, run } = runnerSandbox(t, 4, [50, 50, 50])
    fixture('faults', `mark('faults')`)
    fixture('only', `assert.ok(existsSync('faults')); mark('serial')`)
    const result = run()
    assert.equal(result.status, 0, result.error?.message ?? result.stdout + result.stderr)
    assert.ok(existsSync(`${cwd}/serial`))
    assert.match(result.stdout, /Limited capacity, running serially/)
  }
})
