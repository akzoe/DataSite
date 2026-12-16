import { createServer } from 'vite'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { createClient } from '../tests/fixture.mjs'

const local = await createServer({ server: { host: '127.0.0.1', port: 0 } })
try {
  await local.listen()
  const origin = new URL(local.resolvedUrls.local[0]).origin
  assert.equal(new URL(origin).hostname, '127.0.0.1')
  const c = createClient(origin)
  assert.equal((await c.get('/api/health')).ready, true)
  assert.equal((await c.get('/api/catalog')).currency, null)
  const email = 'local-' + randomUUID() + '@example.invalid'
  const { loginKey } = await c.post('/api/auth/register', { email, name: 'Local QA' }, 201)
  await c.post('/api/me/trial', {}, 201)
  await c.post('/api/auth/logout', {})
  await c.post('/api/auth/login', { email, loginKey })
  const { wallets, payments, ledger } = await c.get('/api/me')
  assert.deepEqual(wallets, [{ currency: 'TST', available: 100, held: 0 }])
  assert.equal(payments.length, 1)
  assert.equal(payments[0].state, 'approved')
  assert.equal(ledger.length, 1)
  assert.equal(ledger[0].event_id, payments[0].id)
  await c.post('/api/auth/logout', {})
  console.log('Vite + D1 local migration, registration, trial credit and second login verified')
} finally {
  await local.close()
}
