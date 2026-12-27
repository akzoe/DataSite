import test from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { feedUrls } from '../src/packages/delivery/sources.ts'
const { surveyEligibility } = await import('../src/packages/demand/server.ts')

test('Public survey skips call history outside its window and keeps directory observation separate', async (t) => {
  const url = feedUrls.earthquakes
  const { client, register, first, exec, db, observed } = await createTestMarket(t, {
    live: false,
    feeds: new Map([[url, { type: 'FeatureCollection', features: [] }]]),
  })
  const admin = await register('publisher', true)
  const { id: sourceId } = await admin.post(
    '/api/ops/sources',
    { name: 'USGS', url, field: 'features', currency: 'TST', attribution: 'USGS' },
    201,
  )
  await admin.post(
    '/api/ops/products',
    { sourceId, slug: 'earthquakes', price: 3, title: 'Quakes', description: 'Test feed' },
    201,
  )
  await admin.post('/api/ops/products/earthquakes', { published: true, rightsConfirmed: true })
  const owner = client()
  const other = client()
  await owner.post('/api/auth/register', { name: 'Owner', email: 'owner@sample.intranet' }, 201)
  await other.post('/api/auth/register', { name: 'Other', email: 'other@sample.intranet' }, 201)
  const { member } = await owner.get('/api/me')
  await owner.post('/api/me/trial', {}, 201)
  const { key } = await owner.post('/api/me/keys', { label: 'Trial', currency: 'TST' }, 201)
  const call = (i) => client().call('earthquakes', key, 'request-' + i, {}, 200)
  const count = 30
  for (let i = 0; i < count; i++) await call(i)
  await call(0)
  assert.equal(observed.length, count)
  const { start } = await first('SELECT min(finished_at) AS start FROM calls')
  await exec('UPDATE trial_window SET starts=?-30*86400', start)
  const closed = await owner.get('/api/me')
  assert.equal(closed.trialFeedback, false)
  assert.equal(closed.observing, true)
  await exec('UPDATE directory_window SET starts=?-30*86400', start)
  const checkSkipped = async () => {
    const { results, meta } = await db
      .prepare('SELECT ' + surveyEligibility)
      .bind(member.id)
      .all()
    assert.deepEqual(results, [{ directory_eligible: 0, observing: 0, eligible: 0 }])
    assert.equal(meta.rows_written, 0)
    assert.ok(meta.rows_read < count, `read ${meta.rows_read} rows for ${count} public calls`)
  }
  await checkSkipped()
  await exec('ANALYZE')
  await checkSkipped()
  await exec('UPDATE trial_window SET starts=unixepoch()+86400')
  await checkSkipped()
  await exec('UPDATE trial_window SET starts=?', start)
  const open = await owner.get('/api/me')
  assert.equal(open.trialFeedback, true)
  assert.equal(open.observing, false)
  assert.equal((await other.get('/api/me')).trialFeedback, false)
  assert.equal((await first('SELECT count(*) AS n FROM trial_feedback')).n, 0)
})
