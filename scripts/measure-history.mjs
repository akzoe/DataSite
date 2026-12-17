import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { orderQuery } from '../worker/order-query.ts'

// Isolated, synthetic worst case for a sparse lookup. Never opens the live D1.
const schema = readdirSync('migrations').sort()
const prior = schema.filter((f) => Number(f.slice(0, 4)) < 12)
const migrate = (db, files) => files.forEach((f) => db.exec(readFileSync('migrations/' + f, 'utf8')))
function fixture(files) {
  const db = new DatabaseSync(':memory:')
  migrate(db, files)
  db.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES('u','Reader','u@example.org',0,0),('a','Admin','a@example.org',0,0);
    INSERT INTO operators(user_id) VALUES('a');
    INSERT INTO sources(id,name,url,hostname,field,parameter,attribution,currency,method,sponsored_id)
      VALUES('try-google','Google','','','result','q','Search','TST','POST','google');
    INSERT INTO products(slug,source_id,title,description,price,currency,published) VALUES('try-google','try-google','Search','Search',1,'TST',1);
    INSERT INTO api_keys(id,user_id,label,prefix,digest,currency) VALUES('k','u','Example','example','hash','TST');
    INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES('credit','u','TST',100001,'credit-001');
    UPDATE payments SET state='approved',reviewed_at=unixepoch(),reviewer='a',reference='credit-01' WHERE id='credit';`)
  return db
}
function seed(db, first, last) {
  const start = performance.now()
  db.exec(`BEGIN;
 WITH RECURSIVE nums(n) AS (VALUES(${first}) UNION ALL SELECT n+1 FROM nums WHERE n<${last})
 INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
 SELECT 'o'||n,'u','k','TST','try-google',1,'request-'||n,'test',1700000000+n/5 FROM nums;
 UPDATE calls SET state='released',failure='upstream_failed',finished_at=created_at+1 WHERE state='reserved';
 COMMIT;`)
  return Math.round(performance.now() - start)
}
function lookup(db, old) {
  const target = 'request-1'
  const { where, args } = old
    ? {
        where: 'WHERE (c.id=? OR c.nonce=? OR c.slug=? OR c.user_id=? OR u.email=? OR k.prefix=?)',
        args: Array(6).fill(target),
      }
    : orderQuery(null, target)
  const sql = `SELECT c.id FROM calls c JOIN api_keys k ON k.id=c.key_id JOIN user u ON u.id=c.user_id
   JOIN order_versions v ON v.call_id=c.id ${where} ORDER BY c.created_at DESC,c.id DESC LIMIT 51`
  const q = db.prepare(sql)
  const samples = Array.from({ length: 5 }, () => {
    const start = performance.now()
    const results = q.all(...args)
    const duration = performance.now() - start
    assert.equal(results.length, 1)
    assert.equal(results[0].id, 'o1')
    return duration
  })
  let rows = 0
  db.function('visited', () => {
    rows++
    return 1
  })
  // Count outer candidate visits separately, so the counter does not affect timings.
  db.prepare(sql.replace('WHERE ', 'WHERE visited() AND ')).all(...args)
  return { candidates: rows, medianMs: Number(samples.sort((a, b) => a - b)[2].toFixed(3)) }
}
const before = fixture(prior),
  after = fixture(schema)
for (const n of [10000, 100000]) {
  const start = n === 10000 ? 1 : 10001
  const base = seed(before, start, n),
    current = seed(after, start, n)
  const old = lookup(after, true),
    indexed = lookup(after, false)
  console.log(
    'History benchmark',
    JSON.stringify({ orders: n, old, indexed, writeBatch: n - start + 1, writeMs: { base, current } }),
  )
  assert.equal(indexed.candidates, 1)
}
// Hash every pre-existing column in stable row order, including prices, balances and ledger deltas.
const tables = ['calls', 'payments', 'wallets', 'ledger', 'products', 'api_keys']
const queries = tables.map((table) => {
  const columns = before
    .prepare('PRAGMA table_info(' + table + ')')
    .all()
    .map((c) => c.name)
  return 'SELECT ' + columns.join(',') + ' FROM ' + table + ' ORDER BY rowid'
})
function snapshot() {
  return queries.map((sql) => {
    const hash = createHash('sha256')
    for (const row of before.prepare(sql).iterate()) hash.update(JSON.stringify(row) + '\n')
    return hash.digest('hex')
  })
}
const initial = snapshot()
const start = performance.now()
migrate(before, schema.slice(prior.length))
const migrationMs = Math.round(performance.now() - start)
assert.deepEqual(initial, snapshot())
assert.equal(before.prepare('SELECT count(*) n FROM order_versions').get().n, 100000)
assert.equal(before.prepare('SELECT expected FROM active_catalog').get().expected, 1)
for (const db of [before, after]) {
  assert.equal(db.prepare('SELECT count(*) n FROM discrepancies').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM pragma_foreign_key_check').get().n, 0)
  db.close()
}
console.log('History migration and reconciliation verified', {
  migrationMs,
  identicalTables: tables.length,
})
