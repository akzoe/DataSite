import { api, type Catalog, type DirectoryItem, type Product, type Profile, type Status } from './api'
import { directoryOffer } from '../../shared/billing'
import { describeItem } from '../../shared/sponsorship'

export type Actions = {
  quota: Status['sponsorship']
  profile: Profile | null
  start: () => void
  refresh: () => Promise<void>
}
export const pilots = [
  'google',
  'scrape:gd_l7q7dkf244hwjntr0:collect_by_url:amazon.com',
  'scrape:gd_lyrexgxc24b3d4imjt:collect_by_url:github.com',
]
const brands: Record<string, string> = {
  'amazon.com': 'Amazon',
  'github.com': 'GitHub',
  'google.com': 'Google 网站',
  'linkedin.com': 'LinkedIn',
  'youtube.com': 'YouTube',
  'tiktok.com': 'TikTok',
  'facebook.com': 'Facebook',
  'instagram.com': 'Instagram',
  'reddit.com': 'Reddit',
  'x.com': 'X',
  'ebay.com': 'eBay',
  'walmart.com': 'Walmart',
  'apple.com': 'Apple',
  'npmjs.com': 'npm',
  'pypi.org': 'PyPI',
  'airbnb.com': 'Airbnb',
  'booking.com': 'Booking.com',
  google: 'Google 搜索',
  business: '商业搜索',
  bing: 'Bing 搜索',
  baidu: '百度搜索',
  duckduckgo: 'DuckDuckGo',
  naver: 'Naver',
  yahoo: 'Yahoo',
  yandex: 'Yandex',
}
const synonyms: Record<string, string> = {
  'amazon.com': '亚马逊',
  'google.com': '谷歌',
  google: '谷歌 搜索引擎',
  'linkedin.com': '领英',
  'youtube.com': '油管',
  'github.com': '代码 仓库 文件',
  'x.com': 'twitter 推特',
  'facebook.com': '脸书',
}
const labels: Record<string, string> = {
  gd_le8e811kzy4ggddlq: '商品评论',
  gd_l7q7dkf244hwjntr0: '商品详情',
  gd_lwhideng15g8jg63s7: '全球商品',
  gd_lwdb4vjm1ehb499uxs: '商品搜索',
  gd_lhotzucw1etoe5iw1k: '卖家信息',
  gd_lyrexgxc24b3d4imjt: '仓库与文件',
}
const methods: Record<string, string> = {
  sitemap: '站点地图',
  sietmap: '站点地图',
  category_url: '分类页网址',
  cateogry_url: '分类页网址',
  category: '分类',
  cateogry: '分类',
  country: '国家或地区',
  url: '列表网址',
  search_input: '搜索条件',
  location: '地点',
  search_url: '搜索页网址',
  best_sellers_url: '畅销榜',
  keyword: '关键词',
  upc: 'UPC',
  brand: '品牌',
  keywords: '关键词',
  seller: '卖家',
  profile_url: '主页网址',
  shop_url: '店铺网址',
  venue: '场地',
  sku: 'SKU',
  input_filter: '筛选条件',
  input_filters: '筛选条件',
  filter_url: '筛选页网址',
  search: '搜索条件',
  cid: '地点 CID',
  place_id: '地点 ID',
  site: '站点',
  category_url_and_keyword: '分类与关键词',
  company_list: '公司列表',
  industry_and_state: '行业与地区',
  user_name: '用户名',
  url_all_reels: '短视频列表',
  company_url: '公司网址',
  listing_type: '房源类型',
  author_url: '作者主页',
  subreddit_url: '社区网址',
  profile: '个人主页',
  shop: '店铺',
  seller_url: '卖家网址',
  keyword_and_license: '关键词与许可',
  brand_url: '品牌网址',
  bounding_box: '地理范围',
  search_filters: '搜索筛选条件',
  explore: '探索',
  hashtag: '话题标签',
  podcast_url: '播客网址',
  domain: '域名',
}
const engines = new Set([
  'google',
  'images',
  'shopping',
  'news',
  'videos',
  'local',
  'maps',
  'reviews',
  'trends',
  'async',
])
const toolTitles: Record<string, string> = {
  google: 'Google 网页搜索',
  async: 'Google 异步搜索',
  company: '公司搜索',
  people: '人员搜索',
}
const searchTerms = [
  [/product|sku|shopping/i, '商品 产品 电商'],
  [/review|comment/i, '评论 评价'],
  [/search|serp/i, '搜索'],
  [/hotel|properties/i, '酒店 房源'],
  [/seller|store|shop\b/i, '店铺 卖家'],
  [/compan|business/i, '公司 企业'],
  [/profile|people/i, '资料 人物'],
  [/post|reel/i, '帖子 动态'],
  [/video/i, '视频'],
  [/job/i, '招聘 职位'],
  [/news/i, '新闻'],
  [/flight/i, '航班'],
  [/image/i, '图片'],
  [/maps/i, '地图 地点'],
] as const
export type Operation = {
  offers: Product[]
  product: Product
  id: string
  site: string
  brand: string
  object: string
  source: string
  method: string
  title: string
  description: string
  search: string
  category: 'scrapers' | 'search' | 'public'
  href: string
}

