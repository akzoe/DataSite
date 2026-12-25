import { groupBy, type Market, type Operation } from './client'
import { categories, scraperTabs, scraperTab, type Route } from '../navigation/index'
const pageSize = 12
export function matches(items: Operation[], query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return terms.length ? items.filter((i) => terms.every((term) => i.search.includes(term))) : items
}

export function searchMarket(market: Market, current: Route) {
  return prepareMarketSearch(market, current.path, current.query)(current.page)
}

export function prepareMarketSearch(market: Market, path: string, query: string) {
  const mode = scraperTabs.find((t) => t.path === path)
  const active = mode ? categories[3] : (categories.find((c) => c.path === path) ?? categories[0])
  const entries = matches(market.items, query)
  const sections = [
    entries,
    entries.filter((i) => !i.product.unavailable),
    ...['search', 'scrapers', 'public'].map((kind) => entries.filter((i) => i.category === kind)),
  ]
  const filtered = sections[3]
  const methods = scraperTabs.map((t) => ({ ...t, items: [] as Operation[] }))
  for (const item of filtered) methods[scraperTabs.indexOf(scraperTab(item.id))].items.push(item)
  const items = mode ? methods[scraperTabs.indexOf(mode)].items : sections[categories.indexOf(active)]
  const grouped = groupBy(items, 'site')
  const pages = Math.ceil(grouped.length / pageSize)
  return (requestedPage: number) => {
    const page = Math.min(requestedPage, pages || 1)
    return {
      mode,
      active,
      entries,
      sections,
      methods,
      items,
      filtered,
      total: grouped.length,
      pages,
      page,
      visible: grouped.slice((page - 1) * pageSize, page * pageSize),
    }
  }
}
