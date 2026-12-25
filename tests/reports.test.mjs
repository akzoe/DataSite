import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const month = new Date().toISOString().slice(0, 7)
async function fixture(t) {
  const env = await createTestMarket(t, { live: false })
  const admin = await env.register('ops', true)
  const customer = await env.register('buyer')
  await product(admin)
  await customer.post('/api/me/trial', {}, 201)
  const { key } = await customer.post('/api/me/keys', { label: 'Report', currency: 'TST' }, 201)
  const call = (value, status = 200, nonce = randomUUID()) =>
    env.client().call('places', key, nonce, { value }, status)
  return { ...env, admin, customer, call }
}
test('Monthly statements reconcile balances including an earlier hold, separate keys, releases and other customers', async (t) => {
  const { customer, call, register, exec, first } = await fixture(t)
  const path = '/api/me/statement',
    args = { month, currency: 'TST' }
  const other = await register('other')
  const previous = Date.parse(month + '-01T00:00:00Z') / 1000 - 1
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    SELECT 'prior',user_id,id,currency,'places',3,'previous-order','test',? FROM api_keys`,
    previous,
  )
  // SQLite sets ledger times on insertion. Model last month's postings in an isolated fixture.
  await exec('DROP TRIGGER ledger_no_update')
  await exec('UPDATE ledger SET created_at=?', previous)
  await exec(
    "UPDATE calls SET state='released',finished_at=unixepoch(),failure='expired_hold' WHERE id='prior'",
  )
  const nonce = randomUUID()
  await call('secret search', 200, nonce)
  await call('secret search', 200, nonce)
  await call('fail', 502)
  const bill = await customer.post(path, args)
  assert.deepEqual(bill.balance, {
    opening: 97,
    openingHeld: 3,
    closing: 97,
    closingHeld: 0,
    credited: 0,
    held: 6,
    charged: 3,
    released: 6,
  })
  assert.deepEqual(bill.usage, {
    requests: 2,
    succeeded: 1,
    failed: 1,
    pending: 0,
    attempts: 0,
    pointsUsed: 0,
    charged: 3,
  })
  for (const [group, expected] of [
    ['product', 'places'],
    ['key', 'Report'],
    ['ledger', 'release'],
  ]) {
    const report = await customer.post(path, { ...args, group })
    assert.ok(JSON.stringify(report.items).includes(expected))
    assert.doesNotMatch(JSON.stringify(report), /secret search|ds_test_[\w-]{7}/)
  }
  const empty = await other.post(path, args)
  assert.equal(empty.balance, null)
  assert.ok(Object.values(empty.usage).every((n) => n === 0))
  await other.post(path, { ...args, owner: customer.id }, 400)
  await customer.post(path, { ...args, month: '2026-13' }, 400)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})
test('Customer restrictions block new orders only. Audit failure rolls back and support cannot edit restrictions or costs', async (t) => {
  const { admin, customer, call, register, exec, first } = await fixture(t)
  const support = await register('agent')
  await exec("INSERT INTO operators(user_id,role) VALUES(?,'support')", support.id)
  const nonce = randomUUID()
  const old = await call('saved', 200, nonce)
  const body = { id: customer.id, paused: true, reason: 'case 08' }
  const path = '/api/ops/restrictions'
  const list = await support.post('/api/ops/customers', { query: customer.email })
  assert.equal(list.items[0].requests, 1)
  assert.doesNotMatch(JSON.stringify(list), /saved|digest|ds_test_/)
  await support.post(path, body, 403)
  await support.post('/api/ops/costs', { month }, 403)
  await support.post('/api/ops/audit', {}, 403)
  await admin.post(path, { ...body, id: support.id }, 409)
  await admin.post(path, body)
  await admin.post(path, body, 409)
  assert.equal((await customer.get('/api/me')).restricted, true)
  assert.deepEqual((await call('saved', 200, nonce)).body, old.body)
  assert.deepEqual((await call('new', 403)).body, { error: 'account_paused', charged: 0, attempts: 0 })
  assert.equal((await first('SELECT count(*) n FROM calls')).n, 1)
  await exec("CREATE TRIGGER stop_audit BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'audit'); END")
  await admin.post(path, { ...body, paused: false }, 503)
  assert.equal((await customer.get('/api/me')).restricted, true)
  await exec('DROP TRIGGER stop_audit')
  await admin.post(path, { ...body, paused: false })
  await call('again')
  const { items } = await admin.post('/api/ops/audit', { query: customer.id })
  assert.deepEqual(
    items.map((r) => JSON.parse(r.details).to),
    [false, true],
  )
})
test('Real cost is independent of price. Zero, unknown, failed orders, corrections and duplicate evidence stay distinct', async (t) => {
  const { admin, customer, call, register, exec, first } = await fixture(t)
  const finance = await register('finance')
  await exec("INSERT INTO operators(user_id,role) VALUES(?,'finance')", finance.id)
  const a = (await call('fail', 502)).body.requestId,
    b = (await call('ok')).body.requestId
  const path = '/api/ops/costs',
    record = path + '/record'
  const row = { id: a, revision: 0, micros: 0, evidence: 'INV-01/01', reason: 'verified' }
  const read = () => finance.post(path, { month })
  assert.equal((await read()).micros, null)
  await customer.post(record, row, 403)
  await finance.post(record, row)
  await finance.post(record, row)
  await finance.post(record, { ...row, id: b }, 409)
  assert.equal((await read()).micros, 0)
  assert.equal((await finance.post(path, { month, missing: true })).items[0].id, b)
  await finance.post(record, { ...row, micros: 457 }, 409)
  await finance.post(record, { ...row, revision: 1, micros: 457 })
  await finance.post(record, { ...row, id: b, evidence: 'INV-01/02', micros: 12 })
  const report = await read()
  assert.deepEqual([report.total, report.known, report.micros], [2, 2, 469])
  const [metric] = await admin.get('/api/ops/metrics')
  assert.equal(metric.micros, 469)
  assert.equal(metric.known, 2)
  const history = await admin.post('/api/ops/audit', { query: a })
  assert.equal(history.items.length, 2)
  assert.equal(JSON.parse(history.items[0].details).from, 0)
  assert.equal((await first('SELECT available FROM wallets')).available, 97)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  assert.doesNotMatch(JSON.stringify(await customer.get('/api/me/orders/' + a)), /INV-|micros/)
})

test('Same-second customers, revoked keys, costs, grouped usage and audit page without gaps or unrelated rows', async (t) => {
  const { admin, customer, exec, first } = await fixture(t)
  const series = 'WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<55) '
  await exec(
    series +
      `INSERT INTO user(id,name,email,created_at,updated_at)
    SELECT 'customer-'||i,'tester','c'||i||'@example.com',1,1 FROM n`,
  )
  await exec(
    series +
      `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency,created_at,revoked_at)
    SELECT 'key-'||i,?,'archived','archived','hash'||i,'TST',unixepoch(),unixepoch() FROM n`,
    customer.id,
  )
  // Release before the next batch so the wallet never exceeds the free opening balance.
  for (const start of [1, 31]) {
    await exec(
      series +
        `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
    SELECT 'call-'||i,?,'key-'||i,'TST','places',3,'request-'||i,'test' FROM n WHERE i BETWEEN ? AND ?`,
      customer.id,
      start,
      start + 29,
    )
    await exec(
      "UPDATE calls SET state='released',failure='expired_hold',finished_at=unixepoch() WHERE state='reserved'",
    )
  }
  await exec(
    series +
      `INSERT INTO cost_records(call_id,revision,usd_micros,evidence,reason,operator_id)
    SELECT 'call-'||i,1,i,'bill-'||i,'test',? FROM n`,
    admin.id,
  )
  const me = await customer.get('/api/me')
  assert.equal(me.keys[0].revoked_at, null)
  const args = { currency: 'TST', month }
  for (const [actor, path, body, count] of [
    [admin, '/api/ops/customers', {}, 56],
    [admin, '/api/ops/costs', { month }, 55],
    [admin, '/api/ops/audit', { query: 'cost_recorded' }, 55],
    [customer, '/api/me/statement', { ...args, group: 'ledger' }, 111],
    [customer, '/api/me/statement', { ...args, group: 'key' }, 55],
    [customer, '/api/me/history', { kind: 'keys' }, 56],
  ]) {
    let page = body.kind ? { items: me.keys, next: me.next.keys } : await actor.post(path, body)
    const ids = []
    for (;;) {
      ids.push(...page.items.map((r) => r.seq ?? r.id))
      assert.ok(ids.length <= count, path)
      if (!page.next) break
      assert.equal(page.items.length, 50)
      page = await actor.post(path, { ...body, after: page.next })
    }
    assert.equal(new Set(ids).size, count, path)
  }
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})

test('Cost search merges product, call ID and current evidence once across pages and keeps monthly totals', async (t) => {
  const { admin, exec } = await fixture(t)
  await product(admin, { slug: 'popular', price: 1 })
  const start = Date.UTC(2025, 2, 1) / 1000
  const end = Date.UTC(2025, 3, 1) / 1000
  await exec(
    `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<50),
      orders(ref,slug,at) AS (
        SELECT 'row-'||i,'popular',?1 FROM n
        UNION ALL VALUES ('popular','popular',?1),('voucher','places',?1),('same','places',?1),
          ('prior','popular',?1-1),('next','places',?2),('pending','popular',?1)
      )
      INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
      SELECT ref,k.user_id,k.id,k.currency,p.slug,p.price,'nonce-'||ref,'test',at
      FROM orders JOIN products p USING(slug) JOIN api_keys k ON k.currency=p.currency`,
    start,
    end,
  )
  await exec(
    "UPDATE calls SET state='released',failure='expired_hold',finished_at=unixepoch() WHERE id<>'pending'",
  )
  const path = '/api/ops/costs'
  const record = (id, evidence, micros, revision = 0) =>
    admin.post(path + '/record', { id, evidence, micros, revision, reason: 'verified' })
  await record('popular', 'zero', 0)
  await record('voucher', 'old-bill', 3)
  await record('voucher', 'popular', 7, 1)
  await record('same', 'same', 5)

  const read = (query, options = {}) => admin.post(path, { month: '2025-03', query, ...options })
  const page = await read('popular')
  assert.equal(page.items.length, 50)
  assert.equal(page.items[0].id, 'voucher')
  assert.equal(page.items[0].revision, 2)
  const tail = await read('popular', { after: page.next })
  assert.deepEqual(
    tail.items.map((r) => r.id),
    ['row-1', 'popular'],
  )
  assert.equal(tail.next, null)
  for (const { total, known, micros } of [page, tail])
    assert.deepEqual([total, known, micros], [52, 2, 7])
  const missing = await read('popular', { missing: true })
  assert.deepEqual([missing.total, missing.known, missing.micros, missing.next], [50, 0, null, null])
  assert.equal((await read('row-1', { missing: true })).total, 1)
  assert.equal((await read('same', { missing: true })).total, 0)
  assert.equal((await read('zero')).micros, 0)
  const same = await read('same')
  assert.deepEqual([same.items.length, same.total, same.micros], [1, 1, 5])
  for (const query of ['old-bill', 'prior', 'next', 'pending'])
    assert.equal((await read(query)).total, 0)
})
