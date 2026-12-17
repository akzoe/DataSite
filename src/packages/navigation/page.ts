import type { Route } from './index'
import { siteUrl } from '../store/client'
type Context = {
  operation?: { title: string; description: string; href: string }
  site?: { name: string; key: string; items: readonly unknown[] }
  info?: { title: string; name: string }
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
    (site ? site.name + ' API' : undefined) ??
    info?.title ??
    category?.label ??
    (tab && (page === 'ops' ? '运营管理' : '控制台')) ??
    (current.path === 'pricing'
      ? '价格与套餐'
      : current.path === 'docs'
        ? '开发文档'
        : current.path === 'home'
          ? ''
          : undefined)
  const heading = title
    ? [current.order ? '订单详情' : tab?.label, title, info?.name, 'DataSite']
        .filter(Boolean)
        .join(' · ')
    : 'DataSite · 数据商城'
  const description =
    operation?.description ??
    (site
      ? site.name + ' 的 ' + site.items.length + ' 个 API。选择数据类型，查看参数、响应和调用示例。'
      : initialDescription)
  const href = operation?.href ?? (site ? siteUrl(site.key) : null)
  return { title, heading, description, href }
}
