import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import 'tsx/esm'
import { Hono } from 'hono'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

test('Replacing API and login keys requires confirmation. Sessions are isolated and recovery is single-use', async (t) => {
  const { register, client, first } = await createTestMarket(t)
  const staff = await register('owner', true),
    user = await register('customer'),
    other = await register('other')
  await product(staff)
  const { email, loginKey } = user
  const session = async () => {
    const device = client()
    await device.post('/api/auth/login', { email, loginKey })
    return device
  }
  const device = await session()
  const { sessions } = await user.get('/api/me/account')
  assert.equal(sessions.length, 2)
  assert.equal(sessions[0].current, 1)
  assert.doesNotMatch(JSON.stringify(sessions), /token|cookie|address/i)
  for (const [actor, id, ended] of [
    [other, sessions[1].id, 0],
    [user, sessions[0].id, 0],
    [user, sessions[1].id, 1],
  ]) {
    assert.deepEqual(await actor.post('/api/me/sessions/end', { id }), { ended })
  }
  await device.get('/api/me', 401)
  const second = await session()
  await user.post('/api/me/trial', {}, 201)
  const { key, id } = await user.post('/api/me/keys', { currency: 'TST', label: 'Project' }, 201)
  const path = '/api/me/keys/' + id + '/rotate'
  const call = (key, status) => client().call('places', key, randomUUID(), { value: 'test' }, status)
  await other.post(path, { step: 'prepare' }, 409)
  const step = await user.post(path, { step: 'prepare' })
  await user.post(path, { step: { ...step, until: step.until + 1 } }, 400)
  await call(key, 200)
  await call(step.key, 401)
  await user.post(path, { step })
  await user.post(path, { step }, 409)
  await call(key, 401)
  await call(step.key, 200)
  const me = await user.get('/api/me')
  assert.ok(me.keys.every((row) => row.calls === 1 && row.last_used))
  assert.equal(me.keys.filter((row) => !row.revoked_at).length, 1)
  await user.post('/api/me/recovery', { loginKey: other.loginKey }, 401)
  const old = await user.post('/api/me/recovery', { loginKey }, 201)
  const { key: recovery } = await user.post('/api/me/recovery', { loginKey }, 201)
  const restore = (step, status = 200, extra = {}) =>
    client().post('/api/auth/restore', { email, recovery, step, ...extra }, status)
  await restore('prepare', 400, { recovery: old.key })
  await restore('prepare', 400, { email: other.email })
  const prepared = await restore('prepare')
  await restore({ ...prepared, proof: '0'.repeat(64) }, 400)
  await second.get('/api/me')
  await restore(prepared)
  await restore(prepared, 400)
  await restore('prepare', 400)
  await user.get('/api/me', 401)
  await second.get('/api/me', 401)
  await client().post('/api/auth/login', { email, loginKey }, 401)
  await client().post('/api/auth/login', { email, loginKey: prepared.key })
  await other.get('/api/me')
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})

