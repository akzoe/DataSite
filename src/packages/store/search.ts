import { groupBy, type Market, type Operation } from './client'
import { categories, scraperTabs, scraperTab, type Route } from '../navigation/index'
const pageSize = 12
export function matches(items: Operation[], query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return terms.length ? items.filter((i) => terms.every((term) => i.search.includes(term))) : items
}

export function searchMarket(market: Market, current: Route) {
  const { query } = current
  const mode = scraperTabs.find((t) => t.path === current.path)
  const active = mode
    ? categories[3]
    : (categories.find((c) => c.path === current.path) ?? categories[0])
  const entries = matches(market.items, query)
  const sections = [
    entries,
    entries.filter((i) => !i.product.unavailable),
    ...['search', 'scrapers', 'public'].map((kind) => entries.filter((i) => i.category === kind)),
  ]
  const filtered = sections[3]
  const methods = scraperTabs.map((t) => ({
    ...t,
    items: filtered.filter((i) => scraperTab(i.id) === t),
  }))
  const items = mode
    ? methods.find((m) => m.path === mode.path)!.items
    : sections[categories.indexOf(active)]
  const grouped = groupBy(items, 'site')
  const pages = Math.ceil(grouped.length / pageSize)
  const page = Math.min(current.page, pages || 1)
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
