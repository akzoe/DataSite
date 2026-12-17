import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dbId } from '../src/packages/verification/target.mjs'

export const base = '.cloudflare/output/v1/workers/default/'
export function checkedBuild(expected) {
  const config = JSON.parse(readFileSync(base + 'worker.config.json', 'utf8'))
  assert.ok(['yes', 'no'].includes(expected), 'Pass expected live capability yes or no')
  assert.equal(config.name, 'datasite')
  assert.equal(config.env.LIVE_CAPABLE.value, expected)
  assert.equal(config.env.DB.id, dbId)
  assert.deepEqual(
    Object.keys(config.env).filter((k) => config.env[k].type === 'd1'),
    ['DB'],
  )
  for (const key of ['AUTH_SECRET', 'DATA_KEY', 'BRIGHTDATA_KEY']) {
    assert.equal(config.env[key].type, 'secret', key)
  }
  assert.equal(config.env.BRIGHTDATA_ZONE.value, 'serp')
  assert.equal(config.env.BRIGHTDATA_UNLOCKER_ZONE.value, 'cli_unlocker')
  assert.deepEqual(config.assets.runWorkerFirst, ['/api/*', '/v1/*'])
  assert.deepEqual(config.triggers, [{ type: 'scheduled', schedule: '*/2 * * * *' }])
  assert.equal(config.previewUrls, false)
  return config
}

if (process.argv[1] === import.meta.filename) {
  const config = checkedBuild(process.argv[2])
  console.log(
    'Checked build: one D1, secret bindings, SERP zone, API routes, cleanup schedule, LIVE_CAPABLE=' +
      config.env.LIVE_CAPABLE.value,
  )
}
