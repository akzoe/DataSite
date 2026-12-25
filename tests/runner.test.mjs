import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('finishing recovery early never starts a second ordinary file in parallel', (t) => {
  mkdirSync('tmp', { recursive: true })
  const cwd = mkdtempSync('tmp/runner-')
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(`${cwd}/tests`)
  writeFileSync(
    `${cwd}/idle.mjs`,
    `
    import os from 'node:os'
    import { syncBuiltinESMExports } from 'node:module'
    os.availableParallelism = () => 4
    os.loadavg = () => [0, 0, 0]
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
  const env = { ...process.env, DATASITE_FULL_DELAY: '0' }
  delete env.NODE_TEST_CONTEXT
  const result = spawnSync(
    process.execPath,
    ['--import', './idle.mjs', resolve('scripts/test-integration.mjs')],
    {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 15000,
    },
  )
  assert.equal(result.status, 0, result.error?.message ?? result.stdout + result.stderr)
  assert.ok(existsSync(`${cwd}/last`), 'last test was not executed')
})
