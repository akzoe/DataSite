import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { feedUrls } from '../src/packages/delivery/sources.ts'
import { bounds, demandSql, shouldStop } from '../src/packages/demand/report.mjs'

const path = '/api/me/trial-feedback'
const offer = 'usd-cent-1000-v1'
async function sandbox(t, { live = false, browser = false } = {}) {
  const url = feedUrls.earthquakes
  const feeds = new Map([[url, null]])
  const env = await createTestMarket(t, { live, browser, feeds })
  const staff = await env.register('staff', true)
  const { id: sourceId } = await staff.post(
    '/api/ops/sources',
    { name: 'USGS', url, field: 'features', currency: 'TST', attribution: 'USGS' },
    201,
  )
  await staff.post(
    '/api/ops/products',
    { slug: 'earthquakes', sourceId, price: 3, title: 'Places', description: 'Test feed' },
    201,
  )
  await staff.post('/api/ops/products/earthquakes', { published: true, rightsConfirmed: true })
  const customer = async (name, domain = 'sample.intranet') => {
    const user = env.client()
    const email = name + '@' + domain
    const { loginKey } = await user.post('/api/auth/register', { email, name }, 201)
    const { member } = await user.get('/api/me')
    await user.post('/api/me/trial', {}, 201)
    const { key } = await user.post('/api/me/keys', { label: 'Trial', currency: 'TST' }, 201)
    return Object.assign(user, {
      email,
      loginKey,
      details: { offer, account: member.id },
      use: (q = 'data', status = 200, nonce = randomUUID()) => {
        feeds.set(url, q === 'fail' ? {} : { type: 'FeatureCollection', features: [] })
        return env.client().call('earthquakes', key, nonce, {}, status)
      },
    })
  }
  return { ...env, staff, customer }
}

test('Only completed trials qualify. Repeat opens, concurrent changes, withdrawal and retry keep one answer and do not touch commerce', async (t) => {
  const { staff, client, customer, db, observed, first } = await sandbox(t)
  const a = await customer('first')
  const b = await customer('second')
  const qa = await customer('qa', 'example.invalid')
  const prospects = async () =>
    (await db.prepare(demandSql).all()).results.find((r) => r.cohort === 'unverified')
  const untouched = async () =>
    Promise.all(
      ['payments', 'ledger', 'wallets', 'calls', 'api_keys', 'products', 'audit'].map(
        async (name) => (await db.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all()).results,
      ),
    )
  await client().post(path, a.details, 401)
  await staff.post(path, { offer, account: staff.id }, 403)
  assert.equal((await a.get('/api/me')).trialFeedback, false)
  await a.post(path, a.details, 403)
  await a.use('fail', 502)
  await a.post(path, a.details, 403)
  await qa.use()
  await qa.post(path, qa.details, 403)
  assert.equal((await qa.get('/api/me')).trialFeedback, false)
  const nonce = randomUUID()
  await a.use('data', 200, nonce)
  await a.use('data', 200, nonce)
  assert.equal((await b.get('/api/me')).trialFeedback, false)
  const profile = await a.get('/api/me')
  assert.equal(profile.trialFeedback, true)
  assert.equal(profile.directoryFeedback, false)
  assert.equal(profile.observing, true)
  await b.use()
  assert.equal(bounds(await prospects()), null)
  await a.post(path, { ...a.details, choice: 'accept', revision: 0 }, 403)
  const baseline = await untouched()
  const opens = await Promise.all(Array.from({ length: 10 }, () => a.post(path, a.details)))
  assert.ok(opens.every((x) => x.choice === null && x.revision === 0))
  assert.equal((await first('SELECT count(*) n FROM trial_feedback')).n, 1)
  await b.post(path, a.details, 409)
  await b.post(path, { ...a.details, choice: 'accept', revision: 0 }, 409)
  await a.post(path, { ...a.details, amount: 1 }, 400)
  await a.post(path, { ...a.details, choice: 'other', revision: 0 }, 400)
  await a.post(path, { ...a.details, offer: 'other' }, 400)
  await a.request(path, 'POST', a.details, 403, { origin: 'https://example.invalid' })
  const race = await Promise.all(
    ['direct', 'price'].map((choice) => a.request(path, 'POST', { ...a.details, choice, revision: 0 })),
  )
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const chosen = await a.post(path, { ...a.details, choice: 'accept', revision: 1 })
  assert.deepEqual(chosen, { choice: 'accept', revision: 2 })
  assert.deepEqual(await a.post(path, { ...a.details, choice: 'accept', revision: 1 }), chosen)
  assert.deepEqual(await b.post(path, b.details), { choice: null, revision: 0 })
  const snapshot = await prospects()
  assert.deepEqual(bounds(snapshot), { min: 1, max: 2, denominator: 2 })
  assert.deepEqual(
    [
      snapshot.accounts,
      snapshot.keyOwners,
      snapshot.trials,
      snapshot.funded,
      snapshot.activated,
      snapshot.successfulOrders,
      snapshot.observableAfter24h,
      snapshot.returnedAfter24h,
    ],
    [2, 2, 2, 2, 2, 2, 0, 0],
  )
  await a.post(path, { ...a.details, choice: null, revision: 2 })
  await a.post(path, { ...a.details, choice: 'accept', revision: 1 }, 409)
  assert.deepEqual(await a.post(path, a.details), { choice: null, revision: 3 })
  await b.post(path, { ...b.details, choice: 'fit', revision: 0 })
  const end = await prospects()
  assert.deepEqual([end.opened, end.answered, end.interested, end.fit], [2, 1, 0, 1])
  assert.deepEqual(bounds(end), { min: 0, max: 1, denominator: 2 })
  assert.deepEqual(await untouched(), baseline)
  assert.equal(observed.length, 4)
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  console.log('Isolated survey', JSON.stringify({ beforeWithdrawal: snapshot, afterWithdrawal: end }))
})

