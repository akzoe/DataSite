import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

test('Chromium: customer navigation, billing and preferences persist without placing an order', async (t) => {
  const { url, register, client } = await createTestMarket(t, { browser: true })
  const staff = await register('owner', true),
    user = await register('dashboard')
  await product(staff)
  await client().post('/api/me/alerts', { threshold: 75 }, 401)
  await user.post('/api/me/alerts', { threshold: 5 }, 400)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  p.setDefaultTimeout(6500)
  const errors = [],
    calls = []
  p.on('pageerror', (e) => errors.push(e.name))
  p.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/v1/')) calls.push(r.method())
  })
  await p.goto(url + '/#dashboard')
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const field = (name) => p.getByLabel(name, { exact: true })
  await click('Sign in to DataSite')
  await field('Email').fill(user.email)
  await field('Sign-in key').fill(user.loginKey)
  await p.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
  const nav = p.getByRole('navigation', { name: 'Dashboard sections' })
  await nav.waitFor()
  const pages = await nav
    .locator('a')
    .evaluateAll((links) => links.map((a) => [a.hash.slice(1), a.innerText]))
  assert.equal(new Set(pages.map(([path]) => path)).size, 21)
  await nav.getByRole('link', { name: 'Edit profile' }).click()
  await field('Display name').fill('Sample member')
  await click('Save changes')
  await p.getByText('Display name saved.').waitFor()
  assert.equal((await user.get('/api/me')).member.name, 'Sample member')
  await p.setViewportSize({ width: 320, height: 780 })
  const go = (path) => field('Go to dashboard page').selectOption(path)
  for (const [path, name] of pages) {
    await go(path)
    await p.getByRole('heading', { name, level: 1, exact: true }).waitFor()
    await p.waitForLoadState('networkidle')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
    assert.equal(await p.getByRole('alert').count(), 0, path)
    if (path === 'dashboard/plan') {
      await field('Show a dashboard alert').selectOption('75')
      await click('Save alert')
      await p.getByText('Usage alert saved.').waitFor()
      assert.equal((await user.get('/api/me')).alertThreshold, 75)
      assert.equal((await staff.get('/api/me')).alertThreshold, 90)
    }
    if (path === 'dashboard/billing') {
      await field('Street address').fill('Test street')
      await field('City').fill('Test city')
      await field('Country or region').fill('Example')
      await click('Save billing information')
      await p.getByText('Billing information saved.').waitFor()
      await p.reload()
      assert.equal(await field('Street address').inputValue(), 'Test street')
    }
    if (path === 'dashboard/playground') {
      await field('Find an API to try').fill('/v1/places')
      await p.locator('main a[href="/apis/places"]').first().waitFor()
    }
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(calls, [])
})
