import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

test('An audit write failure rolls back the payment, wallet and ledger before a successful retry', async (t) => {
  const { register, first, exec } = await createTestMarket(t)
  const admin = await register('auditor', true)
  const user = await register('buyer')
  await admin.post('/api/ops/settings', {
    currency: 'USD',
    active: true,
    instructions: 'Local fixture only',
  })
  const { id } = await user.post(
    '/api/me/payments',
    { currency: 'USD', amount: 12340, nonce: randomUUID() },
    201,
  )
  const review = '/api/ops/payments/' + id
  const receipt = { state: 'approved', currency: 'USD', amount: 12340, reference: 'BANK-LOCAL-01' }
  await exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON audit WHEN NEW.action='payment_approved'
    BEGIN SELECT RAISE(ABORT,'simulated_write_failure'); END`)
  await admin.post(review, receipt, 503)
  assert.deepEqual(
    await first(
      `SELECT state,reference,reviewer,(SELECT count(*) FROM ledger) entries,
    (SELECT count(*) FROM wallets) wallets FROM payments WHERE id=?`,
      id,
    ),
    { state: 'pending', reference: null, reviewer: null, entries: 0, wallets: 0 },
  )
  await exec('DROP TRIGGER fail_audit')
  assert.equal((await admin.post(review, receipt)).replayed, false)
  assert.equal((await admin.post(review, receipt)).replayed, true)
  assert.deepEqual(
    await first(`SELECT available,held,(SELECT count(*) FROM ledger) entries,
    (SELECT count(*) FROM audit WHERE action='payment_approved') approvals FROM wallets`),
    { available: 12340, held: 0, entries: 1, approvals: 1 },
  )
  assert.ok((await admin.get('/api/ops/reconcile')).ok)
})

test('Failed reservation and settlement writes have distinct, retry-safe outcomes', async (t) => {
  const { register, observed, first, exec, client, mf, backdateHold } = await createTestMarket(t, {
    live: false,
  })
  const admin = await register('manager', true)
  const user = await register('consumer')
  await product(admin, { price: 7 })
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { label: 'Fault test', currency: 'TST' }, 201)
  const call = (nonce, status) => client().call('places', key, nonce, { value: 'London' }, status)
  const balance = () =>
    first(`SELECT available,held,(SELECT count(*) FROM calls) orders,
    (SELECT count(*) FROM ledger WHERE kind='capture') captures,
    (SELECT count(*) FROM ledger WHERE kind='release') releases FROM wallets`)
  const failedHold = randomUUID()
  await exec(`CREATE TRIGGER fail_hold BEFORE UPDATE ON wallets WHEN NEW.held>OLD.held
    BEGIN SELECT RAISE(ABORT,'simulated_hold_error'); END`)
  assert.equal((await call(failedHold, 503)).body.error, 'retry_same_key')
  assert.equal(observed.length, 0)
  assert.deepEqual(await balance(), { available: 100, held: 0, orders: 0, captures: 0, releases: 0 })
  await exec('DROP TRIGGER fail_hold')
  const success = await call(failedHold, 200)
  assert.deepEqual((await call(failedHold, 200)).body, success.body)
  assert.equal(observed.length, 1)
  const failedCapture = randomUUID()
  await exec(`CREATE TRIGGER fail_capture BEFORE INSERT ON ledger WHEN NEW.kind='capture'
    BEGIN SELECT RAISE(ABORT,'simulated_capture_error'); END`)
  assert.equal((await call(failedCapture, 503)).body.error, 'retry_same_key')
  await exec('DROP TRIGGER fail_capture')
  const pending = await call(failedCapture, 409)
  assert.equal(pending.body.error, 'in_progress')
  assert.equal(observed.length, 2)
  assert.deepEqual(await balance(), { available: 86, held: 7, orders: 2, captures: 1, releases: 0 })
  assert.equal((await admin.post('/api/ops/recover', {})).released, 0)
  const stored = await first(
    'SELECT state,result,finished_at FROM calls WHERE id=?',
    pending.body.requestId,
  )
  assert.deepEqual(stored, { state: 'reserved', result: null, finished_at: null })
  assert.ok((await admin.get('/api/ops/reconcile')).ok)
  const realTime = process.env.DATASITE_FULL_DELAY === '1'
  if (realTime) await delay(121000)
  else {
    await backdateHold(pending.body.requestId)
    await assert.rejects(
      exec('UPDATE calls SET created_at=unixepoch() WHERE id=?', pending.body.requestId),
      /immutable_call/,
    )
  }
  assert.equal((await admin.get('/api/ops/reconcile')).issues[0].reason, 'expired_hold')
  const worker = await mf.getWorker()
  await Promise.all([worker.scheduled({ cron: '*/2 * * * *' }), admin.post('/api/ops/recover', {})])
  assert.equal((await call(failedCapture, 502)).body.error, 'expired_hold')
  assert.equal(observed.length, 2)
  assert.deepEqual(await balance(), { available: 93, held: 0, orders: 2, captures: 1, releases: 1 })
  assert.ok((await admin.get('/api/ops/reconcile')).ok)
  if (realTime) {
    console.log(
      'Full 121s settlement failure recovery: 100 credited, 7 charged, 7 released, 93 available',
    )
  }
})

test('Database settlement guard rejects capture after the hold expires while allowing release', async (t) => {
  const { register, first, exec } = await createTestMarket(t, { live: false })
  const admin = await register('manager', true)
  const user = await register('consumer')
  await product(admin, { price: 7 })
  await user.post('/api/me/trial', {}, 201)
  const { id: keyId } = await user.post('/api/me/keys', { label: 'Guard', currency: 'TST' }, 201)
  const insert = (id, age) =>
    exec(
      `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
      VALUES(?,?,?,'TST','places',7,?,'fixture',unixepoch()-?)`,
      id,
      user.id,
      keyId,
      'nonce-' + id,
      age,
    )
  await insert('expired', 121)
  await assert.rejects(
    exec(
      "UPDATE calls SET state='succeeded',result='sealed',finished_at=unixepoch() WHERE id='expired'",
    ),
    /invalid_settlement/,
  )
  assert.deepEqual(await first("SELECT state,result,failure FROM calls WHERE id='expired'"), {
    state: 'reserved',
    result: null,
    failure: null,
  })
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 93, held: 7 })
  assert.equal(
    (await first("SELECT count(*) AS n FROM ledger WHERE event_id='expired' AND kind='capture'")).n,
    0,
  )
  await exec(
    "UPDATE calls SET state='released',failure='expired_hold',finished_at=unixepoch() WHERE id='expired'",
  )
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 100, held: 0 })
  await insert('fresh', 60)
  await exec(
    "UPDATE calls SET state='succeeded',result='sealed',finished_at=unixepoch() WHERE id='fresh'",
  )
  assert.deepEqual(await first("SELECT state,result,failure FROM calls WHERE id='fresh'"), {
    state: 'succeeded',
    result: 'sealed',
    failure: null,
  })
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 93, held: 0 })
})

test('Manual recovery and its audit entry commit together', async (t) => {
  const { register, first, exec } = await createTestMarket(t)
  const admin = await register('manager', true)
  const user = await register('member')
  await product(admin)
  await user.post('/api/me/trial', {}, 201)
  const { id } = await user.post('/api/me/keys', { label: 'Test', currency: 'TST' }, 201)
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    VALUES('old',?,?,'TST','places',3,'recovery','fixture',unixepoch()-121)`,
    user.id,
    id,
  )
  await exec(`CREATE TRIGGER fail_recovery BEFORE INSERT ON audit WHEN NEW.action='recovery'
    BEGIN SELECT RAISE(ABORT,'simulated_write_failure'); END`)
  await admin.post('/api/ops/recover', {}, 503)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 97, held: 3 })
  await exec('DROP TRIGGER fail_recovery')
  const result = await admin.post('/api/ops/recover', {})
  assert.deepEqual(result, { released: 1, pruned: 0, sessions: 0 })
  const audit = await first("SELECT user_id,details FROM audit WHERE action='recovery'")
  assert.equal(audit.user_id, admin.id)
  assert.deepEqual(JSON.parse(audit.details), result)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 100, held: 0 })
})