test('Live-capable profiles skip survey views with transfers both off and on', async (t) => {
  const { customer, first, exec } = await sandbox(t, { live: true })
  const a = await customer('trial')
  await a.use()
  const profile = await a.get('/api/me')
  assert.equal(profile.trialFeedback, false)
  assert.equal(profile.directoryFeedback, false)
  assert.equal(profile.observing, false)
  assert.equal(profile.settings, null)
  await a.post(path, a.details, 403)
  assert.equal((await first('SELECT count(*) n FROM trial_feedback')).n, 0)

  await exec('DROP VIEW trial_audience')
  assert.deepEqual(await a.get('/api/me'), profile)
  const settings = { currency: 'USD', instructions: 'Test transfer' }
  await exec(
    'UPDATE settings SET active=1,currency=?,instructions=?',
    settings.currency,
    settings.instructions,
  )
  assert.deepEqual(await a.get('/api/me'), { ...profile, settings })
})

test('Chromium: compare the free source, opt in, decline, change and withdraw without paying', async (t) => {
  const { url, customer, first, observed } = await sandbox(t, { browser: true })
  const a = await customer('browser')
  await a.use()
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 320, height: 780 }, locale: 'zh-CN' })
  p.setDefaultTimeout(6000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.name))
  const by = (name, role = 'button') => p.getByRole(role, { name, exact: true }).first()
  const check = async () =>
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.goto(url)
  await by('Places', 'link').click()
  assert.equal(
    await p.getByRole('link', { name: /View official JSON for free/ }).getAttribute('href'),
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
  )
  await check()
  await p.goBack()
  await by('Sign in').click()
  await p.getByLabel('Email', { exact: true }).fill(a.email)
  await p.getByLabel('Sign-in key', { exact: true }).fill(a.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await by('Open pricing survey').waitFor()
  assert.equal((await first('SELECT count(*) n FROM trial_feedback')).n, 0)
  await by('Open pricing survey').click()
  await by('Save answer').waitFor()
  assert.equal(await p.getByRole('radio', { checked: true }).count(), 0)
  assert.equal(await by('Save answer').isDisabled(), true)
  await check()
  await by('I would use the official APIs directly for free', 'radio').check()
  await by('Save answer').click()
  await by('Withdraw answer').waitFor()
  await p.reload()
  await by('Open pricing survey').click()
  assert.ok(await by('I would use the official APIs directly for free', 'radio').isChecked())
  await by('I would use DataSite at this price', 'radio').check()
  await by('Save answer').click()
  await p.getByText('Answer saved.').waitFor()
  assert.equal((await first('SELECT choice FROM trial_feedback')).choice, 'accept')
  await p.setViewportSize({ width: 1440, height: 900 })
  await check()
  await by('Withdraw answer').click()
  await p.getByText('Answer withdrawn.').waitFor()
  assert.deepEqual(await first('SELECT choice,answered_at,revision FROM trial_feedback'), {
    choice: null,
    answered_at: null,
    revision: 3,
  })
  assert.deepEqual(await first('SELECT available,held,currency FROM wallets'), {
    available: 97,
    held: 0,
    currency: 'TST',
  })
  assert.equal(observed.length, 1)
  assert.deepEqual(errors, [])
})

