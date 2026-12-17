import {
  parseObject,
  scraperFields,
  parameterIssue,
  type InputField,
  type Issue,
} from '../../shared/parameters'
import { type Operation, pilots } from './market'
import { api, messages } from './api'
import fieldUrl from './output-fields.json?url'

export type Values = Record<string, string>
export type Fields = [string, string][]
export type Reference = { groups: Fields[]; routes: Record<string, [number, Record<string, unknown>]> }
let cache: Promise<Reference> | undefined
export function reference() {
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
  maps: 'Hong Kong Museum of Art',
  company: 'Coffee roasters in London',
  people: 'Software engineers in Hong Kong',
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
  if (f.name === 'value')
    return (op.id ? tools[op.product.parameter ?? ''] : undefined) ?? '参数 · ' + op.product.parameter
  if (f.name === 'url') {
    if (op.id === pilots[1] || op.source === 'gd_le8e811kzy4ggddlq') return '商品页网址'
    if (op.id === pilots[2]) return '文件页网址'
    if (op.method === '站点地图') return '站点地图网址'
    if (op.method.endsWith('网址')) return op.method
    if (op.source === 'gd_lwdb4vjm1ehb499uxs') return '站点网址'
  }
  if (f.name === 'category_url' && op.method === '畅销榜') return '畅销榜网址'
  return names[f.name] ?? f.name.replaceAll('_', ' ')
}

export function resultPath(field: string) {
  if (/^[a-zA-Z_]\w*$/.test(field)) return 'data.' + field
  if (/^(0|[1-9]\d*)$/.test(field)) return 'data[' + field + ']'
  return 'data[' + JSON.stringify(field) + ']'
}

export function contract(op: Operation, ref?: Reference) {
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
export function formValues(obj: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  ) as Values
}

export function serialize(fields: InputField[], values: Values) {
  const data: Record<string, unknown> = {}
  for (const field of fields) {
    const raw = values[field.name]?.trim()
    if (!raw) continue
    let value: unknown = raw
    if (['array', 'object', 'boolean', 'number'].includes(field.type)) {
      try {
        value = JSON.parse(raw)
      } catch {
        /* let the shared validator identify the field */
      }
    }
    data[field.name] = value
  }
  return data
}
export function prepareInput(op: Operation, spec: Contract, values: Values, json: string | null) {
  const input = json === null ? serialize(spec.fields, values) : parseObject(json)
  const value = spec.scrape ? JSON.stringify(input) : values.value?.trim()
  let issue: Issue | undefined =
    spec.scrape && !input
      ? { field: 'value', reason: 'invalid_object' }
      : parameterIssue(op.id, op.product.parameter, value)
  if (!issue && new TextEncoder().encode(JSON.stringify({ value })).length > 8192)
    issue = { field: 'value', reason: 'too_large' }
  return { value, issue }
}
export function issueText(op: Operation, spec: Contract, issue: Issue) {
  const field = spec.fields.find((f) => f.name === issue.field)
  return (
    (field ? inputLabel(op, field) + ' (' + field.name + ') · ' : '') +
    (messages[issue.reason] ?? messages.invalid_parameter)
  )
}
