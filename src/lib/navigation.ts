export const categories = [
  { path: 'catalog', label: '全部商品' },
  { path: 'catalog/available', label: '可调用 API' },
  { path: 'catalog/search', label: '搜索与网页' },
  { path: 'catalog/scrapers', label: '采集器' },
  { path: 'catalog/datasets', label: '数据集' },
] as const

export const accountTabs = [
  { path: 'dashboard', label: '调用记录' },
  { path: 'dashboard/ledger', label: '账本流水' },
  { path: 'dashboard/payments', label: '充值申请' },
]
export const operatorTabs = [
  { path: 'ops', label: '充值审核' },
  { path: 'ops/products', label: '数据源与商品' },
  { path: 'ops/reconcile', label: '运营对账' },
  { path: 'ops/settings', label: '收款设置' },
  { path: 'ops/inbox', label: '联系留言' },
]

export function route(hash = location.hash) {
  const [raw, search] = hash.slice(1).split('?')
  const params = new URLSearchParams(search)
  const path = raw || 'home'
  const section = path.split('/')[0]
  const query = section === 'catalog' ? (params.get('q')?.trim() ?? '') : ''
  const number = Number(params.get('page'))
  const page = section === 'catalog' && Number.isSafeInteger(number) && number > 0 ? number : 1
  const item = section === 'catalog' || path === 'home' ? params.get('item') : null
  return { path, section, query, page, item }
}

export type Route = ReturnType<typeof route>

export function shopLink(path: string, query = '', page = 1, item?: string) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (page > 1) params.set('page', String(page))
  if (item) params.set('item', item)
  return '#' + path + (params.size ? '?' + params : '')
}
