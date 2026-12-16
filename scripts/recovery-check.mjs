import { login, operator, query } from './remote.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'

const file = 'tmp/recovery-check.json'
function snapshot(id) {
  return query(
    `SELECT c.id,c.created_at,c.finished_at,c.state,c.failure,c.currency,c.price,w.available,w.held,
   (SELECT count(*) FROM ledger WHERE event_id=c.id AND kind='release') releases,
   (SELECT count(*) FROM ledger WHERE event_id=c.id AND kind='capture') captures
   FROM calls c JOIN wallets w USING(user_id,currency) WHERE c.id=? AND c.currency='TST'`,
    [id],
  )[0]
}
async function begin() {
  const [ops, buyer] = await Promise.all([operator(), login('.validation.local', 'Validation')])
  const { member } = buyer.profile
  assert.equal(member.operator, false)
  assert.ok(member.email.startsWith('validation-') && member.email.endsWith('@example.invalid'))
  const current = buyer.profile.wallets.find((w) => w.currency === 'TST')
  assert.equal(current.held, 0)
  const id = randomUUID()
  const pay = await buyer.post('/api/me/payments', { currency: 'TST', amount: 3, nonce: id }, 201)
  await ops.post('/api/ops/payments/' + pay.id, {
    state: 'approved',
    amount: 3,
    currency: 'TST',
    reference: 'RECOVERY-' + id,
  })
  const issued = await buyer.post('/api/me/keys', { currency: 'TST', label: 'QA interruption' }, 201)
  try {
    const row = query(
      `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
     SELECT ?,k.user_id,k.id,'TST','earthquakes',3,?,'controlled-interruption'
     FROM api_keys k JOIN user u ON k.user_id=u.id
     WHERE k.user_id=? AND k.id=? AND k.currency='TST' AND k.revoked_at IS NULL AND u.name='Validation'
       AND u.email LIKE 'validation-%@example.invalid' AND NOT EXISTS (SELECT 1 FROM operators WHERE user_id=u.id)
     RETURNING id`,
      [id, id, member.id, issued.id],
    )
    assert.equal(row[0]?.id, id)
    const start = snapshot(id)
    writeFileSync(file, JSON.stringify({ start }, null, 2) + '\n')
    assert.equal(start.held, 3)
    assert.equal(start.available, current.available)
    console.log('QA-only post-hold interruption', JSON.stringify(start))
  } finally {
    await buyer.del('/api/me/keys/' + issued.id)
    await Promise.all([ops.logout(), buyer.logout()])
  }
}
function check() {
  const { start } = JSON.parse(readFileSync(file, 'utf8'))
  const finish = snapshot(start.id)
  console.log(JSON.stringify(finish))
  if (finish.state === 'reserved') {
    console.log('Still reserved, retry after next scheduled sweep.')
    process.exitCode = 2
    return
  }
  assert.equal(finish.state, 'released')
  assert.equal(finish.failure, 'expired_hold')
  assert.ok(finish.finished_at - start.created_at >= 120)
  assert.equal(finish.releases, 1)
  assert.equal(finish.captures, 0)
  assert.equal(finish.available, start.available + start.held)
  assert.equal(finish.held, 0)
  writeFileSync(
    file,
    JSON.stringify({ start, finish, delaySeconds: finish.finished_at - start.created_at }, null, 2) +
      '\n',
  )
}
if (process.argv[2] === 'begin') await begin()
else check()
