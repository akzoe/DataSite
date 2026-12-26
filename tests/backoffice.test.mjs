import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'
import { offers, activate } from '../src/packages/catalog/release.mjs'

async function sample(t, live = false) {
  const env = await createTestMarket(t, {
    browser: true,
    live,
    provider: (u, r, R) => R.json({ organic: [{ title: 'Result' }] }),
  })
  const admin = await env.register('publisher', true)
  const google = offers.find((i) => i.id === 'google')
  await activate(async (q, v) => (await env.exec(q, ...v)).results, {
    items: [google],
    previous: 0,
    actor: admin.id,
    reason: 'test',
  })
  const user = env.client()
  const email = 'reader@sample.intranet'
  const { loginKey } = await user.post('/api/auth/register', { email, name: 'Developer' }, 201)
  const { member } = await user.get('/api/me')
  Object.assign(user, { email, loginKey, id: member.id })
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Console' }, 201)
  const call = async (nonce) =>
    (await env.client().call(google.slug, key, nonce, { value: 'abcd' }, 200)).body
  return { ...env, admin, user, google, call }
}
test('Separate offer windows exclude QA, staff, replay and searches containing user content', async (t) => {
  const { admin, user, call, first, register, exec } = await sample(t)
  const qa = await register('qa')
  const path = '/api/me/interest',
    survey = '/api/me/trial-feedback'
  const details = { offer: 'directory-usd-3-v1', account: user.id }
  await user.post(survey, details, 403)
  for (const event of ['search', 'view_directory', 'view_directory']) {
    await user.post(path, { account: user.id, event })
    await qa.post(path, { account: qa.id, event })
    await admin.post(path, { account: admin.id, event }, 403)
  }
  await user.post(path, { event: 'search', account: user.id, query: 'secret' }, 400)
  await user.post(path, { event: 'search', account: qa.id }, 409)
  assert.equal((await first('SELECT count(*) n FROM interest_events')).n, 2)
  await call('initial-001')
  await call('initial-001')
  const profile = await user.get('/api/me')
  assert.equal(profile.trialFeedback, false)
  assert.equal(profile.directoryFeedback, true)
  await user.post(survey, { ...details, offer: 'usd-cent-1000-v1' }, 403)
  await user.post(survey, details)
  await user.post(survey, { ...details, revision: 0, choice: 'accept' })
  const demand = () => admin.get('/api/ops/demand')
  const [market, feeds] = await demand()
  assert.deepEqual(
    [
      market.price,
      market.searched,
      market.viewed,
      market.issued,
      market.first_call,
      market.successful,
      market.repeated,
      market.interested,
    ],
    [3, 1, 1, 1, 1, 1, 0, 1],
  )
  assert.deepEqual([feeds.price, feeds.viewed, feeds.first_call, feeds.interested], [10, 0, 0, 0])
  await call('another-002')
  await user.post(survey, { ...details, revision: 1, choice: null })
  const [updated] = await demand()
  assert.deepEqual(
    [updated.repeated, updated.repeat_success, updated.opened, updated.answered, updated.interested],
    [1, 1, 1, 0, 0],
  )
  await exec('UPDATE directory_window SET starts=unixepoch()-30*86400')
  await user.post(survey, details, 403)
  assert.equal((await user.get('/api/me')).observing, false)
})
async function openBrowser(t) {
  const b = await chromium.launch()
  const errors = []
  t.after(async () => {
    await b.close()
    assert.deepEqual(errors, [])
  })
  return async (url, width, account) => {
    const p = await b.newPage({ viewport: { width, height: 850 }, locale: 'zh-CN' })
    p.setDefaultTimeout(7000)
    p.on('pageerror', (e) => errors.push(e.name))
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    const field = (name) => p.getByLabel(name, { exact: true })
    const show = (text) => p.getByText(text).first().waitFor()
    const fit = async () =>
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), p.url())
    await p.goto(url)
    if (account) {
      const operator = url.includes('/#ops/')
      await click(operator ? '登录 DataSite' : 'Sign in to DataSite')
      await field(operator ? '邮箱' : 'Email').fill(account.email)
      await field(operator ? '登录密钥' : 'Sign-in key').fill(account.loginKey)
      await p
        .getByRole('dialog')
        .getByRole('button', { name: operator ? '登录' : 'Sign in', exact: true })
        .click()
    }
    return { p, click, field, show, fit }
  }
}

