import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { setup } from './fixture.mjs'

test('Chromium: manage a source and product, register a customer, issue and use a key, revoke and log back in', async (t) => {
  const { url, register, first, observed } = await setup(t, { browser: true })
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
    await click('登录')
    await field('邮箱').fill(email)
    await field('登录密钥').fill(loginKey)
    await click('登录', dialog)
    await find('API 密钥')
  }
  await desktop.goto(url)
  await inputs(operator.email, operator.loginKey)
  await link('运营管理')
  await click('数据源与商品')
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
  await click('免费注册')
  await field('显示名称').fill('Demo')
  await field('邮箱').fill('browser@example.org')
  await click('生成登录密钥', dialog)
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
  await click('我已保存，创建账号')
  await desktop.getByText(/网络中断/).waitFor()
  assert.equal((await count()).n, 1)
  await click('关闭', dialog)
  await inputs('browser@example.org', loginKey)
  await click('领取 1.00 测试点')
  await find('1.00 测试点')
  await click('创建密钥')
  await field('名称').fill('Console')
  await click('生成密钥')
  const key = await desktop.getByTestId('one-time-key').innerText()
  assert.ok(key.startsWith('ds_test_'))
  await click('我已保存')
  await link('API 目录')
  await click('世界人口统计')
  await click('GET', dialog)
  const sent = desktop.waitForRequest((r) => r.url().endsWith('/v1/local-population'))
  await field('API 密钥').fill(key)
  await click('发送请求 · 0.03 测试点')
  const result = JSON.parse(await desktop.getByTestId('result').innerText())
  assert.equal(result.charged, 3)
  assert.equal((await sent).method(), 'GET')
  assert.equal(observed[0].method, 'POST')
  assert.equal(observed.length, 1)
  await desktop.keyboard.press('Escape')
  await link('控制台')
  await find('0.97 测试点')
  await find(result.requestId)
  await click('撤销')
  await click('确认撤销')
  await find('已撤销')
  await click('退出登录')
  await inputs('browser@example.org', loginKey)
  await find('0.97 测试点')
  assert.equal((await first('SELECT count(*) n FROM discrepancies')).n, 0)
  await desktop.setViewportSize({ width: 375, height: 812 })
  for (const route of ['控制台', 'API 目录', '开发文档']) {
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
  const { url, register, first, observed } = await setup(t, { browser: true, live: true })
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
    await by('登录').click()
    await field('邮箱').fill(user.email)
    await field('登录密钥').fill(user.loginKey)
    await p.getByRole('dialog').getByRole('button', { name: '登录', exact: true }).click()
    await text('API 密钥').waitFor()
    return { p, by, field, text }
  }
  const a = await signIn(staff, 1360)
  let reconciliations = 0
  a.p.on('request', (r) => {
    if (r.url() === url + '/api/ops/reconcile') reconciliations++
  })
  await a.by('运营管理', 'link').click()
  await a.by('收款设置').click()
  await a.field('结算币种').selectOption('HKD')
  await a.field('收款说明').fill('Local integration test only')
  for (const check of await a.p.getByRole('checkbox').all()) await check.check()
  await a.by('保存设置').click()
  await a.text('已保存收款设置。').waitFor()
  const { product } = await import('./fixture.mjs')
  await product(staff, { slug: 'verified', price: 29, currency: 'HKD' })
  const b = await signIn(customer, 390)
  await b.by('申请充值').click()
  await b.field('金额 · HKD').fill('10.05')
  await b.by('提交充值申请').click()
  await b.text('待审核').waitFor()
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
  await b.by('刷新').click()
  await b.text('已入账').waitFor()
  await b.by('创建密钥').click()
  await b.field('名称').fill('Live integration')
  await b.field('使用余额').selectOption('HKD')
  await b.by('生成密钥').click()
  const key = await b.p.getByTestId('one-time-key').innerText()
  assert.ok(key.startsWith('ds_live_'))
  await b.by('我已保存').click()
  await b.by('API 目录', 'link').click()
  await b.by('Places').click()
  await b.field('API 密钥').fill(key)
  await b.field('参数 · q').fill('HK')
  await b.by('发送请求 · 0.29 HKD').click()
  await b.text('请求成功').waitFor()
  await b.p.keyboard.press('Escape')
  await b.by('控制台', 'link').click()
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

test('Chromium: losing a paid response, reloading and hitting a temporary limit must preserve the original order', async (t) => {
  const { url, register, first, observed } = await setup(t, { browser: true, live: false })
  const { product } = await import('./fixture.mjs')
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
      return route.fulfill({ status: 429, json: { error: 'rate_limited' } })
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
  await button('登录').click()
  await field('邮箱').fill(user.email)
  await field('登录密钥').fill(user.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: '登录', exact: true }).click()
  await p.getByText('API 密钥', { exact: true }).waitFor()
  await p.getByRole('link', { name: 'API 目录', exact: true }).click()
  async function open() {
    await button('Places').click()
    await field('API 密钥').fill(key)
    await field('参数 · q').fill('HK')
  }
  const submit = () => p.getByRole('dialog').locator('button[type="submit"]').click()
  await open()
  await submit()
  await p.getByText(/请求太频繁/).waitFor()
  assert.equal(await p.evaluate(() => Object.values(sessionStorage).join()), clicks[0])
  await submit()
  await p.getByText(/网络中断/).waitFor()
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 89, held: 0 })
  assert.equal(await p.evaluate(() => Object.values(sessionStorage).join()), clicks[0])
  await p.reload()
  await open()
  await submit()
  await p.getByText(/请求太频繁/).waitFor()
  await submit()
  const receipt = JSON.parse(await p.getByTestId('result').innerText())
  assert.equal(clicks.length, 4)
  assert.equal(new Set(clicks).size, 1)
  assert.equal(observed.length, 1)
  assert.deepEqual(await first('SELECT id,nonce,state FROM calls'), {
    id: receipt.requestId,
    nonce: clicks[0],
    state: 'succeeded',
  })
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 89, held: 0 })
  assert.equal(await p.evaluate(() => sessionStorage.length), 0)
  await p.keyboard.press('Escape')
  await p.getByRole('link', { name: '控制台', exact: true }).click()
  await p.getByText(clicks[0], { exact: true }).waitFor()
  console.log('Lost response, reload, 429 and retry:', clicks.length, 'attempts, one charge')
})

