import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestMarket } from '../src/packages/verification/market.mjs'

test('Profile changes persist across sessions and only update the signed-in member’s display name', async (t) => {
  const { register, client } = await createTestMarket(t)
  const account = await register('writer')
  const other = await register('reader')
  const before = (await account.get('/api/me')).member
  const path = '/api/me/profile'
  await client().post(path, { name: 'Guest' }, 401)
  for (const input of [
    { name: ' ' },
    { name: 'A'.repeat(61) },
    { name: 'Line\nbreak' },
    { name: 'Invalid', id: other.id },
    { name: 'Invalid', email: 'another@example.org' },
    { name: 'Invalid', emailVerified: true },
    { name: 'Invalid', role: 'admin' },
  ]) {
    await account.post(path, input, 400)
  }
  assert.deepEqual((await account.get('/api/me')).member, before)
  const name = 'June 田'
  assert.deepEqual(await account.post(path, { name: '  ' + name + '  ' }), { name })
  const expected = { ...before, name }
  assert.deepEqual((await account.get('/api/me')).member, expected)
  const device = client()
  await device.post('/api/auth/login', { email: account.email, loginKey: account.loginKey })
  assert.deepEqual((await device.get('/api/me')).member, expected)
  assert.equal((await other.get('/api/me')).member.name, 'reader')
})
