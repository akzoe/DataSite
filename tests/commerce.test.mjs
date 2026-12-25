import { amount, minor, cardPending } from '../src/packages/money/index.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { randomBytes, randomUUID } from 'node:crypto'

test('Workers, D1, Better Auth and the manual payment workflow', async (t) => {
  const { client, register, first, observed } = await createTestMarket(t)
  const visitor = client()
  await visitor.get('/api/health')
  await visitor.get('/api/me', 401)
  const admin = await register('operator', true)
  const customer = await register('customer')
  const bystander = await register('second')
  await customer.get('/api/ops', 403)
  await customer.post('/api/auth/logout', {})
  await customer.get('/api/me', 401)
  await customer.post('/api/auth/login', { email: customer.email, loginKey: customer.loginKey })
  assert.equal((await customer.get('/api/me')).member.id, customer.id)
  const settings = { currency: 'HKD', instructions: 'Verify the deposit with the bank.', active: true }
  await admin.post('/api/ops/settings', settings)
  await admin.post('/api/ops/settings', { ...settings, currency: 'USD' }, 409)
  const secret = randomBytes(30).toString('hex')
  const sourceId = await product(admin, { currency: 'HKD', auth: { header: 'Bearer', key: secret } })
  assert.ok(
    !(await first('SELECT credential FROM sources WHERE id=?', sourceId)).credential.includes(secret),
  )
  assert.ok(!JSON.stringify(await admin.get('/api/ops')).includes(secret))
  const catalog = await visitor.get('/api/catalog')
  assert.equal(catalog.products.length, 1)
  assert.ok(!JSON.stringify(catalog).includes('api.example.org'))
  const form = { amount: 100, currency: 'HKD', nonce: randomUUID() }
  const payment = await customer.post('/api/me/payments', form, 201)
  assert.equal((await customer.post('/api/me/payments', form)).id, payment.id)
  await customer.post('/api/me/payments', { ...form, amount: 120 }, 409)
  const review = '/api/ops/payments/' + payment.id
  const decision = { amount: 100, currency: 'HKD', state: 'approved', reference: 'bank-123456' }
  await customer.post(review, decision, 403)
  await admin.post(review, { ...decision, amount: 101 }, 409)
  assert.equal((await customer.get('/api/me')).wallets.length, 0)
  const answers = await Promise.all(Array.from({ length: 10 }, () => admin.post(review, decision)))
  assert.equal(answers.filter((d) => !d.replayed).length, 1)
  assert.equal((await first('SELECT count(*) n FROM ledger')).n, 1)
  const another = await bystander.post('/api/me/payments', { ...form, nonce: randomUUID() }, 201)
  await admin.post(
    '/api/ops/payments/' + another.id,
    { ...decision, reference: decision.reference.toUpperCase() },
    409,
  )
  await admin.post('/api/ops/payments/' + another.id, {
    state: 'rejected',
    note: 'No matching transfer',
  })
  const { id, key } = await customer.post('/api/me/keys', { currency: 'HKD', label: 'Server' }, 201)
  await bystander.del('/api/me/keys/' + id, 404)
  const received = await visitor.call('places', key, randomUUID(), { value: 'Rome' }, 200)
  assert.equal(received.body.data.data, 'Rome')
  assert.equal(received.body.charged, 3)
  assert.equal(observed.length, 1)
  assert.equal(observed[0].auth === 'Bearer ' + secret, true)
  assert.equal(observed[0].cookie, false)
  const profile = await customer.get('/api/me')
  assert.equal(profile.wallets[0].available, 97)
  assert.equal(profile.wallets[0].held, 0)
  assert.ok(!JSON.stringify(profile).includes(key))
  const other = await bystander.get('/api/me')
  assert.equal(other.calls.length + other.keys.length + other.wallets.length + other.ledger.length, 0)
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
  assert.equal((await first("SELECT count(*) n FROM audit WHERE action='payment_approved'")).n, 1)
  await customer.del('/api/me/keys/' + id)
  await visitor.call('places', key, randomUUID(), { value: 'Rome' }, 401)
})

