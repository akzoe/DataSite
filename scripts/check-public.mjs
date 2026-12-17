import { parseOperation } from '../src/packages/catalog/operation.ts'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { origin as production } from '../src/packages/verification/target.mjs'

const origin = process.argv[2] ?? production
assert.ok(origin === production || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
const directory = JSON.parse(readFileSync('public/directory.json'))
const scrapers = directory.filter((r) => r.id.startsWith('scrape:'))
const domains = new Set(scrapers.map((r) => parseOperation(r.id).domain))
assert.ok(scrapers.length && scrapers.length < directory.length)
assert.equal(new Set(directory.map((r) => r.id)).size, directory.length)
assert.ok(directory.every((r) => !/^(filter:|search:|web$)/.test(r.id)))
const catalog = await (
  await fetch(origin + '/api/storefront', { signal: AbortSignal.timeout(15000) })
).json()
assert.equal(catalog.trials.length, directory.length)
const available = catalog.products.length + catalog.trials.filter((t) => t.enabled).length
const trials = new Map(catalog.trials.map((t) => [t.slug, t]))
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 930 }, locale: 'zh-CN' })
  const errors = [],
    calls = [],
    downloads = [],
    checks = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.name))
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/v1/')) calls.push(path)
    if (['/api/catalog', '/api/storefront', '/directory.json'].includes(path)) downloads.push(path)
  })
  const response = await page.goto(origin, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  assert.match(response.headers()['content-security-policy'], /frame-ancestors 'none'/)
  const by = (role, name) => page.getByRole(role, { name, exact: true }).first()
  const fit = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url())
  const search = async (q) => {
    const field = page.getByLabel('搜索数据商品')
    await field.fill(q)
    await field.press('Enter')
  }
  const group = (name, n) =>
    by('navigation', '商品分类').getByRole('link', { name: name + ' ' + n, exact: true })
  const text = (t) => page.getByText(t, { exact: true }).first().waitFor()
  await text('全球地震快报')
  await group('搜索与网页', directory.length - scrapers.length).waitFor()
  await group('采集器', scrapers.length).waitFor()
  await group('全部商品', directory.length + 3).waitFor()
  assert.equal(await page.locator('a[href$="#catalog/datasets"]').count(), 0)
  assert.equal(await page.locator('article').count(), 12)
  await text(available.toLocaleString('en-US') + ' 个已开放 API')
  assert.equal(await page.getByText('仅展示').count(), 0)
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 930],
    [820, 1180],
    [390, 844],
    [320, 700],
  ]) {
    await page.setViewportSize({ width, height })
    await fit()
    checks.push(width)
  }
  await group('采集器', scrapers.length).click()
  const pages = page.getByLabel('选择页码')
  await by('button', '下一页').click()
  await page.getByRole('button', { name: '上一页', disabled: false }).waitFor()
  assert.equal(await pages.inputValue(), '2')
  const last = String(Math.ceil(domains.size / 12))
  await pages.selectOption(last)
  await page.getByRole('button', { name: '下一页', disabled: true }).waitFor()
  assert.equal(await page.locator('article').count(), domains.size % 12 || 12)
  await page.locator('article a').last().click()
  await page.waitForURL(/\/(sites|apis)\//)
  await page.locator('link[rel=canonical]').waitFor({ state: 'attached' })
  assert.equal(await page.getByRole('dialog').count(), 0)
  await fit()
  await page.goBack()
  assert.equal(await pages.inputValue(), last)
  const sub = by('navigation', '采集方式')
  assert.equal(await sub.getByRole('link').count(), 7)
  await sub.getByRole('link', { name: /站点地图/ }).click()
  const map = page.getByRole('heading', { level: 1, name: /站点地图/ })
  await map.waitFor()
  await page.reload()
  await map.waitFor()
  await fit()
  const slug = catalog.trials.find((t) => t.directoryId === scrapers[0].id).slug
  await search(scrapers[0].id)
  await page.waitForURL(origin + '/apis/' + slug)
  await page.getByText('接口标识与输入格式').click()
  await text(scrapers[0].id)
  await search('亚马逊')
  await page.locator('article a[href="/sites/amazon.com"]').click()
  await page.getByText(/5 类数据 · 14 个接口/).waitFor()
  assert.equal(await page.locator('main a[href^="/apis/"]').count(), 14)
  await fit()
  const amazon = 'try-amazon-com-cce8e72b4996'
  await page.locator('main a[href="/apis/' + amazon + '"]').click()
  await page.getByLabel('商品页网址').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  const work = page.url()
  await page.reload()
  await page.getByLabel('商品页网址').waitFor()
  assert.match(await page.title(), /Amazon 商品详情/)
  assert.equal(await page.locator('link[rel=canonical]').evaluate((el) => el.href), work)
  await page.goBack()
  await page.waitForURL(origin + '/sites/amazon.com')
  await page.goBack()
  await page.locator('article a[href="/sites/amazon.com"]').waitFor()
  await search('地震')
  await by('link', '全球地震快报').click()
  await page.getByText(/无需参数/).waitFor()
  await fit()
  await page.goto(origin + '/#catalog/available?item=api%3Atry-google')
  await page.waitForURL(origin + '/apis/try-google')
  const pilots = []
  for (const name of ['try-google', amazon, 'try-github-com-8c3afaf3d274']) {
    await search('/v1/' + name)
    await page.waitForURL(origin + '/apis/' + name)
    await page.getByText(/实测样本/).waitFor()
    await text('GET / POST')
    await fit()
    if (!trials.get(name).enabled) {
      await text('已暂停')
      continue
    }
    await text('成功扣 0.01 测试点')
    for (const method of ['POST', 'GET']) {
      await by('button', method).click()
      for (const language of ['cURL', 'Python', 'JavaScript']) {
        await by('button', language).click()
        const code = await page.getByTestId('snippet').textContent()
        for (const value of ['DATASITE_KEY', 'Idempotency-Key', origin + '/v1/' + name, method])
          assert.ok(code.includes(value), value)
        assert.doesNotMatch(code, /…|ds_test_/)
        await fit()
      }
    }
    pilots.push(name)
  }
  await page.setViewportSize({ width: 1440, height: 930 })
  await page.locator('aside a').first().waitFor()
  await fit()
  await page.setViewportSize({ width: 320, height: 700 })
  await by('link', '开发文档').click()
  await page.locator('pre').waitFor()
  assert.equal(await page.locator('main select').count(), 0)
  await page.getByLabel('搜索网站、数据或接口路径').fill('GitHub 文件')
  await page.locator('main a[href="/apis/try-github-com-8c3afaf3d274"]').waitFor()
  await fit()
  await by('link', '价格').click()
  await by('heading', '价格与套餐').waitFor()
  assert.equal(await page.locator('article').count(), 4)
  await page.getByRole('slider').press('Home')
  await page.getByRole('slider').press('ArrowRight')
  await page.locator('output').filter({ hasText: '$3.00' }).waitFor()
  await fit()
  const trust = ['about', 'privacy', 'terms', 'cookies', 'copyright', 'contact']
  const before = downloads.length
  for (const id of trust) {
    const link = page.locator('footer a[href$="#' + id + '"]')
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    await fit()
    assert.doesNotMatch(await page.content(), /bright[ _-]*data/i)
  }
  await by('button', '提交留言').waitFor()
  assert.equal(downloads.length, before)
  assert.deepEqual(calls, [])
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify(
      {
        origin,
        time: new Date().toISOString(),
        browser: browser.version(),
        checks,
        trust,
        domains: domains.size,
        available,
        pilots,
        docs: true,
        pricing: true,
        upstreamCalls: calls.length,
        errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