test('Requested mailbox verification is scoped, time-limited and distinct from account recovery. Operator roles limit both data and actions', async (t) => {
  const { register, exec, first } = await createTestMarket(t)
  const admin = await register('staff', true)
  const support = await register('support'),
    finance = await register('finance'),
    catalog = await register('catalog')
  const grant = (user, role, status) =>
    admin.post(
      '/api/ops/staff',
      { id: user.id, email: user.email, reason: 'Assigned responsibility', role },
      status,
    )
  await grant(support, 'support', 409)
  const issue = (user, status) => admin.post('/api/ops/staff/verification', { id: user.id }, status)
  await issue(support, 409)
  for (const [user, role] of [
    [support, 'support'],
    [finance, 'finance'],
    [catalog, 'catalog'],
  ]) {
    await user.post('/api/me/email/request', {})
    await user.post('/api/me/email/request', {}, 409)
    assert.ok((await admin.get('/api/ops/staff')).requests.some((r) => r.user_id === user.id))
    const { code } = await issue(user)
    await issue(user, 409)
    await admin.post('/api/me/email/confirm', { code }, 400)
    if (user === support) {
      await exec('UPDATE email_requests SET issued_at=unixepoch()-1801')
      await user.post('/api/me/email/confirm', { code }, 400)
      const fresh = await issue(user)
      await user.post('/api/me/email/confirm', { code }, 400)
      await user.post('/api/me/email/confirm', fresh)
    } else await user.post('/api/me/email/confirm', { code })
    assert.equal((await user.get('/api/me')).member.emailVerified, true)
    await grant(user, role)
    assert.equal((await user.get('/api/me')).member.role, role)
    await user.get('/api/ops/staff', 403)
    await user.post('/api/ops/settings', {}, 403)
    await user.get('/api/ops/settings/legal', 403)
    await user.post('/api/ops/settings/legal', {}, 403)
    await user.post('/api/ops/staff/verification', { id: admin.id }, 403)
  }
  await product(admin)
  const customer = await register('payee')
  await customer.post('/api/me/payments', { currency: 'TST', amount: 15, nonce: randomUUID() }, 201)
  const view = await support.get('/api/ops')
  assert.equal(view.payments.length + view.audit.length + view.products.length + view.sources.length, 0)
  await support.get('/api/ops/reconcile', 403)
  await support.get('/api/ops/inbox')
  await support.post('/api/ops/history', {})
  await support.post('/api/ops/trials', {}, 403)
  await finance.get('/api/ops/inbox', 403)
  await finance.get('/api/ops/reconcile')
  await finance.get('/api/ops/trials', 403)
  assert.equal((await finance.get('/api/ops')).sources.length, 0)
  await catalog.get('/api/ops/trials')
  await catalog.post('/api/ops/history', {}, 403)
  await catalog.post('/api/ops/reviews', { pending: true }, 403)
  assert.equal((await catalog.get('/api/ops')).payments.length, 0)
  const queue = await finance.get('/api/ops')
  assert.equal(queue.pending, 1)
  await finance.post('/api/ops/payments/' + queue.payments[0].id, {
    state: 'rejected',
    note: 'Review complete',
  })
  assert.equal((await finance.get('/api/ops')).reviews.reviewed.items[0].reviewer_email, finance.email)
  await grant(support, 'remove')
  await support.get('/api/ops', 403)
  assert.equal((await first("SELECT count(*) n FROM audit WHERE action='role_changed'")).n, 4)
})

