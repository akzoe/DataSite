import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { fieldShard } from '../src/packages/inputs/shards.ts'
import { parseOperation } from '../src/packages/operation/index.ts'
import reference from '../src/lib/output-fields.json' with { type: 'json' }

test('built scraper docs keep every published example and ordered field in one small external asset', () => {
  const root = '.cloudflare/output/v1/workers/default/assets/assets/'
  const files = readdirSync(root).filter((name) => /^output-fields-.*\.json$/.test(name))
  assert.equal(files.length, 32)
  const fullSize = gzipSync(readFileSync('src/lib/output-fields.json')).length
  const found = new Set()
  const js = readdirSync(root)
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(root + file, 'utf8'))
    .join('')
  for (const file of files) {
    const data = readFileSync(root + file)
    assert.ok(gzipSync(data).length < fullSize / 10, file)
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16)
    const { groups, routes, shard } = JSON.parse(data)
    assert.equal(file, `output-fields-${shard}-${hash}.json`)
    assert.ok(js.includes('/assets/' + file), file)
    assert.ok(!js.includes(data.toString('base64')), file)
    for (const [id, [index, example]] of Object.entries(routes)) {
      assert.equal(shard, fieldShard(parseOperation(id).domain), id)
      assert.ok(!found.has(id), id)
      found.add(id)
      const [original, sample] = reference.routes[id]
      assert.deepEqual(example, sample, id)
      assert.deepEqual(groups[index], reference.groups[original], id)
    }
  }
  assert.deepEqual(found, new Set(Object.keys(reference.routes)))
})

test('Chromium: scraper docs share pending loads, ignore late responses and retry failed assets', async (t) => {
  const { url } = await createTestMarket(t, { browser: true, live: false })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const calls = []
  const slow = Promise.withResolvers()
  const asset = '**/assets/output-fields-*.json'
  await page.route(asset, (route) => {
    calls.push(route.request().url())
    if (calls.length === 1) return slow.promise.then(() => route.continue())
    if (calls.length === 3) return route.abort()
    if (calls.length === 4) return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    if (calls.length === 5) return route.fulfill({ json: { shard: -1, groups: [], routes: {} } })
    return route.continue()
  })
  const visit = (id) =>
    page.evaluate((id) => {
      history.pushState({}, '', '/apis/d/' + encodeURIComponent(id))
      dispatchEvent(new PopStateEvent('popstate'))
    }, id)
  const field = (name) => page.locator('main dt').getByText(name, { exact: true })
  const keyword = 'scrape:gd_l7q7dkf244hwjntr0:discover_by_keyword:amazon.com'
  const reviews = 'scrape:gd_le8e811kzy4ggddlq:collect_by_url:amazon.com'
  const github = 'scrape:gd_lyrexgxc24b3d4imjt:collect_by_url:github.com'
  const ebay = 'scrape:gd_ltr9mjt81n0zzdk1fb:collect_by_url:ebay.com'
  await page.goto(url + '/apis/d/google')
  await field('title').waitFor()
  assert.equal(calls.length, 0)

  const pending = page.waitForRequest(asset)
  await visit(keyword)
  const first = await pending
  await visit(reviews)
  await page
    .getByRole('status')
    .getByText(/Amazon Product reviews/)
    .waitFor()
  await visit(github)
  await field('code_language').waitFor()
  assert.equal(calls.length, 2)
  assert.notEqual(calls[0], calls[1])
  slow.resolve()
  await (await first.response()).finished()
  assert.match(await page.getByLabel('File URL', { exact: true }).inputValue(), /github\.com/)
  await visit(keyword)
  assert.equal(await page.getByLabel('Keyword', { exact: true }).inputValue(), 'coffee')
  await field('asin').waitFor()
  await visit(reviews)
  await field('url').waitFor()
  assert.equal(calls.length, 2)

  await visit(ebay)
  const alert = page.getByRole('alert').filter({ hasText: /Could not load parameters/ })
  for (const error of [/Connection lost/, /cannot respond/, /Reload this page/]) {
    await alert.filter({ hasText: error }).waitFor()
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
  }
  assert.equal(await page.locator('main input').first().inputValue(), reference.routes[ebay][1].url)
  assert.equal(calls.length, 6)
  assert.equal(new Set(calls.slice(2)).size, 1)
  await visit(github)
  await field('code_language').waitFor()
  assert.equal(calls.length, 6)
})

test('Chromium: retry reaches the server even when a missing asset cached the HTML fallback', async (t) => {
  const { url } = await createTestMarket(t, { browser: true, live: false })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.goto(url + '/apis/d/google')
  await page.locator('main dt code').first().waitFor()
  const missing = url + '/assets/output-fields-obsolete.json'
  await page.evaluate((missing) => {
    const request = window.fetch
    window.fetch = (path, options) =>
      request(String(path).includes('/assets/output-fields-') ? missing : path, options)
    location.hash =
      'apis/d/' + encodeURIComponent('scrape:gd_l7q7dkf244hwjntr0:discover_by_keyword:amazon.com')
  }, missing)
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  const sizes = await page.waitForFunction((missing) => {
    const loads = performance.getEntriesByName(missing)
    return loads.length === 2 && loads.map((r) => r.transferSize)
  }, missing)
  const [first, retry] = await sizes.jsonValue()
  assert.ok(first > 0)
  assert.ok(retry > 0, 'Retry read stale HTML from the immutable browser cache')
})
