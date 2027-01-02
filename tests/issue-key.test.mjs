import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'tsx/esm'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const { issueKey } = await import('../src/packages/keys/server.ts')
const path = '/api/me/keys'
const trial = { currency: 'TST', label: 'Trial' }
const live = { currency: 'HKD', label: 'Live' }
const denied = { error: 'key_limit_or_inactive' }

test('Issuing a key skips revoked history in the same D1 statement', async (t) => {
  const { register, exec } = await createTestMarket(t)
  const member = await register('history')
  await member.post(path, trial, 201)
  await exec(
    `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<2000)
     INSERT INTO api_keys(id,user_id,label,prefix,digest,currency,revoked_at)
     SELECT 'old-'||i,?,'old','ds_test_','old-'||i,'TST',unixepoch() FROM n`,
    member.id,
  )
  const reads = []
  const DB = {
    prepare: (query) => ({
      bind: (...args) => ({
        async first() {
          const { results, meta } = await exec(query, ...args)
          reads.push(meta.rows_read)
          return results[0] ?? null
        },
      }),
    }),
  }
  const raw = new Request('https://example.org' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(trial),
  })
  const status = await issueKey({
    env: { DB },
    var: { member },
    req: { raw, header: (name) => raw.headers.get(name) },
    json: (_, status) => status,
  })
  assert.equal(status, 201)
  assert.equal(reads.length, 1)
  assert.ok(reads[0] <= 16, `Issuing with one active key read ${reads[0]} rows`)
})

test('Concurrent issues and retries share 12 active keys per account across currencies', async (t) => {
  const { register, first } = await createTestMarket(t)
  const other = await register('operator', true)
  const user = await register('customer')
  assert.deepEqual(await user.post(path, live, 409), denied)
  await other.post('/api/ops/settings', { currency: 'HKD', active: true, instructions: 'Fixture only' })
  await other.post(path, trial, 201)
  const initial = await user.post(path, live, 201)
  for (let i = 0; i < 10; i++) await user.post(path, trial, 201)
  const burst = await Promise.all(
    [live, trial, live, trial].map((form) => user.request(path, 'POST', form)),
  )
  assert.equal(burst.filter((r) => r.status === 201).length, 1)
  for (const r of burst.filter((r) => r.status !== 201)) {
    assert.equal(r.status, 409)
    assert.deepEqual(r.body, denied)
  }
  assert.deepEqual(await user.post(path, trial, 409), denied)
  assert.deepEqual(await user.post(path, live, 409), denied)
  await other.post(path, live, 201)
  await user.del(path + '/' + initial.id)
  await user.post(path, trial, 201)
  assert.deepEqual(await user.post(path, trial, 409), denied)
  assert.deepEqual(
    await first(
      'SELECT count(*) total, sum(revoked_at IS NULL) active FROM api_keys WHERE user_id=?',
      user.id,
    ),
    { total: 13, active: 12 },
  )
})
