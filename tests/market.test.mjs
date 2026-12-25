import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { offers, activate, verifyTrials } from '../src/packages/catalog/release.mjs'
import { sponsorship } from '../src/packages/trials/index.ts'
import { scraperFields, parameterIssue } from '../src/packages/inputs/index.ts'
import registry from '../shared/inputs.json' with { type: 'json' }
import docs from '../src/lib/output-fields.json' with { type: 'json' }

async function storefront(t, provider) {
  const env = await createTestMarket(t, { live: false, provider })
  const staff = await env.register('operations', true)
  const publish = () =>
    activate(async (q, params) => (await env.exec(q, ...params)).results, {
      actor: staff.id,
      reason: 'Fixture',
      previous: 0,
    })
  await publish()
  const customer = await env.register('customer')
  await customer.post('/api/me/trial', {}, 201)
  const { key } = await customer.post('/api/me/keys', { currency: 'TST', label: 'Demo' }, 201)
  const call = (slug, value, status, nonce = randomUUID()) =>
    env.client().call(slug, key, nonce, { value }, status)
  return { ...env, staff, customer, publish, call, key }
}

const amazon = offers.find((o) => o.id === 'scrape:gd_l7q7dkf244hwjntr0:discover_by_keyword:amazon.com')

test('Input and output definitions cover the catalog. Omission of any required field is rejected before billing', () => {
  const ids = offers.filter((o) => o.id.startsWith('scrape:')).map((o) => o.id)
  assert.deepEqual(Object.keys(registry.routes), ids)
  assert.deepEqual(Object.keys(docs.routes), ids)
  for (const id of ids) {
    const [output, example] = docs.routes[id]
    assert.ok(docs.groups[output].length, id)
    const input = testInput(id)
    assert.equal(parameterIssue(id, 'input', JSON.stringify(input)), undefined, id)
    for (const { name, required } of scraperFields(id)) {
      if (!required) continue
      const rest = { ...input }
      delete rest[name]
      assert.deepEqual(
        parameterIssue(id, 'input', JSON.stringify(rest)),
        { field: name, reason: 'required' },
        id,
      )
    }
    for (const value of Object.values(example)) assert.doesNotMatch(String(value), /…|bright[ _-]*data/i)
  }
})

function testInput(id) {
  const values = { ...docs.routes[id][1] }
  for (const f of scraperFields(id)) {
    if (!f.required) continue
    const examples = {
      url: 'https://' + id.split(':')[3] + '/test',
      date: '2027-03-15',
      number: 1,
      boolean: false,
    }
    values[f.name] ??= examples[f.type] ?? 'test'
  }
  if (!Object.keys(values).length) values.url = 'https://' + id.split(':')[3] + '/test'
  return values
}

test('Invalid keywords, types, URLs, and nested inputs consume zero requests. A rejected job has an itemized replay-safe receipt', async (t) => {
  let requests = 0
  const { call, first, customer, staff, key, client } = await storefront(t, (url, req, R) => {
    requests++
    return R.json({ error: 'private upstream body' }, { status: 422 })
  })
  for (const [input, field, reason] of [
    [{ other: 'abc' }, 'keyword', 'required'],
    [{ keyword: '  ' }, 'keyword', 'required'],
    [{ keyword: 10 }, 'keyword', 'invalid_text'],
    [{ keyword: 'lamp', all_variations: 'false' }, 'all_variations', 'invalid_boolean'],
    [{ keyword: 'lamp', extra: { notify: 'anything' } }, 'value', 'unsupported_field'],
    [{ keyword: 'lamp', extra: { url: 'https://example.org' } }, 'value', 'invalid_url'],
  ]) {
    const { body } = await call(amazon.slug, JSON.stringify(input), 400)
    assert.deepEqual(body, { error: 'invalid_parameter', field, reason, charged: 0, attempts: 0 })
  }
  const bad = await client().request('/v1/' + amazon.slug + '?value=%7B%7D', 'GET', undefined, 400, {
    Authorization: 'Bearer ' + key,
    'Idempotency-Key': randomUUID(),
  })
  assert.equal(bad.body.field, 'keyword')
  assert.equal(requests, 0)
  assert.deepEqual(
    await first(
      'SELECT available,held,(SELECT count(*) FROM calls) n,(SELECT count(*) FROM ledger) entries FROM wallets',
    ),
    { available: 100, held: 0, n: 0, entries: 1 },
  )
  const nonce = randomUUID()
  const run = () => call(amazon.slug, '{"keyword":"lamp"}', 502, nonce)
  const { body } = await run()
  assert.equal(body.reason, 'source_rejected')
  assert.equal(body.charged, 0)
  assert.equal(body.released, 1)
  assert.equal(body.attempts, 1)
  assert.doesNotMatch(JSON.stringify(body), /private|lamp/)
  assert.deepEqual((await run()).body, body)
  assert.equal(requests, 1)
  const own = await customer.get('/api/me/orders/' + body.requestId)
  const admin = await staff.get('/api/ops/orders/' + body.requestId)
  assert.equal(own.order.failure, body.reason)
  assert.deepEqual(own.ledger, admin.ledger)
  assert.deepEqual(
    admin.ledger.map((row) => row.kind),
    ['hold', 'release'],
  )
  assert.equal(own.order.sponsored, 1)
  assert.equal((await customer.get('/api/me')).sponsoredUsed, 1)
  assert.equal((await staff.get('/api/ops/reconcile')).ok, true)
})

