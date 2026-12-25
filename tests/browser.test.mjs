import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createTestMarket } from '../src/packages/verification/market.mjs'

test('Chromium: manage a source and product, register a customer, issue and use a key, revoke and log back in', async (t) => {
  const { url, register, first, observed } = await createTestMarket(t, { browser: true })
  const operator = await register('staff', true)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const desktop = await browser.newPage({ viewport: { width: 1400, height: 960 }, locale: 'zh-CN' })
  const errors = []
  desktop.on('pageerror', (e) => errors.push(e.name))
  desktop.setDefaultTimeout(6000)
  const button = (name, scope = desktop) => scope.getByRole('button', { name, exact: true })
  const click = (name, scope) => button(name, scope).click()
  const field = (name) => desktop.getByLabel(name, { exact: true })
  const dialog = desktop.getByRole('dialog')
  const link = (name) => desktop.getByRole('link', { name, exact: true }).first().click()
  const find = (text) => desktop.getByText(text, { exact: true }).first().waitFor()
  const inputs = async (email, loginKey) => {
    await click('Sign in')
    await field('Email').fill(email)
    await field('Sign-in key').fill(loginKey)
    await click('Sign in', dialog)
    await button('Sign out').waitFor()
  }
  await desktop.goto(url)
  assert.equal(await desktop.evaluate(() => document.documentElement.lang), 'en-US')
  await inputs(operator.email, operator.loginKey)
  await link('Admin')
  await click('数据源与商品')
  await button('数据产品').waitFor()
  assert.equal(await desktop.evaluate(() => document.documentElement.lang), 'zh-Hans')
  assert.match(desktop.url(), /#ops\/products$/)
  await desktop.reload()
  await click('数据产品')
  await field('筛选产品').fill('Google 图片')
  await desktop.getByLabel('选择产品（1）').waitFor()
  assert.ok(await button('添加正式数据源').isDisabled())
  await desktop.keyboard.press('Escape')
  await click('添加数据源')
  await field('上游请求方式').selectOption('POST')
  await field('数据源名称').fill('Public observatory')
  await field('上游 URL').fill('https://api.example.org/feed')
  await field('必需的顶层结果字段').fill('data')
  await field('来源署名和许可信息').fill('Example public dataset')
  await click('保存数据源')
  await find('Public observatory')
  await click('创建商品')
  await field('商品名称').fill('世界人口统计')
  await field('描述').fill('获取全球总人口的年度记录，包含统计年份、数值及指标说明。')
  await field('路径 /v1/ 后的部分').fill('local-population')
  await field('每次成功调用单价').fill('0.03')
  await click('保存为草稿')
  await click('发布')
  await desktop.getByRole('checkbox').check()
  await click('确认发布')
  await find('已发布')
  await click('退出登录')
  await click('Sign up')
  assert.equal(await desktop.evaluate(() => document.documentElement.lang), 'en-US')
  await field('Display name').fill('Demo')
  await field('Email').fill('browser@example.org')
  await click('Generate sign-in key', dialog)
  const loginKey = await desktop.getByTestId('one-time-key').innerText()
  assert.ok(loginKey.startsWith('ds_login_'))
  const count = () => first("SELECT count(*) AS n FROM user WHERE email='browser@example.org'")
  assert.equal((await count()).n, 0)
  await desktop.route(
    '**/api/auth/register',
    async (route) => {
      assert.equal((await route.fetch()).status(), 201)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await click('I saved my key. Create account')
  await desktop.getByText(/Connection lost/).waitFor()
  assert.equal((await count()).n, 1)
  await click('Close', dialog)
  await inputs('browser@example.org', loginKey)
  await click('Claim 1.00 test credit')
  await find('1.00 test credit')
  await click('Create key')
  await field('Name').fill('Console')
  await click('Generate key')
  const key = await desktop.getByTestId('one-time-key').innerText()
  assert.ok(key.startsWith('ds_test_'))
  await click('I saved my key')
  await link('All APIs')
  await link('World population')
  await click('GET')
  assert.match(desktop.url(), /\/apis\/local-population$/)
  assert.equal(await dialog.count(), 0)
  const sent = desktop.waitForRequest((r) => r.url().endsWith('/v1/local-population'))
  await field('API key').fill(key)
  await click('Send request · 0.03 test credits')
  const result = JSON.parse(await desktop.getByTestId('result').innerText())
  assert.equal(result.charged, 3)
  assert.equal((await sent).method(), 'GET')
  assert.equal(observed[0].method, 'POST')
  assert.equal(observed.length, 1)
  await link('Dashboard')
  await find('0.97 test credits')
  await find(result.requestId)
  await link('View all keys')
  await click('Revoke')
  await click('Confirm revocation')
  await find('Revoked')
  await click('Sign out')
  await button('Sign in').waitFor()
  await desktop.goto(url + '/#dashboard/ledger')
  await find('Sign in to view Transactions')
  await inputs('browser@example.org', loginKey)
  await find('0.97 test credits')
  await desktop
    .locator('nav[aria-label="Dashboard sections"] a[aria-current=page]')
    .getByText('Transactions')
    .waitFor()
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  await desktop.setViewportSize({ width: 375, height: 812 })
  for (const route of ['Dashboard', 'All APIs', 'Docs']) {
    await link(route)
    await desktop.evaluate(() => document.fonts.ready)
    assert.ok(
      await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + route,
    )
  }
  assert.deepEqual(errors, [])
  console.log('Chromium', browser.version(), 'desktop/mobile verified', result.charged, 'minor units')
})

test('Chromium: two separate sessions complete an operator-reviewed HKD top-up against a local bank fixture', async (t) => {
  const { url, register, first, observed } = await createTestMarket(t, { browser: true, live: true })
  const staff = await register('settlement', true)
  const customer = await register('depositor')
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const signIn = async (user, width) => {
    const p = await browser.newPage({ viewport: { width, height: 915 }, locale: 'zh-CN' })
    p.setDefaultTimeout(6500)
    await p.goto(url)
    const by = (name, role = 'button') => p.getByRole(role, { name, exact: true }).first()
    const field = (name) => p.getByLabel(name, { exact: true })
    const text = (name) => p.getByText(name, { exact: true }).first()
    await by('Sign in').click()
    await field('Email').fill(user.email)
    await field('Sign-in key').fill(user.loginKey)
    await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
    await text('API keys').waitFor()
    return { p, by, field, text }
  }
  const a = await signIn(staff, 1360)
  let reconciliations = 0
  a.p.on('request', (r) => {
    if (r.url() === url + '/api/ops/reconcile') reconciliations++
  })
  await a.by('Admin', 'link').click()
  await a.by('站点设置').click()
  await a.field('结算币种').selectOption('HKD')
  await a.field('收款说明').fill('Local integration test only')
  for (const check of await a.p.getByRole('checkbox').all()) await check.check()
  await a.by('保存设置').click()
  await a.text('已保存收款设置。').waitFor()
  const { product } = await import('../src/packages/verification/market.mjs')
  await product(staff, { slug: 'verified', price: 29, currency: 'HKD' })
  const b = await signIn(customer, 390)
  await b.by('Request a top-up').click()
  await b.field('Amount · HKD').fill('10.05')
  await b.by('Submit top-up request').click()
  await b.text('Pending').waitFor()
  await b.text('0.00 HKD').waitFor()
  const invoice = await first("SELECT id,amount FROM payments WHERE currency='HKD'")
  assert.equal(invoice.amount, 1005)
  await a.by('充值审核').click()
  await a.by('刷新').click()
  await a.text(invoice.id).waitFor()
  await a.by('核实到账').click()
  await a.field('核实到账金额 · HKD').fill('10.04')
  await a.field('到账流水号').fill('LOCAL-BANK-0001')
  await a.p.getByRole('checkbox').check()
  await a.by('确认入账').click()
  await a.text('到账金额或币种与申请不符。').waitFor()
  await a.field('核实到账金额 · HKD').fill('10.05')
  await a.by('确认入账').click()
  await a.text('款项已入账。').waitFor()
  await b.by('Refresh').click()
  await b.text('Credited').waitFor()
  await b.field('Go to dashboard page').selectOption('dashboard/invoices')
  const [download] = await Promise.all([
    b.p.waitForEvent('download'),
    b.by('Download receipt', 'link').click(),
  ])
  assert.equal(download.suggestedFilename(), 'DataSite-receipt-' + invoice.id + '.txt')
  assert.equal(await download.failure(), null)
  await b.p.getByLabel('Go to dashboard page').selectOption('dashboard/keys')
  await b.by('Create key').click()
  await b.field('Name').fill('Live integration')
  await b.field('Balance').selectOption('HKD')
  await b.by('Generate key').click()
  const key = await b.p.getByTestId('one-time-key').innerText()
  assert.ok(key.startsWith('ds_live_'))
  await b.by('I saved my key').click()
  await b.by('All APIs', 'link').click()
  await b.by('Places', 'link').click()
  await b.field('API key').fill(key)
  await b.field('Parameter · q').fill('HK')
  await b.by('Send request · 0.29 HKD').click()
  await b.text('Request succeeded').waitFor()
  await b.by('Dashboard', 'link').click()
  await b.text('9.76 HKD').waitFor()
  assert.equal(observed.length, 1)
  assert.equal(reconciliations, 0)
  await a.by('运营对账').click()
  await a.by('刷新').click()
  await a.text('9.76 HKD').waitFor()
  await a.text('账目一致').waitFor()
  assert.deepEqual(await first('SELECT available,held,currency FROM wallets'), {
    available: 976,
    held: 0,
    currency: 'HKD',
  })
  assert.equal(await b.p.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), true)
})

test('Chromium: format each receipt once and copy only the current response', async (t) => {
  const { url, register } = await createTestMarket(t, { browser: true, live: false })
  const { product } = await import('../src/packages/verification/market.mjs')
  await product(await register('operator', true), { price: 11 })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage()
  const field = (name) => p.getByLabel(name, { exact: true })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const query = field('Parameter · q')
  const result = p.getByTestId('result')
  const submit = () =>
    p.getByRole('region', { name: 'Try this API' }).locator('button[type="submit"]').click()
  const copy = button('Copy response')
  await p.goto(url)
  await p.evaluate(() => {
    window.formatted = []
    const stringify = JSON.stringify
    JSON.stringify = function (value, replacer, space) {
      if (value?.product === 'places' && value.requestId && space === 2)
        window.formatted.push(value.requestId)
      return stringify(value, replacer, space)
    }
    navigator.clipboard.writeText = async (text) => {
      window.copied = text
    }
  })
  async function signIn(name) {
    const user = await register(name)
    await user.post('/api/me/trial', {}, 201)
    const { key } = await user.post('/api/me/keys', { label: 'Local', currency: 'TST' }, 201)
    await button('Sign in').first().click()
    await field('Email').fill(user.email)
    await field('Sign-in key').fill(user.loginKey)
    await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
    await p.getByRole('link', { name: 'All APIs', exact: true }).click()
    await p.getByRole('link', { name: 'Places', exact: true }).click()
    await field('API key').fill(key)
    assert.equal(await result.count(), 0)
    assert.equal(await copy.count(), 0)
  }
  async function send(requestId, city) {
    const json = { product: 'places', requestId, charged: 11, currency: 'TST', data: { city } }
    const expected = JSON.stringify(json, null, 2)
    await p.route('**/v1/places', (route) => route.fulfill({ json }), { times: 1 })
    await query.fill(city)
    await submit()
    await result.filter({ hasText: city }).waitFor()
    await query.fill('')
    await query.pressSequentially('SanFrancisco')
    assert.equal(await query.inputValue(), 'SanFrancisco')
    assert.equal(await result.textContent(), expected)
    await copy.click()
    assert.equal(await p.evaluate(() => window.copied), expected)
  }
  await signIn('first')
  await send('one', 'Paris')
  await send('two', 'Tokyo')
  assert.deepEqual(await p.evaluate(() => window.formatted), ['one', 'two'])
  await button('Sign out').click()
  await button('Sign in').first().waitFor()
  await signIn('second')
  await send('one', '北京')
  await query.fill('Oslo')
  await p.route('**/v1/places', (route) => route.abort('failed'), { times: 1 })
  await submit()
  await p
    .getByRole('alert')
    .filter({ hasText: /Connection lost/ })
    .waitFor()
  assert.equal(await result.count(), 0)
  assert.equal(await copy.count(), 0)
  await send('three', 'Oslo')
  assert.deepEqual(await p.evaluate(() => window.formatted), ['one', 'two', 'one', 'three'])
})

test('Chromium: losing a paid response, reloading and hitting a temporary limit must preserve the original order', async (t) => {
  const { url, register, first, observed } = await createTestMarket(t, { browser: true, live: false })
  const { product } = await import('../src/packages/verification/market.mjs')
  const staff = await register('operator', true)
  const user = await register('customer')
  await product(staff, { price: 11 })
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { label: 'Local', currency: 'TST' }, 201)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
  p.setDefaultTimeout(6000)
  const clicks = []
  await p.route('**/v1/places', async (route) => {
    clicks.push(route.request().headers()['idempotency-key'])
    if (clicks.length === 1 || clicks.length === 3)
      return route.fulfill({
        status: 429,
        json: { error: 'rate_limited', charged: 0, attempts: 0 },
      })
    if (clicks.length === 2) {
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      return route.abort('failed')
    }
    return route.continue()
  })
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  const field = (name) => p.getByLabel(name, { exact: true })
  await p.goto(url)
  await button('Sign in').click()
  await field('Email').fill(user.email)
  await field('Sign-in key').fill(user.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await p.getByText('API keys', { exact: true }).waitFor()
  await p.getByRole('link', { name: 'All APIs', exact: true }).click()
  async function open() {
    await p.getByRole('link', { name: 'Places', exact: true }).click()
    await field('API key').fill(key)
    await field('Parameter · q').fill('HK')
  }
  const submit = () =>
    p.getByRole('region', { name: 'Try this API' }).locator('button[type="submit"]').click()
  await open()
  await submit()
  await p.getByText('Request rejected. No charge. No trial calls used.', { exact: true }).waitFor()
  assert.equal(await p.evaluate(() => sessionStorage.length), 0)
  await submit()
  await p
    .getByRole('alert')
    .filter({ hasText: /Connection lost/ })
    .waitFor()
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 89, held: 0 })
  assert.equal(await p.evaluate(() => Object.values(sessionStorage).join()), clicks[1])
  await p.reload()
  await field('API key').fill(key)
  await field('Parameter · q').fill('HK')
  await submit()
  await p
    .getByText(/This attempt was rejected\. No charge for this attempt\. Check the original order/)
    .waitFor()
  await p.getByText(/The last request is still unconfirmed/).waitFor()
  assert.equal(await p.evaluate(() => Object.values(sessionStorage).join()), clicks[1])
  await submit()
  const receipt = JSON.parse(await p.getByTestId('result').innerText())
  assert.equal(clicks.length, 4)
  assert.equal(new Set(clicks).size, 2)
  assert.ok(clicks.slice(1).every((id) => id === clicks[1]))
  assert.equal(observed.length, 1)
  assert.deepEqual(await first('SELECT id,nonce,state FROM calls'), {
    id: receipt.requestId,
    nonce: clicks[1],
    state: 'succeeded',
  })
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 89, held: 0 })
  assert.equal(await p.evaluate(() => sessionStorage.length), 0)
  await p.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await p.getByText(clicks[1], { exact: true }).waitFor()
  console.log('Lost response, reload, 429 and retry:', clicks.length, 'attempts, two IDs, one charge')
})
test('Chromium: storage cleanup failures keep confirmation and discard responsive', async (t) => {
  const { url, register, first, observed } = await createTestMarket(t, {
    browser: true,
    live: false,
  })
  const { product } = await import('../src/packages/verification/market.mjs')
  const staff = await register('operator', true)
  const user = await register('customer')
  await product(staff, { price: 11 })
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { label: 'Local', currency: 'TST' }, 201)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
  p.setDefaultTimeout(6000)
  const errors = []
  p.on('pageerror', (error) => errors.push(error.name))
  let dropNext = true
  let sent = 0
  await p.route('**/v1/places', async (route) => {
    sent++
    const response = await route.fetch()
    assert.equal(response.status(), 200)
    if (dropNext) {
      dropNext = false
      return route.abort('failed')
    }
    return route.fulfill({ response })
  })
  const field = (name) => p.getByLabel(name, { exact: true })
  await p.goto(url)
  await p.getByRole('button', { name: 'Sign in', exact: true }).click()
  await field('Email').fill(user.email)
  await field('Sign-in key').fill(user.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await p.getByRole('link', { name: 'All APIs', exact: true }).click()
  await p.getByRole('link', { name: 'Places', exact: true }).click()
  const submit = () =>
    p.getByRole('region', { name: 'Try this API' }).locator('button[type="submit"]').click()
  const fill = async () => {
    await field('API key').fill(key)
    await field('Parameter · q').fill('HK')
  }
  const blockDeletion = () =>
    p.evaluate(() => {
      const original = Storage.prototype.removeItem
      Storage.prototype.removeItem = function (name) {
        if (this === sessionStorage) throw new DOMException('Storage write denied', 'QuotaExceededError')
        return original.call(this, name)
      }
    })
  await fill()
  await submit()
  await p
    .getByRole('alert')
    .filter({ hasText: /Connection lost/ })
    .waitFor()
  const firstId = await p.evaluate(() => Object.values(sessionStorage)[0])
  await blockDeletion()
  await submit()
  await p.getByText('Request succeeded', { exact: true }).waitFor()
  await p.getByText(/Browser storage could not be cleared/).waitFor()
  assert.equal(await p.getByText(/The last request is still unconfirmed/).count(), 0)
  assert.equal(await p.evaluate(() => Object.values(sessionStorage)[0]), firstId)
  assert.deepEqual(errors, [])
  await p.reload()
  await fill()
  await p.getByText(/The last request is still unconfirmed/).waitFor()
  await submit()
  await p.getByText('Request succeeded', { exact: true }).waitFor()
  assert.equal(await p.evaluate(() => sessionStorage.length), 0)
  dropNext = true
  await submit()
  await p
    .getByRole('alert')
    .filter({ hasText: /Connection lost/ })
    .waitFor()
  const secondId = await p.evaluate(() => Object.values(sessionStorage)[0])
  assert.notEqual(secondId, firstId)
  await blockDeletion()
  await p.getByRole('button', { name: /I checked the order/ }).click()
  await p.getByText(/Browser storage could not be cleared/).waitFor()
  assert.equal(await p.getByText(/The last request is still unconfirmed/).count(), 0)
  assert.equal(await p.evaluate(() => Object.values(sessionStorage)[0]), secondId)
  assert.deepEqual(errors, [])
  await p.reload()
  await fill()
  await p.getByText(/The last request is still unconfirmed/).waitFor()
  await submit()
  await p.getByText('Request succeeded', { exact: true }).waitFor()
  assert.equal(await p.evaluate(() => sessionStorage.length), 0)
  assert.equal(sent, 5)
  assert.equal(observed.length, 2)
  assert.deepEqual(
    await first("SELECT count(*) AS orders,sum(state='succeeded') AS succeeded FROM calls"),
    {
      orders: 2,
      succeeded: 2,
    },
  )
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 78, held: 0 })
  assert.deepEqual(errors, [])
  console.log(
    'Read-only storage, confirmation, explicit discard and reload:',
    sent,
    'requests, two charges',
  )
})
test('Chromium: a customer requests test points and a second operator session approves without real funds', async (t) => {
  const { url, register, first } = await createTestMarket(t, { browser: true, live: false })
  const { reviewTestCredit } = await import('../src/packages/verification/transfer.mjs')
  const a = await register('supervisor', true)
  const b = await register('tester')
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const invoice = await reviewTestCredit(browser, url, b, a)
  assert.deepEqual(await first('SELECT currency,available,held FROM wallets'), {
    currency: 'TST',
    available: 3,
    held: 0,
  })
  assert.deepEqual(await first('SELECT kind,event_id FROM ledger'), {
    kind: 'credit',
    event_id: invoice.id,
  })
  assert.equal((await b.get('/api/me')).trialClaimed, false)
  await b.post('/api/me/trial', {}, 201)
  assert.equal((await b.get('/api/me')).trialClaimed, true)
  assert.equal((await first('SELECT available FROM wallets')).available, 103)
})

