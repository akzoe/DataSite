import { formValues, type Issue } from './lib/values'
import { useEffect, useState } from 'react'
import { describe, api } from '../http/client'
import { scraperFields, type InputField } from './index'
import { type Operation, pilots } from '../store/client'
import { messages } from '../presentation/messages'
import { fieldShard, type FieldShard, type Fields } from './shards'

export type Values = Record<string, string>
export type { Fields }
declare const __OUTPUT_FIELD_URLS__: string[]
const cache = new Map<string, Promise<FieldShard> | null>()
function reference(shard: number) {
  const url = __OUTPUT_FIELD_URLS__[shard]
  const cached = cache.get(url)
  if (cached) return cached
  // A missing immutable asset can cache the SPA's HTML fallback under this URL.
  const headers = cached === null ? { 'Cache-Control': 'no-cache' } : undefined
  const pending = api<FieldShard>(url, undefined, 'GET', headers)
    .then((data) => {
      if (data?.shard !== shard || !data.routes || !Array.isArray(data.groups))
        throw new Error('The field list has changed. Reload this page.')
      return data
    })
    .catch((e) => {
      cache.set(url, null)
      throw e
    })
  cache.set(url, pending)
  return pending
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
  geo: 'Region code',
  fid: 'Place ID (fid)',
  q: 'Search keywords',
  query: 'Search criteria',
}
export const kinds: Record<string, string> = {
  url: 'HTTPS URL',
  text: 'Text',
  string: 'Text',
  number: 'Number',
  boolean: 'Boolean',
  date: 'Date',
  country: 'Country or region',
  price: 'Amount',
  object: 'Object',
  array: 'Array',
  image: 'Image',
  input: 'Original input',
  warning: 'Warning',
  warning_code: 'Warning code',
  error: 'Error',
  html2markdown: 'HTML to Markdown',
  html2text: 'HTML to plain text',
  html2html: 'HTML',
  html2ldjson: 'JSON-LD structured data',
}

const acronyms = new Set([
  'api',
  'asin',
  'cid',
  'ean',
  'gtin',
  'html',
  'http',
  'https',
  'id',
  'ids',
  'isbn',
  'json',
  'mpn',
  'sku',
  'upc',
  'url',
  'urls',
  'usd',
  'utc',
  'zip',
])
function fieldLabel(name: string) {
  const words = name
    .trim()
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[_.\s-]+/)
  return words
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (lower === 'ids' || lower === 'urls') return lower.slice(0, -1).toUpperCase() + 's'
      if (acronyms.has(lower)) return lower.toUpperCase()
      if (lower === 'num') return i ? 'number' : 'Number'
      return i ? lower : lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}
