import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const path = '/api/me/billing'
test('Billing contact is private, encrypted, versioned and removable without changing sign-in', async (t) => {
  const { register, client, first } = await createTestMarket(t)
  const customer = await register('billing'),
    other = await register('other')
  const details = {
    name: 'Example Ltd',
    email: 'billing@example.org',
    address: '10 Example Avenue',
    city: 'Seattle',
    region: 'WA',
    postalCode: '98101',
    country: 'United States',
    taxId: 'EXAMPLE-1234',
  }
  const empty = { revision: 0, details: null }
  const save = { action: 'save', revision: 0, details }
  await client().get(path, 401)
  await client().post(path, save, 401)
  assert.deepEqual(await customer.get(path), empty)
  await customer.post(path, { ...save, user_id: other.id }, 400)
  await customer.post(path, { ...save, details: { ...details, email: 'invalid' } }, 400)
  await customer.post(path, { ...save, details: { ...details, card: 'not accepted' } }, 400)
  assert.deepEqual(await customer.post(path, save), { revision: 1, details })
  assert.deepEqual(await customer.get(path), { revision: 1, details })
  assert.deepEqual(await other.get(path), empty)
  const stored = () => first('SELECT payload FROM billing_profiles WHERE user_id=?', customer.id)
  const { payload } = await stored()
  for (const item of [details.address, details.taxId, details.email]) assert.ok(!payload.includes(item))
  const me = await customer.get('/api/me')
  assert.equal(me.member.email, customer.email)
  assert.ok(!JSON.stringify(me).includes(details.taxId))
  await customer.post(path, save, 409)
  await customer.post(path, { action: 'save', revision: 1, details: null })
  assert.equal((await stored()).payload, null)
  assert.deepEqual(await customer.get(path), { revision: 2, details: null })
  await customer.post(path, save, 409)
})
test('Top-up receipts include only approved real-currency payments belonging to this account', async (t) => {
  const { register } = await createTestMarket(t, { live: true })
  const admin = await register('reviewer', true),
    customer = await register('payer'),
    other = await register('another')
  const currency = 'USD',
    amount = 10050
  const request = { action: 'receipts' }
  const none = { items: [], next: null }
  await admin.post('/api/ops/settings', { currency, instructions: 'Local bank fixture', active: true })
  await customer.post('/api/me/trial', {}, 201)
  const submit = () => customer.post('/api/me/payments', { amount, currency, nonce: randomUUID() }, 201)
  const rejected = await submit()
  await admin.post('/api/ops/payments/' + rejected.id, { state: 'rejected', note: 'No payment' })
  const pending = await submit()
  assert.deepEqual(await customer.post(path, request), none)
  await admin.post('/api/ops/payments/' + pending.id, {
    state: 'approved',
    amount,
    currency,
    reference: 'EXAMPLE-001',
  })
  const { items, next } = await customer.post(path, request)
  assert.equal(next, null)
  assert.equal(items.length, 1)
  assert.equal(typeof items[0].reviewed_at, 'number')
  assert.deepEqual(items[0], { id: pending.id, amount, currency, reviewed_at: items[0].reviewed_at })
  assert.deepEqual(await other.post(path, request), none)
  await other.post(path, { ...request, user_id: customer.id }, 400)
  assert.deepEqual(
    await customer.post(path, { ...request, after: { time: items[0].reviewed_at, id: pending.id } }),
    none,
  )
})
