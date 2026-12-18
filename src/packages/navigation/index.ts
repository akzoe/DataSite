import { parseOperation } from '../operation/index.ts'
export const categories = [
  { path: 'catalog', label: '全部商品' },
  { path: 'catalog/available', label: '可调用 API' },
  { path: 'catalog/search', label: '搜索与网页' },
  { path: 'catalog/scrapers', label: '采集器' },
  { path: 'catalog/public', label: '公开数据' },
] as const

export const scraperTabs = [
  { path: 'catalog/scrapers/url', label: '按网址' },
  { path: 'catalog/scrapers/sitemap', label: '站点地图' },
  { path: 'catalog/scrapers/category', label: '按分类' },
  { path: 'catalog/scrapers/keyword', label: '关键词搜索' },
  { path: 'catalog/scrapers/shop', label: '商品与店铺' },
  { path: 'catalog/scrapers/other', label: '其他条件' },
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
  { path: 'dashboard', label: '调用记录' },
  { path: 'dashboard/usage', label: '用量与账单' },
  { path: 'dashboard/ledger', label: '账本流水' },
  { path: 'dashboard/account', label: '账号与安全' },
  { path: 'dashboard/payments', label: '充值申请' },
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
