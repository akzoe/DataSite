import { parseOperation } from '../operation/index.ts'
export const categories = [
  { path: 'catalog', label: 'All APIs' },
  { path: 'catalog/available', label: 'Available APIs' },
  { path: 'catalog/search', label: 'Search and web' },
  { path: 'catalog/scrapers', label: 'Scrapers' },
  { path: 'catalog/public', label: 'Public data' },
] as const

export const scraperTabs = [
  { path: 'catalog/scrapers/url', label: 'By URL' },
  { path: 'catalog/scrapers/sitemap', label: 'Sitemap' },
  { path: 'catalog/scrapers/category', label: 'By category' },
  { path: 'catalog/scrapers/keyword', label: 'Keyword search' },
  { path: 'catalog/scrapers/shop', label: 'Products and stores' },
  { path: 'catalog/scrapers/other', label: 'Other filters' },
] as const

export function scraperTab(id: string) {
  const mode = parseOperation(id).mode
  if (mode === 'collect_by_url') return scraperTabs[0]
  if (/sitemap|sietmap/.test(mode)) return scraperTabs[1]
  if (/category|cateogry/.test(mode)) return scraperTabs[2]
  if (/keyword|search|hashtag/.test(mode)) return scraperTabs[3]
  if (/shop|seller|sku|upc|brand/.test(mode)) return scraperTabs[4]
  return scraperTabs[5]
}

export const accountTabs = [
  { path: 'dashboard', label: 'API calls' },
  { path: 'dashboard/usage', label: 'Usage and billing' },
  { path: 'dashboard/ledger', label: 'Transactions' },
  { path: 'dashboard/account', label: 'Account and security' },
  { path: 'dashboard/payments', label: 'Top-up requests' },
]
export const operatorTabs = [
  { path: 'ops', label: '充值审核' },
  { path: 'ops/products', label: '数据源与商品' },
  { path: 'ops/reconcile', label: '运营对账' },
  { path: 'ops/settings', label: '收款设置' },
  { path: 'ops/inbox', label: '联系留言' },
  { path: 'ops/orders', label: '订单查询' },
  { path: 'ops/metrics', label: '接口监控' },
  { path: 'ops/staff', label: '成员与验证' },
  { path: 'ops/customers', label: '客户管理' },
  { path: 'ops/costs', label: '成本核对' },
  { path: 'ops/audit', label: '操作审计' },
  { path: 'ops/demand', label: '需求调查' },
]

export function route() {
  return parseRoute(location)
}
export function parseRoute(location: Pick<Location, 'hash' | 'pathname'>) {
  const [raw, search] = (
    location.hash ? location.hash.slice(1) : location.pathname.slice(1).replace(/\/$/, '')
  ).split('?')
  const params = new URLSearchParams(search)
  const path = raw || 'home'
  const section = path.split('/')[0]
  const query = section === 'catalog' ? (params.get('q')?.trim() ?? '') : ''
  const number = Number(params.get('page'))
  const page = section === 'catalog' && Number.isSafeInteger(number) && number > 0 ? number : 1
  let item = section === 'catalog' || path === 'home' ? params.get('item') : null
  const [, key, id] = path.split('/')
  if (section === 'apis') {
    try {
      item = key === 'd' ? decodeURIComponent(id ?? '') : 'api:' + key
    } catch {
      item = null
    }
  }
  const order =
    (section === 'dashboard' || section === 'ops') &&
    key === 'orders' &&
    /^[a-z0-9-]{1,96}$/i.test(id ?? '')
      ? id
      : null
  return { path, section, query, page, item, order, site: section === 'sites' ? key : null }
}

export type Route = ReturnType<typeof route>

export function shopLink(path: string, query = '', page = 1, item?: string) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (page > 1) params.set('page', String(page))
  if (item) params.set('item', item)
  return '/#' + path + (params.size ? '?' + params : '')
}

export function orderUrl(id: string, operator = false) {
  return '/#' + (operator ? 'ops' : 'dashboard') + '/orders/' + encodeURIComponent(id)
}

export function siteUrl(key: string) {
  return '/sites/' + encodeURIComponent(key)
}
