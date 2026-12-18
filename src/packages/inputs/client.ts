import { formValues, type Issue } from './lib/values'
import { useEffect, useState } from 'react'
import { describe, api } from '../http/client'
import { scraperFields, type InputField } from './index'
import { type Operation, pilots } from '../store/client'
import { messages } from '../presentation/messages'
import fieldUrl from '../../lib/output-fields.json?url'

export type Values = Record<string, string>
export type Fields = [string, string][]
type Reference = { groups: Fields[]; routes: Record<string, [number, Record<string, unknown>]> }
let cache: Promise<Reference> | undefined
function reference() {
  return (cache ??= api<Reference>(fieldUrl).catch((e) => {
    cache = undefined
    throw e
  }))
}

const github = 'https://github.com/facebook/react/blob/main/README.md'
const productUrl = 'https://www.amazon.com/dp/B0FQFB8FMG'
// Projections from the validation account, 2026-12-17 UTC. No raw customer payloads or receipt identifiers.
const samples: Record<string, { input: Record<string, string>; data: unknown }> = {
  [pilots[0]]: {
    input: { value: 'USGS earthquakes' },
    data: {
      result: {
        organic: [
          { title: 'Latest Earthquakes', link: 'https://earthquake.usgs.gov/earthquakes/map/', rank: 1 },
        ],
      },
    },
  },
  [pilots[1]]: {
    input: { url: productUrl },
    data: { result: [{ asin: 'B0FQFB8FMG', final_price: 149, currency: 'USD' }] },
  },
  [pilots[2]]: {
    input: { url: github },
    data: { result: [{ code_language: 'Markdown', num_lines: 78, size: '5.17 KB' }] },
  },
}
const examples: Record<string, string> = {
  trends: 'HK',
  reviews: '0x808fba02425dad8f:0x6c296c66619367e0',
  maps: '香港艺术馆',
  company: '伦敦的咖啡烘焙商',
  people: '香港的软件工程师',
}
const tools: Record<string, string> = {
  geo: '地区代码',
  fid: '地点标识 fid',
  q: '搜索关键词',
  query: '查询条件',
}
export const kinds: Record<string, string> = {
  url: 'HTTPS 网址',
  text: '文本',
  string: '文本',
  number: '数字',
  boolean: '布尔值',
  date: '日期',
  country: '国家或地区',
  price: '金额',
  object: '对象',
  array: '数组',
  image: '图片',
  input: '原始输入',
  warning: '警告',
  warning_code: '警告代码',
  error: '错误',
  html2markdown: 'HTML 转 Markdown',
  html2text: 'HTML 转纯文本',
  html2html: 'HTML 格式',
  html2ldjson: 'JSON-LD 结构化数据',
}
const names: Record<string, string> = {
  url: '目标网址',
  repo_url: '仓库网址',
  category_url: '分类页网址',
  search_url: '搜索页网址',
  sku: '商品 SKU',
  upc: '商品 UPC',
  keyword: '关键词',
  keywords: '关键词',
  url_pattern: '商品链接匹配规则',
  'URL pattern': '商品链接匹配规则',
  language: '语言',
  asin: '商品 ASIN',
  origin_url: '来源网址',
  zipcode: '邮政编码',
  zip_code: '邮政编码',
  all_variations: '包含所有规格',
  all_variation: '包含所有规格',
  country: '国家或地区',
  domain: '站点域名',
  pages_to_search: '搜索页数',
  location: '地点',
  collect_child_categories: '包括子分类',
  sort_by: '排序方式',
  package_name: '包名',
  start_date: '开始日期',
  end_date: '结束日期',
  check_in: '入住日期',
  check_out: '退房日期',
  max_reviews: '评论数量上限',
  variation_specific: '只看选定规格',
  reviews_to_not_include: '排除的评论',
  page: '页码',
  user_name: '用户名',
  city: '城市',
  profile_url: '主页网址',
  keyword_search: '搜索关键词',
  adults: '成人数',
  children: '儿童数',
  rooms: '房间数',
  prompt: '提示词',
  category: '分类',
  currency: '币种',
  place_id: '地点 ID',
  date: '日期',
  search_term: '搜索词',
  website_url: '网站网址',
  sort_filter: '排序规则',
  index: '索引',
  country_code: '国家代码',
  first_listing_only: '仅首条结果',
  num_of_adults: '成人数',
  num_of_children: '儿童数',
  num_of_infants: '婴儿数',
  num_of_pets: '宠物数',
  bought_past_month: '过去一个月购买量',
  get_sponsored: '采集赞助内容',
  bought_past_month_only: '仅采集过去一个月购买量',
  days_back: '回溯天数',
  num_of_posts: '帖子数量',
  property_type: '房产类型',
  discovery_input: '发现条件',
  collect_reposts: '采集转发内容',
  require_sources: '要求提供来源',
  additional_prompt: '补充提示词',
  web_search: '联网搜索',
  geolocation: '地理位置',
  premium: '高级选项',
  pages_load: '加载页数',
  get_all_replies: '获取全部回复',
  limit_records: '记录数上限',
  comments_sort: '评论排序',
  include_comments: '包含评论',
  posts_to_not_include: '排除的帖子',
  include_profile_data: '包含个人资料',
  user_to_not_include: '排除的用户',
  num_of_reviews: '评论数',
  upcoming_events_only: '仅限即将开始的活动',
  radius: '半径',
  date_listed: '上架日期',
  ad_type: '广告类型',
  pid: '商品标识',
  pages: '页数',
  industries: '行业列表',
  'Job title': '职位名称',
  max_search_results: '搜索结果上限',
  days: '天数',
  original_url: '原始网址',
  date_posted: '发布日期',
  hl: '界面语言',
  origin: '出发地',
  destination: '目的地',
  departure: '去程',
  return: '返程',
  trip_type: '行程类型',
  infants_in_seat: '占座婴儿数',
  infants_on_lap: '不占座婴儿数',
  cabin: '舱位',
  check_in_date: '入住日期',
  check_out_date: '退房日期',
  guest_number: '入住人数',
  accommodation_type: '住宿类型',
  CID: '地点标识',
  lat: '纬度',
  long: '经度',
  zoom_level: '缩放级别',
  uule: '地理位置编码',
  start_page: '起始页',
  end_page: '结束页',
  brd_mobile: '移动端模式',
  include_paginated_html: '包含分页源码',
  tbs: '搜索筛选条件',
  tbm: '搜索类型',
  nfpr: '拼写更正选项',
  collapse_aio: '折叠智能摘要',
  udm_web: '网页搜索模式',
  deep_discovery: '深度发现',
  days_limit: '天数上限',
  store_number: '门店编号',
  begin_page: '起始页',
  shipping_type: '配送方式',
  limitations: '限制条件',
  max_product: '商品数上限',
  hotel_type: '酒店类型',
  input_type: '输入类型',
  value: '输入值',
  comment: '评论',
  industry: '行业',
  state: '州或省份',
  posted_by: '发布者',
  pay: '薪酬',
  location_radius: '地理范围半径',
  exclude_comments: '排除评论',
  post_type: '帖子类型',
  posts_count: '帖子数',
  followers: '粉丝',
  following: '关注',
  views: '浏览量',
  video_play_count: '视频播放量',
  all_reels: '全部短视频',
  include_pinned_posts: '包含置顶帖子',
  exclude_variations: '排除其他规格',
  number_sold: '销量',
  first_name: '名',
  last_name: '姓',
  num_connections: '联系人数',
  only_authored_posts: '仅限本人发布的帖子',
  limit: '数量上限',
  time_range: '时间范围',
  job_type: '工作类型',
  experience_level: '工作经验要求',
  remote: '远程工作',
  company: '公司',
  selective_search: '条件搜索',
  jobs_to_not_include: '排除的职位',
  lon: '经度',
  distance_max: '最大距离',
  filter: '筛选条件',
  split_property_type: '按房产类型拆分',
  split_price_range: '按价格区间拆分',
  limit_pages: '页数上限',
  load_all_replies: '加载全部回复',
  comment_limit: '评论数上限',
  sort_by_time: '按时间排序',
  building_type: '建筑类型',
  condominium_rental: '公寓出租',
  collect_replies: '采集回复',
  num_of_comments: '评论数',
  search_keyword: '搜索关键词',
  what_to_collect: '采集内容',
  include_pinned_post: '包含置顶帖子',
  URL: '目标网址',
  position: '位置',
  sorting_type: '排序方式',
  children_age: '儿童年龄',
  origin_code: '出发地代码',
  destination_code: '目的地代码',
  departure_date: '出发日期',
  infants: '婴儿数',
  child_ages: '儿童年龄',
  hotel_id: '酒店标识',
  destination_match: '目的地匹配',
  num_of_reviews_limit: '评论数上限',
  most_recent: '最新优先',
  author_linkedin_url: '作者领英主页',
  viewers: '观众',
  genre_tags: '类型标签',
  search_keywords: '搜索关键词',
  license: '许可协议',
  store_id: '店铺标识',
  tab: '标签页',
  collect_all_highlights: '采集全部精选内容',
  include_reposts: '包含转发内容',
  max_number_of_posts: '帖子数上限',
  unrecommended_reviews: '未推荐的评论',
  load_replies: '加载回复',
  subscribers: '订阅者',
  transcription_language: '转写语言',
  all_tabs: '全部标签页',
  hashtag: '话题标签',
  include_shorts: '包含短视频',
  upload_date: '上传日期',
  type: '类型',
  duration: '时长',
  features: '特征',
  order_by: '排序依据',
  time_period: '时间段',
  seo_category_id: '搜索优化分类标识',
  listingCategory: '列表分类',
  HomeType: '住宅类型',
  days_on_zillow: '上架天数',
  exact_address: '详细地址',
  include_offmarket: '包含已下架房源',
}
export const descriptions: Record<string, string> = {
  title: '标题',
  name: '名称',
  link: '结果链接',
  url: '来源网址',
  rank: '排名',
  description: '描述',
  id: '记录标识',
  category: '分类',
  categories: '分类列表',
  organic: '自然搜索结果',
  source: '来源',
  display_link: '显示链接',
  global_rank: '页面排名',
  author_name: '作者',
  price: '价格',
  asin: 'Amazon 商品标识',
  seller_name: '卖家名称',
  seller_id: '卖家标识',
  brand: '品牌',
  final_price: '商品价格，币种见 currency',
  initial_price: '初始价格',
  currency: '币种',
  availability: '供应状态',
  reviews_count: '评论数',
  rating: '评分',
  review_text: '评论正文',
  review_posted_date: '发布日期',
  code_language: '代码语言',
  code: '按行分隔的文件内容',
  num_lines: '文件行数',
  size: '文件大小，含单位',
  size_unit: '大小单位',
  size_num: '文件大小数值',
  user_name: '用户名称',
  user_url: '用户主页',
  timestamp: '采集时间',
  'properties.mag': '震级',
  'properties.time': '发生时间，Unix 毫秒',
  'geometry.coordinates': '经度、纬度、深度（千米）',
  date: '年份',
  value: '人口数（人）',
  countryiso3code: '地区标识',
  total: '有效预警总数',
  land: '陆地预警数',
  marine: '海洋预警数',
  regions: '按地区统计',
  html: '网页 HTML 原文',
  markdown: '页面 Markdown 正文',
  variant_attributes: '规格属性',
  store_name: '店铺名称',
  variants: '商品规格',
  category_tree: '分类层级',
  seller_url: '卖家网址',
  return_policy: '退货政策',
  seller_privacy_policy: '卖家隐私政策',
  seller_tos: '卖家服务条款',
  sale_price: '销售价',
  return_window: '退货期限',
  category_urls: '分类页网址列表',
  image_url: '图片网址',
  listing_has_variations: '是否有多种规格',
  target_countries: '目标国家或地区',
  variant_id: '规格标识',
  group_id: '分组标识',
  product_category: '商品分类',
  store_country: '店铺所在国家或地区',
  availability_date: '供应日期',
  reviews: '评论',
  item_id: '项目标识',
  review_count: '评论数',
  mpn: '制造商零件编号',
  additional_image_urls: '附加图片网址',
  star_rating: '星级评分',
  sku: '商品库存编码',
  gtin: '全球贸易项目代码',
  image_urls: '图片网址列表',
  country: '国家或地区',
  images: '图片',
  product_name: '商品名称',
  country_code: '国家代码',
  location: '位置',
  features: '特征',
  product_id: '商品标识',
  breadcrumbs: '导航路径',
  input: '输入参数',
  warning: '警告信息',
  warning_code: '警告代码',
  error: '错误信息',
  domain: '域名',
  videos: '视频',
  main_image: '主图',
  top_reviews: '热门评论',
  discount: '折扣',
  in_stock: '是否有货',
  category_url: '分类页网址',
  rootdomain: '根域名',
  color: '颜色',
  address: '地址',
  city: '城市',
  image: '图片',
  tags: '标签',
  root_category: '顶级分类',
  review_id: '评论标识',
  upc: '通用商品代码',
  post_id: '帖子标识',
  variations: '不同规格',
  page_title: '页面标题',
  model_number: '型号',
  video_count: '视频数',
  hashtags: '话题标签',
  time: '时间',
}
export function inputHelp(op: Operation, f: InputField) {
  if (f.name === 'value' && op.id === 'trends') return '两位大写字母，例如 HK。'
  if (f.name === 'value' && op.id === 'reviews') return '使用地点的 fid，例如 ' + examples.reviews + '。'
  if (f.name === 'url' && op.id === pilots[1])
    return '使用含 /dp/ 和商品编号的详情页，搜索页请切换到关键词查询。'
  if (f.name === 'url' && op.method === '站点地图')
    return '填写站点地图文件的网址，通常以 .xml 或 .xml.gz 结尾。'
  if (f.name === 'repo_url') return '仓库主页，例如 https://github.com/facebook/react。'
  if (f.name === 'upc') return '按文本填写，保留开头的零。'
  if (f.name === 'all_variations' || f.name === 'all_variation')
    return '控制是否采集不同颜色、尺寸等规格。'
  if (f.type === 'date') return '格式为 YYYY-MM-DD。'
  if (f.type === 'array') return '填写 JSON 数组，文本项须用双引号。'
  if (f.type === 'object') return '填写 JSON 对象，字段名须用双引号。'
  return ''
}
export function inputLabel(op: Operation, f: InputField) {
  if (f.name === 'value' && op.category !== 'scrapers')
    return (op.id ? tools[op.product.parameter ?? ''] : undefined) ?? '参数 · ' + op.product.parameter
  if (f.name === 'url') {
    if (op.id === pilots[1] || op.source === 'gd_le8e811kzy4ggddlq') return '商品页网址'
    if (op.id === pilots[2]) return '文件页网址'
    if (op.method === '站点地图') return '站点地图网址'
    if (op.method.endsWith('网址')) return op.method
    if (op.source === 'gd_lwdb4vjm1ehb499uxs') return '站点网址'
  }
  if (f.name === 'category_url' && op.method === '畅销榜') return '畅销榜网址'
  return names[f.name.trim()] ?? '输入参数'
}

