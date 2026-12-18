import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const path = '/api/me/team'
test('Team invitations require verified identities and only disclose a roster and shared usage', async (t) => {
  const { register, client, exec } = await createTestMarket(t)
  const alice = await register('alice', true),
    bob = await register('bob'),
    other = await register('other')
  const create = { action: 'create', name: 'Lab' }
  await client().get(path, 401)
  await alice.post(path, create, 403)
  await exec('UPDATE user SET email_verified=1 WHERE id IN (?,?)', alice.id, other.id)
  await alice.post(path, create)
  const id = (await alice.get(path)).members[0].id
  const invite = { action: 'invite', id, email: bob.email.toUpperCase() }
  await alice.post(path, { ...invite, email: alice.email }, 400)
  await other.post(path, invite, 409)
  await alice.post(path, invite)
  await alice.post(path, invite, 409)
  await bob.get(path, 403)
  const pending = (await alice.get(path)).outgoing[0].id
  const accept = { action: 'accept', id: pending }
  await bob.post(path, accept, 403)
  await other.post(path, accept, 409)
  await other.post(path, { ...accept, action: 'decline' }, 409)
  await exec('UPDATE user SET email_verified=1 WHERE id=?', bob.id)
  assert.equal((await bob.get(path)).incoming[0].sender, alice.email)
  const race = await Promise.all([bob.request(path, 'POST', accept), bob.request(path, 'POST', accept)])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  await product(alice)
  await bob.post('/api/me/trial', {}, 201)
  const key = (await bob.post('/api/me/keys', { currency: 'TST', label: 'Private' }, 201)).key
  await exec('UPDATE team_members SET joined_at=unixepoch()-10')
  await bob.call('places', key, randomUUID(), { value: 'private input' }, 200)
  const view = await alice.get(path)
  assert.equal(view.calls, 1)
  assert.equal(view.members.length, 2)
  assert.equal(view.outgoing.length, 0)
  assert.equal((await bob.get(path)).calls, 1)
  assert.deepEqual(await other.get(path), { members: [], calls: 0, incoming: [], outgoing: [] })
  assert.doesNotMatch(JSON.stringify(view), /private|@|wallet|key|currency|slug|role/i)
  await bob.get('/api/ops', 403)
  await bob.post(path, { action: 'close', id }, 409)
  await bob.post(path, { action: 'remove', id }, 409)
  const remove = { action: 'remove', id: view.members[1].id }
  await other.post(path, remove, 409)
  await alice.post(path, remove)
  assert.equal((await alice.get(path)).calls, 0)
  assert.equal((await bob.get(path)).members.length, 0)
  await alice.post(path, invite)
  const rejoin = (await bob.get(path)).incoming[0].id
  await bob.post(path, { action: 'accept', id: rejoin })
  await alice.post(path, remove, 409)
  assert.equal((await alice.get(path)).calls, 0)
  await bob.post(path, { action: 'leave', id: rejoin })
  await alice.post(path, invite)
  await alice.post(path, { action: 'close', id })
  assert.equal((await bob.get(path)).incoming.length, 0)
  assert.equal((await alice.get(path)).members.length, 0)
})

test('Revoked, declined and expired invites cannot be accepted or reused', async (t) => {
  const { register, exec } = await createTestMarket(t)
  const owner = await register('owner'),
    recipient = await register('recipient')
  await exec('UPDATE user SET email_verified=1')
  await owner.post(path, { action: 'create', name: 'Lab' })
  const id = (await owner.get(path)).members[0].id
  for (const action of ['revoke', 'decline', 'expire']) {
    await owner.post(path, { action: 'invite', id, email: recipient.email })
    const invite = (await recipient.get(path)).incoming[0].id
    if (action === 'expire') await exec('UPDATE team_invitations SET expires_at=unixepoch()-1')
    else await (action === 'revoke' ? owner : recipient).post(path, { action, id: invite })
    await recipient.post(path, { action: 'accept', id: invite }, 409)
    assert.equal((await recipient.get(path)).incoming.length, 0)
  }
})