const names: Record<string, string> = {
  url: 'Target URL',
  URL: 'Target URL',
  repo_url: 'Repository URL',
  category_url: 'Category URL',
  search_url: 'Search URL',
  sku: 'Product SKU',
  upc: 'Product UPC',
  keyword: 'Keyword',
  keywords: 'Keywords',
  url_pattern: 'Product URL pattern',
  'URL pattern': 'Product URL pattern',
  asin: 'Product ASIN',
  origin_url: 'Source URL',
  zipcode: 'ZIP code',
  all_variations: 'Include all variants',
  all_variation: 'Include all variants',
  country: 'Country or region',
  collect_child_categories: 'Include subcategories',
  check_in: 'Check-in date',
  check_out: 'Check-out date',
  check_in_date: 'Check-in date',
  check_out_date: 'Check-out date',
  max_reviews: 'Maximum reviews',
  variation_specific: 'Selected variant only',
  reviews_to_not_include: 'Reviews to exclude',
  user_name: 'Username',
  keyword_search: 'Search keywords',
  bought_past_month: 'Purchases in the past month',
  bought_past_month_only: 'Only purchases in the past month',
  get_sponsored: 'Include sponsored content',
  discovery_input: 'Discovery criteria',
  limit_records: 'Maximum records',
  posts_to_not_include: 'Posts to exclude',
  user_to_not_include: 'User to exclude',
  pid: 'Product ID',
  hl: 'Interface language',
  infants_in_seat: 'Infants with a seat',
  infants_on_lap: 'Infants on a lap',
  guest_number: 'Number of guests',
  CID: 'Place ID (CID)',
  lat: 'Latitude',
  long: 'Longitude',
  lon: 'Longitude',
  uule: 'Encoded location (UULE)',
  brd_mobile: 'Mobile mode',
  tbs: 'Search filters',
  tbm: 'Search type',
  nfpr: 'Spelling correction',
  collapse_aio: 'Collapse AI Overview',
  udm_web: 'Web search mode',
  days_limit: 'Maximum days',
  max_product: 'Maximum products',
  state: 'State or province',
  num_connections: 'Number of connections',
  only_authored_posts: 'Original posts only',
  jobs_to_not_include: 'Jobs to exclude',
  distance_max: 'Maximum distance',
  split_property_type: 'Split by property type',
  split_price_range: 'Split by price range',
  limit_pages: 'Maximum pages',
  children_age: 'Ages of children',
  num_of_reviews_limit: 'Maximum reviews',
  author_linkedin_url: 'Author LinkedIn URL',
  seo_category_id: 'SEO category ID',
  days_on_zillow: 'Days on Zillow',
  include_offmarket: 'Include off-market listings',
}
const descriptions: Record<string, string> = {
  asin: 'Amazon Standard Identification Number',
  parent_asin: 'Parent product ASIN',
  sku: 'Stock keeping unit',
  upc: 'Universal Product Code',
  gtin: 'Global Trade Item Number',
  mpn: 'Manufacturer part number',
  id: 'Record ID',
  rank: 'Position in search results',
  link: 'Result URL',
  url: 'Source URL',
  organic: 'Organic search results',
  final_price: 'Final price in the listed currency',
  reviews_count: 'Review count',
  code_language: 'Programming language',
  num_issues: 'Issue count',
  num_lines: 'Line count',
  input: 'Original request parameters',
  timestamp: 'Collection time',
  html: 'Original page HTML',
  markdown: 'Page content in Markdown',
  'properties.mag': 'Earthquake magnitude',
  'properties.time': 'Event time in milliseconds since the Unix epoch',
  'geometry.coordinates': 'Longitude, latitude, and depth in kilometers',
  countryiso3code: 'Three-letter country or region code',
}
export function outputLabel(op: Operation, name: string) {
  if (op.product.official && op.product.slug === 'population') {
    if (name === 'date') return 'Year'
    if (name === 'value') return 'Population (people)'
  }
  if (op.product.official && op.product.slug === 'weather-alerts') {
    if (name === 'total') return 'Total active alerts'
    if (name === 'land') return 'Land alerts'
    if (name === 'marine') return 'Marine alerts'
    if (name === 'regions') return 'Alerts by region'
  }
  if (name === 'volume' && op.site === 'finance.yahoo.com') return 'Trading volume'
  if (op.site === 'github.com') {
    if (name === 'size') return 'File size including units'
    if (name === 'code') return 'File contents by line'
  }
  return Object.hasOwn(descriptions, name) ? descriptions[name] : fieldLabel(name)
}
export function inputHelp(op: Operation, f: InputField) {
  if (f.name === 'value' && op.id === 'trends') return 'Use two uppercase letters, such as HK.'
  if (f.name === 'value' && op.id === 'reviews')
    return 'Enter the place ID (fid), such as ' + examples.reviews + '.'
  if (f.name === 'url' && op.id === pilots[1])
    return 'Use a product URL with /dp/ and the product ID. For search pages, switch to keyword search.'
  if (f.name === 'url' && op.method === 'Sitemap')
    return 'Enter the sitemap URL. It usually ends in .xml or .xml.gz.'
  if (f.name === 'repo_url') return 'Use a repository URL, such as https://github.com/facebook/react.'
  if (f.name === 'upc') return 'Enter the code as text to keep leading zeros.'
  if (f.name === 'all_variations' || f.name === 'all_variation')
    return 'Include other colors, sizes, and variants.'
  if (f.type === 'date') return 'Use YYYY-MM-DD.'
  if (f.type === 'array') return 'Enter a JSON array. Use double quotes for strings.'
  if (f.type === 'object') return 'Enter a JSON object. Use double quotes for field names.'
  return ''
}
export function inputLabel(op: Operation, f: InputField) {
  if (f.name === 'value' && op.category !== 'scrapers')
    return (
      (op.id ? tools[op.product.parameter ?? ''] : undefined) ?? 'Parameter · ' + op.product.parameter
    )
  if (f.name === 'url') {
    if (op.id === pilots[1] || op.source === 'gd_le8e811kzy4ggddlq') return 'Product URL'
    if (op.id === pilots[2]) return 'File URL'
    if (op.method === 'Sitemap') return 'Sitemap URL'
    if (op.method !== 'By URL' && op.method.endsWith(' URL')) return op.method
    if (op.source === 'gd_lwdb4vjm1ehb499uxs') return 'Site URL'
  }
  if (f.name === 'category_url' && op.method === 'Best sellers') return 'Best sellers URL'
  const name = f.name.trim()
  return Object.hasOwn(names, name) ? names[name] : fieldLabel(name)
}

