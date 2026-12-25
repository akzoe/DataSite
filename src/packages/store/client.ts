import { dataDescription, dataTitle, searchAlias } from './titles'
import { parseOperation } from '../operation/index.ts'
import { type Product, type Status } from '../store/models'
import { type SessionProfile } from '../profile/model'

export type Actions = {
  quota: Status['sponsorship']
  profile: SessionProfile | null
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
  'google.com': 'Google websites',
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
  google: 'Google Search',
  business: 'Business search',
  bing: 'Bing Search',
  baidu: 'Baidu Search',
  duckduckgo: 'DuckDuckGo',
  naver: 'Naver',
  yahoo: 'Yahoo',
  yandex: 'Yandex',
}
const synonyms: Record<string, string> = {
  'amazon.com': '亚马逊',
  'walmart.com': '沃尔玛',
  'google.com': '谷歌',
  google: '谷歌 搜索引擎',
  'linkedin.com': '领英',
  'youtube.com': '油管',
  'github.com': '代码 仓库 文件',
  'x.com': 'twitter 推特',
  'facebook.com': '脸书',
}
const labels: Record<string, string> = {
  gd_le8e811kzy4ggddlq: 'Product reviews',
  gd_l7q7dkf244hwjntr0: 'Product details',
  gd_lwhideng15g8jg63s7: 'Global products',
  gd_lwdb4vjm1ehb499uxs: 'Product search',
  gd_lhotzucw1etoe5iw1k: 'Seller information',
  gd_lyrexgxc24b3d4imjt: 'Repositories and files',
}
const methods: Record<string, string> = {
  sitemap: 'Sitemap',
  sietmap: 'Sitemap',
  category_url: 'Category URL',
  cateogry_url: 'Category URL',
  category: 'Category',
  cateogry: 'Category',
  country: 'Country or region',
  url: 'Listing URL',
  search_input: 'Search criteria',
  location: 'Location',
  search_url: 'Search URL',
  best_sellers_url: 'Best sellers',
  keyword: 'Keyword',
  upc: 'UPC',
  brand: 'Brand',
  keywords: 'Keyword',
  seller: 'Seller',
  profile_url: 'Profile URL',
  shop_url: 'Store URL',
  venue: 'Venue',
  sku: 'SKU',
  input_filter: 'Filters',
  input_filters: 'Filters',
  filter_url: 'Filter URL',
  search: 'Search criteria',
  cid: 'Place CID',
  place_id: 'Place ID',
  site: 'Site',
  category_url_and_keyword: 'Category and keyword',
  company_list: 'Company list',
  industry_and_state: 'Industry and state',
  user_name: 'Username',
  url_all_reels: 'Reels list',
  company_url: 'Company URL',
  listing_type: 'Listing type',
  author_url: 'Author URL',
  subreddit_url: 'Subreddit URL',
  profile: 'Profile',
  shop: 'Store',
  seller_url: 'Seller URL',
  keyword_and_license: 'Keyword and license',
  brand_url: 'Brand URL',
  bounding_box: 'Bounding box',
  search_filters: 'Search filters',
  explore: 'Explore',
  hashtag: 'Hashtag',
  podcast_url: 'Podcast URL',
  domain: 'Domain',
}
export function customerTitle({ title }: { title: string; sponsored?: number }) {
  const [raw, action, key] = title.split(' · ')
  if (action === '按网址采集') return dataTitle(raw) + ' · By URL'
  if (action === '按条件发现' && key)
    return dataTitle(raw) + ' · ' + (methods[key.replaceAll(' ', '_')] ?? 'By filter')
  if (Object.hasOwn(toolOrders, title)) return toolOrders[title]
  return dataTitle(title)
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
  google: 'Google Web Search',
  async: 'Google Async Search',
  images: 'Google Images',
  shopping: 'Google Shopping',
  news: 'Google News',
  videos: 'Google Videos',
  maps: 'Google Maps',
  local: 'Google Local',
  reviews: 'Google Reviews',
  trends: 'Google Trends',
  bing: 'Bing Web Search',
  yahoo: 'Yahoo Web Search',
  duckduckgo: 'DuckDuckGo Web Search',
  yandex: 'Yandex Web Search',
  baidu: 'Baidu Web Search',
  naver: 'Naver Web Search',
  company: 'Company Search',
  people: 'People Search',
}
const toolOrders: Record<string, string> = {
  'Google · JSON': toolTitles.google,
  'Google · 异步搜索': toolTitles.async,
  'Google 图片 · JSON': toolTitles.images,
  'Google 购物 · JSON': toolTitles.shopping,
  'Google 新闻 · JSON': toolTitles.news,
  'Google 视频 · JSON': toolTitles.videos,
  'Google 地图 · JSON': toolTitles.maps,
  'Google 本地 · JSON': toolTitles.local,
  'Google 评论 · JSON': toolTitles.reviews,
  'Google 趋势 · JSON': toolTitles.trends,
  '商业搜索 · 公司（Beta）': toolTitles.company,
  '商业搜索 · 人员（Beta）': toolTitles.people,
  'Bing · JSON': toolTitles.bing,
  'Yahoo · HTML': toolTitles.yahoo,
  'DuckDuckGo · HTML': toolTitles.duckduckgo,
  'Yandex · HTML': toolTitles.yandex,
  '百度 · HTML': toolTitles.baidu,
  'Naver · HTML': toolTitles.naver,
}
export function customerSource(source: string) {
  if (source === 'DataSite · 搜索与网页') return 'DataSite · Search and web'
  if (source === 'DataSite · 采集器') return 'DataSite · Scrapers'
  return source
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
  [/sitemap/i, '站点地图'],
  [/keyword/i, '关键词'],
  [/category/i, '分类'],
  [/by url/i, '按网址'],
  [/seller information/i, '卖家信息'],
  [/repositories and files/i, '仓库与文件'],
  [/best sellers/i, '畅销榜'],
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
  const { code, mode, domain } = parseOperation(id)
  const site =
    domain ?? (engines.has(id) ? 'google' : ['company', 'people'].includes(id) ? 'business' : id)
  const brand = brands[site] ?? site
  const raw = product.title.split(' · ')[0].trim()
  const object = labels[code] ?? (domain ? dataTitle(raw) : (toolTitles[id] ?? dataTitle(raw)))
  const key = mode?.replace('discover_by_', '')
  let method = mode === 'collect_by_url' ? 'By URL' : (methods[key] ?? object)
  if (['npmjs.com', 'pypi.org'].includes(domain) && mode === 'collect_by_url') method = 'Package name'
  if (code === 'gd_lyrexgxc24b3d4imjt')
    method = mode === 'collect_by_url' ? 'File URL' : key === 'url' ? 'Repository URL' : 'Search URL'
  if (code === 'gd_lwdb4vjm1ehb499uxs') method = 'Keyword and site'
  const label = labels[code] ? brand + ' ' + object : object
  const title = domain
    ? label + ' · ' + method
    : product.slug.startsWith('try-') || !product.slug
      ? (toolTitles[id] ?? dataTitle(product.title))
      : customerTitle(product)
  let description = dataDescription(product.description)
  if (domain)
    description =
      method === 'By URL'
        ? `Enter a URL from ${domain} to get one structured record.`
        : `Use the “${method}” option to get one structured record from ${domain}.`
  if (id === pilots[0] || id === 'bing')
    description = 'Enter keywords to get page titles, links, and search rankings.'
  if (id === pilots[1])
    description = 'Enter an Amazon product URL to get the product ID, price, and currency.'
  if (id === pilots[2])
    description = 'Enter a GitHub file URL to get the programming language, line count, and file size.'
  if (id === 'images') description = 'Find images and their source pages by keyword.'
  if (id === 'shopping') description = 'Search Google Shopping by keyword.'
  if (id === 'maps') description = 'Find businesses and places on Google Maps.'
  if (id === 'news') description = 'Find news articles by topic.'
  if (id === 'videos') description = 'Search for videos by keyword.'
  if (id === 'local')
    description = 'Enter a business or service and a location to find local businesses.'
  if (id === 'trends')
    description = 'Enter a two-letter region code in uppercase to see trending searches.'
  if (id === 'reviews') description = 'Enter a Google place identifier (fid) to retrieve reviews.'
  if (['baidu', 'naver', 'yahoo', 'yandex', 'duckduckgo'].includes(id))
    description = 'Enter keywords to retrieve the HTML of the search results page.'
  if (id === 'async')
    description = 'Enter keywords. DataSite waits for the search to finish and returns the results.'
  if (id === 'company' || id === 'people')
    description = `Describe your search criteria in plain language to find one matching ${id === 'company' ? 'company' : 'person'}. Requires beta access.`
  const alias = searchAlias(label)
  const words = searchTerms.filter(([re]) => re.test(title)).map(([, term]) => term)
  const search = [
    brand,
    site,
    synonyms[site],
    alias,
    synonyms[site] && synonyms[site].split(' ')[0] + alias.replace(brand, '').trim(),
    object,
    title,
    method,
    product.title,
    product.description,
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
  return {
    items,
    quick,
    offersForSite: (key: string) => sites.get(key),
    resolveOffer: (key: string) => lookup.get(key),
    directMatch: (q: string) => lookup.get(q) ?? lookup.get('api:' + q.replace(/^\/v1\//, '')),
  }
}
export type Market = ReturnType<typeof marketplace>
