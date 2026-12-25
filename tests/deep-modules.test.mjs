import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import 'tsx/esm'
import { withOperator } from '../scripts/remote.mjs'
import { compileCatalog, writeCatalog } from '../src/packages/catalog/compile.mjs'
import { applyRelease, planRelease, offers, verifyTrials } from '../src/packages/catalog/release.mjs'
import { verifyVersion, verifyAsset } from '../src/packages/verification/release.mjs'
import { settlements } from '../src/packages/ledger/credits.mjs'
import { receipts, credentials, messages } from '../src/packages/vault/server.ts'
import { canAccessRoute } from '../src/packages/access/index.ts'
import { parseRoute } from '../src/packages/navigation/index.ts'
const { toggleDraft } = await import('../src/packages/inputs/draft.ts')
const { callSession } = await import('../src/packages/calls/client.ts')
const { ServerError } = await import('../src/packages/http/client.ts')
const { interpretReceipt } = await import('../src/packages/calls/receipt.ts')
const { createStorefront } = await import('../src/packages/store/session.ts')
const { matches, searchMarket } = await import('../src/packages/store/search.ts')

test('no dispatch without readable and writable request storage', async () => {
  let sent = 0
  const fail = () => {
    throw Error('blocked')
  }
  for (const storage of [
    { getItem: fail, setItem() {} },
    { getItem: () => null, setItem: fail },
  ]) {
    const session = callSession(
      'a',
      'b',
      () => storage,
      async () => sent++,
    )
    await assert.rejects(session.submitCall('GET', 'secret'), /request ID/i)
  }
  assert.equal(sent, 0)
})
test('lost reply, rate limit, cleared storage and replay keep one isolated nonce', async () => {
  const data = new Map(),
    sent = []
  const storage = () => ({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  })
  async function send(url, body, method, headers, receive) {
    sent.push(headers['Idempotency-Key'])
    if (sent.length === 1) throw Error('offline')
    if (sent.length === 2) throw new ServerError('limited', 429, undefined, { attempts: 0 })
    receive(new Headers({ 'Idempotency-Replayed': 'true' }))
    return { requestId: 'order', charged: 3, currency: 'USD', product: 'b', data: {} }
  }
  const run = (s) => s.submitCall('GET', 'secret', 'private')
  const { info, pending } = await run(callSession('a', 'b', storage, send))
  assert.match(interpretReceipt(info, true), /Charge status unknown/)
  assert.ok(pending)
  assert.deepEqual([...data.values()], [pending])
  assert.doesNotMatch(JSON.stringify([...data]), /secret|private/)
  assert.equal(callSession('other', 'b', storage).pending(), null)
  assert.equal(callSession('a', 'other', storage).pending(), null)
  const session = callSession('a', 'b', storage, send)
  const limited = await run(session)
  assert.equal(limited.refresh, false)
  assert.equal(limited.pending, pending)
  assert.equal(limited.cleanupFailed, false)
  assert.match(
    interpretReceipt(limited.info, true),
    /This attempt was rejected\. No charge for this attempt\. Check the original order/,
  )
  data.clear()
  const success = await run(session)
  assert.equal(success.pending, null)
  assert.match(interpretReceipt(success.info, true), /0\.003 USD.*no additional charge/i)
  assert.deepEqual(sent, [pending, pending, pending])
  assert.equal(data.size, 0)
})
test('rate gate marks a fresh 429 as unaccepted and the client clears its ID', async () => {
  const { default: worker } = await import('../worker/index.ts')
  const response = await worker.fetch(
    new Request('https://example.test/v1/places', { method: 'POST' }),
    {
      API_LIMIT: { limit: async () => ({ success: false }) },
    },
  )
  assert.equal(response.status, 429)
  assert.deepEqual(await response.json(), { error: 'rate_limited', charged: 0, attempts: 0 })
  let saved = null
  let sends = 0
  const storage = () => ({
    getItem: () => saved,
    setItem: (_, value) => (saved = value),
    removeItem: () => (saved = null),
  })
  const session = callSession('a', 'b', storage, async () => {
    sends++
    throw new ServerError('rate_limited', 429, undefined, { charged: 0, attempts: 0 })
  })
  const outcome = await session.submitCall('POST', 'secret')
  assert.equal(sends, 1)
  assert.equal(outcome.pending, null)
  assert.equal(outcome.cleanupFailed, false)
  assert.equal(session.pending(), null)
  assert.equal(saved, null)
  assert.equal(interpretReceipt(outcome.info, true), 'Request rejected. No charge. No trial calls used.')
})
test('confirmed outcomes stay confirmed and new requests ignore an undeletable old marker', async () => {
  let saved = null
  const sent = []
  const storage = () => ({
    getItem: () => saved,
    setItem: (_, value) => (saved = value),
    removeItem: () => {
      throw new Error('Storage is read-only')
    },
  })
  const receipt = { requestId: 'order', product: 'abc', currency: 'USD', charged: 3, data: {} }
  const session = callSession('user', 'abc', storage, async (_, __, ___, headers) => {
    sent.push(headers['Idempotency-Key'])
    return receipt
  })
  const first = await session.submitCall('POST', 'test')
  assert.equal(first.info.result?.requestId, 'order')
  assert.equal(first.cleanupFailed, true)
  assert.equal(first.pending, null)
  assert.equal(session.pending(), null)
  assert.equal(saved, sent[0])
  assert.equal(session.discard(sent[0]), true)
  const second = await session.submitCall('POST', 'test')
  assert.notEqual(sent[1], sent[0])
  assert.equal(second.pending, null)
  assert.equal(second.cleanupFailed, true)
  assert.equal(saved, sent[1])
  assert.equal(session.pending(), null)
})
test('discard clears the current tab when storage refuses deletion', async () => {
  let saved = null
  const sent = []
  const storage = () => ({
    getItem: () => saved,
    setItem: (_, value) => (saved = value),
    removeItem: () => {
      throw new Error('Storage is read-only')
    },
  })
  let offline = true
  const session = callSession('user', 'abc', storage, async (_, __, ___, headers) => {
    sent.push(headers['Idempotency-Key'])
    if (offline) throw new Error('offline')
    return { requestId: 'order', product: 'abc', currency: 'USD', charged: 3, data: {} }
  })
  const pending = await session.submitCall('POST', 'test')
  assert.equal(pending.pending, sent[0])
  assert.equal(session.discard(pending.pending), false)
  assert.equal(session.pending(), null)
  assert.equal(saved, sent[0])
  offline = false
  const next = await session.submitCall('POST', 'test')
  assert.notEqual(sent[1], sent[0])
  assert.equal(next.pending, null)
  assert.equal(saved, sent[1])
})
test('draft round-trip preserves structured input and rejects lossy edits', () => {
  const fields = ['number', 'boolean', 'array', 'object'].map((type) => ({ name: type, type }))
  const raw = '{"number":0,"boolean":false,"array":[1],"object":{"nested":2}}'
  const { values } = toggleDraft(fields, {}, raw)
  assert.deepEqual(JSON.parse(toggleDraft(fields, values, null).json), JSON.parse(raw))
  assert.equal(toggleDraft(fields, {}, '{"unknown":0}'), null)
  assert.equal(toggleDraft(fields, {}, '{'), null)
})
test('only the latest storefront commits, initial failures can retry', async () => {
  const slow = Promise.withResolvers()
  const states = [],
    errors = []
  let n = 0
  const store = createStorefront(async () => {
    if (++n === 1) throw Error('first')
    if (n === 2) return slow.promise
    return { catalog: { revision: 3 }, market: {} }
  })
  const refresh = () =>
    store.refresh(
      'catalog',
      (s) => states.push(s.state.revision),
      (e) => errors.push(e),
    )
  await refresh()
  const old = refresh()
  await refresh()
  slow.resolve({ catalog: { revision: 2 }, market: {} })
  await old
  assert.deepEqual(states, [3])
  assert.equal(errors.length, 1)
})
test('search suggestions stop after eight matches in catalog order', () => {
  const hits = Array.from({ length: 8 }, (_, i) => ({ search: 'github 代码托管 ' + i }))
  const tail = {
    get search() {
      assert.fail('read past the eighth match')
    },
  }
  const items = [{ search: 'github' }, ...hits, tail]
  assert.deepEqual(matches(items, '  代码托管  GitHub ', 8), hits)
  assert.deepEqual(matches(hits, 'GitHub 7', 8), [hits[7]])
  assert.deepEqual(matches(hits, 'GitHub 8', 8), [])
})
test('direct links tolerate bad escapes, constrain order IDs and clamp pages', () => {
  const route = (pathname, hash = '') => parseRoute({ pathname, hash })
  assert.equal(route('/apis/d/%ZZ').item, null)
  assert.equal(route('/', '#ops/orders/abc-12').order, 'abc-12')
  assert.equal(route('/', '#dashboard/orders/bad%20id').order, null)
  const items = Array.from({ length: 13 }, (_, i) => ({
    site: String(i),
    search: 'github 代码托管',
    category: 'search',
    product: {},
  }))
  const result = searchMarket({ items }, route('/', '#catalog?q=GitHub+代码托管&page=99'))
  assert.equal(result.page, 2)
  assert.deepEqual(
    result.visible.map((x) => x.key),
    ['12'],
  )
})
test('direct operations routes enforce distinct role sets', () => {
  const permissions = {
    inbox: ['support'],
    sources: ['catalog'],
    orders: ['support', 'finance'],
    costs: ['finance'],
    staff: [],
    audit: [],
    settings: [],
  }
  for (const [path, roles] of Object.entries(permissions))
    for (const role of [null, 'support', 'catalog', 'finance', 'admin'])
      assert.equal(
        canAccessRoute(role, '/api/ops/' + path),
        role === 'admin' || roles.includes(role),
        String(role) + ' ' + path,
      )
})
test('ciphertext is bound to both purpose and record', async () => {
  const env = { DATA_KEY: randomBytes(32).toString('base64url') }
  const sealed = await receipts.save(env, 'a', 'payload')
  assert.equal(await receipts.read(env, 'a', sealed), 'payload')
  for (const scope of [credentials, messages]) await assert.rejects(scope.read(env, 'a', sealed))
  await assert.rejects(receipts.read(env, 'b', sealed))
  await assert.rejects(receipts.read(env, 'a', sealed.slice(0, -3)))
})
test('catalog compilation rejects duplicate or absent sources before replacing any output', (t) => {
  mkdirSync('tmp', { recursive: true })
  const root = mkdtempSync('tmp/compile-')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const row = { id: 'google', name: 'Google', parameter: 'q' }
  const files = compileCatalog([row], [])
  assert.throws(() => compileCatalog([row, row], []))
  assert.throws(() => compileCatalog([{ ...row, id: 'scrape:gd_x:collect_by_url:test.com' }], []))
  for (const file of Object.keys(files)) {
    mkdirSync(join(root, dirname(file)), { recursive: true })
    writeFileSync(join(root, file), 'old')
  }
  const last = join(root, 'src/lib/output-fields.json')
  rmSync(last)
  assert.throws(() => writeCatalog([row], [], root), /ENOENT/)
  assert.equal(readFileSync(join(root, 'public/directory.json'), 'utf8'), 'old')
  writeFileSync(last, 'old')
  assert.equal(writeCatalog([row], [], root).changed, 3)
  assert.equal(writeCatalog([row], [], root).changed, 0)
  for (const [file, value] of Object.entries(files))
    assert.equal(readFileSync(join(root, file), 'utf8'), value)
})
test('release checks reject version, asset and pause drift', () => {
  assert.throws(() => verifyVersion('a', { versions: [{ percentage: 100, version_id: 'b' }] }))
  const file = Buffer.from('file')
  assert.throws(() => verifyAsset('/', file, 404, file))
  assert.throws(() => verifyAsset('/', file, 200, Buffer.from('stale')))
  const rows = offers.map((o) => ({
    slug: o.slug,
    directoryId: o.id,
    price: 1,
    currency: 'TST',
    published: 1,
    enabled: 1,
  }))
  const pauses = [{ scope: 'product', target: rows[0].slug }]
  assert.throws(() => verifyTrials(rows, pauses))
  rows[0].enabled = 0
  assert.equal(verifyTrials(rows, pauses).length, rows.length - 1)
})
test('operator exits even when a remote check fails', async () => {
  let exits = 0
  await assert.rejects(
    withOperator(
      async () => {
        throw Error('failed check')
      },
      async (role) => {
        assert.equal(role, 'operator')
        return {
          async logout() {
            exits++
          },
        }
      },
    ),
    /failed check/,
  )
  assert.equal(exits, 1)
})
test('settlement export only accepts closed UTC days and propagates page errors', () => {
  const read = (_, args) => {
    if (!args) return [{ now: Date.UTC(2026, 2, 1) / 1000 }]
    if (args[0]) throw Error('page error')
    return Array.from({ length: 100 }, (_, i) => ({ seq: i + 1 }))
  }
  const run = (a, b) => [...settlements(read, a, b)]
  assert.throws(() => run('2026-02-29', '2026-03-01'), /UTC/)
  assert.throws(() => run('2026-03-01', '2026-03-02'), /completed interval/)
  assert.throws(() => run('2026-02-28', '2026-03-01'), /page error/)
})