for (const analyze of [false, true]) {
  test(`Deposit reads stay bounded ${analyze ? 'after ANALYZE' : 'without statistics'}`, async (t) => {
    await import('tsx/esm')
    const { requestDeposit } = await import('../src/packages/deposits/server.ts')
    const { register, db, exec, url } = await createTestMarket(t)
    const reviewer = await register('reviewer', true)
    const customer = await register('customer')
    await exec(
      `WITH RECURSIVE ids(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM ids WHERE i<256)
       INSERT INTO payments(id,user_id,currency,amount,nonce)
       SELECT 'old-'||i,?,'TST',100,'rejected-'||i FROM ids`,
      customer.id,
    )
    await exec(
      "UPDATE payments SET state='rejected',reviewer=?,reviewed_at=unixepoch(),note='Cancelled'",
      reviewer.id,
    )
    await customer.post('/api/me/trial', {}, 201)
    if (analyze) await exec('ANALYZE')

    async function apply(stage) {
      let reads
      const DB = {
        prepare: (sql) => db.prepare(sql),
        async batch(statements) {
          const results = await db.batch(statements)
          reads = results.reduce((sum, result) => sum + result.meta.rows_read, 0)
          return results
        },
      }
      const raw = new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currency: 'TST', amount: 100, nonce: randomUUID() }),
      })
      const status = await requestDeposit({
        req: { raw, header: (name) => raw.headers.get(name) },
        var: { member: customer },
        env: { DB },
        json: (_, status) => status,
      })
      assert.equal(status, 201)
      t.diagnostic(`${stage} read ${reads} rows`)
      assert.ok(reads > 0 && reads < 16, `${stage} read ${reads} rows`)
    }
    await apply('One account with no pending requests')
    await exec(`INSERT INTO user(id,name,email,created_at,updated_at)
      SELECT id,'Other',id||'@example.org',0,0 FROM payments WHERE state='rejected'`)
    await exec(`INSERT INTO payments(id,user_id,currency,amount,nonce)
      SELECT 'new-'||id,id,'TST',100,'pending-'||id FROM user WHERE id LIKE 'old-%'`)
    await apply('256 new accounts')
    if (analyze) {
      await exec('ANALYZE')
      await apply('Updated statistics')
    }
  })
}

test('Only one concurrent deposit takes the last slot per account and currency', async (t) => {
  const { register, first } = await createTestMarket(t)
  const admin = await register('reviewer', true)
  const customer = await register('customer')
  const other = await register('other')
  const path = '/api/me/payments'
  const currency = 'USD'
  await admin.post('/api/ops/settings', { currency, active: true, instructions: 'Local fixture' })
  const form = { currency, amount: 19990, nonce: randomUUID(), plan: 'member_5000' }
  const initial = await customer.post(path, form, 201)
  await other.post(path, form, 201)
  await customer.post(path, { currency: 'TST', amount: 100, nonce: randomUUID() }, 201)
  const topUp = () => ({ currency, amount: 100, nonce: randomUUID() })
  for (let i = 0; i < 3; i++) await customer.post(path, topUp(), 201)
  const results = await Promise.all(
    Array.from({ length: 4 }, () => customer.request(path, 'POST', topUp())),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409])
  for (const r of results) if (r.status === 409) assert.equal(r.body.error, 'payment_limit_or_inactive')
  assert.deepEqual(await customer.post(path, form), initial)
  const conflict = await customer.post(path, { ...form, plan: undefined }, 409)
  assert.equal(conflict.error, 'idempotency_conflict')
  assert.deepEqual(
    await first(
      "SELECT count(*) n FROM payments WHERE user_id=? AND currency=? AND state='pending'",
      customer.id,
      currency,
    ),
    { n: 5 },
  )
})

