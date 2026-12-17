import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { offers, activate, stage, diff, manifestId } from '../src/packages/catalog/release.mjs'

test('Catalog switch is atomic across rename, removal, paused product, retry, stale approval, fault and rollback', async (t) => {
  const { register, exec, first, client } = await createTestMarket(t, {
    live: false,
    provider: async (u, req, R) => R.json({ organic: [{ title: 'sample' }] }),
  })
  const admin = await register('seller', true)
  const customer = await register('customer')
  const run = async (q, params) => (await exec(q, ...params)).results
  const [google, bing, extra] = ['google', 'bing', 'images'].map((id) => offers.find((o) => o.id === id))
  const base = [google, bing],
    next = [{ ...google, title: 'Search 2', contract: 'v2' }, extra]
  const publish = (items, previous, overrides = {}) =>
    activate(run, { items, previous, actor: admin.id, reason: 'approved', ...overrides })
  const old = await publish(base, 0)
  await customer.post('/api/me/trial', {}, 201)
  const { key } = await customer.post('/api/me/keys', { label: 'test', currency: 'TST' }, 201)
  const replay = () => client().call(google.slug, key, 'order-001', { value: 'ok' }, 200)
  const { body } = await replay()
  const order = async () => (await admin.get('/api/ops/orders/' + body.requestId)).order
  assert.equal((await order()).upstream_status, 200)
  assert.ok((await order()).sent_at > 0)
  await admin.post('/api/ops/products/' + google.slug, { published: false, reason: 'issue' })
  const revision = diff(base, next)
  assert.deepEqual(revision.added, [extra.slug])
  assert.deepEqual(revision.removed, [bing.slug])
  assert.equal(revision.changed[0].slug, google.slug)
  const visible = async () => (await client().get('/api/catalog')).products.map((p) => p.slug)
  await stage(run, next)
  assert.deepEqual(await visible(), [bing.slug])
  await exec(`CREATE TRIGGER failure BEFORE INSERT ON audit WHEN NEW.action='sponsorship_publish'
    BEGIN SELECT RAISE(ABORT,'injected'); END`)
  await assert.rejects(publish(next, old.seq))
  assert.deepEqual(await visible(), [bing.slug])
  assert.equal((await first('SELECT version FROM active_catalog')).version, old.version)
  assert.equal(
    (await first("SELECT count(*) n FROM audit WHERE action='sponsorship_publish_failed'")).n,
    1,
  )
  await exec('DROP TRIGGER failure')
  const latest = await publish(next, old.seq, { requestId: 'repeat' })
  assert.deepEqual(await publish(next, old.seq, { requestId: 'repeat' }), latest)
  assert.equal(latest.version, manifestId(next))
  assert.deepEqual(await visible(), [extra.slug])
  assert.equal((await first('SELECT title FROM products WHERE slug=?', google.slug)).title, 'Search 2')
  assert.equal((await order()).title, google.title)
  assert.equal((await order()).contract, google.contract)
  assert.deepEqual((await replay()).body, body)
  await assert.rejects(publish(base, old.seq))
  await assert.rejects(exec('UPDATE catalog_entries SET title=? WHERE version=?', 'Drift', old.version))
  await assert.rejects(
    exec(
      "INSERT INTO catalog_switches(version,previous,expected,actor,reason,request_id) VALUES(?,?,1,?,'incomplete','wrong')",
      old.version,
      latest.seq,
      admin.id,
    ),
  )
  await publish(base, latest.seq, { rollback: old.version })
  assert.deepEqual(await visible(), [bing.slug])
  const access = await admin.get('/api/ops/trials')
  assert.equal(access.release.version, old.version)
  assert.equal(access.items.find((i) => i.slug === google.slug).delivered, 1)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})
