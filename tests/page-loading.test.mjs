import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createTestMarket, product } from '../src/packages/verification/market.mjs'

async function openSite(t) {
  const { url, register } = await createTestMarket(t, { browser: true })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext()
  context.setDefaultTimeout(6500)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  async function join(name) {
    const response = await page.request.post(url + '/api/auth/register', {
      headers: { origin: url },
      data: { name, email: name + '@example.org' },
    })
    assert.equal(response.status(), 201)
  }
  return { page, url, register, join, errors }
}

const timeout = { timeout: 30_000 }

async function pause(page) {
  const time = Date.now()
  await page.clock.install({ time })
  await page.clock.pauseAt(time + 60_000)
}

for (const [route, name] of [
  ['/#dashboard', 'Overview'],
  ['/#dashboard/playground', 'Playground'],
  ['/apis/places', 'Places'],
]) {
  test(`Chromium: ${route} renders on first load with page timers paused`, timeout, async (t) => {
    const { page, url, register, join, errors } = await openSite(t)
    if (name === 'Places') await product(await register('publisher', true))
    else await join('reader')
    await pause(page)
    await page.goto(url + route)
    await page.getByRole('heading', { level: 1, name, exact: true }).waitFor()
    if (name === 'Places') await page.getByLabel('Code example').waitFor()
    assert.deepEqual(errors, [])
  })
}

test('Chromium: a filtered dashboard loads and queries orders once', timeout, async (t) => {
  const { page, url, join, errors } = await openSite(t)
  await join('reader')
  const requests = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/assets/Dashboard-')) requests.push('script')
    if (pathname === '/api/me/history') requests.push(request.postDataJSON().query)
  })
  await page.goto(url + '/#dashboard/calls?slug=places')
  await page.getByText('No matching orders').waitFor()
  assert.deepEqual(requests, ['script', 'places'])
  assert.deepEqual(errors, [])
})

test('Chromium: a failed download keeps navigation and reload working', timeout, async (t) => {
  const { page, url, errors } = await openSite(t)
  const script = '**/assets/Workspace-*.js'
  await page.route(script, (route) => route.abort('internetdisconnected'))
  await page.goto(url + '/apis/d/google')
  await page.getByRole('alert').filter({ hasText: 'Could not load this page' }).waitFor()
  assert.ok(await page.getByRole('link', { name: 'Docs', exact: true }).isVisible())
  await page.unroute(script)
  await page.getByRole('button', { name: 'Reload page' }).click()
  await page.getByRole('heading', { level: 1, name: 'Google Web Search' }).waitFor()
  assert.equal(page.url(), url + '/apis/d/google')
  assert.deepEqual(errors, [])
})

async function delayRequest(t, page, url) {
  const gate = Promise.withResolvers()
  t.after(() => gate.resolve())
  await page.route(url, async (route) => {
    await gate.promise
    await route.continue()
  })
  const requested = page.waitForRequest(url)
  return {
    requested,
    release() {
      const response = page.waitForResponse(url)
      gate.resolve()
      return response
    },
  }
}

function search(page, value) {
  return page.getByLabel('Search data products').evaluate((input, query) => {
    input.value = query
    input.form.requestSubmit()
  }, value)
}