test('Pausing a trial, its site or all trials survives publishing. Previous receipts still work and each scope is independent', async (t) => {
  const { customer, staff, call, first, exec, publish, client } = await storefront(t, (u, req, R) =>
    R.json([{ title: 'Result' }]),
  )
  const base = '/api/ops/products/' + amazon.slug
  const nonce = randomUUID(),
    input = '{"keyword":"lamp"}'
  const old = await call(amazon.slug, input, 200, nonce)
  const pause = { published: false, reason: '维护中' }
  const site = { scope: 'site', target: 'amazon.com', paused: true, reason: '维护中' }
  const global = { ...site, scope: 'all', target: '*' }
  await customer.get('/api/ops/trials', 403)
  await customer.post(base, pause, 403)
  await customer.post('/api/ops/trials', global, 403)
  await staff.post(base, pause)
  await publish()
  await publish()
  await call(amazon.slug, input, 404)
  assert.equal((await client().get('/api/catalog')).products.length, offers.length - 1)
  const access = await staff.get('/api/ops/trials')
  const rows = access.items.map((row) => ({ ...row, price: 1, currency: 'TST' }))
  assert.equal(verifyTrials(rows, access.pauses).length, offers.length - 1)
  assert.throws(() => verifyTrials(rows, []))
  assert.throws(() => verifyTrials(rows.slice(1), access.pauses))
  async function checkPause(scope) {
    const { trials } = await client().get('/api/storefront')
    const trial = trials.find((x) => x.slug === amazon.slug)
    assert.equal(trial.enabled, Number(!scope))
    assert.equal(trial.pause, scope)
    assert.ok(!JSON.stringify(trials).includes('维护中'))
  }
  await checkPause('product')
  await staff.post('/api/ops/trials', site)
  await checkPause('site')
  await staff.post('/api/ops/trials', global)
  await checkPause('all')
  await call('try-google', 'demos', 404)
  assert.deepEqual((await call(amazon.slug, input, 200, nonce)).body, old.body)
  await staff.post(base, { published: true, rightsConfirmed: true }, 400)
  await staff.post(base, { published: true, rightsConfirmed: true, reason: '复核通过' })
  await staff.post('/api/ops/trials', { ...global, paused: false, rightsConfirmed: true })
  const active = (await client().get('/api/catalog')).products
  assert.equal(active.length, offers.length - 14)
  assert.ok(active.every((p) => !p.directoryId.endsWith(':amazon.com')))
  await call(amazon.slug, input, 404)
  await exec(`CREATE TRIGGER prevent_audit BEFORE INSERT ON audit WHEN NEW.action='trial_resumed'
    BEGIN SELECT RAISE(ABORT,'simulated_write_failure'); END`)
  const resume = { ...site, paused: false, rightsConfirmed: true, reason: '恢复' }
  await staff.post('/api/ops/trials', resume, 503)
  await call(amazon.slug, input, 404)
  await exec('DROP TRIGGER prevent_audit')
  await staff.post('/api/ops/trials', resume)
  await checkPause(null)
  await call(amazon.slug, input, 200)
  const audit = (await staff.get('/api/ops')).audit
  assert.equal(audit[0].reason, '恢复')
  assert.equal(audit[0].operator, staff.email)
  assert.deepEqual(await first('SELECT count(*) n FROM calls'), { n: 2 })
  assert.equal((await staff.get('/api/ops/trials')).items.length, offers.length)
})