test('Chromium: a customer requests test points and a second operator session approves without real funds', async (t) => {
  const { url, register, first } = await setup(t, { browser: true, live: false })
  const { reviewTestCredit } = await import('./transfer.mjs')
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
  const { url, register, first } = await setup(t, { browser: true })
  const staff = await register('treasurer', true)
  const buyer = await register('depositor')
  await staff.post('/api/ops/settings', { currency: 'HKD', instructions: 'Local fixture', active: true })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage()
  p.setDefaultTimeout(6000)
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  await p.goto(url)
  await button('登录').click()
  await p.getByLabel('邮箱', { exact: true }).fill(buyer.email)
  await p.getByLabel('登录密钥', { exact: true }).fill(buyer.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: '登录', exact: true }).click()
  await button('申请充值').click()
  await p.getByLabel('金额 · HKD').fill('1.00')
  await p.route(
    '**/api/me/payments',
    async (route) => {
      const response = await route.fetch()
      assert.equal(response.status(), 201)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await button('提交充值申请').click()
  await p.getByText(/网络中断/).waitFor()
  const { id } = await first('SELECT id FROM payments')
  await staff.post('/api/ops/payments/' + id, {
    state: 'approved',
    currency: 'HKD',
    amount: 100,
    reference: 'LOCAL-001',
  })
  await button('提交充值申请').click()
  await p.getByText('已入账', { exact: true }).waitFor()
  assert.match(await p.getByRole('status').innerText(), /已入账.*请勿重复转账/)
  assert.equal((await first('SELECT count(*) n FROM payments')).n, 1)
})

test('Chromium: browse the data directory without calling upstream and replace a preview when published', async (t) => {
  const { url, register, observed } = await setup(t, { browser: true })
  const admin = await register('publisher', true)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  page.setDefaultTimeout(6000)
  await page.route('**/directory.json', (route) => route.abort(), { times: 1 })
  await page.goto(url)
  await page.getByRole('button', { name: '重试', exact: true }).click()
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Google · JSON').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText(/0\.003 USD.*暂未开放调用/).waitFor()
  assert.equal(await dialog.locator('form').count(), 0)
  await page.keyboard.press('Escape')
  await button('下一页').click()
  assert.equal(await page.getByLabel('选择页码').inputValue(), '2')
  await page.getByRole('searchbox').fill('1aauto.com')
  await page.getByText('1A Auto Products · 按网址采集', { exact: true }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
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
      price: 3,
    },
    201,
  )
  await admin.post('/api/ops/products/google-search', { published: true, rightsConfirmed: true })
  await page.reload()
  await page.getByRole('button', { name: /^采集器 [1-9]/ }).waitFor()
  await button('Google Search').waitFor()
  await page
    .locator('article')
    .filter({ hasText: 'Google Search' })
    .getByText(/0\.003 USD/)
    .waitFor()
  assert.equal(await button('Google · JSON').count(), 0)
  await button('可调用 1').click()
  assert.equal(await page.locator('article').count(), 1)
  assert.equal(observed.length, 0)
})

test('Chromium: public policies, guest contact and private operator inbox', async (t) => {
  const { url, client, register, first, exec, mf } = await setup(t, { browser: true, live: false })
  const admin = await register('support', true)
  const buyer = await register('reader')
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  page.setDefaultTimeout(6500)
  await page.goto(url + '/#privacy')
  await page.getByRole('heading', { name: '隐私政策', exact: true }).waitFor()
  const links = page.locator('footer nav a')
  assert.equal(await links.count(), 6)
  for (const link of await links.all()) {
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const email = 'contact@example.org'
  const message = '用于测试的隐私请求 <em>example</em>'
  await page.getByLabel('主题').selectOption('隐私与数据请求')
  await page.getByLabel('回复邮箱').fill(email)
  await page.getByLabel('留言内容').fill(message)
  await button('提交留言').click()
  const id = await page.locator('[role=status] code').innerText()
  const record = await first('SELECT * FROM contact_messages WHERE id=?', id)
  assert.ok(!record.payload.includes(email) && !record.payload.includes('隐私请求'))
  await client().get('/api/ops/inbox', 401)
  await buyer.get('/api/ops/inbox', 403)
  await buyer.post('/api/ops/inbox/' + id, {}, 403)
  await client().post('/api/contact', { email, topic: '其他', message: '   ' }, 400)
  await button('登录').click()
  await page.getByLabel('邮箱', { exact: true }).fill(admin.email)
  await page.getByLabel('登录密钥', { exact: true }).fill(admin.loginKey)
  await page.getByRole('dialog').getByRole('button', { name: '登录', exact: true }).click()
  await page.getByRole('link', { name: '运营管理' }).click()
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
