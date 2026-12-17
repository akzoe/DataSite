import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { origin } from './remote.mjs'

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 930 }, locale: 'zh-CN' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name))
  page.setDefaultTimeout(15000)
  const response = await page.goto(origin, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  assert.match(response.headers()['content-security-policy'], /frame-ancestors 'none'/)
  await page.getByText('全球地震快报', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const directory = JSON.parse(readFileSync('public/directory.json'))
  const scrapers = directory.filter((i) => i.id.startsWith('scrape:'))
  assert.equal(directory.length, 1931)
  assert.ok(!directory.some((i) => /^(filter:|search:|web$)/.test(i.id)))
  const tools = directory.length - scrapers.length
  const group = (name, count) =>
    page
      .getByRole('navigation', { name: '商品分类' })
      .getByRole('link', { name: name + ' ' + count, exact: true })
  await group('搜索与网页', tools).waitFor()
  await group('采集器', scrapers.length).waitFor()
  assert.equal(await page.locator('a[href="#catalog/datasets"]').count(), 0)
  await group('全部商品', directory.length + 3).waitFor()
  assert.equal(await page.locator('article').count(), 9)
  await page.getByText('1934 个可调用 API', { exact: true }).waitFor()
  assert.equal(await page.getByText('仅展示').count(), 0)
  const checks = []
  for (const [width, height] of [
    [1440, 930],
    [820, 1180],
    [390, 844],
    [320, 700],
  ]) {
    await page.setViewportSize({ width, height })
    const content = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(content <= width)
    checks.push({ width, height, content })
  }
  await group('采集器', scrapers.length).click()
  await page.getByRole('button', { name: '下一页' }).click()
  const pages = page.getByLabel('选择页码')
  await page.getByRole('button', { name: '上一页', disabled: false }).waitFor()
  assert.equal(await pages.inputValue(), '2')
  await pages.selectOption(String(Math.ceil(scrapers.length / 12)))
  await page.getByRole('button', { name: '下一页', disabled: true }).waitFor()
  assert.equal(await page.locator('article').count(), scrapers.length % 12 || 12)
  await page.locator('article a').last().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText(scrapers.at(-1).id, { exact: true }).waitFor()
  await dialog.getByText(/0\.01 测试点/).waitFor()
  await dialog.getByText(/每账号累计 10 次/).waitFor()
  await dialog.getByText('GET / POST').waitFor()
  assert.equal(await dialog.locator('form').count(), 0)
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.keyboard.press('Escape')
  const sub = page.getByRole('navigation', { name: '采集方式' })
  await sub.waitFor()
  assert.equal(await sub.getByRole('link').count(), 7)
  await sub.getByRole('link', { name: /站点地图/ }).click()
  await page.getByRole('heading', { level: 1, name: /站点地图/ }).waitFor()
  await page.reload()
  await page.getByRole('heading', { level: 1, name: /站点地图/ }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('searchbox').fill(scrapers[0].id)
  await page.getByRole('searchbox').press('Enter')
  await page.getByRole('link', { name: '清除搜索' }).waitFor()
  await page.locator('article a').first().click()
  await dialog.getByText(scrapers[0].id, { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: '清除搜索' }).click()
  await group('可调用 API', directory.length + 3).click()
  await page.getByRole('heading', { level: 1, name: /可调用 API/ }).waitFor()
  await page.getByRole('searchbox').fill('地震')
  await page.getByRole('searchbox').press('Enter')
  await page.getByRole('link', { name: '清除搜索' }).waitFor()
  assert.equal(await page.locator('article').count(), 1)
  await page.getByRole('link', { name: '全球地震快报' }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: '开发文档' }).first().click()
  await page.locator('pre').waitFor()
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '开发文档')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', { name: '价格', exact: true }).click()
  await page.getByRole('heading', { level: 1, name: '价格与套餐' }).waitFor()
  assert.equal(await page.locator('article').count(), 4)
  await page.getByRole('slider').press('Home')
  await page.getByRole('slider').press('ArrowRight')
  await page.locator('output').filter({ hasText: '$3.00' }).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const trust = []
  const footer = page.getByRole('navigation', { name: '网站信息' })
  for (const id of ['about', 'privacy', 'terms', 'cookies', 'copyright', 'contact']) {
    const link = footer.locator('a[href="#' + id + '"]')
    const title = await link.locator('span').first().innerText()
    await link.click()
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.doesNotMatch(await page.content(), /bright[ _-]*data/i)
    trust.push(id)
  }
  await page.getByRole('button', { name: '提交留言' }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify(
      {
        origin,
        time: new Date().toISOString(),
        browser: browser.version(),
        checks,
        trust,
        directory: {
          tools,
          scrapers: scrapers.length,
          datasets: 0,
          total: directory.length,
        },
        search: true,
        dialog: true,
        docs: true,
        pricing: true,
        errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
