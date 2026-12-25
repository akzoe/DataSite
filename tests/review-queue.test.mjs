import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const { reviewQueue } = await import('../src/packages/orders/server.ts')

test('D1 reads a bounded number of rows for the first pending page and deep TST cursors', async (t) => {
  const { db, exec, register } = await createTestMarket(t)
  const owner = await register('owner')
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<3000)
    INSERT INTO payments(id,user_id,currency,amount,nonce,created_at)
    SELECT 'p'||n,?,CASE n%2 WHEN 0 THEN 'USD' ELSE 'TST' END,1,'pay-'||n,n FROM nums`,
    owner.id,
  )
  for (const analyze of [false, true]) {
    if (analyze) await exec('ANALYZE')
    for (const [after, first] of [
      [undefined, 'p2'],
      [{ rank: 1, time: 2399, id: 'p2399' }, 'p2401'],
      [{ rank: 1, time: 3001, id: 'gone' }, undefined],
    ]) {
      const { results, meta } = await reviewQueue(db, true, after).all()
      assert.equal(results.length, first ? 101 : 0)
      assert.equal(results[0]?.id, first)
      assert.ok(
        meta.rows_read < 500,
        `after ${after?.id ?? 'start'}, analyzed=${analyze}, read ${meta.rows_read}`,
      )
    }
  }
})

test('Pending reviews cross currencies and resume at a same-second cursor after review', async (t) => {
  const { exec, register } = await createTestMarket(t)
  const staff = await register('staff', true)
  const owner = await register('owner')
  await exec(
    `WITH RECURSIVE nums(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM nums WHERE n<305)
    INSERT INTO payments(id,user_id,currency,amount,nonce,created_at)
    SELECT printf('p%03d',n),?,CASE WHEN n>105 THEN 'TST' WHEN n%2 THEN 'USD' ELSE 'SGD' END,
    1,CASE WHEN n=0 THEN 'TRIAL' ELSE 'pay-'||n END,CASE WHEN n>105 THEN 5 ELSE 8 END FROM nums`,
    owner.id,
  )
  const path = '/api/ops/reviews'
  const page = (after) => staff.post(path, { pending: true, after })
  const ids = ({ items }) => items.map((row) => row.id)
  const expected = Array.from({ length: 305 }, (_, i) => 'p' + String(i + 1).padStart(3, '0'))
  await owner.post(path, { pending: true }, 403)
  const { pending } = (await staff.get('/api/ops')).reviews
  assert.deepEqual(pending.next, { rank: 0, time: 8, id: 'p100' })
  const second = await page(pending.next)
  assert.deepEqual(second.next, { rank: 1, time: 5, id: 'p200' })
  assert.deepEqual(ids(await page({ time: 8, id: 'p100' })), ids(second))
  assert.deepEqual(ids(await page({ rank: -1, time: 9, id: '' })), ids(pending))
  assert.deepEqual(ids(await page({ rank: 2, time: 0, id: '' })), [])
  await exec(
    `UPDATE payments SET state='rejected',reviewer=?,reviewed_at=10,note='declined' WHERE id='p200'`,
    staff.id,
  )
  const third = await page(second.next)
  const last = await page(third.next)
  assert.deepEqual([...ids(pending), ...ids(second), ...ids(third), ...ids(last)], expected)
  assert.equal(last.next, null)
  const reviewed = await staff.post(path, { pending: false })
  assert.deepEqual(ids(reviewed), ['p200'])
  assert.equal(reviewed.items[0].reviewer_email, staff.email)
})