test('Chromium: retrying a lost top-up response after approval never asks for a second transfer', async (t) => {
  const { url, register, first } = await createTestMarket(t, { browser: true })
  const staff = await register('treasurer', true)
  const buyer = await register('depositor')
  await staff.post('/api/ops/settings', { currency: 'HKD', instructions: 'Local fixture', active: true })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage()
  p.setDefaultTimeout(6000)
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  await p.goto(url)
  await button('Sign in').click()
  await p.getByLabel('Email', { exact: true }).fill(buyer.email)
  await p.getByLabel('Sign-in key', { exact: true }).fill(buyer.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await button('Request a top-up').click()
  await p.getByLabel('Amount · HKD').fill('1.00')
  await p.route(
    '**/api/me/payments',
    async (route) => {
      const response = await route.fetch()
      assert.equal(response.status(), 201)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await button('Submit top-up request').click()
  await p
    .getByRole('alert')
    .filter({ hasText: /Connection lost/ })
    .waitFor()
  const { id } = await first('SELECT id FROM payments')
  await staff.post('/api/ops/payments/' + id, {
    state: 'approved',
    currency: 'HKD',
    amount: 100,
    reference: 'LOCAL-001',
  })
  await button('Submit top-up request').click()
  await p.getByText('Credited', { exact: true }).waitFor()
  assert.match(await p.getByRole('status').innerText(), /already credited.*Do not send another transfer/)
  assert.equal((await first('SELECT count(*) n FROM payments')).n, 1)
})

test('Chromium: browse the data directory without calling upstream and replace a preview when published', async (t) => {
  const { url, register, observed } = await createTestMarket(t, { browser: true })
  const admin = await register('publisher', true)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  page.setDefaultTimeout(6000)
  await page.route('**/directory.json', (route) => route.abort(), { times: 1 })
  await page.goto(url)
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.getByRole('link', { name: 'Google Web Search', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const heading = page.getByRole('heading', { level: 1 })
  await page.getByText('Not yet available', { exact: true }).waitFor()
  assert.equal(await page.locator('main form').count(), 0)
  assert.equal(await dialog.count(), 0)
  assert.equal(new URL(page.url()).pathname, '/apis/d/google')
  await page.goto(url + '/#catalog/search?item=google')
  await page.waitForURL(url + '/apis/d/google')
  await page.getByRole('link', { name: 'Back to catalog' }).click()
  await page.getByRole('heading', { level: 1, name: /Search and web/ }).waitFor()
  const category = (name) =>
    page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name })
  await page.getByRole('link', { name: 'Pricing', exact: true }).click()
  await page.getByRole('slider').press('Home')
  await page.getByRole('slider').press('ArrowRight')
  await page.locator('output').filter({ hasText: '$19.99 / month' }).waitFor()
  await page.getByRole('link', { name: 'DataSite home' }).first().click()
  assert.equal(await page.locator('a[href$="#catalog/datasets"]').count(), 0)
  const methods = page.getByRole('navigation', { name: 'Scraping methods' })
  await methods.getByRole('link', { name: /Sitemap/ }).click()
  await page.getByRole('heading', { level: 1, name: /Sitemap/ }).waitFor()
  await page.reload()
  await page.getByRole('heading', { level: 1, name: /Sitemap/ }).waitFor()
  await page.locator('article').first().waitFor()
  assert.match(page.url(), /#catalog\/scrapers\/sitemap$/)
  const counts = await methods.getByRole('link').allTextContents()
  assert.equal(counts.length, 7)
  assert.equal(
    counts.slice(1).reduce((n, s) => n + Number(s.match(/\d+$/)[0]), 0),
    1913,
  )
  await category(/^Scrapers /).click()
  await button('Next').click()
  await page.getByRole('button', { name: 'Previous', disabled: false }).waitFor()
  assert.equal(await page.getByLabel('Select page').inputValue(), '2')
  await page.locator('article a').first().click()
  await page.waitForURL(/\/(sites|apis)\//)
  await page.locator('link[rel=canonical]').waitFor({ state: 'attached' })
  const title = await heading.innerText()
  const shared = page.url()
  await page.reload()
  assert.equal(await heading.innerText(), title)
  assert.equal(await page.locator('link[rel=canonical]').evaluate((el) => el.href), shared)
  await page.goBack()
  await page.getByLabel('Select page').waitFor()
  assert.equal(await page.getByLabel('Select page').inputValue(), '2')
  const direct = await browser.newPage()
  await direct.goto(shared)
  assert.equal(await direct.getByRole('heading', { level: 1 }).innerText(), title)
  assert.equal(await direct.getByRole('dialog').count(), 0)
  await direct.close()
  const search = page.getByRole('searchbox')
  await search.fill('你好 & +#?')
  await search.press('Enter')
  await page.getByText('Search results for “你好 & +#?”', { exact: true }).waitFor()
  await page.getByRole('link', { name: 'Clear search' }).click()
  await page.getByRole('link', { name: 'Clear search' }).waitFor({ state: 'hidden' })
  assert.equal(await search.inputValue(), '')
  await search.fill('1aauto.com')
  await page.getByRole('searchbox').press('Enter')
  await page.locator('article a[href="/sites/1aauto.com"]').waitFor()
  assert.equal(await page.locator('article').count(), 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const github = 'scrape:gd_lyrexgxc24b3d4imjt:collect_by_url:github.com'
  await page.goto(url + '/apis/d/' + encodeURIComponent(github))
  await button(/^Show all \d+ fields$/).click()
  const issues = page.locator('dt').filter({ hasText: 'num_issues' })
  assert.match(await issues.innerText(), /Issue count/)
  await page.goBack()
  await page.locator('article a[href="/sites/1aauto.com"]').waitFor()
  const currency = 'USD'
  await admin.post('/api/ops/settings', { currency, instructions: 'Test only', active: true })
  const { id } = await admin.post(
    '/api/ops/sources',
    { currency, group: 'tools', directoryId: 'google' },
    201,
  )
  await admin.post(
    '/api/ops/products',
    {
      slug: 'google-search',
      sourceId: id,
      title: 'Google Search',
      description: 'Example search',
      price: 5,
    },
    201,
  )
  await admin.post('/api/ops/products/google-search', { published: true, rightsConfirmed: true })
  await page.reload()
  await page.getByRole('link', { name: 'Clear search' }).click()
  await category(/^Scrapers [1-9]/).waitFor()
  await category('Available APIs 1').click()
  await page.getByRole('heading', { level: 1, name: /Available APIs/ }).waitFor()
  assert.equal(await page.locator('article').count(), 1)
  await page.getByRole('link', { name: 'Google Search', exact: true }).click()
  await page.getByText('Charged on success · 0.005 USD', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.title), 'Google Search · DataSite')
  assert.match(
    await page.evaluate(() => document.querySelector('meta[name="description"]').content),
    /Enter keywords/,
  )
  await page.goto(url + '/#catalog/available?item=api%3Agoogle-search')
  await page.waitForURL(url + '/apis/google-search')
  await button('Sign up to try').click()
  await dialog.getByRole('heading', { name: 'Create account' }).waitFor()
  assert.equal(observed.length, 0)
})

test('Chromium: public policies, guest contact and private operator inbox', async (t) => {
  const { url, client, register, first, exec, mf } = await createTestMarket(t, {
    browser: true,
    live: false,
  })
  const admin = await register('support', true)
  const buyer = await register('reader')
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  page.setDefaultTimeout(6500)
  await page.goto(url + '/#privacy')
  await page.getByRole('heading', { name: 'Privacy policy', exact: true }).waitFor()
  const links = page.locator('footer nav a')
  assert.equal(await links.count(), 7)
  for (const link of await links.all()) {
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const docs = [
    'terms',
    'acceptable-use',
    'copyright',
    'privacy',
    'cookies',
    'processing',
    'security',
    'data-requests',
    'export',
    'about',
    'report',
    'contact',
  ]
  await page.goto(url + '/legal/')
  const directory = page.getByRole('navigation', { name: 'Legal documents' })
  await directory.waitFor()
  assert.deepEqual(
    await directory.locator('a').evaluateAll((links) => links.map((a) => a.pathname)),
    docs.map((id) => '/legal/' + id),
  )
  for (const id of docs) {
    const path = '/legal/' + id
    const link = directory.locator('a[href="' + path + '"]')
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), path)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
    await page.goBack()
    await directory.waitFor()
  }
  for (const id of ['about', 'privacy', 'terms', 'cookies', 'copyright', 'contact']) {
    await page.goto(url + '/#' + id)
    await page.locator('link[rel=canonical][href="/legal/' + id + '"]').waitFor({ state: 'attached' })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const id of docs) {
    await page.goto(url + '/legal/' + id)
    await directory.locator('a[aria-current="page"][href="/legal/' + id + '"]').waitFor()
    await page.locator('article h1').waitFor()
    if (id !== 'contact') assert.ok((await page.locator('article section h2').count()) >= 2)
    assert.equal(await page.title(), (await page.locator('article h1').innerText()) + ' · DataSite')
  }
  await page.setViewportSize({ width: 320, height: 720 })
  for (const [id, topic] of [
    ['copyright', '版权与内容纠错'],
    ['security', '接口与账号'],
    ['data-requests', '隐私与数据请求'],
  ]) {
    await page.goto(url + '/legal/' + id)
    await page.locator('article a[href^="/legal/contact?reason="]').click()
    assert.equal(await page.getByLabel('Topic').inputValue(), topic)
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const email = 'contact@example.org'
  const message = '用于测试的隐私请求 <em>example</em>'

  await page.getByLabel('Reply email').fill(email)
  await page.getByLabel('Message').fill(message)
  await button('Send message').click()
  const id = await page.locator('[role=status] code').innerText()
  const record = await first('SELECT * FROM contact_messages WHERE id=?', id)
  assert.ok(!record.payload.includes(email) && !record.payload.includes('隐私请求'))
  await client().get('/api/ops/inbox', 401)
  await buyer.get('/api/ops/inbox', 403)
  await buyer.post('/api/ops/inbox/' + id, {}, 403)
  await client().post('/api/contact', { email, topic: '其他', message: '   ' }, 400)
  await button('Sign in').click()
  await page.getByLabel('Email', { exact: true }).fill(admin.email)
  await page.getByLabel('Sign-in key', { exact: true }).fill(admin.loginKey)
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('link', { name: 'Admin' }).click()
  await button('联系留言').click()
  await page.getByText(message, { exact: true }).waitFor()
  await button('标记已处理').click()
  await page.getByText('暂无待处理留言。').waitFor()
  assert.deepEqual(await admin.get('/api/ops/inbox'), [])
  await exec('UPDATE contact_messages SET created_at=unixepoch()-90*86400 WHERE id=?', id)
  const fresh = await client().post('/api/contact', { email, topic: '其他', message }, 201)
  await (await mf.getWorker()).scheduled({ cron: '*/2 * * * *' })
  assert.deepEqual(await first('SELECT id FROM contact_messages'), fresh)
})

test('Chromium: admin publishes legal details independently of payments, then withdraws them', async (t) => {
  const { register, url } = await createTestMarket(t, { browser: true })
  const admin = await register('legal', true)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } })
  const guest = await browser.newPage()
  for (const page of [p, guest]) page.setDefaultTimeout(6500)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const fill = (name, value) => p.getByLabel(name, { exact: true }).fill(value)
  await p.goto(url)
  await click('Sign in')
  await fill('Email', admin.email)
  await fill('Sign-in key', admin.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  await p.getByRole('link', { name: 'Admin' }).click()
  await click('站点设置')
  await fill('公司法定全称', 'Example Legal Ltd')
  await fill('公司注册地址', 'Example Road')
  await fill('适用法律与司法管辖权', 'Example court')
  await fill('合规认证及有效范围', 'Fixture certificate')
  await fill('认证核验链接', 'https://example.org/evidence')
  await fill('数据处理协议（DPA）版本及生效日期', '2026-12')
  await fill('正式 DPA 链接', 'https://example.org/dpa')
  await click('保存法务草稿')
  await click('发布法务资料')
  const confirm = async (name) => {
    const button = p.getByRole('button', { name, exact: true })
    await button.locator('xpath=ancestor::form').getByRole('checkbox').check()
    await button.click()
  }
  await confirm('确认发布')
  await p.getByText('法务资料已发布。').waitFor()
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  for (const [id, text] of [
    ['about', 'Example Legal Ltd'],
    ['privacy', 'Example Legal Ltd'],
    ['contact', 'Example Legal Ltd'],
    ['terms', 'Example court'],
    ['security', 'Fixture certificate'],
    ['processing', 'View DPA · 2026-12'],
  ]) {
    await guest.goto(url + '/legal/' + id)
    await guest.getByText(text, { exact: true }).waitFor()
  }
  assert.equal(
    await guest.getByRole('link', { name: /View DPA/ }).getAttribute('href'),
    'https://example.org/dpa',
  )
  await click('撤下法务资料')
  await confirm('确认撤下')
  await p.getByText('法务资料已撤下，草稿已保留。').waitFor()
  await guest.reload()
  await guest.getByText('Hosting and storage', { exact: true }).waitFor()
  assert.equal(await guest.getByRole('link', { name: /View DPA/ }).count(), 0)
})