test('Order history pages, same-second inserts, retained customer results, operator lookup and 105 pending reviews', async (t) => {
  const { db, first, exec, register, client, backdateSettlement } = await createTestMarket(t)
  const staff = await register('ops', true),
    owner = await register('owner'),
    other = await register('other')
  await product(staff, { price: 1 })
  await owner.post('/api/me/trial', {}, 201)
  const { id, key } = await owner.post('/api/me/keys', { label: 'Integration', currency: 'TST' }, 201)
  const nonce = randomUUID()
  const { body: receipt } = await client().call('places', key, nonce, { value: 'private query' }, 200)
  const detail = '/api/me/orders/' + receipt.requestId
  await other.get(detail, 404)
  await other.get(detail + '/result', 404)
  await client().get(detail, 401)
  await owner.get('/api/ops/orders/' + receipt.requestId, 403)
  await staff.get('/api/ops/orders/' + receipt.requestId + '/result', 404)
  const ops = await staff.get('/api/ops/orders/' + receipt.requestId)
  assert.doesNotMatch(JSON.stringify(ops), /private query|fingerprint|"result"/)
  assert.equal(ops.order.key_label, 'Integration')
  assert.equal(ops.order.email, owner.email)
  assert.equal((await owner.get(detail)).order.retrievable, 1)
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<60)
    INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    SELECT 'order-'||n,?,?,'TST','places',1,'history-'||n,'seed',unixepoch()+1 FROM nums`,
    owner.id,
    id,
  )
  await exec(
    "UPDATE calls SET state='released',failure='expired_hold',finished_at=unixepoch() WHERE id LIKE 'order-%'",
  )
  const { orderDetail } = await import('../src/packages/orders/server.ts')
  const DB = {
    prepare: (query) => db.prepare(query),
    async batch(statements) {
      const results = await db.batch(statements)
      const reads = results[1].meta.rows_read
      assert.ok(reads < 20, `Single order read ${reads} ledger rows`)
      return results
    },
  }
  const { ledger } = await orderDetail(false)({
    env: { DB },
    var: { member: owner },
    req: { param: () => receipt.requestId },
    json: (value) => value,
  })
  assert.deepEqual(ledger, ops.ledger)
  assert.deepEqual(
    ledger.map((row) => row.kind),
    ['hold', 'capture'],
  )
  const me = await owner.get('/api/me')
  assert.equal(me.calls.length, 50)
  assert.equal(me.ledger.length, 50)
  assert.ok(!me.calls.some((x) => x.id === receipt.requestId))
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    VALUES('new-order',?,?,'TST','places',1,'new-order','seed',unixepoch()+2)`,
    owner.id,
    id,
  )
  for (const [kind, count] of [
    ['calls', 61],
    ['ledger', 123],
  ]) {
    const rows = me[kind].slice()
    let after = me.next[kind]
    while (after) {
      const page = await owner.post('/api/me/history', { kind, after })
      rows.push(...page.items)
      after = page.next
    }
    assert.equal(new Set(rows.map((x) => x.seq ?? x.id)).size, count)
    assert.equal(rows.length, count)
  }
  for (const query of [nonce, receipt.requestId]) {
    assert.equal((await owner.post('/api/me/history', { query })).items[0].id, receipt.requestId)
    assert.equal((await other.post('/api/me/history', { query })).items.length, 0)
    assert.equal((await staff.post('/api/ops/history', { query })).items[0].id, receipt.requestId)
  }
  const exact = { customer: owner.id, unit: 'TST', query: nonce }
  assert.equal((await staff.post('/api/ops/history', exact)).items[0].id, receipt.requestId)
  assert.equal((await staff.post('/api/ops/history', { ...exact, unit: 'USD' })).items.length, 0)
  assert.equal((await staff.post('/api/ops/history', { ...exact, customer: other.id })).items.length, 0)
  await other.post('/api/me/history', exact, 400)
  for (const query of [key.slice(0, 14), owner.email, owner.id, 'places']) {
    assert.ok((await staff.post('/api/ops/history', { query })).items.length)
    assert.ok(
      (await staff.post('/api/ops/history', { query, customer: owner.id, unit: 'TST' })).items.length,
    )
  }
  assert.deepEqual(await owner.get(detail + '/result'), receipt)
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    VALUES('expired',?,?,'TST','places',1,'expired-1','seed',unixepoch()-86401)`,
    owner.id,
    id,
  )
  await backdateSettlement(
    "UPDATE calls SET state='succeeded',result='old',finished_at=unixepoch()-86400 WHERE id='expired'",
  )
  assert.equal((await owner.get('/api/me/orders/expired')).order.retrievable, 0)
  await owner.get('/api/me/orders/expired/result', 410)
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<105)
    INSERT INTO payments(id,user_id,currency,amount,nonce)
    SELECT 'pay-'||n,?,'TST',1,'payment-'||n FROM nums`,
    owner.id,
  )
  const { pending, reviews } = await staff.get('/api/ops')
  assert.equal(pending, 105)
  assert.equal(reviews.pending.items.length, 100)
  const page = await staff.post('/api/ops/reviews', { pending: true, after: reviews.pending.next })
  assert.equal(page.next, null)
  assert.equal(new Set([...reviews.pending.items, ...page.items].map((x) => x.id)).size, 105)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})

