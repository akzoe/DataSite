import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { offers, stage, activate } from '../src/packages/catalog/release.mjs'

test('Sponsored trial caps concurrent reservations across products, keys and failures without enabling cash', async (t) => {
  let attempts = 0
  const provider = async (url, req, R) => {
    attempts++
    const body = await req.json()
    if (url.pathname === '/datasets/v3/scrape') {
      assert.equal(body.input.length, 1)
      assert.equal(body.limit_per_input, 1)
      return R.json([{ item: 'Example' }])
    }
    if (body.url.includes('fail')) return R.json({ error: 'bad' }, 502)
    return R.json({ organic: [{ title: 'Example' }] })
  }
  const { client, register, exec, first } = await createTestMarket(t, { live: false, provider })
  const run = async (sql, args) => (await exec(sql, ...args)).results
  await stage(run)
  await stage(run)
  assert.equal((await client().get('/api/catalog')).products.length, 0)
  const staff = await register('fund', true)
  await activate(run, { actor: staff.id, reason: 'Ready', previous: 0 })
  const catalog = await client().get('/api/catalog')
  assert.equal(catalog.products.length, 1931)
  assert.equal(catalog.currency, null)
  assert.equal(catalog.sponsorship.used, 0)
  assert.deepEqual(
    catalog.products.map((p) => p.directoryId),
    offers.map((o) => o.id),
  )
  assert.ok(catalog.products.every((p) => p.currency === 'TST' && p.price === 1))
  const user = await register('tester')
  const key = async (u) => (await u.post('/api/me/keys', { currency: 'TST', label: 'Trial' }, 201)).key
  const one = await key(user),
    two = await key(user)
  const api = client()
  const call = (k, value, status, nonce = randomUUID(), slug = 'try-google') =>
    api.call(slug, k, nonce, { value }, status)
  await call(one, 'no credit', 402)
  await user.post('/api/me/trial', {}, 201)
  const scraper = offers.find((o) => o.id.includes(':collect_by_url:'))
  await call(one, '{}', 400, randomUUID(), scraper.slug)
  await call(one, '{"url":"https://example.com/"}', 400, randomUUID(), scraper.slug)
  await call(one, 'x', 404, randomUUID(), 'try-web')
  assert.equal(attempts, 0)
  const nonce = randomUUID()
  const results = await Promise.all(
    Array.from({ length: 6 }, () => call(one, 'hello', undefined, nonce)),
  )
  assert.ok(results.some((r) => r.status === 200))
  assert.equal(attempts, 1)
  const failed = randomUUID()
  await call(two, 'fail', 502, failed)
  await call(two, 'fail', 502, failed)
  await call(two, '{"url":"https://1aauto.com/item"}', 200, randomUUID(), scraper.slug)
  const burst = await Promise.all(Array.from({ length: 15 }, (_, i) => call(i % 2 ? one : two, 'more')))
  assert.equal(burst.filter((r) => r.status === 200).length, 7)
  assert.equal(burst.filter((r) => r.body.error === 'trial_limit').length, 8)
  assert.equal(attempts, 10)
  assert.equal((await user.get('/api/me')).sponsoredUsed, 10)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 91, held: 0 })
  const other = await register('other')
  await other.post('/api/me/trial', {}, 201)
  const next = await key(other)
  // Seed historical failures to race for the last shared slot.
  const { id } = await user.post(
    '/api/me/payments',
    { currency: 'TST', amount: 1000, nonce: randomUUID() },
    201,
  )
  await staff.post('/api/ops/payments/' + id, {
    state: 'approved',
    currency: 'TST',
    amount: 1000,
    reference: 'LOCAL-SEED',
  })
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<989)
    INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,sponsored)
    SELECT 'seed-'||n,?,k.id,'TST','try-google',1,'historic-'||n,'seed',1 FROM nums
      JOIN (SELECT id FROM api_keys WHERE user_id=? LIMIT 1) k`,
    user.id,
    user.id,
  )
  const count = await first('SELECT count(*) n FROM calls WHERE sponsored=1')
  assert.equal(count.n, 999)
  await exec(
    "UPDATE calls SET state='released',failure='upstream_failed',finished_at=unixepoch() WHERE id LIKE 'seed-%'",
  )
  const final = await Promise.all(Array.from({ length: 8 }, () => call(next, 'last')))
  assert.equal(final.filter((r) => r.status === 200).length, 1)
  assert.equal(final.filter((r) => r.body.error === 'sponsorship_exhausted').length, 7)
  await call(one, 'hello', 200, nonce)
  assert.equal(attempts, 11)
  assert.equal((await client().get('/api/catalog')).sponsorship.used, 1000)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  await staff.post('/api/ops/trials', { scope: 'all', target: '*', paused: true, reason: 'Pause' })
  await call(next, 'paused', 404)
  await call(one, 'hello', 200, nonce)
})
