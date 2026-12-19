import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

async function scenario(t, price = 10) {
  const env = await createTestMarket(t, { live: false })
  const admin = await env.register('operator', true)
  const user = await env.register('visitor')
  await product(admin, { price })
  const { key, id } = await user.post('/api/me/keys', { label: 'one', currency: 'TST' }, 201)
  const api = env.client()
  const call = (idempotency, value, status) => api.call('places', key, idempotency, { value }, status)
  return { ...env, admin, user, key, id, call }
}

test('20 equal requests reach the upstream once, 32 different requests cannot spend beyond the balance', async (t) => {
  const { admin, user, call, first, observed } = await scenario(t)
  await call(randomUUID(), 'a', 402)
  assert.equal(observed.length, 0)
  const grants = await Promise.all(
    Array.from({ length: 8 }, () => user.request('/api/me/trial', 'POST', {})),
  )
  assert.equal(grants.filter((r) => r.status === 201).length, 1)
  assert.equal(grants.filter((r) => r.status === 409).length, 7)
  const same = randomUUID()
  const replies = await Promise.all(Array.from({ length: 20 }, () => call(same, 'slow')))
  const success = replies.find((r) => r.status === 200)
  assert.ok(success)
  for (const r of replies) {
    assert.ok(r.status === 200 || r.body.error === 'in_progress')
    assert.equal(r.body.requestId, success.body.requestId)
  }
  assert.equal(observed.length, 1)
  const replay = await call(same, 'slow', 200)
  assert.deepEqual(replay.body, success.body)
  assert.equal(replay.headers.get('idempotency-replayed'), 'true')
  await call(same, 'different', 409)
  const burst = await Promise.all(Array.from({ length: 32 }, (_, i) => call(randomUUID(), 'job' + i)))
  assert.equal(burst.filter((r) => r.status === 200).length, 9)
  assert.equal(burst.filter((r) => r.status === 402).length, 23)
  assert.equal(observed.length, 10)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 0, held: 0 })
  const ledger =
    await first(`SELECT sum(available_delta) balance,sum(held_delta) held, count(*) postings,
    sum(kind='capture') charged, sum(kind='credit') credits FROM ledger`)
  assert.deepEqual(ledger, { balance: 0, held: 0, postings: 21, charged: 10, credits: 1 })
  assert.equal((await first("SELECT count(*) n FROM calls WHERE state='succeeded'")).n, 10)
  const audit = await admin.get('/api/ops/reconcile')
  assert.equal(audit.ok, true)
  assert.deepEqual(audit.totals[0], {
    currency: 'TST',
    funded: 100,
    charged: 100,
    pending: 0,
    available: 0,
    held: 0,
    requests: 10,
    released: 0,
    successes: 10,
    difference: 0,
  })
  console.log(
    'Concurrent attempts',
    JSON.stringify({
      duplicate: replies.length,
      unique: burst.length,
      upstream: observed.length,
      ledger,
    }),
  )
})

test('Invalid, redirected, oversized and slow upstream responses release all holds exactly once', async (t) => {
  const { admin, user, call, first, observed } = await scenario(t)
  await user.post('/api/me/trial', {}, 201)
  const cases = ['fail', 'junk', 'huge', 'empty', 'redirect', 'error', 'timeout']
  const calls = cases.map(() => randomUUID())
  const failed = await Promise.all(cases.map((value, i) => call(calls[i], value, 502)))
  for (const [i, reply] of failed.entries()) {
    assert.equal(reply.body.charged, 0)
    assert.equal(reply.body.error, cases[i] === 'timeout' ? 'upstream_timeout' : 'upstream_failed')
    assert.deepEqual((await call(calls[i], cases[i], 502)).body, reply.body)
  }
  assert.equal(observed.length, cases.length)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 100, held: 0 })
  assert.deepEqual(await first("SELECT count(*) n FROM ledger WHERE kind='release'"), {
    n: cases.length,
  })
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
})

