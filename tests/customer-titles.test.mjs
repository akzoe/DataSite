import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'tsx/esm'
import reference from '../src/lib/output-fields.json' with { type: 'json' }
import labels from '../src/packages/inputs/output-labels.json' with { type: 'json' }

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

test('customer-facing regular product titles translate known categories without changing source data', () => {
  const [item] = marketplace([product]).items

  assert.equal(item.title, 'Acme 商品详情')
  assert.equal(item.description, '从数据源获取商品详情。')
  assert.match(item.search, /fetches product details/)
  assert.match(item.search, /acme product details/)
  assert.equal(item.product.title, 'Acme product details')
  assert.equal(item.product.description, 'Fetches product details from the source.')
  assert.equal(product.title, 'Acme product details')
})

test('non-sponsored order titles translate known categories while retaining the order snapshot', () => {
  const order = Object.freeze({ title: 'Acme company profile', sponsored: 0 })

  assert.equal(customerTitle(order), 'Acme 公司资料')
  assert.equal(order.title, 'Acme company profile')
})

test('unknown customer-authored title text stays unchanged', () => {
  const title = 'Acme — Custom Partner Offering'

  assert.equal(customerTitle({ title, sponsored: 0 }), title)
})

test('every published response field has a Chinese explanation alongside its original key', () => {
  const names = new Set(reference.groups.flat().map(([name]) => name))
  const missing = [...names].filter((name) => !/\p{Script=Han}/u.test(labels[name]))
  assert.deepEqual(missing, [])
})
