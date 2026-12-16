import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dbId } from './remote.mjs'

const config = JSON.parse(
  readFileSync('.cloudflare/output/v1/workers/default/worker.config.json', 'utf8'),
)
const expected = process.argv[2]
assert.ok(['yes', 'no'].includes(expected), 'Pass expected live capability yes or no')
assert.equal(config.name, 'datasite')
assert.equal(config.env.LIVE_CAPABLE.value, expected)
assert.equal(config.env.DB.id, dbId)
assert.equal(Object.values(config.env).filter((v) => v.type === 'd1').length, 1)
assert.equal(config.env.AUTH_SECRET.type, 'secret')
assert.equal(config.env.DATA_KEY.type, 'secret')
assert.deepEqual(config.assets.runWorkerFirst, ['/api/*', '/v1/*'])
assert.deepEqual(config.triggers, [{ type: 'scheduled', schedule: '*/2 * * * *' }])
assert.equal(config.previewUrls, false)
console.log(
  'Checked build: one D1, two secret bindings, API routes, cleanup schedule, LIVE_CAPABLE=' + expected,
)
