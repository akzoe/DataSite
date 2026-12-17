import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'

function fixture() {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('migrations').sort())
    db.exec(readFileSync('migrations/' + file, 'utf8'))
  db.exec(`
    INSERT INTO user(id,name,email,created_at,updated_at) VALUES('u','U','u@example.com',0,0),('o','O','o@example.com',0,0);
    INSERT INTO operators(user_id) VALUES('o');
    INSERT INTO sources(id,name,url,hostname,field,attribution,currency) VALUES('s','S','https://example.org/','example.org','data','source','USD');
    INSERT INTO products(slug,source_id,title,description,price,currency,published) VALUES('item','s','Title','Description',3,'USD',1);
    INSERT INTO api_keys(id,user_id,label,prefix,digest,currency) VALUES('k','u','key','prefix','digest','USD');
    INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES('a','u','USD',5,'A'),('b','u','USD',5,'B');
    UPDATE payments SET state='approved',reviewed_at=unixepoch(),reviewer='o',reference='BANK01' WHERE id='a';
  `)
  return db
}
const reserve = (db, id) =>
  db
    .prepare(
      "INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint) VALUES(?,'u','k','USD','item',3,?,'h')",
    )
    .run(id, id)
const balance = (db) => Object.values(db.prepare('SELECT available,held FROM wallets').get())
const clean = (db) => assert.deepEqual(db.prepare('SELECT * FROM discrepancies').all(), [])

test('A bank receipt, reviewer, immutable credit and held funds are one atomic boundary', () => {
  const db = fixture()
  assert.throws(
    () =>
      db.exec(
        "UPDATE payments SET state='approved',reviewed_at=1,reviewer='o',reference='BANK01' WHERE id='b'",
      ),
    /UNIQUE/,
  )
  assert.throws(() =>
    db.exec(
      "UPDATE payments SET state='approved',reviewed_at=1,reviewer='u',reference='BANK02' WHERE id='b'",
    ),
  )
  assert.throws(() => db.exec("UPDATE payments SET amount=10 WHERE id='a'"))
  assert.throws(() => db.exec('UPDATE ledger SET available_delta=10'))
  assert.throws(() => db.exec('DELETE FROM ledger'))
  assert.deepEqual(balance(db), [5, 0])
  reserve(db, '1')
  assert.deepEqual(balance(db), [2, 3])
  assert.throws(() => reserve(db, '2'), /CHECK/)
  assert.equal(db.prepare('SELECT count(*) n FROM calls').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM ledger').get().n, 2)
  assert.throws(() => db.exec("UPDATE calls SET state='succeeded',finished_at=unixepoch()"))
  db.exec("UPDATE calls SET state='released',finished_at=unixepoch(),failure='expired'")
  assert.deepEqual(balance(db), [5, 0])
  assert.throws(() =>
    db.exec("UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='late',failure=NULL"),
  )
  reserve(db, '3')
  db.exec("UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='saved' WHERE id='3'")
  assert.deepEqual(balance(db), [2, 0])
  assert.throws(() => db.exec("UPDATE calls SET result=NULL WHERE id='3'"))
  assert.equal(db.prepare('SELECT difference FROM totals').get().difference, 0)
  clean(db)
  db.close()
})

test('Reconciliation detects drift even when global wallet sums still match', () => {
  const db = fixture()
  reserve(db, '1')
  clean(db)
  db.exec('UPDATE wallets SET held=held-1,available=available+1')
  assert.equal(db.prepare('SELECT difference FROM totals').get().difference, 0)
  assert.equal(db.prepare('SELECT reason FROM discrepancies').get().reason, 'wallet')
  db.close()
})

test('An isolated SQLite snapshot retains journal guards and rolls back an interrupted write on reopen', async (t) => {
  const { mkdirSync, mkdtempSync, rmSync } = await import('node:fs')
  const { backup } = await import('node:sqlite')
  mkdirSync('tmp', { recursive: true })
  const folder = mkdtempSync('tmp/restore-')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = folder + '/snapshot.sqlite'
  const original = fixture()
  reserve(original, 'unsettled')
  await backup(original, file)
  original.close()
  const pending = new DatabaseSync(file)
  assert.deepEqual(balance(pending), [2, 3])
  pending.exec(`BEGIN IMMEDIATE;
    UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='saved' WHERE state='reserved'`)
  assert.deepEqual(balance(pending), [2, 0])
  pending.close()
  const restored = new DatabaseSync(file)
  try {
    assert.equal(restored.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(balance(restored), [2, 3])
    assert.equal(restored.prepare("SELECT count(*) n FROM ledger WHERE kind='capture'").get().n, 0)
    const release = restored.prepare(
      "UPDATE calls SET state='released',finished_at=unixepoch(),failure='interruption' WHERE state='reserved' AND id='unsettled'",
    )
    assert.equal(release.run().changes, 1)
    assert.equal(release.run().changes, 0)
    assert.deepEqual(balance(restored), [5, 0])
    assert.throws(() => reserve(restored, 'unsettled'), /UNIQUE/)
    assert.throws(() => restored.exec('DELETE FROM ledger'), /immutable_ledger/)
    clean(restored)
  } finally {
    restored.close()
  }
})

test('A closed UTC settlement interval exports every credit once beyond the 100-row console limit', async () => {
  const { settlements } = await import('../scripts/settlements.mjs')
  const db = fixture()
  const read = (sql, params = []) => db.prepare(sql).all(...params)
  const add = db.prepare(
    "INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES(?,'u','USD',1,?)",
  )
  const approve = db.prepare(
    "UPDATE payments SET state='approved',reviewed_at=?,reviewer='o',reference='BANK-'||id WHERE id=?",
  )
  for (let i = 0; i < 207; i++) {
    const id = 'row' + i
    add.run(id, id)
    approve.run(1704067200 + (i === 0 ? -1 : i === 206 ? 86400 : 0), id)
  }
  const rows = [...settlements(read, '2024-01-01', '2024-01-02')]
  assert.deepEqual(
    rows.map((r) => r.id),
    Array.from({ length: 205 }, (_, i) => 'row' + (i + 1)),
  )
  assert.throws(() => [...settlements(read, '2024-02-30', '2024-03-02')])
  assert.throws(() => [...settlements(read, '2024-01-01', '2999-01-01')])
  clean(db)
  db.close()
})
