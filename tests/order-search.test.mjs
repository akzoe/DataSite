import test from 'node:test'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'
const { orders } = await import('../src/packages/orders/server.ts')

async function seed(t, analyzeFirstOrder = false) {
  const { db, exec, first, register } = await createTestMarket(t)
  const reader = await register('reader')
  const sequence = 'WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<256)'
  await exec(`${sequence} INSERT INTO user(id,name,email,created_at,updated_at)
    SELECT 'peer-'||n,'Peer','peer-'||n||'@example.org',0,0 FROM nums`)
  await exec("INSERT INTO operators(user_id) VALUES('peer-1')")
  await exec(`INSERT INTO sources(id,name,url,hostname,field,attribution,currency)
    VALUES('ordinary','Regular','https://api.example.org/','api.example.org','data','Test','USD'),
          ('legacy','Legacy','https://api.example.org/','api.example.org','data','Test','XYZ')`)
  await exec(`INSERT INTO products(slug,source_id,title,description,currency,price,published)
    SELECT id,id,name,name,currency,1,1 FROM sources`)

  // Points create no USD wallet. Everyone uses the same request number.
  await exec(`INSERT INTO memberships SELECT id,'member_5000',5000,unixepoch()+3600 FROM user`)
  await exec(`INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
    SELECT id,id,'Member',id,id,'USD' FROM user`)
  const shared = `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,points)
    SELECT id,id,id,'USD','ordinary',1,'shared-request','test',1 FROM user`
  await exec(shared + ' WHERE id=?', reader.id)
  if (analyzeFirstOrder) await exec('ANALYZE')
  await exec(shared + ' WHERE id<>?', reader.id)
  await exec(
    `${sequence} INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,points)
    SELECT 'order-'||n,?,?,'USD','ordinary',1,CASE n WHEN 1 THEN 'ordinary' ELSE 'request-'||n END,'test',1 FROM nums`,
    reader.id,
    reader.id,
  )

  // A historical currency outside the current UI list, a revoked key and delisted products.
  await exec(
    "INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES('credit',?,'XYZ',2,'credit')",
    reader.id,
  )
  await exec(`UPDATE payments SET state='approved',reference='legacy-credit',reviewer='peer-1',
    reviewed_at=unixepoch() WHERE id='credit'`)
  await exec(
    `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
    VALUES('old',?,'Historical','old','old','XYZ')`,
    reader.id,
  )
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
    VALUES('ordinary',?1,'old','XYZ','legacy',1,'ordinary','test'),
          ('historical',?1,'old','XYZ','legacy',1,'shared-request','test')`,
    reader.id,
  )
  await exec("UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='mock'")
  await exec("UPDATE api_keys SET revoked_at=unixepoch() WHERE id='old'")
  await exec('UPDATE products SET published=0')
  assert.deepEqual(await first('SELECT count(*) n FROM discrepancies'), { n: 0 })
  return { db, exec, reader }
}

test('Customer search keeps cross-currency collisions and bounds sparse lookups on D1', async (t) => {
  const { db, exec, reader } = await seed(t)
  const history = (body) => reader.post('/api/me/history', body)
  const all = []
  let page = await history({})
  all.push(...page.items)
  while (page.next) {
    page = await history({ after: page.next })
    all.push(...page.items)
  }
  assert.equal(all.length, 259)
  for (const query of ['ordinary', 'legacy', 'shared-request', 'historical', 'peer-2', 'absent']) {
    const matches = all.filter((r) => [r.id, r.slug, r.nonce].includes(query))
    let after
    do {
      const items = matches.splice(0, 50)
      const last = items.at(-1)
      const next = matches.length ? { time: last.created_at, id: last.id } : null
      assert.deepEqual(await history({ query, after }), { items, next })
      after = next
    } while (after)
  }
  // Sparse lookups must not scale with either this customer's orders or other customers' collisions.
  for (const analyzed of [false, true]) {
    if (analyzed) await exec('ANALYZE')
    for (const query of ['shared-request', 'absent']) {
      const { results, meta } = await orders(db, reader.id, query).all()
      assert.deepEqual(
        results,
        all.filter((r) => r.nonce === query),
      )
      assert.ok(meta.rows_read < 100, `${query}, analyzed=${analyzed}, read ${meta.rows_read} rows`)
    }
  }
})

test('One-order statistics must not cause a scan per currency after history grows', async (t) => {
  const { db, exec, reader } = await seed(t, true)
  await exec(
    "INSERT INTO user(id,name,email,created_at,updated_at) VALUES('empty','New','empty@example.org',0,0)",
  )
  for (const owner of ['empty', 'peer-2', reader.id]) {
    const { results, meta } = await orders(db, owner, 'absent').all()
    assert.deepEqual(results, [])
    assert.ok(meta.rows_read < 100, `${owner} read ${meta.rows_read} rows with stale statistics`)
  }
})