test('release approvals bind both the sequence and the exact manifest', () => {
  const row = offers[0]
  const first = planRelease(1, [], [row])
  assert.deepEqual(first.changes.added, [row.slug])
  assert.notEqual(planRelease(2, [], [row]).approval, first.approval)
  assert.notEqual(planRelease(1, [], [{ ...row, title: 'renamed' }]).approval, first.approval)
})
test('audit presentation uses known fields and keeps zero cost distinct from missing', async () => {
  const { changes, actions } = await import('../src/packages/audit/client.ts')
  const action = 'cost_recorded'
  const details = JSON.stringify({ from: null, to: 0, secret: 'omit' })
  assert.equal(actions[action], '上游成本')
  assert.equal(changes({ action, details }), '未记录 → 0.000000 USD')
})

test('ambiguous 200 replies never confirm payment or discard the retry number', async () => {
  let saved = null
  const storage = () => ({
    getItem: () => saved,
    setItem: (_, v) => (saved = v),
    removeItem: () => (saved = null),
  })
  const complete = { requestId: 'order', product: 'abc', currency: 'USD', charged: 3, data: {} }
  for (const invalid of [
    {},
    null,
    { ...complete, charged: -1 },
    { ...complete, unitsPerCurrency: 100 },
    { ...complete, product: 'other' },
    { ...complete, data: undefined },
  ]) {
    const session = callSession('user', 'abc', storage, async () => invalid)
    const { pending, info } = await session.submitCall('GET', 'test')
    assert.ok(pending && pending === saved)
    assert.equal(info.result, undefined)
    assert.match(interpretReceipt(info, true), /Charge status unknown/)
  }
})
test('JSON text, omitted fields and field order survive form switching or stay in JSON', () => {
  const fields = [
    { name: 'keyword', type: 'text' },
    { name: 'limit', type: 'number' },
  ]
  assert.equal(
    toggleDraft(fields, {}, JSON.stringify({ keyword: '  coffee  ' })).values.keyword,
    '  coffee  ',
  )
  for (const value of [{ limit: 2, keyword: 'coffee' }, { keyword: '' }, { limit: '2' }]) {
    assert.equal(toggleDraft(fields, {}, JSON.stringify(value)), null)
  }
})
test('invalid catalog ids rejected before staging', () => {
  for (const id of ['??', 'web', 'scrape:broken'])
    assert.throws(() => compileCatalog([{ id, name: 'test', parameter: 'q' }], []))
})
test('approval must match the exact contents at apply time before any IO', async () => {
  const plan = planRelease(0, [], [{ ...offers[0] }])
  const reviewed = plan.approval
  plan.items[0].title += ' changed'
  let calls = 0
  const touch = () => {
    calls++
    throw Error('unexpected IO')
  }
  await assert.rejects(applyRelease(touch, { get: touch }, plan, reviewed, 'check'))
  assert.equal(calls, 0)
})