test('Contact queue paginates beyond 30, links only owned orders, supports claiming, resolving and reopening. Usage reports aggregate no content', async (t) => {
  const { client, register, first, exec } = await createTestMarket(t)
  const admin = await register('staff', true),
    user = await register('customer'),
    other = await register('other')
  await product(admin)
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Project' }, 201)
  const call = (value, status) => client().call('places', key, randomUUID(), { value }, status)
  await call('', 400)
  await call('fail', 502)
  const {
    body: { requestId: orderId },
  } = await call('private query', 200)
  const metrics = await admin.get('/api/ops/metrics')
  assert.equal(metrics.length, 1)
  const [row] = metrics
  assert.deepEqual(
    [row.accepted, row.failed, row.returned, row.successes, row.rejected, row.attempts],
    [2, 1, 3, 1, 1, 0],
  )
  assert.doesNotMatch(JSON.stringify(row), /private query|example.org@|customer@|ds_test_/)
  const message = { topic: '账单与计费', email: user.email, message: 'Example case', orderId }
  await other.post('/api/me/contact', message, 404)
  await client().post('/api/contact', message, 401)
  const { id } = await user.post('/api/me/contact', message, 201)
  for (let i = 0; i < 32; i++)
    await client().post('/api/contact', { ...message, orderId: undefined }, 201)
  const path = '/api/ops/inbox'
  await client().post(path, { state: 'any' }, 401)
  await other.post(path, {}, 403)
  await admin.post(path, { after: { time: 0, id: 'invalid' } }, 400)
  for (const query of [id, orderId]) assert.equal((await admin.post(path, { query })).items[0].id, id)
  const initial = await admin.post(path, {})
  const rest = await admin.post(path, { after: initial.next })
  assert.equal(initial.items.length, 30)
  assert.equal(new Set([...initial.items, ...rest.items].map((i) => i.id)).size, 33)
  const read = async () => (await admin.post(path, { state: 'any', query: orderId })).items[0]
  assert.equal((await read()).id, id)
  const update = (action, revision, status) => admin.post(path + '/' + id, { action, revision }, status)
  await update('claim', 0)
  assert.equal((await read()).owner, admin.id)
  await update('close', 0, 409)
  await update('close', 1)
  assert.equal((await admin.post(path, { query: id })).items.length, 0)
  assert.ok((await read()).handled_at)
  const closed = (filters) => admin.post(path, { state: 'closed', ...filters })
  for (const query of [id, orderId]) assert.equal((await closed({ query })).items[0].id, id)
  await update('reopen', 2)
  assert.equal((await read()).handled_at, null)
  await exec('UPDATE contact_messages SET created_at=unixepoch()-90*86400 WHERE id=?', id)
  assert.equal(await read(), undefined)
  await exec(
    'UPDATE contact_messages SET handled_at=0,created_at=CASE WHEN id=? THEN created_at ELSE unixepoch() END',
    id,
  )
  const page = await closed()
  const last = await closed({ after: page.next })
  const expected = [...initial.items, ...rest.items]
    .map((m) => m.id)
    .filter((v) => v !== id)
    .sort()
  assert.equal(page.items.length, 30)
  assert.deepEqual(
    [...page.items, ...last.items].map((m) => m.id),
    expected,
  )
  assert.equal(last.next, null)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
})

test('Open and unfiltered inbox pages keep same-second order after an expired cursor', async (t) => {
  const { client, register, exec } = await createTestMarket(t)
  const admin = await register('staff', true)
  const path = '/api/ops/inbox'
  const guest = client()
  const ids = []
  for (let i = 0; i < 34; i++) {
    const message = { topic: '其他', email: 'guest@example.org', message: `Case ${i}` }
    ids.push((await guest.post('/api/contact', message, 201)).id)
  }
  ids.sort()
  const expired = ids.pop()
  await exec(
    `UPDATE contact_messages SET created_at=unixepoch()-CASE WHEN id=? THEN 90*86400 ELSE 0 END,
      handled_at=CASE WHEN id=? THEN 0 END`,
    expired,
    ids[1],
  )
  for (const state of ['open', 'any']) {
    const page = await admin.post(path, { state, after: { id: expired, time: 0 } })
    if (state === 'open') assert.deepEqual(await admin.get(path), page.items)
    const last = await admin.post(path, { state, after: page.next })
    assert.deepEqual(
      [...page.items, ...last.items].map((m) => m.id),
      state === 'open' ? ids.filter((id) => id !== ids[1]) : ids,
    )
    assert.equal(last.next, null)
  }
})

async function inboxReadChecks(t, state) {
  const { exec, first } = await createTestMarket(t)
  const { inbox } = await import('../src/packages/support/server.ts')
  const app = new Hono().post('/', inbox)
  async function check(filters) {
    let reads
    const all = async (q, args) => {
      const result = await exec(q, ...args)
      reads = result.meta.rows_read
      return result
    }
    const DB = { prepare: (q) => ({ bind: (...args) => ({ all: () => all(q, args) }) }) }
    const request = new Request('https://example.test/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ state, ...filters }),
    })
    const response = await app.fetch(request, { DB })
    assert.deepEqual(await response.json(), { items: [], next: null })
    assert.ok(reads < 100, `${JSON.stringify(filters)} read ${reads} rows`)
  }
  await exec(`WITH RECURSIVE gen(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM gen WHERE i<1000)
    INSERT INTO contact_messages(id,payload) SELECT printf('00000000-0000-4000-8000-%012d',i),'' FROM gen`)
  const end = () => first('SELECT id,created_at AS time FROM contact_messages ORDER BY id DESC LIMIT 1')
  async function checkExpiredTies() {
    await exec('UPDATE contact_messages SET created_at=unixepoch()-90*86400')
    await check({ after: { id: '00000000-0000-4000-8000-000000000000', time: 0 } })
  }
  return { exec, end, check, checkExpiredTies }
}