function describe(product: Product): Operation {
  const id = product.directoryId ?? ''
  const [, code, mode, domain] = id.split(':')
  const site =
    domain ?? (engines.has(id) ? 'google' : ['company', 'people'].includes(id) ? 'business' : id)
  const brand = brands[site] ?? site
  const raw = product.title.split(' · ')[0].trim()
  const object = labels[code] ?? raw.replace(/\bglobal dataset\b/i, 'Global')
  const key = mode?.replace('discover_by_', '')
  let method = mode === 'collect_by_url' ? '按网址' : (methods[key] ?? raw)
  if (['npmjs.com', 'pypi.org'].includes(domain) && mode === 'collect_by_url') method = '包名'
  if (code === 'gd_lyrexgxc24b3d4imjt')
    method = mode === 'collect_by_url' ? '文件网址' : key === 'url' ? '仓库网址' : '搜索页网址'
  if (code === 'gd_lwdb4vjm1ehb499uxs') method = '关键词与站点'
  const label = labels[code] ? brand + ' ' + object : object
  const title = domain
    ? label + ' · ' + method
    : product.slug.startsWith('try-') || !product.slug
      ? (toolTitles[id] ?? product.title)
      : product.title
  let description = product.description
  if (domain)
    description = '按' + method.replace(/^按/, '') + '查询 ' + domain + '，成功时返回一条结构化记录。'
  if (id === pilots[0]) description = '输入关键词，获取网页标题、链接和搜索排名。'
  if (id === pilots[1]) description = '输入 Amazon 商品网址，查询商品编号、价格和币种。'
  if (id === pilots[2]) description = '输入 GitHub 文件页网址，读取代码语言、行数和文件大小。'
  if (id === 'images') description = '输入关键词，查询相关图片及来源页面。'
  if (id === 'shopping') description = '按关键词查询 Google 购物结果。'
  if (id === 'maps') description = '输入店名或地点，查询地图搜索结果。'
  if (id === 'news') description = '输入主题词，查询相关新闻。'
  if (id === 'videos') description = '输入关键词，查找视频搜索结果。'
  if (id === 'local') description = '输入店铺或服务名称和地区，查找当地商家。'
  if (['baidu', 'naver', 'yahoo', 'yandex', 'duckduckgo'].includes(id))
    description = '输入关键词，读取搜索结果页的 HTML。'
  if (id === 'async') description = '输入关键词，DataSite 会等待搜索任务完成并返回结果。'
  if (id === 'company' || id === 'people')
    description = '用自然语言描述筛选条件，匹配一条' + (id === 'company' ? '公司' : '人员') + '记录。'
  const words = searchTerms.filter(([re]) => re.test(product.title)).map(([, term]) => term)
  const search = [
    brand,
    site,
    synonyms[site],
    object,
    title,
    method,
    product.title,
    description,
    product.source,
    product.slug,
    '/v1/' + product.slug,
    id,
    ...words,
  ]
    .join(' ')
    .toLowerCase()
  return {
    product,
    offers: [product],
    id,
    site,
    brand,
    object,
    source: code ?? id,
    method,
    title,
    description,
    search,
    category: domain ? 'scrapers' : id ? 'search' : 'public',
    href: product.slug ? '/apis/' + product.slug : '/apis/d/' + encodeURIComponent(id),
  }
}

