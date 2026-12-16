import assert from 'node:assert/strict'
import { operator } from './remote.mjs'

const demo = [
  {
    source: {
      name: 'USGS',
      url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
      field: 'features',
      attribution: 'U.S. Geological Survey · Earthquake Hazards Program · M4.5+ past day',
    },
    product: {
      slug: 'earthquakes',
      price: 3,
      title: '全球地震快报',
      description: '查询过去 24 小时全球 4.5 级及以上地震的震级、时间、震中坐标和深度。',
    },
  },
  {
    source: {
      name: 'World Bank',
      url: 'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
      field: '1',
      attribution:
        'The World Bank: World Development Indicators, SP.POP.TOTL: UN Population Division, NSOs, Eurostat et al. · CC BY 4.0',
    },
    product: {
      slug: 'population',
      price: 2,
      title: '全球人口统计',
      description: '获取世界银行最近五个统计年度的全球总人口，包含年份、数值和指标说明。',
    },
  },
  {
    source: {
      name: 'NOAA / NWS',
      url: 'https://api.weather.gov/alerts/active/count',
      field: 'total',
      attribution: 'NOAA National Weather Service · Active alert counts · For analysis only',
    },
    product: {
      slug: 'weather-alerts',
      price: 1,
      title: '美国气象预警统计',
      description: '按州、区域和海域查看美国当前生效的气象预警数量，适合统计分析。',
    },
  },
]
const c = await operator()
try {
  const { sources, products } = await c.get('/api/ops')
  for (const { source, product } of demo) {
    const existing = sources.find(
      (s) =>
        s.url === source.url &&
        s.currency === 'TST' &&
        s.field === source.field &&
        s.attribution === source.attribution,
    )
    const { id } = existing ?? (await c.post('/api/ops/sources', { ...source, currency: 'TST' }, 201))
    const found = products.find((p) => p.slug === product.slug)
    if (found) {
      assert.equal(found.source_id, id)
      assert.equal(found.price, product.price)
      assert.equal(found.currency, 'TST')
    } else await c.post('/api/ops/products', { ...product, sourceId: id }, 201)
    if (!found?.published)
      await c.post('/api/ops/products/' + product.slug, { published: true, rightsConfirmed: true })
  }
  const catalog = await c.get('/api/catalog')
  for (const { product } of demo)
    assert.ok(catalog.products.some((p) => p.slug === product.slug && p.currency === 'TST'))
  console.log(
    'Verified published TST products',
    demo.map((d) => d.product.slug),
  )
} finally {
  await c.logout()
}
