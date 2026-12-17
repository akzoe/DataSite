import { z } from 'zod'
import { fail, readBounded } from './common'

const api = 'https://api.brightdata.com'
const request = 'https://ub.api.brightdata.com/request'
const engines = new Map([
  ['google', ['Google', 'https://www.google.com/search?q=']],
  ['images', ['Google 图片', 'https://www.google.com/search?udm=2&q=']],
  ['shopping', ['Google 购物', 'https://www.google.com/search?udm=28&q=']],
  ['news', ['Google 新闻', 'https://www.google.com/search?tbm=nws&q=']],
  ['videos', ['Google 视频', 'https://www.google.com/search?udm=7&q=']],
  ['local', ['Google 本地', 'https://www.google.com/search?tbm=lcl&q=']],
  ['maps', ['Google 地图', 'https://www.google.com/maps/search/']],
  ['reviews', ['Google 评论', 'https://www.google.com/reviews?fid=']],
  ['trends', ['Google 趋势', 'https://trends.google.com/trending?geo=']],
  ['bing', ['Bing', 'https://www.bing.com/search?q=']],
  ['yahoo', ['Yahoo', 'https://search.yahoo.com/search?p=']],
  ['duckduckgo', ['DuckDuckGo', 'https://duckduckgo.com/?q=']],
  ['yandex', ['Yandex', 'https://yandex.com/search/?text=']],
  ['baidu', ['百度', 'https://www.baidu.com/s?wd=']],
  ['naver', ['Naver', 'https://search.naver.com/search.naver?query=']],
])
const html = new Set(['yahoo', 'duckduckgo', 'yandex', 'baidu', 'naver'])
const searchable = new Set(['gd_l1viktl72bvl7bjuj0', 'gd_me5ppxjr2ge6icjuh0', 'gd_l1vikfnt1wgvvqz95w'])
const dataset = /^gd_[a-zA-Z0-9_]+$/
type Item = { id: string; name: string; parameter: string | null; url: string }

function tools(): Item[] {
  return [
    ...Array.from(engines, ([id, [name]]) => ({
      id,
      name: name + (html.has(id) ? ' · HTML' : ' · JSON'),
      parameter: id === 'trends' ? 'geo' : id === 'reviews' ? 'fid' : 'q',
      url: request,
    })),
    { id: 'async', name: 'Google · 异步搜索', parameter: 'q', url: api + '/serp/req' },
    { id: 'web', name: 'Web Unlocker · 固定网页 Markdown', parameter: null, url: request },
    ...['company', 'people'].map((id) => ({
      id,
      name: 'Business Search · ' + (id === 'company' ? '公司' : '人员') + '（Beta）',
      parameter: 'query',
      url: api + '/search/' + id,
    })),
  ]
}

// Only operator-selected IDs are stored. The customer never supplies a provider endpoint or job ID.
export async function brightCatalog(env: Env, group: string): Promise<Item[]> {
  if (group === 'tools') return tools()
  if (group !== 'scrapers' && group !== 'datasets') fail(400, 'invalid_parameter')
  const publicList = group === 'scrapers'
  if (!publicList && !env.BRIGHTDATA_KEY) fail(503, 'brightdata_unavailable')
  try {
    const response = await fetch(
      publicList ? 'https://docs.brightdata.com/scrapers.json' : api + '/datasets/list',
      {
        headers: publicList ? {} : { Authorization: 'Bearer ' + env.BRIGHTDATA_KEY },
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      },
    )
    if (!response.ok) {
      await response.body?.cancel()
      throw Error()
    }
    const data = JSON.parse(await readBounded(response.body, 1048576))
    const items: Item[] = []
    for (const row of publicList ? data.scrapers : data) {
      const id = publicList ? row.dataset_id : row.id
      if (typeof id !== 'string' || !dataset.test(id) || typeof row.name !== 'string') continue
      if (publicList) {
        if (typeof row.domain !== 'string' || !/^[a-z0-9.-]+$/i.test(row.domain)) continue
        for (const mode of row.collection_methods) {
          if (!/^(collect_by_url|discover_by_[a-z0-9_]+)$/.test(mode)) continue
          items.push({
            id: ['scrape', id, mode, row.domain].join(':'),
            name: row.name + ' · ' + mode,
            parameter: 'input',
            url: api + '/datasets/v3/scrape',
          })
        }
      } else {
        items.push({
          id: 'filter:' + id,
          name: row.name + ' · Filter',
          parameter: 'filter',
          url: api + '/datasets/filter',
        })
        if (searchable.has(id))
          items.push({
            id: 'search:' + id,
            name: row.name + ' · Search',
            parameter: 'filter',
            url: api + '/datasets/search/' + id,
          })
      }
    }
    if (!items.length) throw Error()
    return items
  } catch {
    fail(502, 'brightdata_unavailable')
  }
}