for (const state of ['open', 'any']) {
  test(`${state} inbox skips earlier rows on later pages and exact misses`, async (t) => {
    const { exec, end, check, checkExpiredTies } = await inboxReadChecks(t, state)
    if (state === 'any') await exec('UPDATE contact_messages SET created_at=created_at+rowid-1000')
    await check({ after: await end() })
    await check({ query: randomUUID() })
    await checkExpiredTies()
  })
}

test('Closed inbox skips unrelated rows on first page, at the cursor and on exact misses', async (t) => {
  const { exec, end, check, checkExpiredTies } = await inboxReadChecks(t, 'closed')
  await check({})
  await exec('UPDATE contact_messages SET handled_at=unixepoch()')
  const after = await end()
  await check({ after })
  await check({ query: randomUUID() })
  await checkExpiredTies()
  await exec('UPDATE contact_messages SET created_at=unixepoch()-91*86400')
  await check({ after: { ...after, time: 0 } })
})

test('Legal settings keep drafts private, publish reviewed revisions and withdraw atomically', async (t) => {
  const { register, client, first, exec } = await createTestMarket(t)
  const admin = await register('legaladmin', true),
    anon = client(),
    buyer = await register('reader')
  const path = '/api/ops/settings/legal'
  await anon.get(path, 401)
  await buyer.post(path, {}, 403)
  const live = () => anon.get('/api/legal')
  const empty = { published: null, publishedAt: null }
  assert.deepEqual(await live(), empty)
  const save = (revision, draft, status = 200) =>
    admin.post(path, { action: 'save', revision, draft }, status)
  const publish = (revision, status = 200) =>
    admin.post(path, { action: 'publish', revision, confirmed: true }, status)
  await publish(0, 400)
  await save(0, { dpaUrl: 'http://example.org/dpa' }, 400)
  await save(0, { evidenceUrl: 'https://user@example.org/' }, 400)
  await save(0, { company: 'Private draft' })
  assert.deepEqual(await live(), empty)
  await publish(1, 400)
  const draft = {
    company: 'Example Inc',
    address: '1 Sample Road',
    jurisdiction: 'Fixture jurisdiction',
    certifications: 'Example scope',
    evidenceUrl: 'https://example.org/proof',
    dpaVersion: 'v2',
    dpaUrl: 'https://example.org/dpa',
  }
  await save(1, draft)
  await admin.post(path, { action: 'publish', revision: 2 }, 400)
  await publish(1, 409)
  await publish(2)
  assert.deepEqual((await live()).published, draft)
  await save(3, { company: 'Private replacement' })
  assert.deepEqual((await live()).published, draft)
  assert.doesNotMatch(JSON.stringify(await live()), /Private/)
  await save(3, {}, 409)
  const withdraw = { action: 'withdraw', revision: 4, confirmed: true }
  await exec(
    "CREATE TRIGGER reject_legal BEFORE INSERT ON audit WHEN NEW.action='legal_withdraw' BEGIN SELECT RAISE(ABORT,'test'); END",
  )
  await admin.post(path, withdraw, 503)
  assert.deepEqual((await live()).published, draft)
  await exec('DROP TRIGGER reject_legal')
  await admin.post(path, withdraw)
  assert.deepEqual(await live(), empty)
  assert.equal((await admin.get(path)).draft.company, 'Private replacement')
  assert.equal((await first("SELECT count(*) n FROM audit WHERE subject='site_legal'")).n, 5)
})