test('Chromium: switching APIs keeps the pending download but resets the form', timeout, async (t) => {
  const { page, url, register, errors } = await openSite(t)
  await product(await register('publisher', true))
  await pause(page)
  const script = await delayRequest(t, page, '**/assets/Workspace-*.js')
  await page.goto(url + '/apis/d/google', { waitUntil: 'domcontentloaded' })
  await script.requested
  await page.getByText('Loading API details…').waitFor()
  await page.clock.runFor(1000)
  await search(page, 'places')
  await page.locator('link[rel="canonical"][href="/apis/places"]').waitFor({ state: 'attached' })
  await script.release()
  await page.getByRole('heading', { level: 1, name: 'Places' }).waitFor()
  await page.getByLabel('Code example').waitFor()
  await page.clock.resume()
  const method = (name) => page.getByRole('button', { name, exact: true })
  await method('GET').click()
  assert.equal(await method('GET').getAttribute('aria-pressed'), 'true')
  await search(page, 'google')
  await page.getByRole('heading', { level: 1, name: 'Google Web Search' }).waitFor()
  assert.equal(await method('POST').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
})

async function loadDashboard(t, page, url) {
  const script = await delayRequest(t, page, '**/assets/Dashboard-*.js')
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await script.requested
  await page.getByText('Loading dashboard…').waitFor()
  return async () => {
    const response = await script.release()
    await page.evaluate(async (src) => {
      await import(src)
      await new Promise((done) => {
        const { port1, port2 } = new MessageChannel()
        port1.onmessage = done
        port2.postMessage(null)
      })
    }, response.url())
  }
}

for (const [name, visit] of [
  ['Google Web Search', (page) => search(page, 'google')],
  ['Contact us', (page) => page.locator('header a[href="/legal/contact"]').dispatchEvent('click')],
]) {
  test(`Chromium: pending Playground to ${name} keeps the elapsed wait`, timeout, async (t) => {
    const { page, url, join, errors } = await openSite(t)
    await join('reader')
    await pause(page)
    const finish = await loadDashboard(t, page, url + '/#dashboard/playground')
    await page.clock.runFor(1000)
    const status = await delayRequest(t, page, url + '/api/status')
    await visit(page)
    await status.requested
    const title = page.getByRole('heading', { level: 1, name, exact: true })
    await title.waitFor()
    await finish()
    await status.release()
    assert.ok(await title.isVisible())
    assert.deepEqual(errors, [])
  })
}

test('Chromium: leaving before download skips dashboard metrics', timeout, async (t) => {
  const { page, url, join, errors } = await openSite(t)
  await join('reader')
  let metrics = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/me/metrics') metrics++
  })
  const finish = await loadDashboard(t, page, url + '/#dashboard')
  await page.getByRole('link', { name: 'Docs', exact: true }).click()
  const docs = page.getByRole('heading', { name: 'Developer docs', level: 1 })
  await docs.waitFor()
  await finish()
  assert.ok(await docs.isVisible())
  assert.equal(metrics, 0)
  assert.deepEqual(errors, [])
})

test('Chromium: a late script cannot speed up a different visit', timeout, async (t) => {
  const { page, url, join, errors } = await openSite(t)
  await join('first')
  await pause(page)
  const finish = await loadDashboard(t, page, url + '/#dashboard/playground')
  await page.context().clearCookies()
  await join('second')
  const me = await delayRequest(t, page, url + '/api/me')
  await page.locator('header a[href="/#dashboard"]').dispatchEvent('click')
  await me.requested
  await finish()
  assert.equal(await page.getByText(/first@example\.org/).count(), 0)
  await (await me.release()).finished()
  await page.clock.resume()
  await page
    .getByText(/second@example\.org/)
    .first()
    .waitFor()
  assert.deepEqual(errors, [])
})

test('Chromium: back to Playground preserves an unsaved key only for its owner', timeout, async (t) => {
  const { page, url, join, errors } = await openSite(t)
  await join('reader')
  await page.goto(url + '/#dashboard/playground')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const me = url + '/api/me'
  await page.getByRole('heading', { level: 1, name: 'Playground' }).waitFor()
  for (const switchAccount of [false, true]) {
    const entering = page.waitForResponse(me)
    await page.getByRole('link', { name: 'Manage API keys', exact: true }).click()
    await (await entering).finished()
    await button('Create key').click()
    await page.getByLabel('Name', { exact: true }).fill('Local test')
    const created = page.waitForResponse(me)
    await button('Generate key').click()
    await (await created).finished()
    const saved = button('I saved my key')
    await saved.waitFor()
    if (switchAccount) {
      await page.context().clearCookies()
      await join('second')
    }
    const returning = page.waitForResponse(me)
    await page.goBack()
    await (await returning).finished()
    if (switchAccount) {
      await page
        .getByText(/second@example\.org/)
        .first()
        .waitFor()
      assert.equal(await page.getByTestId('one-time-key').count(), 0)
    } else {
      await page.locator('main h1').filter({ hasText: 'Playground' }).waitFor()
      assert.ok(await saved.isVisible())
      await saved.click()
      await page.getByText(/API key created/).waitFor()
    }
  }
  assert.deepEqual(errors, [])
})
