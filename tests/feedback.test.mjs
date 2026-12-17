import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { product, setup } from './fixture.mjs'
import { bounds, demandSql } from '../scripts/demand-query.mjs'

const path = '/api/me/trial-feedback'
const offer = 'usd-cent-1000-v1'
async function sandbox(t, { live = false, browser = false } = {}) {
  const env = await setup(t, { live, browser })
  const staff = await env.register('staff', true)
  await product(staff, { slug: 'earthquakes' })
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
      use: (q = 'data', status = 200, nonce = randomUUID()) =>
        env.client().call('earthquakes', key, nonce, { value: q }, status),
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
  await b.use()
  assert.equal((await a.get('/api/me')).trialFeedback, true)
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

test('Live-capable builds keep the test survey disabled even with a successful trial', async (t) => {
  const { customer, first } = await sandbox(t, { live: true })
  const a = await customer('trial')
  await a.use()
  assert.equal((await a.get('/api/me')).trialFeedback, false)
  await a.post(path, a.details, 403)
  assert.equal((await first('SELECT count(*) n FROM trial_feedback')).n, 0)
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
  await by('Places').click()
  assert.equal(
    await p.getByRole('link', { name: /免费查看官方 JSON/ }).getAttribute('href'),
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
  )
  await check()
  await p.keyboard.press('Escape')
  await by('登录').click()
  await p.getByLabel('邮箱', { exact: true }).fill(a.email)
  await p.getByLabel('登录密钥', { exact: true }).fill(a.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: '登录', exact: true }).click()
  await by('打开价格调查').waitFor()
  assert.equal((await first('SELECT count(*) n FROM trial_feedback')).n, 0)
  await by('打开价格调查').click()
  await by('保存答案').waitFor()
  assert.equal(await p.getByRole('radio', { checked: true }).count(), 0)
  assert.equal(await by('保存答案').isDisabled(), true)
  await check()
  await by('我会免费直连官方接口', 'radio').check()
  await by('保存答案').click()
  await by('撤回答案').waitFor()
  await p.reload()
  await by('打开价格调查').click()
  assert.ok(await by('我会免费直连官方接口', 'radio').isChecked())
  await by('我愿意按这个价格使用 DataSite', 'radio').check()
  await by('保存答案').click()
  await p.getByText('答案已保存，没有下单或扣款。').waitFor()
  assert.equal((await first('SELECT choice FROM trial_feedback')).choice, 'accept')
  await p.setViewportSize({ width: 1440, height: 900 })
  await check()
  await by('撤回答案').click()
  await p.getByText('已撤回答案。').waitFor()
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
