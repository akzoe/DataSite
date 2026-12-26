import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Hono } from 'hono'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const { account } = await import('../src/packages/identity/account.server.ts')
const path = '/api/me/sessions/end'

test('Ending one session is scoped and safe to retry. Only an omitted ID ends all other sessions', async (t) => {
  const { register, client, exec } = await createTestMarket(t)
  const owner = await register('owner')
  const other = await register('other')
  const current = async (device) => (await device.get('/api/me/account')).sessions[0].id
  const target = client()
  const kept = client()
  for (const device of [target, kept])
    await device.post('/api/auth/login', { email: owner.email, loginKey: owner.loginKey })
  const id = await current(target)
  const end = () => owner.post(path, { id })

  await client().post(path, { id }, 401)
  for (const invalid of [undefined, { id: '' }, { id: null }, { id: 'x'.repeat(129) }, { ids: [id] }])
    await owner.post(path, invalid, 400)
  assert.deepEqual(await owner.post(path, { id: 'x'.repeat(128) }), { ended: 0 })
  assert.deepEqual(await owner.post(path, { id: await current(owner) }), { ended: 0 })
  assert.deepEqual(await other.post(path, { id }), { ended: 0 })
  const attempts = await Promise.all([end(), end(), end()])
  assert.deepEqual(attempts.map((r) => r.ended).sort(), [0, 0, 1])
  assert.deepEqual(await end(), { ended: 0 })
  await target.get('/api/me', 401)
  await kept.get('/api/me')

  await exec(
    `INSERT INTO session(id,user_id,token,expires_at,created_at,updated_at)
     VALUES('expired',?,'expired',0,0,0)`,
    owner.id,
  )
  assert.deepEqual(await owner.post(path, {}), { ended: 2 })
  assert.deepEqual(await owner.post(path, {}), { ended: 0 })
  await kept.get('/api/me', 401)
  await owner.get('/api/me')
  await other.get('/api/me')
})

test('Deleting a session by ID keeps D1 reads bounded on both success and retry', async (t) => {
  const { register, exec } = await createTestMarket(t)
  const member = await register('owner')
  const sessionId = (await member.get('/api/me/account')).sessions[0].id
  await exec(
    `WITH RECURSIVE history(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM history WHERE n<512)
     INSERT INTO session(id,user_id,token,expires_at,created_at,updated_at)
     SELECT 'device-'||n,?,'token-'||n,0,0,0 FROM history`,
    member.id,
  )
  const app = new Hono()
  app.use('*', async (c, next) => {
    c.set('member', member)
    c.set('sessionId', sessionId)
    await next()
  })
  app.route('/api/me', account)
  const reads = []
  const DB = {
    prepare: (query) => ({
      bind: (...args) => ({
        async run() {
          const result = await exec(query, ...args)
          reads.push(result.meta.rows_read)
          return result
        },
      }),
    }),
  }
  for (const ended of [1, 0]) {
    const response = await app.request(
      path,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'device-512' }),
      },
      { DB },
    )
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ended })
  }
  assert.equal(reads.length, 2)
  assert.ok(
    reads.every((n) => n <= 4),
    `D1 rows read for delete and retry: ${reads}`,
  )
})