test('Every listed trial route works with the defined inputs against an isolated mock, alternating POST and GET', async (t) => {
  let sent = 0
  const provider = async (u, req, R) => {
    if (req.method === 'GET') return R.json({ organic: [{ title: 'ok' }] })
    sent++
    const body = await req.json()
    if (u.pathname === '/datasets/v3/scrape') {
      assert.equal(body.input.length, 1)
      assert.equal(body.limit_per_input, 1)
      return R.json([{ ok: true }])
    }
    if (u.pathname === '/serp/req') return R.json({ response_id: 'job' })
    if (u.pathname.startsWith('/search/')) return R.json({ documents: [{ ok: true }] })
    return body.url.includes('brd_json')
      ? R.json({ organic: [{ title: 'ok' }] })
      : new R('<html>OK</html>')
  }
  for (let start = 0; start < offers.length; start += sponsorship.total) {
    const { exec, first, register, client } = await createTestMarket(t, { live: false, provider })
    const admin = await register('publisher', true)
    await activate(async (q, params) => (await exec(q, ...params)).results, {
      actor: admin.id,
      reason: 'Matrix',
      previous: 0,
    })
    const batch = offers.slice(start, start + sponsorship.total)
    for (let i = 0; i < batch.length; i += sponsorship.perAccount) {
      const user = await register('matrix' + i)
      await user.post('/api/me/trial', {}, 201)
      const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Matrix' }, 201)
      await Promise.all(
        batch.slice(i, i + sponsorship.perAccount).map(async (o, j) => {
          const value =
            o.parameter === 'input'
              ? JSON.stringify(testInput(o.id))
              : o.parameter === 'geo'
                ? 'US'
                : 'test'
          const get = j % 2 === 1
          const r = await client().request(
            '/v1/' + o.slug + (get ? '?' + new URLSearchParams({ value }) : ''),
            get ? 'GET' : 'POST',
            get ? undefined : { value },
            200,
            { Authorization: 'Bearer ' + key, 'Idempotency-Key': randomUUID() },
          )
          assert.equal(r.body.product, o.slug)
          assert.equal(r.body.charged, 1)
        }),
      )
    }
    assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  }
  assert.equal(sent, offers.length)
})
