import { parseOperation } from '../src/packages/operation/index.ts'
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
    const field = page.getByLabel('Search data products')
    await field.fill(q)
    await field.press('Enter')
  }
  const group = (name, n) =>
    by('navigation', 'Categories').getByRole('link', { name: name + ' ' + n, exact: true })
  const text = (t) => page.getByText(t, { exact: true }).first().waitFor()
  await text('Global earthquakes')
  await group('Search and web', directory.length - scrapers.length).waitFor()
  await group('Scrapers', scrapers.length).waitFor()
  await group('All APIs', directory.length + 3).waitFor()
  assert.equal(await page.locator('a[href$="#catalog/datasets"]').count(), 0)
  assert.equal(await page.locator('article').count(), 12)
  await text(available.toLocaleString('en-US') + ' APIs available')
  assert.equal(await page.getByText('Preview only').count(), 0)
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
  await group('Scrapers', scrapers.length).click()
  const pages = page.getByLabel('Select page')
  await by('button', 'Next').click()
  await page.getByRole('button', { name: 'Previous', disabled: false }).waitFor()
  assert.equal(await pages.inputValue(), '2')
  const last = String(Math.ceil(domains.size / 12))
  await pages.selectOption(last)
  await page.getByRole('button', { name: 'Next', disabled: true }).waitFor()
  assert.equal(await page.locator('article').count(), domains.size % 12 || 12)
  await page.locator('article a').last().click()
  await page.waitForURL(/\/(sites|apis)\//)
  await page.locator('link[rel=canonical]').waitFor({ state: 'attached' })
  assert.equal(await page.getByRole('dialog').count(), 0)
  await fit()
  await page.goBack()
  assert.equal(await pages.inputValue(), last)
  const sub = by('navigation', 'Scraping methods')
  assert.equal(await sub.getByRole('link').count(), 7)
  await sub.getByRole('link', { name: /Sitemap/ }).click()
  const map = page.getByRole('heading', { level: 1, name: /Sitemap/ })
  await map.waitFor()
  await page.reload()
  await map.waitFor()
  await fit()
  const slug = catalog.trials.find((t) => t.directoryId === scrapers[0].id).slug
  await search(scrapers[0].id)
  await page.waitForURL(origin + '/apis/' + slug)
  await page.getByText('API ID and input format').click()
  await text(scrapers[0].id)
  await search('亚马逊')
  await page.locator('article a[href="/sites/amazon.com"]').click()
  await page.getByText(/5 data types · 14 APIs/).waitFor()
  assert.equal(await page.locator('main a[href^="/apis/"]').count(), 14)
  await fit()
  const amazon = 'try-amazon-com-cce8e72b4996'
  await page.locator('main a[href="/apis/' + amazon + '"]').click()
  await page.getByLabel('Product URL').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  const work = page.url()
  await page.reload()
  await page.getByLabel('Product URL').waitFor()
  assert.match(await page.title(), /Amazon Product details/)
  assert.equal(await page.locator('link[rel=canonical]').evaluate((el) => el.href), work)
  await page.goBack()
  await page.waitForURL(origin + '/sites/amazon.com')
  await page.goBack()
  await page.locator('article a[href="/sites/amazon.com"]').waitFor()
  await search('地震')
  await by('link', 'Global earthquakes').click()
  await page.getByText(/No parameters/).waitFor()
  await fit()
  await page.goto(origin + '/#catalog/available?item=api%3Atry-google')
  await page.waitForURL(origin + '/apis/try-google')
  const pilots = []
  for (const name of ['try-google', amazon, 'try-github-com-8c3afaf3d274']) {
    await search('/v1/' + name)
    await page.waitForURL(origin + '/apis/' + name)
    await page.getByText(/Sample response/).waitFor()
    await text('GET / POST')
    await fit()
    if (!trials.get(name).enabled) {
      await text('Paused')
      continue
    }
    await text('Charged on success · 0.01 test credits')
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
  await by('link', 'Docs').click()
  await page.locator('pre').waitFor()
  assert.equal(await page.locator('main select').count(), 0)
  await page.getByLabel('Search by website, data type, or API path').fill('GitHub 文件')
  await page.locator('main a[href="/apis/try-github-com-8c3afaf3d274"]').waitFor()
  await fit()
  await by('link', 'Pricing').click()
  await by('heading', 'Pricing and plans').waitFor()
  assert.equal(await page.locator('article').count(), 4)
  await page.getByRole('slider').press('Home')
  await page.getByRole('slider').press('ArrowRight')
  await page.locator('output').filter({ hasText: '$19.99' }).waitFor()
  await fit()
  const trust = ['', 'about', 'privacy', 'terms', 'cookies', 'copyright', 'contact']
  const before = downloads.length
  for (const id of trust) {
    const link = page.locator('footer a[href="/legal/' + id + '"]')
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    await fit()
    assert.doesNotMatch(await page.content(), /bright[ _-]*data/i)
  }
  await by('button', 'Send message').waitFor()
  await page.goto(origin + '/legal/')
  const legal = page.getByRole('navigation', { name: 'Legal documents' })
  await legal.waitFor()
  const documents = await legal.locator('a').evaluateAll((links) => links.map((link) => link.pathname))
  assert.equal(new Set(documents).size, 12)
  for (const path of documents) {
    await page.goto(origin + path)
    await page.locator('article h1').waitFor()
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), path)
    await fit()
    assert.doesNotMatch(await page.content(), /bright[ _-]*data/i)
  }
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
        documents,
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
