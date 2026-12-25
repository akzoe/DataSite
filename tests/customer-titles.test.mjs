import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'tsx/esm'
import reference from '../src/lib/output-fields.json' with { type: 'json' }

function setRoute(t, hash) {
  const previous = globalThis.location
  t.after(() => {
    if (previous === undefined) delete globalThis.location
    else globalThis.location = previous
  })
  globalThis.location = { pathname: '/', hash }
}

test('shared billing labels and errors switch languages on each route change', async (t) => {
  const { amount } = await import('../src/packages/money/index.ts')
  const { stateName } = await import('../src/packages/presentation/index.ts')
  const { messages } = await import('../src/packages/presentation/messages.ts')
  setRoute(t, '#ops/orders')
  assert.equal(amount(100, 'TST'), '1.00 测试点')
  assert.equal(stateName('approved'), '已入账')
  assert.match(messages.rate_limited, /请求太频繁/)
  globalThis.location.hash = '#dashboard/ledger'
  assert.equal(amount(100, 'TST'), '1.00 test credit')
  assert.equal(stateName('approved'), 'Credited')
  assert.match(messages.rate_limited, /Too many requests/)
})

test('a list of 50 orders shares one date formatter', async (t) => {
  const { when } = await import('../src/packages/presentation/index.ts')
  setRoute(t, '#dashboard/calls')
  const direct = t.mock.method(Date.prototype, 'toLocaleString')
  const formats = t.mock.method(Intl, 'DateTimeFormat')
  for (let i = 0; i < 50; i++) when(1710000000 + i)
  assert.equal(direct.mock.callCount() + formats.mock.callCount(), 1)
})

test('order times follow route changes, daylight saving and the next render’s local zone', async (t) => {
  const { when } = await import('../src/packages/presentation/index.ts')
  setRoute(t, '#dashboard/calls')
  const previous = process.env.TZ
  t.after(() => {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  })
  const times = [
    Date.parse('2024-03-10T06:59:59Z'),
    Date.parse('2024-03-10T07:00:00Z'),
    Date.parse('2024-11-03T05:59:59Z'),
    Date.parse('2024-11-03T06:00:00Z'),
    0,
    NaN,
    Infinity,
    9e15,
  ]
  for (const timeZone of ['America/New_York', 'Asia/Hong_Kong']) {
    process.env.TZ = timeZone
    for (const hash of ['#dashboard/calls', '#ops/orders', '#dashboard/calls']) {
      globalThis.location.hash = hash
      const admin = hash === '#ops/orders'
      for (const ms of times) {
        const expected = new Date(ms).toLocaleString(admin ? 'zh-CN' : 'en-US', {
          timeZone,
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: !admin,
        })
        assert.equal(when(ms / 1000), expected)
      }
    }
    await Promise.resolve()
  }
})

test('all published response fields have English display labels', async () => {
  const { outputLabel } = await import('../src/packages/inputs/client.ts')
  const op = { product: {} }
  for (const name of new Set(reference.groups.flat().map(([name]) => name))) {
    const label = outputLabel(op, name)
    assert.ok(label.trim(), name)
    assert.doesNotMatch(label, /\p{Script=Han}/u, name)
  }
})

const { customerTitle, marketplace } = await import('../src/packages/store/client.ts')

const product = Object.freeze({
  slug: 'acme-product-details',
  title: 'Acme product details',
  description: 'Fetches product details from the source.',
  price: 1,
  currency: 'USD',
  source: 'Acme API',
  attribution: 'Acme',
  parameter: null,
  field: 'result',
})

test('English product titles remain searchable in Chinese without changing source data', () => {
  const [item] = marketplace([product]).items

  assert.equal(item.title, product.title)
  assert.match(item.search, /商品详情/)
  assert.equal(item.description, product.description)
  assert.match(item.search, /fetches product details/)
  assert.match(item.search, /acme product details/)
  assert.equal(item.product.title, 'Acme product details')
  assert.equal(item.product.description, 'Fetches product details from the source.')
  assert.equal(product.title, 'Acme product details')
})

test('non-sponsored orders translate public feed names while retaining the order snapshot', () => {
  const order = Object.freeze({ title: '全球地震快报', sponsored: 0 })

  assert.equal(customerTitle(order), 'Global earthquakes')
  assert.equal(order.title, '全球地震快报')
})

test('unknown customer-authored title text stays unchanged', () => {
  const title = 'Acme — Custom Partner Offering'

  assert.equal(customerTitle({ title, sponsored: 0 }), title)
})

test('public feed descriptions appear in English while preserving the original for search', () => {
  const feed = Object.freeze({
    ...product,
    title: '全球人口统计',
    description: '获取世界银行最近五个统计年度的全球总人口，包含年份、数值和指标说明。',
    slug: 'population',
  })
  const [item] = marketplace([feed]).items
  assert.equal(item.title, 'World population')
  assert.match(item.description, /five most recent years reported by the World Bank/)
  assert.match(item.search, /世界银行/)
  assert.equal(item.product, feed)
})

test('order metadata retains Chinese for operators and uses English for customers', async () => {
  const { parseRoute } = await import('../src/packages/navigation/index.ts')
  const { pageInfo } = await import('../src/packages/navigation/page.ts')
  function heading(section) {
    const route = parseRoute({ pathname: '/', hash: '#' + section + '/orders/abc' })
    return pageInfo(route, '', { tab: { label: 'Orders' } }).heading
  }
  assert.equal(heading('ops'), '订单详情 · 运营管理 · DataSite')
  assert.equal(heading('dashboard'), 'Order details · Dashboard · DataSite')
})
