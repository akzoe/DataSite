import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { randomUUID } from 'node:crypto'

test('Monthly membership points: grant, spend, refund, overage, renewal and expiry', async (t) => {
  const { register, client, first, exec } = await createTestMarket(t)
  const admin = await register('ops', true)
  const buyer = await register('buyer')
  await admin.post('/api/ops/settings', {
    currency: 'USD',
    instructions: 'Local fixture',
    active: true,
  })
  await product(admin, { currency: 'USD', price: 5 })
  const approve = async (id, amount, reference) =>
    admin.post('/api/ops/payments/' + id, { currency: 'USD', amount, state: 'approved', reference })

  await buyer.post(
    '/api/me/payments',
    { currency: 'USD', amount: 100, nonce: randomUUID(), plan: 'member_5000' },
    400,
  )
  const planPayment = await buyer.post(
    '/api/me/payments',
    { currency: 'USD', amount: 19990, nonce: randomUUID(), plan: 'member_5000' },
    201,
  )
  await approve(planPayment.id, 19990, 'PLAN-1')
  const granted = await first('SELECT plan,points,expires_at AS expiresAt FROM memberships')
  assert.equal(granted.plan, 'member_5000')
  assert.equal(granted.points, 5000)
  const now = Math.floor(Date.now() / 1000)
  assert.ok(granted.expiresAt > now + 2592000 - 60 && granted.expiresAt < now + 2592000 + 60)
  const profile = await buyer.get('/api/me')
  assert.deepEqual(profile.membership.plan, 'member_5000')
  assert.equal(profile.membership.points, 5000)
  assert.equal((await first("SELECT count(*) n FROM wallets WHERE currency='USD'")).n, 0)
  assert.equal((await first("SELECT count(*) n FROM ledger WHERE currency='USD'")).n, 0)

  const { key } = await buyer.post('/api/me/keys', { currency: 'USD', label: 'Member' }, 201)
  const call = (nonce = randomUUID(), value = 'ok', status = 200) =>
    client().call('places', key, nonce, { value }, status)
  const points = async () => (await first('SELECT points FROM memberships')).points

  const nonce = randomUUID()
  const firstCall = await call(nonce)
  assert.equal(firstCall.body.charged, 0)
  assert.equal(firstCall.body.points, 1)
  assert.equal(await points(), 4999)
  assert.deepEqual((await call(nonce)).body, firstCall.body)
  assert.equal(await points(), 4999)

  await call(randomUUID(), 'fail', 502)
  assert.equal(await points(), 4999)

  await exec('UPDATE memberships SET points=1')
  await call()
  assert.equal(await points(), 0)
  await call(randomUUID(), 'ok', 402)
  assert.equal((await first("SELECT count(*) n FROM wallets WHERE currency='USD'")).n, 0)

  const topup = await buyer.post(
    '/api/me/payments',
    { currency: 'USD', amount: 10, nonce: randomUUID() },
    201,
  )
  await approve(topup.id, 10, 'TOPUP1')
  const overage = await call()
  assert.equal(overage.body.charged, 5)
  assert.equal(overage.body.points, 0)
  assert.deepEqual((await buyer.get('/api/me/orders/' + firstCall.body.requestId)).ledger, [])
  assert.deepEqual(await first('SELECT available,held FROM wallets WHERE currency=?', 'USD'), {
    available: 5,
    held: 0,
  })

  const renewal = await buyer.post(
    '/api/me/payments',
    { currency: 'USD', amount: 99990, nonce: randomUUID(), plan: 'member_25000' },
    201,
  )
  await approve(renewal.id, 99990, 'PLAN-2')
  const renewed = await first('SELECT plan,points,expires_at AS expiresAt FROM memberships')
  assert.equal(renewed.plan, 'member_25000')
  assert.equal(renewed.points, 25000)
  assert.ok(Math.abs(renewed.expiresAt - (granted.expiresAt + 2592000)) <= 60, renewed.expiresAt)

  await exec("UPDATE memberships SET expires_at=unixepoch()-10,points=100")
  assert.equal((await buyer.get('/api/me')).membership, null)
  const afterExpiry = await call()
  assert.equal(afterExpiry.body.charged, 5)
  assert.equal(await points(), 100)
  assert.deepEqual(await first('SELECT available,held FROM wallets WHERE currency=?', 'USD'), {
    available: 0,
    held: 0,
  })

  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
})
