import assert from 'node:assert/strict'
import { readAudit } from '../src/packages/audit/read.server.ts'
import { openMigratedFixture } from '../src/packages/verification/database.mjs'

const db = openMigratedFixture()
const DB = {
  prepare(sql) {
    return { bind: (...args) => ({ all: () => ({ results: db.prepare(sql).all(...args) }) }) }
  },
}
function search(query, after) {
  const raw = new Request('https://example.org/api/ops/audit', {
    method: 'POST',
    body: JSON.stringify({ query, after }),
    headers: { 'content-type': 'application/json' },
  })
  return readAudit({
    env: { DB },
    req: { raw, header: (name) => raw.headers.get(name) },
    json: (v) => v,
  })
}

db.exec(
  `INSERT INTO user(id,email,name,created_at,updated_at) VALUES ('op','op@example.org','staff',1,1)`,
)
for (const rows of [1000, 300000]) {
  db.exec(`WITH RECURSIVE a(seq) AS (
    SELECT coalesce(max(seq),0)+1 FROM audit UNION ALL SELECT seq+1 FROM a WHERE seq<${rows}
  ) INSERT INTO audit(seq,user_id,action,subject)
    SELECT seq,'op',CASE WHEN seq%100=0 THEN 'trial_paused' ELSE 'access_changed' END,'customer-'||seq FROM a`)
  for (const [query, count] of [
    ['', 50],
    ['access_changed', 50],
    ['op@example.org', 50],
    ['customer-3', 1],
    ['missing', 0],
  ]) {
    const expected = await search(query)
    assert.equal(expected.items.length, count)
    const samples = []
    for (let i = 0; i < 13; i++) {
      const start = performance.now()
      const result = await search(query)
      samples.push(performance.now() - start)
      assert.deepEqual(result, expected)
    }
    const medianMs = Number(samples.sort((a, b) => a - b)[6].toFixed(3))
    console.log({ rows, query, items: count, medianMs })
  }
}

let visits = 0
db.function('visit', (seq) => {
  visits++
  return 1
})
db.exec('CREATE TEMP VIEW audit AS SELECT * FROM main.audit WHERE visit(seq)')
for (const query of ['access_changed', 'op@example.org']) {
  for (const after of [undefined, { time: 150000, id: '' }]) {
    visits = 0
    const { items, next } = await search(query, after)
    assert.equal(items.length, 50)
    assert.ok(next)
    console.log({ query, before: after?.time, visits })
    assert.ok(visits > 0 && visits <= 51 + 51, `${query} visited ${visits} audit rows`)
  }
}
db.close()
