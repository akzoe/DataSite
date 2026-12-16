import { chromium } from 'playwright'
import assert from 'node:assert/strict'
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
  await page.getByRole('searchbox').fill('地震')
  assert.equal(await page.locator('article').count(), 1)
  await page.getByRole('button', { name: '全球地震快报' }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: '开发文档' }).first().click()
  await page.locator('pre').waitFor()
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '开发文档')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify(
      {
        origin,
        time: new Date().toISOString(),
        browser: browser.version(),
        checks,
        search: true,
        dialog: true,
        docs: true,
        errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
