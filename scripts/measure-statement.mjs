import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { statement } from '../src/packages/reporting/server.ts'
import { openMigratedFixture } from '../src/packages/verification/database.mjs'

function fixture(orders) {
  const db = openMigratedFixture()
  let now = Date.UTC(2025, 0, 1) / 1000
  db.function('unixepoch', () => now)
  db.exec(`BEGIN;
    INSERT INTO user(id,name,email,created_at,updated_at) VALUES ('u','Reader','u@example.org',0,0),('a','Admin','a@example.org',0,0);
    INSERT INTO operators(user_id) VALUES('a');
    INSERT INTO sources(id,name,url,hostname,field,attribution,currency) VALUES('src','Demo','https://example.org','example.org','data','demo','USD');
    INSERT INTO products(slug,source_id,title,description,price,currency,published) VALUES ('demo','src','Demo','example',5,'USD',1);
    INSERT INTO api_keys(id,user_id,label,prefix,digest,currency) VALUES('k','u','Example','example','hash','USD');
    INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES('credit','u','USD',1000000,'credit-001');
    UPDATE payments SET state='approved',reviewed_at=unixepoch(),reviewer='a',reference='credit-01';`)
  const insert = db.prepare(`INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
    VALUES(?,'u','k','USD','demo',5,?,'test')`)
  const finish = db.prepare(
    `UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='stub' WHERE id=?`,
  )
  const release = db.prepare(
    `UPDATE calls SET state='released',finished_at=unixepoch(),failure='failed' WHERE id=?`,
  )
  for (let i = 0; i < orders; i++) {
    const id = 'order-' + String(i).padStart(6, '0')
    if (i === Math.max(0, orders - 12000)) now = Date.UTC(2025, 2, 1) / 1000
    insert.run(id, 'client-' + id)
    const settle = i % 10 ? finish : release
    settle.run(id)
    now++
  }
  db.exec('COMMIT')
  assert.equal(db.prepare('SELECT count(*) n FROM discrepancies').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM ledger').get().n, orders * 2 + 1)
  return db
}

const app = new Hono().post('/statement', (c) => {
  c.set('member', { id: 'u' })
  return statement(c)
})
const median = (values) => +values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(3)
for (const orders of [30, 13000]) {
  const db = fixture(orders)
  let queries = 0
  const DB = {
    prepare: (sql) => ({
      bind: (...args) => ({
        all() {
          queries++
          const values = /\?\d/.test(sql) ? [Object.fromEntries(args.map((v, i) => [i + 1, v]))] : args
          return { results: db.prepare(sql).all(...values) }
        },
      }),
    }),
    batch: (statements) => statements.map((s) => s.all()),
  }
  async function read(view, after) {
    queries = 0
    const response = await app.request(
      '/statement',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(view && { Prefer: view }) },
        body: JSON.stringify({ group: 'ledger', month: '2025-03', currency: 'USD', after }),
      },
      { DB },
    )
    assert.equal(response.status, 200)
    return response.json()
  }
  for (const analyzed of [false, true]) {
    if (analyzed) db.exec('ANALYZE')
    const first = await read('')
    assert.ok(first.next)
    const full = await read('', first.next)
    const { balance, usage, ...page } = full
    assert.deepEqual([balance, usage], [first.balance, first.usage])
    const variants = [
      { view: '', expected: full, count: 3, cpu: [], wall: [] },
      { view: 'statement=items', expected: page, count: 1, cpu: [], wall: [] },
    ]
    for (let i = 0; i < 14; i++) {
      for (const sample of variants.reverse()) {
        const before = process.threadCpuUsage(),
          start = performance.now()
        const result = await read(sample.view, first.next)
        const elapsed = performance.now() - start,
          used = process.threadCpuUsage(before)
        assert.deepEqual(result, sample.expected)
        assert.equal(queries, sample.count)
        if (i >= 3) {
          sample.wall.push(elapsed)
          sample.cpu.push((used.user + used.system) / 1000)
        }
      }
    }
    for (const { view, cpu, wall, count } of variants)
      console.log({
        orders,
        analyzed,
        view,
        queries: count,
        runs: cpu.length,
        cpuMs: median(cpu),
        wallMs: median(wall),
      })
  }
  db.close()
}