test('Unresolved manual transfers keep their original instructions until review, including across a pause', async (t) => {
  const { register, first } = await createTestMarket(t)
  const admin = await register('review', true)
  const user = await register('member')
  const active = {
    currency: 'HKD',
    active: true,
    instructions: 'Use account A and quote the transfer number.',
  }
  const replacement = { ...active, instructions: 'Use account B after the switchover.' }
  await admin.post('/api/ops/settings', active)
  const input = { amount: 1050, currency: 'HKD', nonce: randomUUID(), instructions: active.instructions }
  const opened = await user.post(
    '/api/me/payments',
    { amount: input.amount, currency: input.currency, nonce: input.nonce },
    201,
  )
  const denied = await admin.post('/api/ops/settings', replacement, 409)
  assert.equal(denied.error, 'pending_transfers')
  assert.equal((await user.get('/api/me')).settings.instructions, active.instructions)
  await admin.post('/api/ops/settings', { ...active, active: false })
  assert.equal((await user.get('/api/me')).settings, null)
  assert.equal((await user.post('/api/me/payments', input)).id, opened.id)
  await user.post('/api/me/payments', { ...input, nonce: randomUUID() }, 409)
  await admin.post('/api/ops/payments/' + opened.id, {
    state: 'approved',
    amount: 1050,
    currency: 'HKD',
    reference: 'BANK-TICKET-123',
  })
  await admin.post('/api/ops/settings', replacement)
  assert.equal((await user.get('/api/me')).settings.instructions, replacement.instructions)
  const stale = await user.post('/api/me/payments', { ...input, nonce: randomUUID() }, 409)
  assert.equal(stale.error, 'instructions_changed')
  assert.deepEqual(await first('SELECT count(*) AS n FROM payments'), { n: 1 })
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 1050, held: 0 })
})

test('A single account has isolated test and live funds, receipts, retry keys and products', async (t) => {
  const { register, client, first, observed } = await createTestMarket(t)
  const admin = await register('operator', true)
  const user = await register('customer')
  await admin.post('/api/ops/settings', {
    currency: 'SGD',
    active: true,
    instructions: 'Local fixture only',
  })
  await product(admin, { currency: 'SGD', price: 72, slug: 'formal' })
  await product(admin, { price: 8, slug: 'test' })
  await user.post('/api/me/trial', {}, 201)
  const key = async (currency) =>
    (await user.post('/api/me/keys', { label: currency, currency }, 201)).key
  const [trial, live] = await Promise.all([key('TST'), key('SGD')])
  const once = randomUUID()
  const call = (slug, credential, status) =>
    client().call(slug, credential, once, { value: 'SG' }, status)
  await call('formal', trial, 404)
  await call('test', live, 404)
  await call('formal', live, 402)
  assert.equal(observed.length, 0)
  const { id } = await user.post(
    '/api/me/payments',
    { amount: 75, currency: 'SGD', nonce: randomUUID() },
    201,
  )
  await admin.post('/api/ops/payments/' + id, {
    state: 'approved',
    amount: 75,
    currency: 'SGD',
    reference: 'LOCAL-123456',
  })
  const [a, b] = await Promise.all([call('formal', live, 200), call('test', trial, 200)])
  assert.equal(a.body.charged, 72)
  assert.equal(b.body.charged, 8)
  assert.notEqual(a.body.requestId, b.body.requestId)
  assert.deepEqual((await call('test', trial, 200)).body, b.body)
  assert.deepEqual((await call('formal', live, 200)).body, a.body)
  assert.equal(observed.length, 2)
  for (const [currency, available] of [
    ['TST', 92],
    ['SGD', 3],
  ]) {
    assert.deepEqual(await first('SELECT available,held FROM wallets WHERE currency=?', currency), {
      available,
      held: 0,
    })
  }
  const recon = await admin.get('/api/ops/reconcile')
  assert.ok(recon.ok)
  assert.equal(recon.totals.length, 2)
})

