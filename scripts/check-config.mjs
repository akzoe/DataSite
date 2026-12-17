import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dbId } from './remote.mjs'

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
  assert.equal(config.env.AUTH_SECRET.type, 'secret')
  assert.equal(config.env.DATA_KEY.type, 'secret')
  assert.deepEqual(config.assets.runWorkerFirst, ['/api/*', '/v1/*'])
  assert.deepEqual(config.triggers, [{ type: 'scheduled', schedule: '*/2 * * * *' }])
  assert.equal(config.previewUrls, false)
  return config
}

if (process.argv[1] === import.meta.filename) {
  const config = checkedBuild(process.argv[2])
  console.log(
    'Checked build: one D1, two secret bindings, API routes, cleanup schedule, LIVE_CAPABLE=' +
      config.env.LIVE_CAPABLE.value,
  )
}