test('Chromium: monthly statement download, customer controls, verified costs, audit and separate demand reports', async (t) => {
  const { admin, user, url, call, first } = await sample(t)
  const receipt = await call('account-100')
  const page = await openBrowser(t)
  const buyer = await page(url + '/#dashboard/usage', 320, user)
  await buyer.show('Closing available balance')
  await buyer.show('0.99 test credits')
  await buyer.fit()
  await buyer.click('API')
  await buyer.show('try-google')
  await buyer.click('API key')
  await buyer.show('Console ·')
  await buyer.click('Statement transactions')
  await buyer.show('Time (UTC)')
  const download = buyer.p.waitForEvent('download')
  await buyer.p.getByRole('link', { name: 'Download monthly summary (CSV)' }).click()
  const file = await download
  const csv = await readFile(await file.path(), 'utf8')
  assert.match(csv, /Billing month \(UTC\),Currency,Opening available balance/)
  assert.match(csv, /,TST,0.00,0.00,1.00,0.01,0.01,0.00,0.99,0.00/)
  assert.doesNotMatch(csv, /abcd|@|ds_test_/)
  await buyer.click('Open search and scraping survey')
  await buyer.p.getByRole('radio', { name: 'I would use DataSite at this price' }).check()
  await buyer.click('Save answer')
  await buyer.show('Answer saved.')
  await buyer.p.goto(url + '/#catalog?q=google')
  await buyer.p.getByRole('link', { name: 'Google Web Search', exact: true }).click()
  await buyer.p.waitForURL(url + '/apis/try-google')
  await buyer.show('Google Web Search')
  await buyer.p.waitForLoadState('networkidle')
  assert.equal((await first('SELECT count(*) n FROM interest_events')).n, 2)
  const { p, field, click, show, fit } = await page(url + '/#ops/customers', 390, admin)
  await show(user.email)
  await field('完整邮箱或客户 ID').fill(user.email)
  await click('查询')
  await click('暂停调用')
  await field('操作原因').fill('Support case 14')
  await click('确认暂停')
  await show('起暂停新调用')
  await fit()
  await buyer.p.reload()
  await buyer.show('New requests are suspended for this account.')
  await click('恢复调用')
  await field('操作原因').fill('Case closed')
  await click('确认恢复')
  await p.getByRole('link', { name: '查看订单' }).click()
  await show(receipt.requestId)
  assert.equal(await field('限定客户 ID').inputValue(), user.id)
  await click('成本核对')
  await click('录入成本')
  await field('成本（USD）').fill('0.001234')
  await field('账单行号').fill('INV-100/21')
  await field('核对说明').fill('Confirmed')
  await click('确认记录')
  await show('已核实成本 0.001234 USD')
  await fit()
  await click('接口监控')
  await show('0.001234 USD')
  await click('操作审计')
  await show('Case closed')
  await field('对象编号、操作代码或操作人邮箱').fill(receipt.requestId)
  await click('查询')
  await show('INV-100/21')
  await click('需求调查')
  await show('搜索与采集 · 每千次 3 USD')
  await show('公开数据 · 每千次 10 USD')
  await fit()
})

