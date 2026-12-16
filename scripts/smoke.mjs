import { client, login, operator, query } from './remote.mjs'
import { randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { writeFileSync, mkdirSync } from 'node:fs'

const run = randomUUID()
const [ops, buyer] = await Promise.all([operator(), login('.validation.local', 'Validation', true)])
const publicClient = client()
const { member } = buyer.profile
assert.equal(member.operator, false)
const unit = 'TST'
const balance = buyer.profile.wallets.find((w) => w.currency === unit)?.available ?? 0
const result = { run, started: new Date().toISOString(), unit, opening: balance, checks: [] }
function record(event, info) {
  const item = { event, ...info }
  result.checks.push(item)
  console.log(JSON.stringify(item))
}
const payment = { currency: unit, amount: 12, nonce: run }
let issued
try {
  const { products } = await publicClient.get('/api/catalog')
  assert.deepEqual(
    products
      .filter(
        (p) => p.currency === unit && ['earthquakes', 'population', 'weather-alerts'].includes(p.slug),
      )
      .map((p) => [p.slug, p.price])
      .sort(),
    [
      ['earthquakes', 3],
      ['population', 2],
      ['weather-alerts', 1],
    ],
  )
  const invoice = await buyer.post('/api/me/payments', payment, 201)
  const receipt = 'QA-' + run.toUpperCase()
  const review = '/api/ops/payments/' + invoice.id
  const approval = { state: 'approved', currency: unit, amount: payment.amount, reference: receipt }
  await buyer.post(review, approval, 403)
  assert.equal((await buyer.post('/api/me/payments', payment)).id, invoice.id)
  const reviews = await Promise.all(Array.from({ length: 6 }, () => ops.post(review, approval)))
  assert.equal(reviews.filter((r) => !r.replayed).length, 1)
  const [credit] = query(
    "SELECT count(*) n,sum(available_delta) amount FROM ledger WHERE event_id=? AND kind='credit'",
    [invoice.id],
  )
  assert.deepEqual(credit, { n: 1, amount: payment.amount })
  record('manual_credit', { attempts: reviews.length, posted: credit.n, amount: credit.amount })
  const duplicate = await buyer.post('/api/me/payments', { ...payment, nonce: randomUUID() }, 201)
  const blocked = await ops.post('/api/ops/payments/' + duplicate.id, approval, 409)
  assert.equal(blocked.error, 'duplicate_receipt')
  await ops.post('/api/ops/payments/' + duplicate.id, {
    state: 'rejected',
    note: 'Test receipt already credited',
  })
  record('duplicate_receipt', { decision: 'rejected' })
  issued = await buyer.post('/api/me/keys', { currency: unit, label: 'QA ' + run.slice(0, 8) }, 201)
  await ops.del('/api/me/keys/' + issued.id).then(
    () => assert.fail('foreign key unexpectedly revocable'),
    (error) => assert.ok(error.message.includes('404')),
  )
  const call = (slug, id) => publicClient.call(slug, issued.key, id)
  const duplicateKey = randomUUID()
  const same = await Promise.all(Array.from({ length: 8 }, () => call('earthquakes', duplicateKey)))
  const replay = await call('earthquakes', duplicateKey)
  const stats = (items) =>
    Object.fromEntries(
      [...new Set(items.map((r) => r.status))].map((code) => [
        code,
        items.filter((r) => r.status === code).length,
      ]),
    )
  record('same_nonce', {
    attempts: same.length,
    status: stats(same),
    distinctOrders: new Set(same.map((r) => r.body.requestId)).size,
    replay: replay.status,
  })
  const population = await call('population', randomUUID())
  const alerts = await call('weather-alerts', randomUUID())
  record('providers', {
    usgs: {
      status: replay.status,
      records: replay.body.data?.features?.length,
      reason: replay.body.error,
    },
    bank: {
      status: population.status,
      records: population.body.data?.[1]?.length,
      reason: population.body.error,
    },
    nws: { status: alerts.status, total: alerts.body.data?.total, reason: alerts.body.error },
  })
  assert.ok(Array.isArray(replay.body.data?.features))
  assert.ok(
    same.every(
      (r) =>
        r.body.requestId === replay.body.requestId &&
        (r.status === 200 || r.body.error === 'in_progress'),
    ),
  )
  assert.deepEqual(same.find((r) => r.status === 200)?.body, replay.body)
  assert.equal(population.body.data?.[1]?.length, 5)
  assert.equal(typeof alerts.body.data?.total, 'number')
  assert.deepEqual([replay.body.charged, population.body.charged, alerts.body.charged], [3, 2, 1])
  const budget = balance + 6
  const capacity = Math.floor(budget / 3)
  if (capacity > 6) throw Error('Bounded check stopped. Use a fresh QA-only wallet.')
  const burst = await Promise.all(Array.from({ length: 12 }, () => call('earthquakes', randomUUID())))
  record('competing_calls', { started: burst.length, capacity, status: stats(burst) })
  assert.equal(burst.filter((r) => r.status === 200).length, capacity)
  assert.equal(burst.filter((r) => r.status === 402).length, 12 - capacity)
  const verified = query(
    `SELECT
    (SELECT count(*) FROM calls WHERE key_id=? AND state='succeeded') successes,
    (SELECT count(*) FROM calls WHERE key_id=? AND state='reserved') reserved,
    (SELECT sum(price) FROM calls WHERE key_id=? AND state='succeeded') charged,
    (SELECT -sum(l.held_delta) FROM ledger l JOIN calls c ON c.id=l.event_id WHERE c.key_id=? AND l.kind='capture') captured,
    (SELECT sum(available_delta) FROM ledger WHERE user_id=? AND currency='TST') rebuilt,
    w.available,w.held FROM wallets w WHERE user_id=? AND currency='TST'`,
    [issued.id, issued.id, issued.id, issued.id, member.id, member.id],
  )[0]
  record('independent_d1', verified)
  assert.deepEqual(verified, {
    successes: capacity + 3,
    reserved: 0,
    charged: 6 + capacity * 3,
    captured: 6 + capacity * 3,
    rebuilt: budget % 3,
    available: budget % 3,
    held: 0,
  })
  const audit = await ops.get('/api/ops/reconcile')
  assert.equal(audit.ok, true)
  assert.equal(
    (await ops.get('/api/me')).calls.some((r) => r.id === replay.body.requestId),
    false,
  )
  await buyer.del('/api/me/keys/' + issued.id)
  assert.equal((await call('earthquakes', randomUUID())).status, 401)
  issued = null
  record('access', { crossCustomer: 'isolated', revoked: 401, discrepancies: audit.issues.length })
  result.passed = true
} finally {
  if (issued) await buyer.del('/api/me/keys/' + issued.id)
  await Promise.all([ops.logout(), buyer.logout()])
  result.finished = new Date().toISOString()
  mkdirSync('tmp', { recursive: true })
  writeFileSync('tmp/smoke-' + run + '.json', JSON.stringify(result, null, 2) + '\n')
}
