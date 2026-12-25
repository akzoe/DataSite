import assert from 'node:assert/strict'
import test from 'node:test'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const { readUsage } = await import('../src/packages/staff/server.ts')

test('Seven-day ops metrics read only active products and keep rejection-only and unpublished rows', async (t) => {
  const { db, exec, register } = await createTestMarket(t, { live: false })
  const admin = await register('admin', true)
  const buyer = await register('buyer')
  const path = '/api/ops/metrics'
  const source = await product(admin, { price: 1 })
  await exec(
    `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<512)
    INSERT INTO products(slug,source_id,title,description,price,currency,published)
    SELECT 'item-'||i,?,'Product','Description',1,'TST',1 FROM n`,
    source,
  )
  assert.deepEqual(await admin.get(path), [])
  await buyer.get(path, 403)
  await buyer.post('/api/me/trial', {}, 201)
  await buyer.post('/api/me/keys', { label: 'Metrics', currency: 'TST' }, 201)
  await exec(
    `WITH orders(slug,offset) AS (
      VALUES('places',0),('item-1',1),('item-2',-1)
      UNION ALL SELECT slug,-86400 FROM products WHERE slug NOT IN ('places','item-1','item-2') LIMIT 99
    )
    INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    SELECT slug,user_id,id,currency,slug,1,'request-'||slug,'test',(unixepoch()/86400-6)*86400+offset
    FROM api_keys CROSS JOIN orders`,
  )
  await exec("UPDATE calls SET state='released',finished_at=created_at+2,failure='source_busy'")
  await exec("UPDATE products SET published=0 WHERE slug='places'")
  await exec(
    `INSERT INTO input_rejections(slug,day,rejected) VALUES
    ('places',unixepoch()/86400-6,4),('places',unixepoch()/86400,3),
    ('item-2',unixepoch()/86400-7,11),('item-3',unixepoch()/86400,2)`,
  )
  const rows = await admin.get(path)
  assert.deepEqual(
    rows.map(({ slug, accepted, busy, rejected, known, micros }) => [
      slug,
      accepted,
      busy,
      rejected,
      known,
      micros,
    ]),
    [
      ['item-1', 1, 1, null, 0, null],
      ['places', 1, 1, 7, 0, null],
      ['item-3', null, null, 2, null, null],
    ],
  )
  await exec("INSERT INTO operators(user_id,role) VALUES(?,'catalog')", buyer.id)
  assert.deepEqual(await buyer.get(path), rows)
  await exec("UPDATE operators SET role='finance' WHERE user_id=?", buyer.id)
  await buyer.get(path, 403)

  let reads = 0
  const DB = {
    prepare: (query) => ({
      async all() {
        const result = await db.prepare(query).all()
        reads += result.meta.rows_read
        return result
      },
    }),
  }
  assert.deepEqual(await readUsage({ env: { DB }, json: (data) => data }), rows)
  assert.ok(reads < 100, `Three active products required ${reads} D1 reads`)
})