export function resultPath(field: string) {
  if (/^[a-zA-Z_]\w*$/.test(field)) return 'data.' + field
  if (/^(0|[1-9]\d*)$/.test(field)) return 'data[' + field + ']'
  return 'data[' + JSON.stringify(field) + ']'
}

function contract(op: Operation, ref?: Reference) {
  const { id, product: p } = op
  const scrape = op.category === 'scrapers'
  const fields: InputField[] = !p.parameter
    ? []
    : scrape
      ? scraperFields(id)
      : [{ name: 'value', type: 'text', required: true }]
  const available = ref?.routes[id]
  const sample = samples[id]
  let example: Record<string, unknown> = available?.[1] ?? {}
  if (sample) example = sample.input
  else if (op.source === 'gd_le8e811kzy4ggddlq') example = { url: productUrl }
  else if (!scrape && p.parameter && id) example = { value: examples[id] ?? '香港咖啡' }
  const path = resultPath(p.field)
  let output = available && ref ? ref.groups[available[0]] : []
  let row = path
  let type = '由来源定义'
  if (scrape || id === 'company' || id === 'people') {
    row += '[0]'
    type = '数组，成功时含一条记录'
  } else if (id === 'google' || id === 'async' || id === 'bing') {
    row += '.organic[0]'
    type = '对象，以下为自然搜索结果的常见字段'
    output = [
      ['title', 'text'],
      ['link', 'url'],
      ['rank', 'number'],
      ['description', 'text'],
    ]
  } else if (['yahoo', 'duckduckgo', 'naver', 'baidu', 'yandex'].includes(id)) {
    output = [['html', 'text']]
    type = '对象'
  } else if (id === 'web') {
    output = [['markdown', 'text']]
    type = '对象'
  } else if (id) type = 'JSON 对象，字段随搜索结果变化'
  else if (p.official && p.slug === 'earthquakes') {
    type = '地震事件数组，可为空'
    row += '[0]'
    output = [
      ['properties.mag', 'number'],
      ['properties.time', 'number'],
      ['geometry.coordinates', 'array'],
    ]
  } else if (p.official && p.slug === 'population') {
    type = '五条年度人口记录'
    row += '[0]'
    output = [
      ['date', 'text'],
      ['value', 'number'],
      ['countryiso3code', 'text'],
    ]
  } else if (p.official && p.slug === 'weather-alerts') {
    row = 'data'
    type = '整数'
    output = [
      ['total', 'number'],
      ['land', 'number'],
      ['marine', 'number'],
      ['regions', 'object'],
    ]
  }
  if (sample && output.length > 8) {
    const priority =
      op.id === pilots[1]
        ? [
            'asin',
            'title',
            'final_price',
            'currency',
            'availability',
            'brand',
            'rating',
            'reviews_count',
          ]
        : ['code_language', 'num_lines', 'size', 'code', 'url']
    const position = (field: string) =>
      priority.includes(field) ? priority.indexOf(field) : priority.length
    output = output.toSorted(([a], [b]) => position(a) - position(b))
  }
  return { fields, initial: formValues(example), output, sample, path, row, type, scrape }
}
export type Contract = ReturnType<typeof contract>
export function issueText(op: Operation, spec: Contract, issue: Issue) {
  const field = spec.fields.find((f) => f.name === issue.field)
  return (
    (field ? inputLabel(op, field) + ' (' + field.name + ') · ' : '') +
    (messages[issue.reason] ?? messages.invalid_parameter)
  )
}

export function useContract(op: Operation) {
  const [ref, load] = useState<Reference>()
  const [error, warn] = useState('')
  const scrape = op.category === 'scrapers'
  useEffect(() => {
    if (!scrape || error) return
    let current = true
    reference().then(
      (r) => {
        if (current) load(r)
      },
      (e) => {
        if (current) warn(describe(e))
      },
    )
    return () => {
      current = false
    }
  }, [scrape, error])

  return { error, retry: () => warn(''), spec: scrape && !ref ? undefined : contract(op, ref) }
}
