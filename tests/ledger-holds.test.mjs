import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const { ops } = await import('../src/packages/operations/server.ts')

test('Hold pages skip a settled tail and seek within a busy second', async (t) => {
  const { db, exec, register } = await createTestMarket(t, { live: false })
  const admin = await register('operator', true)
  const user = await register('buyer')
  await product(admin, { price: 1 })
  const { id } = await user.post('/api/me/keys', { label: 'one', currency: 'TST' }, 201)
  const credit = { amount: 2000, currency: 'TST' }
  const payment = await user.post('/api/me/payments', { ...credit, nonce: 'hold-test' }, 201)
  await admin.post('/api/ops/payments/' + payment.id, {
    ...credit,
    state: 'approved',
    reference: 'HOLD-TEST',
  })
  await exec(
    `WITH RECURSIVE rows(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM rows WHERE n<2000)
     INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
     SELECT printf('%04d',n),?,?,'TST','places',1,'hold-'||n,'fixture',
       CASE WHEN n<=52 THEN 10 WHEN n<=55 THEN 11 ELSE 12 END FROM rows`,
    user.id,
    id,
  )

  async function page(after) {
    const costs = []
    const DB = {
      prepare: (sql) => ({
        bind: (...args) => ({
          async all() {
            const result = await db
              .prepare(sql)
              .bind(...args)
              .all()
            costs.push(result.meta)
            return result
          },
        }),
      }),
    }
    const response = await ops.request(
      '/reconcile',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'holds', after }),
      },
      { DB },
    )
    assert.equal(response.status, 200)
    assert.equal(costs.length, 1)
    const { rows_read, rows_written } = costs[0]
    assert.equal(rows_written, 0)
    assert.ok(rows_read < 128, `Read ${rows_read} rows for one page`)
    return response.json()
  }

  const busy = await page({ time: 12, id: '1500' })
  assert.equal(busy.items[0].id, '1501')
  assert.deepEqual(busy.next, { time: 12, id: '1550' })
  await exec("UPDATE calls SET state='released',failure='expired',finished_at=13 WHERE created_at=12")
  const path = '/api/ops/reconcile'
  const report = await admin.get(path)
  assert.equal(report.totals[0].held, 55)
  assert.equal(report.totals[0].difference, 0)
  const after = report.holds.next
  assert.deepEqual(after, { time: 10, id: '0050' })
  const last = await page(after)
  assert.deepEqual(last, {
    items: ['0051', '0052', '0053', '0054', '0055'].map((id) => ({
      id,
      slug: 'places',
      currency: 'TST',
      price: 1,
      created_at: id <= '0052' ? 10 : 11,
    })),
    next: null,
  })
  assert.deepEqual(await admin.post(path, { kind: 'holds', after }), last)
  await exec("UPDATE calls SET state='released',failure='expired',finished_at=14 WHERE state='reserved'")
  assert.deepEqual(await page(after), { items: [], next: null })
})
