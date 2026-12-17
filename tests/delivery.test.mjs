import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { feedUrls } from '../src/packages/delivery/sources.ts'
import { validateDelivery } from '../src/packages/delivery/feeds.ts'

const year = (n) => ({
  indicator: { id: 'SP.POP.TOTL' },
  countryiso3code: 'WLD',
  date: String(2025 - n),
  value: 8_000_000_000 - n,
})
const years = Array.from({ length: 5 }, (_, n) => year(n))
const quake = (mag) => ({
  properties: { time: Date.now(), mag },
  geometry: { coordinates: [116, 39, 8] },
})
const collection = (features) => ({ type: 'FeatureCollection', features })
const counts = { total: 0, land: 0, marine: 0, areas: {}, regions: {}, zones: {} }

const datasets = [
  {
    slug: 'seismic',
    field: 'features',
    price: 3,
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
    valid: [collection([]), collection([quake(4.5)]), collection([quake(5)])],
    invalid: [
      collection('unavailable'),
      collection([{}]),
      collection([quake(4.4)]),
      collection([{ ...quake(5), geometry: { coordinates: [116, 39] } }]),
    ],
  },
  {
    slug: 'demography',
    field: '1',
    price: 2,
    url: 'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
    valid: [[{}, years]],
    invalid: [
      [{}, []],
      [{}, years.slice(1)],
      [{}, years.map(() => year(0))],
      [{}, years.map((y) => ({ ...y, value: null }))],
      [{}, years.map((y) => ({ ...y, countryiso3code: 'CAN' }))],
    ],
  },
  {
    slug: 'alerts',
    field: 'total',
    price: 1,
    url: 'https://api.weather.gov/alerts/active/count',
    valid: [counts, { ...counts, total: 3, land: 3, areas: { CA: 3 } }],
    invalid: [
      { ...counts, total: 'unavailable' },
      { ...counts, total: -1 },
      { total: 3 },
      { ...counts, regions: { AR: false } },
    ],
  },
]

test('Only data matching the published feeds can settle, including empty events and zero alerts', async (t) => {
  const feeds = new Map(datasets.map((s) => [s.url, null]))
  const { register, client, first, observed } = await createTestMarket(t, { live: false, feeds })
  const ops = await register('operator', true)
  const customer = await register('subscriber')
  await customer.post('/api/me/trial', {}, 201)
  const { key } = await customer.post('/api/me/keys', { currency: 'TST', label: 'delivery check' }, 201)
  let charged = 0,
    good = 0,
    bad = 0
  const outcomes = []
  for (const { slug, url, field, price, valid, invalid } of datasets) {
    const { id } = await ops.post(
      '/api/ops/sources',
      { name: slug, url, field, currency: 'TST', attribution: 'Test feed' },
      201,
    )
    await ops.post(
      '/api/ops/products',
      { slug, sourceId: id, title: slug, description: 'Feed test', price },
      201,
    )
    await ops.post('/api/ops/products/' + slug, { published: true, rightsConfirmed: true })
    for (const payload of [...valid, ...invalid]) {
      feeds.set(url, payload)
      const nonce = randomUUID()
      const call = () => client().call(slug, key, nonce, {})
      const original = await call()
      const repeat = await call()
      assert.deepEqual(repeat.body, original.body)
      assert.equal(repeat.headers.get('idempotency-replayed'), 'true')
      if (valid.includes(payload)) {
        good++
        assert.equal(original.status, 200)
        assert.equal(original.body.charged, price)
        assert.deepEqual(original.body.data, payload)
        charged += price
      } else {
        bad++
        outcomes.push([original.status, original.body.charged])
      }
    }
  }
  const balance =
    await first(`SELECT available,held,(SELECT count(*) FROM ledger WHERE kind='capture') AS captured,
    (SELECT count(*) FROM ledger WHERE kind='release') AS released FROM wallets`)
  console.log(
    'Delivery audit',
    JSON.stringify({
      good,
      bad,
      wronglyBilled: outcomes.filter(([, price]) => price > 0).length,
      balance,
    }),
  )
  assert.equal(observed.length, good + bad)
  assert.deepEqual(balance, { available: 100 - charged, held: 0, captured: good, released: bad })
  assert.ok(outcomes.every(([status, price]) => status === 502 && price === 0))
  assert.equal((await ops.get('/api/ops/reconcile')).ok, true)
})

test('The receipt audit can distinguish a checked public feed from a generic source', () => {
  assert.equal(validateDelivery('https://api.example.org/feed', {}), false)
  assert.equal(Object.keys(feedUrls).length, datasets.length)
  for (const { url, valid, invalid } of datasets) {
    assert.ok(Object.values(feedUrls).includes(url))
    assert.equal(validateDelivery(url, valid[0]), true)
    assert.throws(() => validateDelivery(url, invalid[0]))
  }
})