test('English catalog and order labels keep original names searchable and preserve receipt titles', async () => {
  const { marketplace, customerTitle, customerSource } = await import('../src/packages/store/client.ts')
  const products = offers.map((o) => ({ ...o, directoryId: o.id, currency: 'TST' }))
  const market = marketplace(products)
  assert.equal(market.items.length, offers.length)
  for (const op of market.items) {
    const order = customerTitle({ ...op.product, sponsored: 1 })
    for (const label of [
      op.title,
      op.description,
      op.object,
      op.brand,
      op.method,
      order,
      customerSource(op.product.source),
    ]) {
      assert.ok(label, op.id)
      assert.doesNotMatch(label, /\p{Script=Han}/u, op.id)
    }
  }
  const amazon = market.resolveOffer('scrape:gd_l7q7dkf244hwjntr0:collect_by_url:amazon.com')
  assert.match(amazon.search, /亚马逊商品详情/)
  assert.match(amazon.search, /amazon products/)
  const first = products.find((p) => p.title.startsWith('1A Auto Products · 按网址'))
  const op = market.resolveOffer(first.id)
  assert.equal(op.title, '1A Auto Products · By URL')
  assert.ok(op.search.includes('1a auto products'))
  assert.equal(customerTitle({ ...first, sponsored: 1 }), '1A Auto Products · By URL')
  assert.equal(customerTitle({ ...first, sponsored: 0 }), '1A Auto Products · By URL')
  assert.equal(first.title, '1A Auto Products · 按网址采集')
})
