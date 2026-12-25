import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import 'tsx/esm'
import { activate, offers } from '../src/packages/catalog/release.mjs'
import { createTestMarket } from '../src/packages/verification/market.mjs'

const { default: worker } = await import('../worker/index.ts')
const { receipts } = await import('../src/packages/vault/server.ts')

test('Call settlement acknowledges the write without echoing the receipt', async (t) => {
  const { db, register, exec, first } = await createTestMarket(t, { live: false })
  const admin = await register('manager', true)
  const offer = offers.find((o) => o.id === 'google')
  await activate(async (q, args) => (await exec(q, ...args)).results, {
    items: [offer],
    actor: admin.id,
    previous: 0,
    reason: 'Local settlement test',
  })
  const user = await register('buyer')
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Settlement' }, 201)
  const env = {
    DATA_KEY: randomBytes(32).toString('base64url'),
    BRIGHTDATA_KEY: randomUUID(),
    BRIGHTDATA_ZONE: 'test',
    LIVE_CAPABLE: 'no',
    API_LIMIT: { limit: async () => ({ success: true }) },
  }
  let sends = 0
  let sample = 'x'.repeat(500000)
  const original = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url) === 'https://ub.api.brightdata.com/request') {
      sends++
      return Response.json({ organic: [{ sample }] })
    }
    assert.equal(new URL(url.url ?? url).hostname, '127.0.0.1')
    return original(url, init)
  })

  let queries = 0
  function call(nonce, settle) {
    const DB = {
      prepare(q) {
        queries++
        const statement = db.prepare(q)
        if (!settle || !/^UPDATE calls\b/i.test(q)) return statement
        return {
          bind: (...args) => ({
            first: () => settle(() => statement.bind(...args).first(), args, bindings),
          }),
        }
      },
    }
    const bindings = { ...env, DB }
    return worker.fetch(
      new Request('https://example.test/v1/' + offer.slug + '?value=test', {
        headers: { authorization: 'Bearer ' + key, 'idempotency-key': nonce },
      }),
      bindings,
    )
  }

  await t.test(
    'large first reply matches the decrypted stored receipt and replay byte for byte',
    async () => {
      const nonce = randomUUID()
      let ack, bound, atWrite
      const response = await call(nonce, async (write, args) => {
        atWrite = queries
        bound = args[1]
        ack = await write()
        return ack
      })
      assert.equal(response.status, 200)
      assert.equal(queries, atWrite, 'unexpected read after successful write')
      const body = await response.text()
      const { requestId, data } = JSON.parse(body)
      assert.equal(data.result.organic[0].sample, sample)
      assert.equal(response.headers.get('X-Request-ID'), requestId)
      assert.equal(response.headers.get('Idempotency-Replayed'), 'false')
      const stored = await first('SELECT state,result FROM calls WHERE id=?', requestId)
      assert.equal(stored.state, 'succeeded')
      assert.equal(stored.result, bound)
      assert.equal(await receipts.read(env, requestId, stored.result), body)
      const replay = await call(nonce)
      assert.equal(replay.status, 200)
      assert.equal(replay.headers.get('Idempotency-Replayed'), 'true')
      assert.equal(await replay.text(), body)
      assert.equal(ack.id, requestId)
      assert.equal(ack.state, 'succeeded')
      assert.ok(Buffer.byteLength(JSON.stringify(ack)) < 512, 'D1 echoed the large receipt')
    },
  )

  sample = 'local'
  await t.test('a competing settlement wins even when local delivery succeeded', async () => {
    const nonce = randomUUID()
    let ack
    const response = await call(nonce, async (write, args) => {
      const id = args.at(-1)
      const winner = await receipts.save(env, id, JSON.stringify({ requestId: id, data: 'winner' }))
      await exec(
        "UPDATE calls SET state='succeeded',result=?,finished_at=unixepoch() WHERE id=?",
        winner,
        id,
      )
      ack = await write()
      return ack
    })
    assert.equal(ack, null)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).data, 'winner')
    assert.equal((await (await call(nonce)).json()).data, 'winner')
  })

  await t.test('a release before settlement keeps the hold expired', async () => {
    const nonce = randomUUID()
    const response = await call(nonce, async (write, args) => {
      await exec(
        "UPDATE calls SET state='released',failure='expired_hold',finished_at=unixepoch() WHERE id=?",
        args.at(-1),
      )
      return write()
    })
    assert.equal(response.status, 502)
    const body = await response.json()
    assert.equal(body.error, 'expired_hold')
    assert.equal(body.charged, 0)
    assert.deepEqual(await (await call(nonce)).json(), body)
  })

  for (const fault of ['lost acknowledgement', 'decryption error']) {
    await t.test(fault + ' after capture requires retry with the same ID', async () => {
      const nonce = randomUUID()
      const response = await call(nonce, async (write, args, bindings) => {
        const ack = await write()
        if (fault === 'lost acknowledgement') throw Error(fault)
        bindings.DATA_KEY = randomBytes(32).toString('base64url')
        return ack
      })
      assert.equal(response.status, 503)
      assert.deepEqual(await response.json(), { error: 'retry_same_key' })
      const replay = await call(nonce)
      assert.equal(replay.headers.get('Idempotency-Replayed'), 'true')
      assert.equal((await replay.json()).data.result.organic[0].sample, sample)
    })
  }

  assert.equal(sends, 5)
  assert.deepEqual(
    await first(`SELECT available,held,(SELECT count(*) FROM calls) orders,
      (SELECT count(*) FROM ledger WHERE kind='capture') captures,
      (SELECT count(*) FROM ledger WHERE kind='release') releases,
      (SELECT count(*) FROM discrepancies) errors FROM wallets`),
    { available: 96, held: 0, orders: 5, captures: 4, releases: 1, errors: 0 },
  )
})