test('Chromium: editing order filters leaves rows and pagination on the submitted search', async (t) => {
  const { url, register } = await createTestMarket(t, { browser: true, live: false })
  const page = await openBrowser(t)
  function observeOrderReads() {
    const json = Response.prototype.json
    window.orderReads = 0
    Response.prototype.json = async function () {
      const data = await json.call(this)
      if (this.url.endsWith('/history')) {
        data.items = data.items.map((order) => ({
          ...order,
          get nonce() {
            window.orderReads++
            return order.nonce
          },
        }))
      }
      return data
    }
  }
  const after = { id: 'sample', time: 1735200000 }
  for (const operator of [false, true]) {
    const account = await register(operator ? 'orderstaff' : 'orderbuyer', operator)
    const start = operator ? 'ops/orders?customer=buyer' : 'dashboard/calls?slug=try-google'
    const { p, field, click, show } = await page(url + '/#' + start, 1280, account)
    await show(operator ? '没有匹配的订单' : 'No matching orders')
    await p.addInitScript(observeOrderReads)
    const reads = () => p.evaluate(() => window.orderReads)
    const clock = await p.context().newCDPSession(p)
    await clock.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
    const requests = []
    const path = operator ? '/api/ops/history' : '/api/me/history'
    let offline = true
    await p.route(url + path, (route) => {
      const body = route.request().postDataJSON()
      requests.push(body)
      if (body.after && offline) {
        offline = false
        return route.abort()
      }
      const nonce = body.after ? 'older-order' : body.query === 'places' ? 'new-order' : 'first-order'
      const row = {
        id: body.after ? 'older' : after.id,
        created_at: after.time,
        title: 'Places',
        state: 'succeeded',
        charged: 3,
        currency: 'TST',
        nonce,
      }
      return route.fulfill({ json: { items: [row], next: body.after ? null : after } })
    })
    const query = field(operator ? '查找订单' : 'Search orders')
    const scope = field('限定客户 ID')
    const unit = field('限定币种')
    await p.reload()
    await show('first-order')
    const rendered = await reads()
    assert.ok(rendered > 0)
    assert.equal(await query.inputValue(), operator ? '' : 'try-google')
    await query.fill('  /v1/')
    await query.pressSequentially('places  ')
    if (operator) {
      assert.equal(await scope.inputValue(), 'buyer')
      await scope.fill('  other  ')
      await unit.selectOption('TST')
    }
    assert.equal(await reads(), rendered)
    assert.deepEqual(requests, [operator ? { query: '', customer: 'buyer' } : { query: 'try-google' }])
    await query.press('Enter')
    await show('new-order')
    await show(operator ? '成功' : 'Succeeded')
    await show('08:00:00')
    const filter = operator ? { query: 'places', customer: 'other', unit: 'TST' } : { query: 'places' }
    assert.deepEqual(requests.at(-1), filter)
    await query.fill('draft')
    if (operator) await unit.selectOption('USD')
    const next = operator ? '下一页' : 'Next'
    await clock.send('Emulation.setTimezoneOverride', { timezoneId: 'America/New_York' })
    await click(next)
    await show(operator ? '网络中断' : 'Connection lost')
    await show('03:00:00')
    await click(next)
    await show('older-order')
    assert.deepEqual(requests.slice(2), [
      { ...filter, after },
      { ...filter, after },
    ])
    assert.equal(await query.inputValue(), 'draft')
    if (operator) assert.equal(await unit.inputValue(), 'USD')
    await click(operator ? '上一页' : 'Previous')
    await show('new-order')
    await click(operator ? '清除' : 'Clear')
    await show(operator ? 'first-order' : 'No API calls yet')
    assert.equal(await query.inputValue(), '')
    if (operator) {
      assert.equal(await scope.inputValue(), '')
      assert.equal(await unit.inputValue(), '')
      assert.deepEqual(requests.at(-1), { query: '' })
    }
  }
})

test('Chromium: one operation with two selectable offers and stable trial and paid URLs', async (t) => {
  const { admin, google, url, first } = await sample(t, true)
  const currency = 'USD'
  await admin.post('/api/ops/settings', { currency, instructions: 'Fixture only', active: true })
  const { id: sourceId } = await admin.post(
    '/api/ops/sources',
    { currency, group: 'tools', directoryId: 'google' },
    201,
  )
  await admin.post(
    '/api/ops/products',
    { sourceId, price: 5, slug: 'live-google', title: 'Google Search', description: 'Search' },
    201,
  )
  await admin.post('/api/ops/products/live-google', { published: true, rightsConfirmed: true })
  const map = await first(
    "SELECT count(*) n,count(DISTINCT contract) contracts,count(DISTINCT site) sites FROM api_operations WHERE operation='google'",
  )
  assert.deepEqual(map, { n: 2, contracts: 1, sites: 1 })
  const page = await openBrowser(t)
  const { p, show, fit } = await page(url + '/sites/google', 390)
  await show('1 data type · 1 API')
  await p.getByRole('link', { name: /2 offers/ }).click()
  await p.waitForURL(url + '/apis/' + google.slug)
  await p.getByRole('link', { name: 'Pay as you go · 0.005 USD' }).click()
  await p.waitForURL(url + '/apis/live-google')
  await show('Charged on success · 0.005 USD')
  await fit()
  await p.getByRole('link', { name: 'Trial · 0.01 test credits' }).click()
  await p.waitForURL(url + '/apis/' + google.slug)
  await show('Charged on success · 0.01 test credits')
  assert.equal((await first('SELECT count(*) n FROM calls')).n, 0)
})