test('Interrupted request is released by one of two sweepers, late settlement fails, cached results expire without rebilling', async (t) => {
  const { admin, user, id, first, exec, mf, backdateSettlement } = await scenario(t)
  await user.post('/api/me/trial', {}, 201)
  const insert = (name, age) =>
    exec(
      `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
     VALUES(?,?,?,'TST','places',10,?,'interrupted',unixepoch()-?)`,
      name,
      user.id,
      id,
      randomUUID(),
      age,
    )
  await insert('crash', 121)
  await insert('fresh', 1)
  await insert('old', 86000)
  await backdateSettlement(
    "UPDATE calls SET state='succeeded',result='encrypted',finished_at=unixepoch()-86401 WHERE id='old'",
  )
  const before = await admin.get('/api/ops/reconcile')
  assert.equal(before.ok, false)
  assert.equal(before.issues[0].reason, 'expired_hold')
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 70, held: 20 })
  const worker = await mf.getWorker()
  await Promise.all([worker.scheduled({ cron: '*/2 * * * *' }), admin.post('/api/ops/recover', {})])
  const again = await admin.post('/api/ops/recover', {})
  assert.equal(again.released + again.pruned, 0)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 80, held: 10 })
  assert.deepEqual(await first("SELECT state,failure FROM calls WHERE id='crash'"), {
    state: 'released',
    failure: 'expired_hold',
  })
  assert.equal((await first("SELECT result FROM calls WHERE id='old'")).result, null)
  assert.equal((await first("SELECT count(*) n FROM ledger WHERE kind='release'")).n, 1)
  const late = await exec(
    "UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='late' WHERE id='crash' AND state='reserved'",
  )
  assert.equal(late.meta.changes, 0)
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
})

test('Live lock and independent keys, published product state and origin policy', async (t) => {
  const { admin, user, call, client, key, observed } = await scenario(t)
  await admin.post(
    '/api/ops/settings',
    { currency: 'USD', active: true, instructions: 'test only' },
    409,
  )
  await user.post('/api/me/payments', { amount: 20, nonce: randomUUID(), currency: 'USD' }, 409)
  for (const amount of [-1, 1.1, 0, '100', 10000001]) {
    await user.post('/api/me/payments', { amount, nonce: randomUUID(), currency: 'TST' }, 400)
  }
  await user.request('/api/me/trial', 'POST', {}, 403, { origin: 'https://example.org' })
  await user.post('/api/me/trial', {}, 201)
  const other = await user.post('/api/me/keys', { label: 'other', currency: 'TST' }, 201)
  const requestId = randomUUID()
  await call(requestId, 'abc', 200)
  await client().call('places', other.key, requestId, { value: 'abc' }, 409)
  await admin.post('/api/ops/products/places', { published: false })
  await call(randomUUID(), 'abc', 404)
  await call(requestId, 'abc', 200)
  assert.equal(observed.length, 1)
  assert.equal(observed[0].auth, null)
  assert.ok(!JSON.stringify(await user.get('/api/me')).includes(key))
  assert.equal((await client().get('/api/catalog')).products.length, 0)
  await admin.post('/api/ops/products/places', { published: true }, 400)
  await admin.post(
    '/api/ops/sources',
    {
      name: 'Manual',
      url: 'https://outside.example.org/',
      field: 'data',
      currency: 'TST',
      attribution: 'Example',
    },
    400,
  )
})

test('A test deployment cannot use previously enabled live settings', async (t) => {
  const { register, exec, client, observed } = await createTestMarket(t, { live: false })
  const admin = await register('backup', true),
    buyer = await register('customer')
  await exec("UPDATE settings SET currency='HKD',instructions='old transfer instructions',active=1")
  await product(admin, { currency: 'HKD' })
  const { createHash } = await import('node:crypto')
  const key = 'ds_live_' + createHash('sha256').update(randomUUID()).digest('base64url')
  await exec(
    "INSERT INTO api_keys(id,user_id,label,prefix,digest,currency) VALUES(?,?,?,?,?,'HKD')",
    randomUUID(),
    buyer.id,
    'old',
    key.slice(0, 14),
    createHash('sha256').update(key).digest('hex'),
  )
  const pending = randomUUID()
  await exec(
    "INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES(?,?,'HKD',100,?)",
    pending,
    buyer.id,
    randomUUID(),
  )
  assert.equal((await client().get('/api/catalog')).products.length, 0)
  assert.equal((await buyer.get('/api/me')).settings, null)
  await buyer.post('/api/me/keys', { currency: 'HKD', label: 'another' }, 409)
  await buyer.post('/api/me/payments', { amount: 20, currency: 'HKD', nonce: randomUUID() }, 409)
  await admin.post(
    '/api/ops/payments/' + pending,
    { amount: 100, currency: 'HKD', state: 'approved', reference: 'TEST1234' },
    409,
  )
  await client().call('places', key, randomUUID(), { value: 'abc' }, 409)
  assert.equal(observed.length, 0)
})