const filter = z.strictObject({
  name: z.string().regex(/^[\w. -]{1,100}$/),
  operator: z.string().regex(/^[a-zA-Z_ =!<>-]{1,32}$/),
  value: z.union([z.string().min(1), z.number(), z.boolean()]),
})
function objectInput(value: string) {
  try {
    const input = JSON.parse(value)
    if (input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length)
      return input as Record<string, unknown>
  } catch {
    /* invalid JSON */
  }
  fail(400, 'invalid_parameter')
}

function checkInput(input: unknown, domain: string, depth = 0, urlField = false) {
  if (depth > 6) fail(400, 'invalid_parameter')
  if (input && typeof input === 'object') {
    for (const [key, v] of Object.entries(input)) {
      if (
        /^(?:__proto__|constructor|prototype|deliver|notify|webhook|headers?|cookies?|auth|password|token|proxy|limit_per_input|dataset_id)$/i.test(
          key,
        )
      )
        fail(400, 'invalid_parameter')
      checkInput(v, domain, depth + 1, urlField || /(^|_)url$/i.test(key))
    }
  } else if (urlField || (typeof input === 'string' && /:\/\/|^\/\//.test(input))) {
    if (typeof input !== 'string') fail(400, 'invalid_parameter')
    const u = URL.parse(input)
    if (
      !u ||
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !(u.hostname === domain || u.hostname.endsWith('.' + domain))
    )
      fail(400, 'invalid_parameter')
  }
}

type Job = 'async' | 'filter' | 'scrape'
type Output = 'json' | 'html' | 'markdown'
type Plan = { path: string; body: unknown; job?: Job; output?: Output; rows?: 'documents' | 'hits' }
function prepare(env: Env, id: string, value: string, target: string): Plan {
  const engine = engines.get(id)
  if (engine) {
    if (
      value.length > 512 ||
      (id === 'trends' && !/^[A-Z]{2}$/.test(value)) ||
      (id === 'maps' && /^\.{1,2}$/.test(value))
    )
      fail(400, 'invalid_parameter')
    const url = new URL(engine[1] + encodeURIComponent(value))
    if (!html.has(id)) url.searchParams.set('brd_json', '1')
    return {
      path: request,
      body: { zone: env.BRIGHTDATA_ZONE, url: url.href, format: 'raw' },
      output: html.has(id) ? 'html' : 'json',
    }
  }
  if (id === 'async')
    return {
      path: api + '/serp/req?zone=' + encodeURIComponent(env.BRIGHTDATA_ZONE),
      body: { query: { q: value }, brd_json: 'json' },
      job: 'async',
    }
  if (id === 'web')
    return {
      path: request,
      body: { zone: env.BRIGHTDATA_UNLOCKER_ZONE, url: target, format: 'raw', data_format: 'markdown' },
      output: 'markdown',
    }
  if (id === 'company' || id === 'people')
    return {
      path: api + '/search/' + id,
      body: { mode: 'instant', query: value, limit: 1 },
      rows: 'documents',
    }
  const [kind, code, mode, domain] = id.split(':')
  if (!dataset.test(code)) fail(400, 'invalid_parameter')
  const input = objectInput(value)
  if (kind === 'scrape') {
    checkInput(input, domain)
    const params = new URLSearchParams({ dataset_id: code, format: 'json', include_errors: 'true' })
    if (mode !== 'collect_by_url') {
      params.set('type', 'discover_new')
      params.set('discover_by', mode.slice('discover_by_'.length))
    }
    return {
      path: api + '/datasets/v3/scrape?' + params,
      body: { input: [input], limit_per_input: 1 },
      job: 'scrape',
    }
  }
  const condition = filter.parse(input)
  if (kind === 'search' && searchable.has(code))
    return { path: api + '/datasets/search/' + code, body: { size: 1, filter: condition }, rows: 'hits' }
  if (kind === 'filter')
    return {
      path: api + '/datasets/filter',
      body: { dataset_id: code, records_limit: 1, filter: condition },
      job: 'filter',
    }
  fail(400, 'invalid_parameter')
}

const limit = 512 * 1024
function valid(data: unknown): data is Record<string, unknown> {
  return (
    !!data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    Object.keys(data).length > 0 &&
    !('error' in data && data.error) &&
    !('errors' in data && data.errors) &&
    !('success' in data && data.success === false)
  )
}

async function run(key: string, plan: Plan, zone: string) {
  const signal = AbortSignal.timeout(95000)
  async function call(path: string, body?: unknown, output: Output = 'json') {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal,
    })
    if (response.status !== 200 && response.status !== 202) {
      await response.body?.cancel()
      throw Error('status')
    }
    const text = await readBounded(response.body, limit)
    if (response.status === 202 && !body) return { pending: true, data: null }
    if (!text.trim() || text.includes(key)) throw Error('empty')
    if (output !== 'json') {
      if (
        response.status !== 200 ||
        /json/i.test(response.headers.get('content-type') ?? '') ||
        (output === 'html' && !/<html\b/i.test(text))
      )
        throw Error('format')
      return { pending: false, data: { [output]: text } }
    }
    const data: unknown = JSON.parse(text)
    if (JSON.stringify(data).includes(key)) throw Error('invalid')
    return { pending: response.status === 202, data }
  }
  const first = await call(plan.path, plan.body, plan.output)
  let data = first.data
  const job = plan.job
  if (first.pending || job === 'async' || job === 'filter') {
    if (!job || !valid(data)) throw Error('job')
    const id = job === 'async' ? data.response_id : data.snapshot_id
    if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) throw Error('job')
    const path =
      job === 'async'
        ? '/serp/get_result?zone=' + encodeURIComponent(zone) + '&response_id=' + id
        : job === 'filter'
          ? '/datasets/snapshots/' + id
          : '/datasets/v3/progress/' + id
    for (let i = 0; ; i++) {
      if (i >= 14 || signal.aborted) throw new DOMException('timeout', 'TimeoutError')
      const next = await call(api + path)
      if (!next.pending) {
        if (!valid(next.data)) throw Error('status')
        if (job === 'async') {
          data = next.data
          break
        }
        if (next.data.status === 'ready') {
          const download = job === 'filter' ? path + '/download' : '/datasets/v3/snapshot/' + id
          data = (await call(api + download + '?format=json')).data
          break
        }
        if (!['starting', 'running', 'scheduled', 'building'].includes(String(next.data.status)))
          throw Error('status')
      }
      await scheduler.wait(Math.min(8000, 1000 * 2 ** i), { signal })
    }
  }
  if (job === 'scrape' || job === 'filter' || plan.rows) {
    const rows = plan.rows && valid(data) ? data[plan.rows] : data
    if (!Array.isArray(rows) || rows.length !== 1 || !valid(rows[0])) throw Error('records')
    data = rows
  } else if (
    !valid(data) ||
    ((!plan.output || plan.output === 'json') &&
      !Object.entries(data).some(
        ([field, v]) =>
          !['general', 'metadata', 'headers', 'input', 'status', 'request'].includes(field) &&
          (Array.isArray(v) ? v.length > 0 : valid(v)),
      ))
  )
    throw Error('results')
  const result = JSON.stringify({ result: data })
  if (result.includes(key) || new TextEncoder().encode(result).length > limit) throw Error('invalid')
  return result
}

export function prepareBright(env: Env, id: string, value: string | undefined, target: string) {
  if (!env.BRIGHTDATA_KEY) fail(503, 'brightdata_unavailable')
  const plan = prepare(env, id, value ?? '', target)
  return () => run(env.BRIGHTDATA_KEY, plan, env.BRIGHTDATA_ZONE)
}