test('Two operators compete over one bank receipt and opposing decisions on a second application', async (t) => {
  const { register, first } = await createTestMarket(t)
  const reviewers = await Promise.all([register('reviewer1', true), register('reviewer2', true)])
  const customers = await Promise.all([register('depositor1'), register('depositor2')])
  await reviewers[0].post('/api/ops/settings', {
    currency: 'USD',
    active: true,
    instructions: 'Only for isolated testing',
  })
  const apply = (customer) =>
    customer.post('/api/me/payments', { currency: 'USD', amount: 1250, nonce: randomUUID() }, 201)
  const invoices = await Promise.all(customers.map(apply))
  const decide = (i, id, data) => reviewers[i].request('/api/ops/payments/' + id, 'POST', data)
  const receipt = { state: 'approved', currency: 'USD', amount: 1250, reference: 'UNIQUE-REF-01' }
  const results = await Promise.all(invoices.map((invoice, i) => decide(i, invoice.id, receipt)))
  const winner = results.findIndex((r) => r.status === 200)
  assert.notEqual(winner, -1)
  const loser = 1 - winner
  assert.equal(results[loser].status, 409)
  assert.equal(results[loser].body.error, 'duplicate_receipt')
  assert.deepEqual(await first('SELECT user_id,currency,available,held FROM wallets'), {
    user_id: customers[winner].id,
    currency: 'USD',
    available: 1250,
    held: 0,
  })
  assert.equal((await customers[loser].get('/api/me')).wallets.length, 0)
  const pending = invoices[loser].id
  const conflict = await Promise.all([
    decide(0, pending, { ...receipt, reference: 'UNIQUE-REF-02' }),
    decide(1, pending, { state: 'rejected', note: 'No matching transfer' }),
  ])
  assert.deepEqual(conflict.map((r) => r.status).sort(), [200, 409])
  assert.equal(conflict.find((r) => r.status === 409).body.error, 'already_reviewed')
  const approved = conflict[0].status === 200
  const final = await first(
    `SELECT state,reviewer,
    (SELECT count(*) FROM audit WHERE subject=payments.id) decisions,
    (SELECT count(*) FROM ledger WHERE event_id=payments.id) credits
    FROM payments WHERE id=?`,
    pending,
  )
  assert.deepEqual(final, {
    state: approved ? 'approved' : 'rejected',
    reviewer: reviewers[approved ? 0 : 1].id,
    decisions: 1,
    credits: Number(approved),
  })
  assert.equal((await first('SELECT sum(available) total FROM wallets')).total, approved ? 2500 : 1250)
  assert.ok((await reviewers[1].get('/api/ops/reconcile')).ok)
})

test('An operator cannot approve or reject their own live payment', async (t) => {
  const { register, first } = await createTestMarket(t)
  const admin = await register('reviewer', true)
  await admin.post('/api/ops/settings', { currency: 'HKD', instructions: 'Local fixture', active: true })
  assert.equal((await admin.get('/api/me')).canRequestTransfer, false)
  const blocked = await admin.post(
    '/api/me/payments',
    { currency: 'HKD', amount: 100, nonce: randomUUID() },
    409,
  )
  assert.equal(blocked.error, 'reviewer_required')
  assert.equal((await first('SELECT count(*) n FROM payments')).n, 0)
  const second = await register('second', true)
  assert.equal((await admin.get('/api/me')).canRequestTransfer, true)
  const { id } = await admin.post(
    '/api/me/payments',
    {
      currency: 'HKD',
      amount: 100,
      nonce: randomUUID(),
    },
    201,
  )
  for (const decision of [
    { state: 'approved', currency: 'HKD', amount: 100, reference: 'LOCAL01' },
    { state: 'rejected', note: 'Cancel' },
  ]) {
    assert.equal((await admin.post('/api/ops/payments/' + id, decision, 403)).error, 'self_review')
  }
  assert.deepEqual(
    await first(
      `SELECT state,(SELECT count(*) FROM audit WHERE subject=payments.id) decisions FROM payments`,
    ),
    { state: 'pending', decisions: 0 },
  )
  await second.post('/api/ops/payments/' + id, { state: 'rejected', note: 'No transfer' })
  assert.equal((await first('SELECT state FROM payments')).state, 'rejected')
})

