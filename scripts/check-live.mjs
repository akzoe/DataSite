import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { client, login, withOperator } from './remote.mjs'
import { buildRequest, callHeaders, callTimeoutSeconds } from '../src/packages/requests/wire.ts'
import { origin } from '../src/packages/verification/target.mjs'

// Explicit production acceptance only. Never import from CI.
const cases = [
  ['try-google', 'USGS earthquakes', (r) => r?.organic?.some((x) => x.title && x.link)],
  [
    'try-amazon-com-cce8e72b4996',
    JSON.stringify({ url: 'https://www.amazon.com/dp/B0FQFB8FMG' }),
    (r) => r?.[0]?.asin === 'B0FQFB8FMG',
  ],
  [
    'try-github-com-8c3afaf3d274',
    JSON.stringify({ url: 'https://github.com/facebook/react/blob/main/README.md' }),
    (r) => r?.[0]?.num_lines > 0,
  ],
]
assert.deepEqual(process.argv.slice(2), ['--spend-3-trials'])
const { sponsorship: q, products } = await client().get('/api/catalog')
assert.ok(q.total - q.used >= cases.length)
for (const [slug] of cases)
  assert.ok(
    products.some((p) => p.slug === slug && p.currency === 'TST' && p.price === 1 && p.directoryId),
  )
const buyer = await login('validation')
const currency = 'TST'
const wallet = (p) => p.wallets.find((w) => w.currency === currency)
let issued
try {
  const profile = buyer.profile
  assert.ok(q.perAccount - profile.sponsoredUsed >= cases.length && !profile.restricted)
  assert.equal(wallet(profile)?.held ?? 0, 0)
  const amount = cases.length - (wallet(profile)?.available ?? 0)
  if (amount > 0) {
    const nonce = randomUUID()
    await withOperator(async (ops) => {
      const invoice = await buyer.post('/api/me/payments', { currency, amount, nonce }, 201)
      await ops.post('/api/ops/payments/' + invoice.id, {
        state: 'approved',
        currency,
        amount,
        reference: 'QA-' + nonce.toUpperCase(),
      })
    })
  }
  issued = await buyer.post('/api/me/keys', { currency, label: 'QA live verification' }, 201)
  for (const [slug, value, valid] of cases) {
    const nonce = randomUUID()
    async function send(method) {
      const req = buildRequest('/v1/' + slug, method, value)
      const res = await fetch(origin + req.url, {
        method,
        headers: callHeaders(issued.key, nonce, method),
        body: JSON.stringify(req.body),
        redirect: 'error',
        signal: AbortSignal.timeout(callTimeoutSeconds * 1000),
      })
      return {
        status: res.status,
        body: await res.json(),
        replay: res.headers.get('Idempotency-Replayed'),
      }
    }
    const first = await send(slug === 'try-google' ? 'GET' : 'POST')
    const { body, status } = first
    const ok =
      status === 200 &&
      body.product === slug &&
      body.currency === currency &&
      body.charged === 1 &&
      !!valid(body.data?.result)
    console.log(
      JSON.stringify({ slug, status, ok, charged: body.charged, reason: body.reason ?? body.error }),
    )
    if (!ok) process.exitCode = 1
    if (!body.requestId || first.replay !== 'false') break
    const second = await send(slug === 'try-google' ? 'POST' : 'GET')
    assert.ok(
      second.replay === 'true' &&
        second.status === status &&
        JSON.stringify(body) === JSON.stringify(second.body),
    )
    console.log(slug, 'replay verified')
  }
  const after = await buyer.get('/api/me')
  console.log(
    JSON.stringify({
      used: after.sponsoredUsed,
      submitted: after.sponsoredUsed - profile.sponsoredUsed,
      held: wallet(after).held,
      available: wallet(after).available,
    }),
  )
  assert.equal(after.sponsoredUsed - profile.sponsoredUsed, cases.length)
  assert.equal(wallet(after).held, 0)
} finally {
  try {
    if (issued) await buyer.del('/api/me/keys/' + issued.id)
  } finally {
    await buyer.logout()
  }
}
