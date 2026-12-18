// Chinese aliases belong in the search index only. Never rewrite stored catalog entries.
const types: Record<string, string> = {
  products: '商品',
  'complete products': '完整商品信息',
  'category products': '分类商品',
  product: '商品',
  'products unified schema': '商品（统一格式）',
  'products global dataset': '全球商品',
  'products search': '商品搜索',
  'product search': '商品搜索',
  'products search us': '美国商品搜索',
  'products search (gmv)': '商品搜索（GMV）',
  'products zipcodes': '按邮编查询商品',
  'products - global': '全球商品',
  'products fr': '法国商品',
  'products jp': '日本商品',
  'products tw': '台湾商品',
  'sellers info': '卖家信息',
  'product reviews': '商品评论',
  'product details': '商品详情',
  'product information': '商品信息',
  'products details': '商品详情',
  'products information': '商品信息',
  'company reviews': '公司评价',
  'company details': '公司详情',
  'company profile': '公司资料',
  'business details': '企业详情',
  'hotel details': '酒店详情',
  'property details': '房源详情',
  'properties details': '房源详情',
  'profile details': '个人资料',
  'profile information': '个人资料',
  'search results': '搜索结果',
  'search page': '搜索页',
  details: '详情',
  detail: '详情',
  information: '信息',
  info: '信息',
  reviews: '评论',
  search: '搜索',
  'shopping search': '购物搜索',
  shopping: '购物',
  'hotel reviews': '酒店评价',
  'hotel listings': '酒店列表',
  'hotel listings with pricing': '酒店列表及价格',
  'listings search': '房源搜索',
  'properties listings': '房源列表',
  'properties listings with pricing': '房源列表及价格',
  'properties information': '房源信息',
  'full properties information': '房源详情',
  'properties listing information': '房源详情',
  'properties listing': '房源列表',
  'properties search page': '房源搜索',
  'real estate properties': '房产',
  'price history': '历史价格',
  'cars listings': '汽车列表',
  'cars & trucks listings': '轿车与卡车列表',
  'marketplace ads': '分类广告',
  '3d models': '三维模型',
  images: '图片',
  'street view images': '街景图片',
  'maps images': '地图图片',
  'maps full information': '地图详情',
  'maps reviews': '地图评论',
  maps: '地图',
  'ai mode search': 'AI 模式搜索',
  'serp - 100 results': '搜索前 100 条结果',
  'companies information': '公司信息',
  'companies info': '公司信息',
  'company information': '公司信息',
  'companies overview information': '公司概况',
  'companies reviews': '公司评价',
  'business information': '企业信息',
  'business reviews': '商家评价',
  'businesses reviews': '商家评价',
  'businesses overview': '商家概况',
  'job listings information': '招聘信息',
  'people profiles': '个人资料',
  'people search': '人员搜索',
  'videos posts': '视频动态',
  posts: '帖子',
  profiles: '个人主页',
  profile: '个人主页',
  comments: '评论',
  'pages and profiles': '公共主页与个人主页',
  'pages posts by profile url': '按主页网址查帖子',
  'posts by group url': '按群组网址查帖子',
  'posts by post url': '按帖子网址查帖子',
  'reels by profile url': '按主页网址查短视频',
  reels: '短视频',
  events: '活动',
  marketplace: '交易市场',
  'posts by profile fast api': '按主页快速查帖子',
  'posts by search url fast api': '按搜索网址快速查帖子',
  'posts by url fast api': '按网址快速查帖子',
  'ad library': '广告库',
  'streams dataset': '直播',
  "players' stats": '球员统计',
  channels: '频道',
  articles: '文章',
  books: '图书',
  media: '影视资料',
  repository: '代码仓库',
  hotels: '酒店',
  'hotels (mobile-app)': '酒店（移动端）',
  flights: '航班',
  'social network': '社交网络',
  global: '全球版',
  shop: '店铺',
}
const special: Record<string, string> = {
  'Apple App Store': 'Apple App Store 应用',
  'Google Play Store': 'Google Play 应用',
  eBay: 'eBay 商品',
  npmjs: 'npm 软件包',
  pypi: 'PyPI 软件包',
  'World population': '世界人口',
  'World zipcodes': '全球邮编',
  'US lawyers directory': '美国律师名录',
  'https://www.bing.com/copilotsearch': 'Bing Copilot 搜索',
  'Fetch API (formerly Crawl API)': '网页读取接口',
}
export function searchAlias(raw: string) {
  const name = raw.trim().replace(/\s+/g, ' ').replace('X (formerly Twitter)', 'X（原 Twitter）')
  if (Object.hasOwn(special, name)) return special[name]
  if (Object.hasOwn(types, name.toLowerCase())) return types[name.toLowerCase()]
  for (const sep of name.matchAll(/\s+/g)) {
    const type = name.slice(sep.index + 1).toLowerCase()
    if (Object.hasOwn(types, type))
      return name.slice(0, sep.index).replace(/\s*[-–]$/, '') + ' ' + types[type]
  }
  return name
}

const publicTitles: Record<string, string> = {
  全球地震快报: 'Global earthquakes',
  全球人口统计: 'World population',
  世界人口统计: 'World population',
  美国气象预警统计: 'US weather alert counts',
  'https://www.bing.com/copilotsearch': 'Bing Copilot Search',
  'Github repository': 'GitHub repository',
  npmjs: 'npm packages',
  pypi: 'PyPI packages',
}
export function dataTitle(title: string) {
  return Object.hasOwn(publicTitles, title) ? publicTitles[title] : title
}

const publicDescriptions: Record<string, string> = {
  '查询过去 24 小时全球 4.5 级及以上地震的震级、时间、震中坐标和深度。':
    'Get the magnitude, time, coordinates, and depth of earthquakes of magnitude 4.5 or higher worldwide in the past 24 hours.',
  '获取世界银行最近五个统计年度的全球总人口，包含年份、数值和指标说明。':
    'Get annual world population totals for the five most recent years reported by the World Bank, with the year and indicator details.',
  '获取全球总人口的年度记录，包含统计年份、数值及指标说明。':
    'Get annual world population totals with the year and indicator details.',
  '按州、区域和海域查看美国当前生效的气象预警数量，适合统计分析。':
    'View active US weather alert counts by state, region, and marine area for statistical analysis.',
}
export function dataDescription(text: string) {
  return Object.hasOwn(publicDescriptions, text) ? publicDescriptions[text] : text
}
