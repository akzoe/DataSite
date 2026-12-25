import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const { transactions } = await import('../src/packages/orders/server.ts')
const ids = (rows) => rows.map((row) => row.id)

test('Reviewed payments and revoked keys page from the cursor without rereading newer history', async (t) => {
  const { db, register, exec } = await createTestMarket(t)
  const customer = await register('buyer')
  const other = await register('reviewer', true)
  const series = `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<2000),
    rows AS (SELECT i,printf('%04d',i) id,CASE WHEN i=42 THEN ? ELSE ? END owner FROM n)`
  await exec(
    `${series} INSERT INTO payments(id,user_id,currency,amount,nonce,created_at)
    SELECT id,owner,'TST',100,id,i/4 FROM rows`,
    other.id,
    customer.id,
  )
  await exec(
    "UPDATE payments SET state='approved',reviewed_at=unixepoch(),reviewer=?,reference='credit-3' WHERE id='0003'",
    other.id,
  )
  await exec(
    "UPDATE payments SET state='rejected',reviewed_at=unixepoch(),reviewer=?,note='test' WHERE id>'0003'",
    other.id,
  )
  await exec(
    `${series} INSERT INTO api_keys(id,user_id,currency,label,prefix,digest,created_at,revoked_at)
    SELECT id,owner,'TST','Key','test',id,i/4,CASE WHEN i>2 THEN unixepoch() END FROM rows`,
    other.id,
    customer.id,
  )

  const me = await customer.get('/api/me')
  const expected = Array.from({ length: 52 }, (_, i) => String(54 - i).padStart(4, '0')).filter(
    (id) => id !== '0042',
  )
  for (const kind of ['payments', 'keys']) {
    const page = (after) => customer.post('/api/me/history', { kind, after })
    const start = { time: 0, id: '0002' }
    assert.deepEqual(ids(me[kind].slice(0, 3)), ['0002', '0001', '2000'])
    assert.deepEqual(ids((await page({ ...start, rank: 1 })).items.slice(0, 2)), ['0001', '2000'])
    assert.deepEqual((await page({ ...start, rank: 2 })).items, me[kind])
    assert.deepEqual(await page({ ...start, rank: -1 }), { items: [], next: null })

    const after = { time: 13, id: '0055' }
    const deep = await page({ ...after, rank: 0 })
    assert.deepEqual(ids(deep.items), expected.slice(0, 50))
    assert.deepEqual(deep.next, { time: 1, id: '0004', rank: 0 })
    assert.deepEqual(await page(after), deep)
    const last = await page(deep.next)
    assert.deepEqual(ids(last.items), ['0003'])
    assert.equal(last.next, null)
    assert.deepEqual(await page({ time: 0, id: '0003', rank: 0 }), { items: [], next: null })

    for (const cursor of [me.next[kind], { ...after, rank: 0 }]) {
      const { results, meta } = await transactions(db, customer.id, kind, cursor).all()
      assert.equal(results.length, 51)
      assert.ok(
        meta.rows_read <= results.length * 2,
        `${kind} after ${cursor.id} read ${meta.rows_read} rows`,
      )
    }
  }
})