export type Group = { key: string; name: string; items: Operation[] }
export function groupBy(items: Operation[], field: 'site' | 'source') {
  const grouped = new Map<string, Group>()
  for (const op of items) {
    const key = op[field] || op.href
    let group = grouped.get(key)
    if (!group) {
      group = { key, name: field === 'site' ? op.brand : op.object, items: [] }
      grouped.set(key, group)
    }
    group.items.push(op)
  }
  return [...grouped.values()]
}

export function marketplace(products: Product[]) {
  // A target operation can have trial and paid URLs. Each URL keeps its own terms.
  const variants = products.map(describe)
  const groups = new Map<string, Operation[]>()
  for (const op of variants) {
    const id = op.id && op.id !== 'web' ? op.id : op.href
    const group = groups.get(id) ?? []
    group.push(op)
    groups.set(id, group)
  }
  const items = [...groups.values()].map((group) => {
    group.sort(
      (a, b) =>
        Number(!!a.product.unavailable) - Number(!!b.product.unavailable) ||
        Number(a.product.currency !== 'TST') - Number(b.product.currency !== 'TST'),
    )
    if (group.length > 1) {
      const offers = group.map((op) => op.product)
      const search = group.map((op) => op.search).join(' ')
      for (const op of group) {
        op.offers = offers
        op.search = search
      }
    }
    return group[0]
  })
  const sites = new Map(
    groupBy(
      items.filter((i) => i.site),
      'site',
    ).map((s) => [s.key, s]),
  )
  const lookup = new Map<string, Operation>()
  for (const op of variants) {
    if (op.product.slug) lookup.set('api:' + op.product.slug, op)
  }
  for (const op of items) if (op.id) lookup.set(op.id, op)
  const quick = pilots.map((id) => lookup.get(id)).filter((x): x is Operation => !!x)
  return { items, sites, lookup, quick }
}
export type Market = ReturnType<typeof marketplace>

let directory: Promise<DirectoryItem[]> | undefined
export async function loadMarket() {
  const [catalog, entries] = await Promise.all([
    api<Catalog>('/api/storefront'),
    (directory ??= api<DirectoryItem[]>('/directory.json').catch((e) => {
      directory = undefined
      throw e
    })),
  ])
  const offers = new Map(catalog.trials.map((p) => [p.directoryId, p]))
  const live = new Set(catalog.products.map((p) => p.directoryId))
  const products: Product[] = [...catalog.products]
  for (const { id, name, parameter } of entries) {
    const trial = offers.get(id)
    if (!trial && (catalog.release || live.has(id))) continue
    const meta = describeItem(id, name, parameter)
    products.push({
      ...meta,
      contract: trial?.contract,
      slug: trial?.slug ?? '',
      directoryId: id,
      price: trial?.price ?? directoryOffer.price,
      currency: trial ? 'TST' : directoryOffer.currency,
      parameter,
      field: 'result',
      attribution: meta.source,
      unavailable: !trial?.enabled,
    })
  }
  return { catalog, market: marketplace(products) }
}

export function quotaInfo({ quota, profile }: Pick<Actions, 'profile' | 'quota'>) {
  const shared = Math.max(0, quota.total - quota.used)
  const personal = Math.max(0, quota.perAccount - (profile?.sponsoredUsed ?? 0))
  const remaining = Math.min(shared, personal)
  const exhausted = shared === 0 ? '全站试用次数已用完' : personal === 0 ? '本账号试用次数已用完' : ''
  const summary =
    exhausted ||
    (profile
      ? '剩余 ' + remaining + ' 次'
      : shared < quota.perAccount
        ? '全站仅余 ' + shared + ' 次'
        : '每账号累计 ' + quota.perAccount + ' 次')
  return { shared, personal, remaining, exhausted, summary }
}
export function siteUrl(key: string) {
  return '/sites/' + encodeURIComponent(key)
}
export function sponsored(p: Product) {
  return p.currency === 'TST' && !!p.directoryId
}
