import test from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { activate, offers } from '../src/packages/catalog/release.mjs'
const { surveyEligibility } = await import('../src/packages/demand/server.ts')

test('Survey lookup skips unrelated calls and checks directory eligibility only for the current account', async (t) => {
  const { client, register, exec, db, first } = await createTestMarket(t, {
    live: false,
    provider: async (_, req, R) =>
      (await req.json()).url.includes('fail')
        ? R.json({ error: 'bad' }, { status: 502 })
        : R.json({ organic: [{ title: 'OK' }] }),
  })
  const admin = await register('publisher', true)
  await product(admin, { price: 1 })
  const google = offers.find((item) => item.id === 'google')
  await activate(async (q, v) => (await exec(q, ...v)).results, {
    actor: admin.id,
    previous: 0,
    reason: 'test',
    items: [google],
  })
  async function customer(name) {
    const user = client()
    await user.post('/api/auth/register', { name, email: name + '@sample.intranet' }, 201)
    const { member } = await user.get('/api/me')
    await user.post('/api/me/trial', {}, 201)
    const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Trial' }, 201)
    return {
      id: member.id,
      profile: () => user.get('/api/me'),
      call: (value, status) => client().call(google.slug, key, 'request-' + value, { value }, status),
    }
  }
  const owner = await customer('owner')
  const other = await customer('other')
  await other.call('success', 200)
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<90)
     INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
     SELECT 'public-'||n,k.user_id,k.id,'TST','places',1,'request-'||n,'sample'
     FROM nums JOIN api_keys k ON k.user_id=?`,
    owner.id,
  )
  await exec(
    "UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='{}' WHERE slug='places'",
  )
  const lookup = async () => {
    const { results, meta } = await db
      .prepare('SELECT ' + surveyEligibility)
      .bind(owner.id)
      .all()
    assert.deepEqual(results, [{ directory_eligible: 0, observing: 1, eligible: 0 }])
    assert.equal(meta.rows_written, 0)
    assert.ok(meta.rows_read < 90, `read ${meta.rows_read} rows for 90 unrelated calls`)
  }
  await lookup()
  await exec('ANALYZE')
  await lookup()
  assert.equal((await other.profile()).directoryFeedback, true)
  assert.equal((await owner.profile()).directoryFeedback, false)
  await owner.call('fail', 502)
  await owner.call('fail', 502)
  const failed = await owner.profile()
  assert.equal(failed.sponsoredUsed, 1)
  assert.equal(failed.directoryFeedback, false)
  await owner.call('success', 200)
  await exec('UPDATE trial_window SET starts=unixepoch()-30*86400')
  assert.equal((await owner.profile()).directoryFeedback, true)
  await exec('UPDATE directory_window SET starts=unixepoch()-30*86400')
  const closed = await owner.profile()
  assert.equal(closed.directoryFeedback, false)
  assert.equal(closed.observing, false)
  assert.equal((await first('SELECT count(*) AS n FROM directory_feedback')).n, 0)
})