export function resultPath(field: string) {
  if (/^[a-zA-Z_]\w*$/.test(field)) return 'data.' + field
  if (/^(0|[1-9]\d*)$/.test(field)) return 'data[' + field + ']'
  return 'data[' + JSON.stringify(field) + ']'
}

function contract(op: Operation, ref?: FieldShard) {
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
  else if (!scrape && p.parameter && id) example = { value: examples[id] ?? 'Hong Kong coffee' }
  const path = resultPath(p.field)
  let output = available && ref ? ref.groups[available[0]] : []
  let row = path
  let type = 'Defined by the source'
  if (scrape || id === 'company' || id === 'people') {
    row += '[0]'
    type = 'Array with one record on success'
  } else if (id === 'google' || id === 'async' || id === 'bing') {
    row += '.organic[0]'
    type = 'Object with common organic search fields'
    output = [
      ['title', 'text'],
      ['link', 'url'],
      ['rank', 'number'],
      ['description', 'text'],
    ]
  } else if (['yahoo', 'duckduckgo', 'naver', 'baidu', 'yandex'].includes(id)) {
    output = [['html', 'text']]
    type = 'Object'
  } else if (id === 'web') {
    output = [['markdown', 'text']]
    type = 'Object'
  } else if (id) type = 'JSON object with fields that vary by result'
  else if (p.official && p.slug === 'earthquakes') {
    type = 'Array of earthquake events. It may be empty.'
    row += '[0]'
    output = [
      ['properties.mag', 'number'],
      ['properties.time', 'number'],
      ['geometry.coordinates', 'array'],
    ]
  } else if (p.official && p.slug === 'population') {
    type = 'Five annual population records'
    row += '[0]'
    output = [
      ['date', 'text'],
      ['value', 'number'],
      ['countryiso3code', 'text'],
    ]
  } else if (p.official && p.slug === 'weather-alerts') {
    row = 'data'
    type = 'Integer'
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
  const shard = op.category === 'scrapers' ? fieldShard(op.site) : undefined
  const [state, setState] = useState<{ shard: number; ref?: FieldShard; error?: string }>()
  const { ref, error = '' } = state && state.shard === shard ? state : {}
  useEffect(() => {
    if (shard === undefined || error) return
    let current = true
    reference(shard).then(
      (ref) => {
        if (current) setState({ shard, ref })
      },
      (e) => {
        if (current) setState({ shard, error: describe(e) })
      },
    )
    return () => {
      current = false
    }
  }, [shard, error])

  return {
    error,
    retry: () => setState(undefined),
    spec: shard !== undefined && !ref ? undefined : contract(op, ref),
  }
}