test('Replaying after 24 hours returns the original charge with 410, before and after cache cleanup', async (t) => {
  const { admin, user, id, first, exec, observed, call, backdateSettlement } = await scenario(t)
  await user.post('/api/me/trial', {}, 201)
  const nonce = randomUUID()
  const { createHash } = await import('node:crypto')
  const fp = createHash('sha256')
    .update(JSON.stringify([id, 'places', 'Paris']))
    .digest('hex')
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    VALUES('archived',?,?,'TST','places',10,?,?,unixepoch()-86410)`,
    user.id,
    id,
    nonce,
    fp,
  )
  await backdateSettlement(
    "UPDATE calls SET state='succeeded',result='unavailable',finished_at=unixepoch()-86400 WHERE id='archived'",
  )
  const replay = async () => {
    const r = await call(nonce, 'Paris', 410)
    assert.equal(r.headers.get('idempotency-replayed'), 'true')
    assert.deepEqual(r.body, {
      error: 'result_expired',
      requestId: 'archived',
      unitsPerCurrency: 100,
      charged: 10,
      points: 0,
      currency: 'TST',
    })
    assert.equal(observed.length, 0)
    assert.deepEqual(
      await first(
        "SELECT available,held,(SELECT count(*) FROM ledger WHERE kind='capture') captures FROM wallets",
      ),
      { available: 90, held: 0, captures: 1 },
    )
  }
  await replay()
  assert.equal((await admin.post('/api/ops/recover', {})).pruned, 1)
  await replay()
})

test('A backlog of 105 expired holds drains in two batches without touching fresh orders or sessions', async (t) => {
  const { admin, user, id, exec, first } = await scenario(t, 1)
  const funding = await user.post(
    '/api/me/payments',
    { amount: 107, currency: 'TST', nonce: randomUUID() },
    201,
  )
  await admin.post('/api/ops/payments/' + funding.id, {
    state: 'approved',
    currency: 'TST',
    amount: 107,
    reference: 'DEMO-105',
  })
  await exec(
    `WITH RECURSIVE rows(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM rows WHERE n<106)
    INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    SELECT 'call-'||n,?,?,'TST','places',1,'interruption-'||n,'fixture',unixepoch()-CASE WHEN n=106 THEN 1 ELSE n+120 END FROM rows`,
    user.id,
    id,
  )
  await exec(
    `INSERT INTO session(id,user_id,token,expires_at,created_at,updated_at)
    VALUES('old',?,'fixture-session',(unixepoch()-1)*1000,0,0)`,
    user.id,
  )
  const check = () =>
    first(`SELECT available,held,
    (SELECT count(*) FROM calls WHERE state='reserved') reserved,
    (SELECT count(*) FROM ledger WHERE kind='release') released FROM wallets`)
  assert.deepEqual(await check(), { available: 1, held: 106, reserved: 106, released: 0 })
  const path = '/api/ops/reconcile'
  const report = await admin.get(path)
  assert.equal(report.more, true)
  for (const [kind, start, total] of [
    ['issues', { items: report.issues, next: report.next }, 105],
    ['holds', report.holds, 106],
  ]) {
    let page = start
    const ids = []
    for (;;) {
      ids.push(...page.items.map((i) => i.event_id ?? i.id))
      assert.ok(ids.length <= total)
      if (!page.next) break
      page = await admin.post(path, { kind, after: page.next })
    }
    assert.equal(new Set(ids).size, total)
    assert.equal(ids.includes('call-106'), kind === 'holds')
  }
  assert.deepEqual(await admin.post('/api/ops/recover', {}), { released: 100, pruned: 0, sessions: 1 })
  assert.deepEqual(await check(), { available: 101, held: 6, reserved: 6, released: 100 })
  assert.equal((await admin.get('/api/ops/reconcile')).issues.length, 5)
  assert.deepEqual(await admin.post('/api/ops/recover', {}), { released: 5, pruned: 0, sessions: 0 })
  assert.deepEqual(await check(), { available: 106, held: 1, reserved: 1, released: 105 })
  assert.equal((await first("SELECT id FROM calls WHERE state='reserved'")).id, 'call-106')
  assert.equal((await user.get('/api/me')).wallets[0].held, 1)
  assert.ok((await admin.get('/api/ops/reconcile')).ok)
})