test('The zero-cash report flags open funding, real transactions and survey inconsistencies', () => {
  const cash = { active: 0, approvedTransfers: 0, paidOrders: 0, differences: 0 }
  const cohorts = [{ excludedOpens: 0 }]
  assert.equal(shouldStop({ cash, cohorts }), false)
  for (const field of Object.keys(cash)) {
    assert.equal(shouldStop({ cash: { ...cash, [field]: 1 }, cohorts }), true, field)
  }
  assert.equal(shouldStop({ cash, cohorts: [{ excludedOpens: 1 }] }), true)
})

test('Readiness catches an incomplete trial feedback migration before serving profiles', async (t) => {
  const { client, exec } = await createTestMarket(t, { live: false })
  const anon = client()
  assert.deepEqual(await anon.get('/api/health'), { ready: true })
  await exec('DROP VIEW trial_eligible')
  assert.deepEqual(await anon.get('/api/health', 503), { ready: false })
})

test('Trial source identity and the 30-day cutoff apply to links, eligibility and repeat use', async (t) => {
  const { staff, customer, first, exec, db, backdateSettlement } = await sandbox(t)
  const a = await customer('window')
  const { results } = await db.prepare('SELECT slug,url FROM trial_feeds').all()
  assert.deepEqual(Object.fromEntries(results.map((r) => [r.slug, r.url])), feedUrls)
  const { id: sourceId } = await staff.post(
    '/api/ops/sources',
    {
      name: 'Generic',
      url: 'https://api.example.org/feed',
      currency: 'TST',
      field: '1',
      attribution: 'Other',
    },
    201,
  )
  await staff.post(
    '/api/ops/products',
    { sourceId, slug: 'population', price: 2, title: 'Wrong feed', description: 'Other' },
    409,
  )
  const stats = () => first('SELECT * FROM (' + demandSql + ") WHERE cohort='unverified'")
  await a.use()
  await a.use()
  const { ts } = await first('SELECT min(finished_at) AS ts FROM calls')
  await exec('UPDATE trial_window SET starts=?', ts + 10)
  assert.equal((await stats()).successfulOrders, 0)
  assert.equal((await a.get('/api/me')).trialFeedback, false)
  await exec('UPDATE trial_window SET starts=?', ts)
  assert.equal((await stats()).successfulOrders, 2)
  assert.equal((await a.get('/api/me')).trialFeedback, true)
  await exec(
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
    SELECT 'earlier',user_id,key_id,currency,slug,price,'earlier-001',fingerprint,?-86400 FROM calls LIMIT 1`,
    ts,
  )
  await backdateSettlement(
    "UPDATE calls SET state='succeeded',finished_at=?-86400,result='test' WHERE id='earlier'",
    ts,
  )
  assert.equal((await stats()).returnedAfter24h, 0)
  await exec('UPDATE trial_window SET starts=?', ts - 86400)
  assert.equal((await stats()).returnedAfter24h, 1)
  await exec('UPDATE trial_window SET starts=?', ts - 30 * 86400)
  // Only the backdated order is inside the window. Both newer orders hit or exceed its end.
  assert.equal((await stats()).successfulOrders, 1)
  assert.equal((await stats()).returnedAfter24h, 0)
  assert.equal((await a.get('/api/me')).trialFeedback, false)
  await a.post(path, a.details, 403)
  await exec('UPDATE trial_window SET starts=?', ts)
  await exec("UPDATE sources SET url='https://api.example.org/feed' WHERE field='features'")
  assert.equal((await a.get('/api/catalog')).products[0].official, null)
  await a.post(path, a.details, 403)
  assert.equal((await stats()).activated, 0)
})
