import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import 'tsx/esm'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
const { createStorefront } = await import('../src/packages/store/session.ts')

const prefer = 'profile=storefront'

test('only storefront sections prefer a summary and accept a full response from an older server', async () => {
  const catalog = { sessionPresent: true, revision: 1 }
  const full = { keys: [], calls: [], payments: [], ledger: [], next: {} }
  const headers = []
  const store = createStorefront(
    async () => ({ catalog, market: {} }),
    async (path, data, method, options) => {
      if (path === '/api/status') return catalog
      headers.push([path, options?.Prefer])
      return full
    },
  )
  for (const page of [
    'home',
    'catalog',
    'apis',
    'sites',
    'docs',
    'dashboard',
    'dashboard/playground',
    'ops',
    'pricing',
    'other',
  ]) {
    const snapshots = []
    await store.refresh(page, (s) => snapshots.push(s.me), assert.fail)
    assert.deepEqual(snapshots, [full])
    assert.deepEqual(
      headers.pop(),
      ['/api/me', ['home', 'catalog', 'apis', 'sites', 'docs'].includes(page) ? prefer : undefined],
      page,
    )
  }
})

test('GET /api/me keeps account state and only active key currencies on explicit request', async (t) => {
  const { register, client, exec } = await createTestMarket(t, { live: false })
  const summary = (user, status = 200) =>
    user.request('/api/me', 'GET', undefined, status, { Prefer: prefer })
  await summary(client(), 401)
  const user = await register('shopper')
  const admin = await register('merchant', true)
  async function compare(expectedKeys) {
    const full = await user.get('/api/me')
    const { keys, payments, calls, ledger, next, ...account } = full
    assert.ok(keys && payments && calls && ledger && next)
    const { body, headers } = await summary(user)
    assert.equal(headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(body, { ...account, keys: expectedKeys })
    return full
  }
  await compare([])
  await product(admin)
  await user.post('/api/me/trial', {}, 201)
  const issue = (label) => user.post('/api/me/keys', { currency: 'TST', label }, 201)
  const { key } = await issue('active')
  await issue('same currency')
  await user.call('places', key, 'storefront-001', { value: 'sample' }, 200)
  await exec(
    `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency,revoked_at)
    VALUES('old',?,'Old key','old','old','USD',1),('other',?,'Other','other','other','HKD',NULL)`,
    user.id,
    admin.id,
  )
  const full = await compare([{ currency: 'TST', revoked_at: null }])
  assert.equal(full.keys.length, 3)
  assert.equal(full.calls.length, 1)
  assert.ok(full.ledger.length && full.payments.length)
  const unknown = await user.request('/api/me', 'GET', undefined, 200, { Prefer: 'profile=other' })
  assert.deepEqual(unknown.body, full)
  await exec('UPDATE api_keys SET revoked_at=unixepoch() WHERE user_id=?', user.id)
  await compare([])
})

test('Chromium: refresh after a call, wait for dashboard history, retry and ignore old sessions', async (t) => {
  const { url, register, observed } = await createTestMarket(t, { browser: true })
  await product(await register('staff', true))
  const buyer = await register('buyer')
  const other = await register('reader')
  await buyer.post('/api/me/trial', {}, 201)
  const { key } = await buyer.post('/api/me/keys', { label: 'Active', currency: 'TST' }, 201)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const me = url + '/api/me'
  const button = (name) => page.getByRole('button', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true }).first().click()
  async function login({ email, loginKey }) {
    await button('Sign in').click()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Sign-in key', { exact: true }).fill(loginKey)
    await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
    await button('Sign out').waitFor()
  }
  async function delayProfile() {
    const ready = Promise.withResolvers()
    const release = Promise.withResolvers()
    await page.route(
      me,
      async (route) => {
        const response = await route.fetch()
        ready.resolve(route.request().headers().prefer)
        if (await release.promise) await route.fulfill({ response })
        else await route.abort('failed')
      },
      { times: 1 },
    )
    return { ready: ready.promise, release: release.resolve }
  }
  await page.goto(url + '/apis/places')
  await page.getByText('Sign up to try').waitFor()
  await login(buyer)
  await page.getByLabel('API key', { exact: true }).fill(key)
  await page.getByLabel('Parameter · q').fill('HK')
  const refresh = page.waitForResponse(me)
  await button('Send request · 0.03 test credits').click()
  assert.equal((await refresh).request().headers().prefer, prefer)
  await page.getByText(/Available 0.97 test credits/).waitFor()
  const { requestId } = JSON.parse(await page.getByTestId('result').innerText())
  const delayed = await delayProfile()
  await link('Dashboard')
  assert.equal(await delayed.ready, undefined)
  await page.getByRole('status', { name: 'Loading' }).waitFor()
  assert.equal(await button('Refresh').count(), 0)
  delayed.release(false)
  await page.getByText(/Connection lost/).waitFor()
  assert.equal(await button('Refresh').count(), 0)
  await button('Retry').click()
  await page.getByText(requestId, { exact: true }).waitFor()
  assert.equal(observed.length, 1)

  const late = await delayProfile()
  await link('All APIs')
  assert.equal(await late.ready, prefer)
  const playground = page.waitForResponse(me)
  await page.evaluate(() => {
    location.hash = 'dashboard/playground'
  })
  assert.equal((await playground).request().headers().prefer, undefined)
  await page.getByText('Recently used').waitFor()
  const done = page.waitForResponse(me)
  late.release(true)
  await (await done).finished()
  await link('Overview')
  await page.getByText(requestId, { exact: true }).waitFor()

  const previous = await delayProfile()
  await button('Refresh').click()
  assert.equal(await previous.ready, undefined)
  await button('Sign out').click()
  await login(other)
  await page.getByText(new RegExp(other.email)).first().waitFor()
  const finished = page.waitForResponse(me)
  previous.release(true)
  await (await finished).finished()
  await link('Manage API keys')
  await page.getByText(new RegExp(other.email)).first().waitFor()
  assert.equal(await page.getByText('Active', { exact: true }).count(), 0)
  assert.deepEqual(errors, [])
})
