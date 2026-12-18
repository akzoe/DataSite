import { type Route, siteUrl } from './index'
type Context = {
  operation?: { title: string; description: string; href: string }
  site?: { name: string; key: string; items: readonly unknown[] }
  info?: { title: string; summary: string; href: string }
  category?: { label: string }
  tab?: { label: string }
}
export function pageInfo(
  current: Route,
  initialDescription: string,
  { operation, site, info, category, tab }: Context,
) {
  const page = current.section
  const title =
    operation?.title ??
    (site ? site.name + ' APIs' : undefined) ??
    info?.title ??
    category?.label ??
    (tab && (page === 'ops' ? '运营管理' : 'Dashboard')) ??
    (current.path === 'pricing'
      ? 'Pricing and plans'
      : current.path === 'docs'
        ? 'Developer docs'
        : current.path === 'home'
          ? ''
          : undefined)
  const orderTitle = page === 'ops' ? '订单详情' : 'Order details'
  const heading = title
    ? [current.order ? orderTitle : tab?.label, title, 'DataSite'].filter(Boolean).join(' · ')
    : page === 'ops'
      ? 'DataSite · 数据商城'
      : 'DataSite · API Marketplace'
  const description =
    info?.summary ??
    operation?.description ??
    (site
      ? `Explore ${site.items.length} ${site.name} ${site.items.length === 1 ? 'API' : 'APIs'}. Review parameters, responses, and code examples.`
      : initialDescription)
  const href = info?.href ?? operation?.href ?? (site ? siteUrl(site.key) : null)
  return { title, heading, description, href }
}
