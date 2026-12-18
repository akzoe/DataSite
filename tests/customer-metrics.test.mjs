import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { meanTime, successRate, recentDays } from '../src/packages/reporting/customer.ts'

test('Customer metrics count accepted orders once, isolate users and group by UTC date, API and key', async (t) => {
  const { register, client, exec } = await createTestMarket(t)
  const admin = await register('owner', true)
  const buyer = await register('buyer')
  const stranger = await register('other')
  await product(admin)
  await buyer.post('/api/me/trial', {}, 201)
  const { key, id } = await buyer.post('/api/me/keys', { label: 'Analytics', currency: 'TST' }, 201)
  const call = (nonce, value, status) => client().call('places', key, nonce, { value }, status)
  const nonce = randomUUID()
  await call(nonce, 'private example', 200)
  await call(nonce, 'private example', 200)
  await call(randomUUID(), 'fail', 502)
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
 VALUES('waiting',?,?,'TST','places',3,'pending-order','private-fingerprint',unixepoch())`,
    buyer.id,
    id,
  )
  const path = '/api/me/metrics'
  const body = { ...recentDays(7), group: 'day' }
  await client().post(path, body, 401)
  for (const bad of [
    { owner: buyer.id },
    { group: 'any' },
    { from: '2026-02-30' },
    { from: '2026-01-01', to: '2026-04-01' },
    { from: '2026-01-02', to: '2026-01-01' },
    { page: 2 },
    { slug: '!' },
  ]) {
    await buyer.post(path, { ...body, ...bad }, 400)
  }
  const empty = await stranger.post(path, body)
  assert.equal(empty.totals.accepted, 0)
  assert.equal(successRate(empty.totals), null)
  assert.equal(meanTime(empty.totals), null)
  const daily = await buyer.post(path, body)
  assert.equal(daily.items.length, 7)
  assert.equal(daily.items[0].id, body.from)
  assert.equal(daily.items.at(-1).id, body.to)
  assert.equal(
    daily.items.reduce((total, r) => total + r.accepted, 0),
    3,
  )
  assert.equal(daily.totals.succeeded, 1)
  assert.equal(daily.totals.failed, 1)
  assert.equal(daily.totals.pending, 1)
  assert.equal(successRate(daily.totals), 50)
  assert.equal(meanTime(daily.totals), daily.totals.seconds / 2)
  const api = await buyer.post(path, { ...body, group: 'api', slug: 'places' })
  assert.deepEqual(api.items, [{ ...daily.totals, id: 'places' }])
  assert.equal((await buyer.post(path, { ...body, slug: 'unrelated' })).totals.accepted, 0)
  const keys = await buyer.post(path, { ...body, group: 'key' })
  assert.equal(keys.items[0].id, id)
  assert.match(keys.items[0].label, /Analytics/)
  assert.equal(keys.more, false)
  assert.doesNotMatch(
    JSON.stringify([daily, keys, api]),
    /private example|private-fingerprint|pending-order/,
  )
  assert.ok(!JSON.stringify(keys).includes(key))
})
