import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const { listCustomers } = await import('../src/packages/access/server.ts')
const path = '/api/ops/customers'

async function measure(db, input) {
  let reads = 0
  async function run(query, ...args) {
    const result = await db
      .prepare(query)
      .bind(...args)
      .all()
    assert.equal(result.meta.rows_written, 0)
    reads += result.meta.rows_read
    return result
  }
  const DB = { prepare: (query) => ({ bind: (...args) => ({ all: () => run(query, ...args) }) }) }
  const raw = Response.json(input)
  const page = await listCustomers({
    env: { DB },
    req: { raw, header: (name) => raw.headers.get(name) },
    json: (data) => data,
  })
  assert.ok(reads > 0)
  return { page, reads }
}

test('Same-second customer pages and lookups read only active keys for each customer', async (t) => {
  const { db, exec, register } = await createTestMarket(t, { live: false })
  const admin = await register('admin', true)
  await exec(`WITH RECURSIVE n(i) AS (VALUES(100) UNION ALL SELECT i+1 FROM n WHERE i<151)
    INSERT INTO user(id,name,email,created_at,updated_at)
    SELECT 'c'||i,'Customer','c'||i||'@example.org',1,1 FROM n`)
  await exec(`INSERT INTO api_keys(id,user_id,label,prefix,digest,currency,created_at)
    SELECT id,id,'active','test',id,'TST',1 FROM user WHERE created_at=1 AND id>='c102'
    UNION ALL SELECT 'extra','c151','extra','live','extra','USD',1`)
  const first = await admin.post(path, {})
  assert.deepEqual(first.next, { time: 1, id: 'c102' })
  const after = { after: first.next }
  const last = await admin.post(path, after)
  assert.equal(last.next, null)
  assert.deepEqual(
    [...first.items, ...last.items].map(({ id, keys }) => [id, keys]),
    [
      ['c151', 2],
      ...Array.from({ length: 49 }, (_, i) => ['c' + (150 - i), 1]),
      ['c101', 0],
      ['c100', 0],
    ],
  )
  async function readCounts() {
    const counts = []
    for (const [input, expected] of [
      [{}, first],
      [after, last],
      [{ query: 'c101' }, { items: [last.items[0]], next: null }],
      [{ query: ' C151@EXAMPLE.ORG ' }, { items: [first.items[0]], next: null }],
    ]) {
      const { page, reads } = await measure(db, input)
      assert.deepEqual(page, expected)
      assert.deepEqual(await admin.post(path, input), expected)
      counts.push(reads)
    }
    return counts
  }
  const before = await readCounts()
  await exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<40)
    INSERT INTO api_keys(id,user_id,label,prefix,digest,currency,created_at,revoked_at)
    SELECT id||'-'||i,id,'old','test',id||'-'||i,'TST',1,1 FROM user,n
    WHERE created_at=1 AND id<>'c100'`)
  assert.deepEqual(await readCounts(), before)
  assert.deepEqual(await admin.post(path, { query: admin.id }), { items: [], next: null })
})

test('Customer access stays role scoped and revocation preserves call history', async (t) => {
  const { client, register, exec, first, observed } = await createTestMarket(t, { live: false })
  const admin = await register('admin', true)
  const agent = await register('agent')
  const buyer = await register('buyer')
  await product(admin)
  await buyer.post('/api/me/trial', {}, 201)
  const { key, id } = await buyer.post('/api/me/keys', { label: 'Order', currency: 'TST' }, 201)
  const api = client()
  const input = { query: buyer.id }
  await api.post(path, input, 401)
  await buyer.post(path, input, 403)
  await exec("INSERT INTO operators(user_id,role) VALUES(?,'catalog')", agent.id)
  await agent.post(path, input, 403)
  await exec("UPDATE operators SET role='support' WHERE user_id=?", agent.id)
  await api.call('places', key, 'first-call', { value: 'sample' }, 200)
  const page = await agent.post(path, input)
  assert.deepEqual(page, await admin.post(path, {}))
  assert.equal(page.items.length, 1)
  const [row] = page.items
  assert.equal(row.keys, 1)
  assert.equal(row.requests, 1)
  assert.equal(row.attempts, 0)
  assert.equal(row.latest, (await first('SELECT created_at FROM calls')).created_at)
  await buyer.del('/api/me/keys/' + id)
  await api.call('places', key, 'later-call', { value: 'sample' }, 401)
  await exec("UPDATE operators SET role='finance' WHERE user_id=?", agent.id)
  assert.deepEqual(await agent.post(path, { query: buyer.email }), {
    items: [{ ...row, keys: 0 }],
    next: null,
  })
  assert.equal(observed.length, 1)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})
