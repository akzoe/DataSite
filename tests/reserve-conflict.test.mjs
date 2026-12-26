import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import 'tsx/esm'
import { callHeaders } from '../src/packages/requests/wire.ts'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

const { default: worker } = await import('../worker/index.ts')

test('Conflicting retries read the order but not its receipt, even after losing the insert race', async (t) => {
  const data = 'x'.repeat(60000)
  const feeds = new Map([['https://api.example.org/feed?q=Paris', { data }]])
  const { db, client, register, observed, first, url } = await createTestMarket(t, { feeds })
  const admin = await register('operator', true)
  const user = await register('buyer')
  await product(admin)
  await user.post('/api/me/trial', {}, 201)
  const issue = (label) => user.post('/api/me/keys', { label, currency: 'TST' }, 201)
  const { key } = await issue('original')
  const other = await issue('other')
  const nonce = randomUUID()
  const original = () => client().call('places', key, nonce, { value: 'Paris' }, 200)
  let winner
  const resultLengths = []
  const DB = {
    prepare: (query) => ({
      bind: (...args) => ({
        async first(...columns) {
          const row = await db
            .prepare(query)
            .bind(...args)
            .first(...columns)
          if (!row && !winner) winner = await original()
          if (row?.fingerprint) resultLengths.push(row.result === null ? null : row.result.length)
          return row
        },
      }),
    }),
  }
  for (const [path, token] of [
    ['/v1/places?value=London', key],
    ['/v1/elsewhere?value=Paris', key],
    ['/v1/places?value=Paris', other.key],
  ]) {
    const request = new Request(url + path, { headers: callHeaders(token, nonce) })
    const response = await worker.fetch(request, {
      DB,
      API_LIMIT: { limit: async () => ({ success: true }) },
    })
    assert.equal(response.status, 409)
    assert.deepEqual(await response.json(), { error: 'idempotency_conflict' })
  }
  assert.equal(winner.body.data.data, data)
  const replay = await original()
  assert.equal(replay.headers.get('idempotency-replayed'), 'true')
  assert.deepEqual(replay.body, winner.body)
  assert.equal(observed.length, 1)
  assert.deepEqual(
    await first(
      `SELECT available,held,(SELECT count(*) FROM ledger WHERE kind='capture') captures FROM wallets`,
    ),
    { available: 97, held: 0, captures: 1 },
  )
  assert.deepEqual(resultLengths, [null, null, null])
})
