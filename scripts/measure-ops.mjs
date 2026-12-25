import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { Hono } from 'hono'
import { ops } from '../src/packages/operations/server.ts'
import { openMigratedFixture } from '../src/packages/verification/database.mjs'
import { activate, offers } from '../src/packages/catalog/release.mjs'

const app = new Hono()
  .use('*', async (c, next) => {
    c.set('member', { id: 'a', role: 'admin' })
    await next()
  })
  .route('/api/ops', ops)

async function fixture(products, queue, trials) {
  const db = openMigratedFixture()
  db.function('unixepoch', () => 1800000000)
  db.exec(`BEGIN;
    INSERT INTO user(id,name,email,created_at,updated_at) VALUES ('u','Reader','u@example.org',0,0),('a','Admin','a@example.org',0,0);
    INSERT INTO operators(user_id) VALUES('a');
    WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<${queue * 2})
    INSERT INTO payments(id,user_id,currency,amount,nonce) SELECT 'pay-'||n,'u','TST',10,'payment-'||n FROM nums;
    UPDATE payments SET state='rejected',reviewed_at=unixepoch(),reviewer='a',note='Review complete' WHERE rowid<=${queue};
    WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<${products})
    INSERT INTO sources(id,name,url,hostname,field,attribution,currency)
      SELECT 'source-'||n,'Source '||n,'https://api.example.org/feed/'||n,'api.example.org','data','Example source','USD' FROM nums WHERE n<=${products};
    INSERT INTO products(slug,source_id,title,description,price,currency,published)
      SELECT id,id,name,'Fresh observations',5,currency,1 FROM sources;
    COMMIT;`)
  if (trials)
    await activate(
      (sql, args) =>
        db
          .prepare(sql)
          .all(...args)
          .map((r) => ({ ...r })),
      {
        actor: 'a',
        previous: 0,
        reason: 'Example',
        requestId: 'example',
      },
    )
  return db
}

for (const [products, queue, trials] of [
  [3, 2, false],
  [3, 2, true],
  [0, 100, true],
  [0, 100, false],
  [500, 100, false],
  [1931, 100, false],
]) {
  const db = await fixture(products, queue, trials)
  let queries = 0
  const DB = {
    prepare(sql) {
      const statement = (...args) => ({
        bind: statement,
        all() {
          queries++
          return { results: db.prepare(sql).all(...args) }
        },
      })
      return statement()
    },
    batch: (statements) => statements.map((s) => s.all()),
  }
  const env = { DB, LIVE_CAPABLE: 'no', UPSTREAM_HOSTS: 'api.example.org' }
  for (const [view, expected] of Object.entries({ full: 9, settings: 1, reviews: 3, products: 4 })) {
    const cpu = []
    const headers = view === 'full' ? {} : { Prefer: 'ops=' + view }
    let body
    for (let i = 0; i < 14; i++) {
      queries = 0
      const start = process.threadCpuUsage()
      const response = await app.request('/api/ops', { headers }, env)
      body = await response.text()
      const used = process.threadCpuUsage(start)
      assert.equal(response.status, 200)
      assert.equal(queries, expected, view)
      if (i >= 3) cpu.push((used.user + used.system) / 1000)
    }
    if (view === 'full') {
      const data = JSON.parse(body)
      assert.equal(data.products.length, products)
      assert.equal(data.reviews.pending.items.length, queue)
      assert.equal(data.reviews.reviewed.items.length, queue)
      assert.equal(data.sponsored.published, trials ? offers.length : 0)
    }
    console.log(
      JSON.stringify({
        products,
        queue,
        trials: trials ? offers.length : 0,
        view,
        queries,
        bytes: Buffer.byteLength(body),
        gzip: gzipSync(body).length,
        medianCpuMs: cpu.toSorted((a, b) => a - b)[5],
      }),
    )
  }
  db.close()
}