test('Prepared registration creates nothing until the original server key is confirmed', async (t) => {
  const { client, first } = await createTestMarket(t)
  const c = client(),
    data = { name: 'Example', email: 'prepared@example.org' }
  const path = '/api/auth/register'
  const step = await c.post(path, { ...data, step: 'prepare' })
  assert.equal((await first('SELECT count(*) n FROM user')).n, 0)
  await c.post(path, { ...data, step: { ...step, loginKey: 'ds_login_' + 'a'.repeat(43) } }, 400)
  await c.post(path, { ...data, email: 'other@example.org', step }, 400)
  assert.equal((await first('SELECT count(*) n FROM user')).n, 0)
  assert.deepEqual(await c.post(path, { ...data, step }, 201), { ok: true })
  assert.equal((await c.get('/api/me')).member.email, data.email)
})

test('One cent covers two USD 0.005 overage calls, with no rounding, replay charge or loss on failure', async (t) => {
  const currency = 'USD'
  assert.equal(minor('0.005', currency, 'price'), 5)
  assert.equal(minor('10.05', currency, 'payment'), 10050)
  assert.equal(minor('0.03', 'TST', 'price'), 3)
  assert.throws(() => minor('0.003', 'HKD', 'price'))
  assert.throws(() => minor('0.003', currency, 'payment'))
  assert.throws(() => minor('0.0031', currency, 'price'))
  const { register, client, first, observed } = await createTestMarket(t)
  const admin = await register('ops', true)
  const buyer = await register('buyer')
  await admin.post('/api/ops/settings', { currency, instructions: cardPending, active: false })
  const preset = (await admin.get('/api/ops')).settings
  assert.equal(preset.active, 0)
  assert.match(preset.instructions, /Airwallex/)
  for (const instructions of [cardPending, '信用卡收款尚未开通。请勿付款或提交卡号、有效期或安全码。']) {
    const blocked = await admin.post('/api/ops/settings', { currency, instructions, active: true }, 409)
    assert.equal(blocked.error, 'card_pending')
  }
  await admin.post('/api/ops/settings', { currency, instructions: 'Local fixture', active: true })
  const { directoryOffer } = await buyer.get('/api/catalog')
  assert.deepEqual(directoryOffer, { currency, price: 5, unitsPerCurrency: 1000 })
  await product(admin, { currency, price: directoryOffer.price })
  await buyer.post('/api/me/payments', { currency, amount: 3, nonce: randomUUID() }, 400)
  const credit = minor('0.01', currency, 'payment')
  const { id } = await buyer.post(
    '/api/me/payments',
    { currency, amount: credit, nonce: randomUUID() },
    201,
  )
  await admin.post('/api/ops/payments/' + id, {
    currency,
    amount: credit,
    state: 'approved',
    reference: 'QA-USD-1',
  })
  const { key } = await buyer.post('/api/me/keys', { currency, label: 'USD test' }, 201)
  const call = (nonce = randomUUID(), value = 'ok', status = 200) =>
    client().call('places', key, nonce, { value }, status)
  const nonce = randomUUID()
  const firstCall = await call(nonce)
  assert.equal(amount(firstCall.body.charged, currency), '0.005 USD')
  assert.deepEqual((await call(nonce)).body, firstCall.body)
  await call(randomUUID(), 'fail', 502)
  await call()
  await call(randomUUID(), 'ok', 402)
  assert.equal(observed.length, 3)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 0, held: 0 })
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
})
